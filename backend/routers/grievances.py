"""Customer grievance & account review (false-positive resolution). Public lookup/submit; staff review/resolve."""

import hmac
import os
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request

from db import ACCOUNTS, ALERTS, GRIEVANCES, db
from engine.pipeline import engine
from models import (
    CustomerVerification, Grievance, GrievanceCreate, GrievancePublic, GrievanceStaffView, GrievanceStatus, LookupRequest, LookupResult,
    ResolveBody,
)
from staff import CHECKER_ROLES, ENV, require_staff

router = APIRouter()

SLA_HOURS = 4
OPEN = {"OPEN", "MONITORING", "HELD", "ESCALATED"}
PLAIN = {  # customer-safe wording: never exposes scores, formulas or watchlist internals
    "Rapid Pass-Through": "money received was sent onward to several new payees within minutes",
    "Circular Flow": "funds moved through a chain of accounts and returned to their origin",
    "Hub-and-Spoke": "many transfers arrived from different accounts in a short time and were paid onward",
    "Recovery Sink": "the account received funds linked to transfers under review",
}
RESOLVE_STATUS = {"start_review": "UNDER_REVIEW", "unfreeze_and_clear": "RESOLVED_UNFROZEN",
                  "request_kyc": "ADDITIONAL_INFO_REQUIRED", "uphold_restriction": "REJECTED"}


RATE_PER_MIN = 10
_hits: dict[str, deque] = defaultdict(deque)
VERIFY_FAIL = "Reference and verification details do not match our records"


def _client_ip(request: Request) -> str:
    """Real client = the hop just before the TRUSTED_PROXY_HOPS proxies we sit behind (CDN edge + load balancer).
    Hops further left are client-supplied and ignored, so a forged X-Forwarded-For cannot pick a fresh bucket."""
    hops = [h.strip() for h in request.headers.get("x-forwarded-for", "").split(",") if h.strip()]
    trusted = int(os.environ.get("TRUSTED_PROXY_HOPS", "0"))
    if len(hops) > trusted:
        return hops[-(trusted + 1)]
    return request.client.host if request.client else "?"


def _window(key: str, now: float) -> deque:
    q = _hits[key]
    while q and now - q[0] > 60:
        q.popleft()
    return q


def _sweep(now: float) -> None:
    if len(_hits) > 5000:  # bound memory: drop idle buckets
        for k in [k for k, q in _hits.items() if not q or now - q[-1] > 60]:
            del _hits[k]


def _rate_limit(request: Request, ref: str) -> str:
    """In-memory sliding window per worker: RATE_PER_MIN requests per client IP, and RATE_PER_MIN *failed*
    verifications per reference (so the owner's own successful checks never count against them)."""
    now = time.monotonic()
    _sweep(now)
    ip_key, ref_key = f"ip:{_client_ip(request)}", f"fail:{ref.strip().upper()}"
    if len(_window(ip_key, now)) >= RATE_PER_MIN or len(_window(ref_key, now)) >= RATE_PER_MIN:
        raise HTTPException(status_code=429, detail="Too many attempts. Please wait a minute and try again.")
    _hits[ip_key].append(now)
    return ref_key


def _verified(acct: dict, v: CustomerVerification) -> bool:
    demo = "" if ENV == "live" else os.environ.get("GRIEVANCE_DEMO_OTP", "")  # demo OTP never accepted in Live
    if v.otp_demo_code:
        return bool(demo) and hmac.compare_digest(v.otp_demo_code, demo)
    digits = "".join(c for c in acct.get("registered_mobile") or "" if c.isdigit())
    return bool(v.registered_contact_last4) and len(digits) >= 4 and hmac.compare_digest(
        v.registered_contact_last4, digits[-4:])


async def _verified_ref(request: Request, body) -> tuple[dict, Optional[dict]]:
    """Rate-limited; unknown reference and wrong second factor return the same 403 (no enumeration)."""
    fail_key = _rate_limit(request, body.reference)
    try:
        acct, alert = await _resolve_ref(body.reference)
    except HTTPException:
        acct, alert = None, None
    if acct is None or not _verified(acct, body):
        _hits[fail_key].append(time.monotonic())
        raise HTTPException(status_code=403, detail=VERIFY_FAIL)
    return acct, alert


def _mask(name: str) -> str:
    return " ".join(p[0] + "*" * max(1, len(p) - 1) for p in name.split())


async def _resolve_ref(ref: str) -> tuple[dict, Optional[dict]]:
    ref = ref.strip().upper()
    alert = await db[ALERTS].find_one({"alert_id": ref}, {"_id": 0, "subgraph": 0})
    acc_id = alert["account_id"] if alert else ref
    acct = await db[ACCOUNTS].find_one({"account_id": acc_id}, {"_id": 0})
    if not acct:
        raise HTTPException(status_code=404, detail="No account or case found for this reference")
    alert = alert or await db[ALERTS].find_one({"account_id": acc_id}, {"_id": 0, "subgraph": 0},
                                               sort=[("updated_at", -1)])
    return acct, alert


def _public(g: dict) -> GrievancePublic:
    return GrievancePublic(**{k: g.get(k) for k in GrievancePublic.model_fields})


@router.post("/grievances/lookup", response_model=LookupResult)
async def lookup(body: LookupRequest, request: Request):
    acct, alert = await _verified_ref(request, body)
    st = engine.graph.accounts.get(acct["account_id"], {}).get("status", acct.get("status", "active"))
    a_st = alert["status"] if alert else None
    if st == "frozen":
        rs = "FROZEN"
    elif st == "held":
        rs = "OUTBOUND_HOLD"
    elif a_st in OPEN:
        rs = "UNDER_REVIEW"
    elif a_st == "CLEARED":
        rs = "CLEARED"
    else:
        rs = "NO_RESTRICTION"
    gs = await db[GRIEVANCES].find({"account_id": acct["account_id"]}, {"_id": 0}).sort("created_at", -1).to_list(20)
    if rs == "NO_RESTRICTION" and any(g["status"] in ("SUBMITTED", "UNDER_REVIEW") for g in gs):
        rs = "UNDER_REVIEW"
    pats = [PLAIN[p] for p in (alert or {}).get("patterns", []) if p in PLAIN]
    if rs == "NO_RESTRICTION":
        reason = "There is no restriction on this account. All payments are working normally."
    elif rs == "UNDER_REVIEW" and not alert:
        reason = ("Your review request is with a bank officer. Payments on this account continue to work while "
                  "the review is completed.")
    elif rs == "CLEARED":
        reason = "A previous review was completed and your account access is fully restored."
    else:
        reason = ("Your account was selected for a routine safety review because "
                  + (pats[0] if pats else "of an unusual pattern of recent transfers") + ". "
                  "Incoming payments are not affected. If these transfers were genuine, submit a review request "
                  "below with an invoice, UTR or receipt reference and a bank officer will respond within the SLA.")
    return LookupResult(account_id=acct["account_id"], holder_name_masked=_mask(acct["holder_name"]),
                        restriction_status=rs, plain_reason=reason, inbound_credits_open=rs != "FROZEN",
                        review_sla_hours=SLA_HOURS, grievances=[_public(g) for g in gs])


@router.post("/grievances", response_model=GrievancePublic)
async def submit(body: GrievanceCreate, request: Request):
    acct, alert = await _verified_ref(request, body)
    if await db[GRIEVANCES].count_documents({"account_id": acct["account_id"],
                                             "status": {"$in": ["SUBMITTED", "UNDER_REVIEW",
                                                                "ADDITIONAL_INFO_REQUIRED"]}}, limit=1):
        raise HTTPException(status_code=409, detail="A review request for this account is already open")
    now = datetime.now(timezone.utc)
    g = Grievance(account_id=acct["account_id"], alert_id=alert["alert_id"] if alert else None,  # noqa: E501
                  customer_name=body.customer_name, contact_info=body.contact_info, category=body.category,
                  explanation=body.explanation, supporting_reference=body.supporting_reference,
                  sla_deadline=now + timedelta(hours=SLA_HOURS), created_at=now, updated_at=now)
    await db[GRIEVANCES].insert_one(g.model_dump())
    return _public(g.model_dump())


@router.get("/grievances/{grievance_id}", response_model=GrievancePublic)
async def get_public(grievance_id: str, request: Request):
    now = time.monotonic()
    key = f"ticket-ip:{_client_ip(request)}"
    if len(_window(key, now)) >= 60:  # portal polls every 5s; 60/min leaves room, blocks id guessing
        raise HTTPException(status_code=429, detail="Too many requests. Please wait a minute.")
    _hits[key].append(now)
    g = await db[GRIEVANCES].find_one({"grievance_id": grievance_id.strip().upper()}, {"_id": 0})
    if not g:
        raise HTTPException(status_code=404, detail="Ticket not found")
    return _public(g)


@router.get("/grievances", response_model=list[GrievanceStaffView])
async def list_staff(status: Optional[GrievanceStatus] = None, _: dict = Depends(require_staff)):
    q = {"status": status} if status else {}
    gs = await db[GRIEVANCES].find(q, {"_id": 0}).sort("sla_deadline", 1).to_list(200)
    ids = list({g["account_id"] for g in gs})
    accts = {a["account_id"]: a async for a in db[ACCOUNTS].find({"account_id": {"$in": ids}}, {"_id": 0})}
    alerts = {a["account_id"]: a async for a in db[ALERTS].find({"account_id": {"$in": ids}},
                                                               {"_id": 0, "account_id": 1, "status": 1, "score": 1})}
    out = []
    for g in gs:
        a, al = accts.get(g["account_id"], {}), alerts.get(g["account_id"], {})
        prof = engine.profile(g["account_id"])
        out.append(GrievanceStaffView(**g, account_type=a.get("account_type"), holder_name=a.get("holder_name"),
                                      account_status=prof["status"], is_receive_only=prof["is_receive_only"],
                                      alert_status=al.get("status"), alert_score=al.get("score")))
    return out


@router.post("/grievances/{grievance_id}/resolve", response_model=GrievancePublic)
async def resolve(grievance_id: str, body: ResolveBody, member: dict = Depends(require_staff)):
    g = await db[GRIEVANCES].find_one({"grievance_id": grievance_id}, {"_id": 0})
    if not g:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if g["status"] in ("RESOLVED_UNFROZEN", "REJECTED"):
        raise HTTPException(status_code=409, detail="Ticket already closed")
    reviewer = body.reviewer_name or member.get("name") or member.get("email") or member["user_id"]
    if body.action == "unfreeze_and_clear":
        frozen = engine.graph.accounts.get(g["account_id"], {}).get("status") == "frozen"
        if frozen and member["role"] not in CHECKER_ROLES:
            raise HTTPException(status_code=403, detail="Unfreezing a Checker-approved freeze needs a Bank-Authorized "
                                                        "Officer (Checker)")
        alert = await db[ALERTS].find_one({"account_id": g["account_id"]}, {"alert_id": 1})
        await engine.restore_account(g["account_id"], alert["alert_id"] if alert else g.get("alert_id"),
                                     "GRIEVANCE_CLEARED_FALSE_POSITIVE",
                                     f"{grievance_id} verified by {reviewer}: {body.note or g['category']}")
    now = datetime.now(timezone.utc)
    upd = {"status": RESOLVE_STATUS[body.action], "updated_at": now, "reviewed_by": reviewer,
           "resolution_note": body.note or None}
    await db[GRIEVANCES].update_one({"grievance_id": grievance_id}, {"$set": upd})
    return _public({**g, **upd})
