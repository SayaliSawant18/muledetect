"""Alerts + live account graph/features endpoints."""

from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from db import ACCOUNTS, ACTIONS, ALERTS, TRANSACTIONS, db
from engine.explain import explain
from engine.features import extract
from engine.pipeline import engine
from engine.recovery import trace
from engine.scorer import score
from models import (
    AccountPublic, Action, ActionRequest, ActionResult, AlertStatus, AlertView, CashoutResult, EvidencePacket,
    FeatureReport, FreezePreview, FundTrace, Subgraph, Tier,
)
from simulator.generator import attempt_cashout

from staff import require_staff  # noqa: E402

router = APIRouter(dependencies=[Depends(require_staff)])  # staff only


async def _views(docs: list[dict], recent: Optional[int]) -> list[AlertView]:
    ids = [d["account_id"] for d in docs]
    accts = {
        a["account_id"]: a
        async for a in db[ACCOUNTS].find(
            {"account_id": {"$in": ids}}, {"_id": 0, "account_id": 1, "holder_name": 1, "upi_id": 1, "account_type": 1,
                                            "is_blacklisted": 1, "blacklist_source": 1}
        )
    }
    owner = {d["alert_id"]: d["account_id"] for d in docs}
    acts: dict[str, list[Action]] = {}
    async for a in db[ACTIONS].find({"alert_id": {"$in": list(owner)}}, {"_id": 0}).sort("at", -1):
        if a["account_id"] != owner[a["alert_id"]]:
            continue  # linked-account entries (e.g. ring freeze) belong to that account's own trail
        lst = acts.setdefault(a["alert_id"], [])
        if recent is None or len(lst) < recent:
            lst.append(Action(**a))
    out = []
    G = engine.graph.G
    for d in docs:
        a = accts.get(d["account_id"], {})
        t = trace(engine.graph, d["account_id"])
        acc = d["account_id"]
        out.append(AlertView(**d, holder_name=a.get("holder_name"), upi_id=a.get("upi_id"),
                             account_type=a.get("account_type"), is_blacklisted=bool(a.get("is_blacklisted")),
                             blacklist_source=a.get("blacklist_source"),
                             is_receive_only=acc in G and G.out_degree(acc) == 0 and G.in_degree(acc) > 0,
                             recoverable_amount_inr=t["recoverable_amount_inr"],
                             recovery_rate_pct=t["recovery_rate_pct"], recovery_priority=t["recovery_priority"],
                             actions=acts.get(d["alert_id"], [])))
    return out


@router.get("/alerts", response_model=list[AlertView])
async def list_alerts(
    status: Optional[AlertStatus] = None, tier: Optional[Tier] = None, limit: int = Query(50, ge=1, le=500)
):
    await engine.expire_holds()
    q: dict = {}
    if status:
        q["status"] = status
    if tier:
        q["tier"] = tier
    docs = await db[ALERTS].find(q, {"_id": 0, "subgraph": 0}).sort([("score", -1), ("updated_at", -1)]).to_list(limit)
    return await _views(docs, recent=5)


@router.get("/alerts/{alert_id}", response_model=AlertView)
async def get_alert(alert_id: str):
    doc = await db[ALERTS].find_one({"alert_id": alert_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="alert not found")
    return (await _views([doc], recent=None))[0]


@router.post("/alerts/{alert_id}/action", response_model=ActionResult)
async def alert_action(alert_id: str, body: ActionRequest):
    doc = await db[ALERTS].find_one({"alert_id": alert_id}, {"account_id": 1})
    if doc and body.action in ("clear", "monitor") and \
            engine.graph.accounts.get(doc["account_id"], {}).get("status") == "frozen":
        raise HTTPException(status_code=409, detail="This account was frozen with Checker approval. Only a Checker can "
                                                    "release it, through a customer grievance review.")
    frozen = await engine.apply_action(alert_id, body.action, body.note)
    if frozen is None:
        raise HTTPException(status_code=404, detail="alert not found")
    doc = await db[ALERTS].find_one({"alert_id": alert_id}, {"_id": 0})
    return ActionResult(alert=(await _views([doc], recent=None))[0], frozen_accounts=frozen)


@router.get("/alerts/{alert_id}/freeze-preview", response_model=FreezePreview)
async def freeze_preview(alert_id: str):
    doc = await db[ALERTS].find_one({"alert_id": alert_id}, {"account_id": 1})
    if not doc:
        raise HTTPException(status_code=404, detail="alert not found")
    targets = await engine.freeze_targets(doc["account_id"])
    return FreezePreview(alert_id=alert_id, account_id=doc["account_id"], targets=targets,
                         target_profiles=[engine.profile(t) for t in targets])


@router.get("/alerts/{alert_id}/fund-trace", response_model=FundTrace)
async def fund_trace(alert_id: str):
    doc = await db[ALERTS].find_one({"alert_id": alert_id}, {"account_id": 1})
    if not doc:
        raise HTTPException(status_code=404, detail="alert not found")
    return FundTrace(alert_id=alert_id, account_id=doc["account_id"], **trace(engine.graph, doc["account_id"]))


@router.get("/alerts/{alert_id}/evidence", response_model=EvidencePacket)
async def alert_evidence(alert_id: str):
    doc = await db[ALERTS].find_one({"alert_id": alert_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="alert not found")
    acct = await db[ACCOUNTS].find_one({"account_id": doc["account_id"]}, {"_id": 0, "is_mule_truth": 0})
    trail = [Action(**a) async for a in db[ACTIONS].find(
        {"alert_id": alert_id, "account_id": doc["account_id"]}, {"_id": 0}).sort("at", 1)]
    now = datetime.now(timezone.utc)
    return EvidencePacket(
        generated_at=now, case_id=f"MD-STR-{now:%Y%m%d}-{alert_id.removeprefix('ALT-')}",
        account=AccountPublic(**acct), risk_score=doc["score"], tier=doc["tier"], status=doc["status"],
        patterns=doc["patterns"], summary=doc["summary"], reasons=doc["reasons"], features=doc.get("features", {}),
        subgraph=engine.graph.build_subgraph(doc["account_id"]) if doc["account_id"] in engine.graph.accounts
        else doc.get("subgraph", {}),
        audit_trail=trail,
    )


@router.post("/accounts/{account_id}/attempt-cashout", response_model=CashoutResult)
async def account_cashout(account_id: str):
    if account_id not in engine.graph.accounts:
        raise HTTPException(status_code=404, detail="account not found")
    t = await attempt_cashout(account_id)
    saved = await db[TRANSACTIONS].find_one({"txn_id": t["txn_id"]}, {"blocked": 1, "shadow_would_block": 1}) or {}
    return CashoutResult(txn_id=t["txn_id"], from_account=account_id, to_account=t["to_account"], amount=t["amount"],
                         blocked=bool(saved.get("blocked")), money_protected=engine.money_protected, mode=engine.mode,
                         shadow_would_block=bool(saved.get("shadow_would_block")),
                         shadow_would_protect_inr=engine.shadow_protected)


@router.get("/accounts/{account_id}/graph", response_model=Subgraph)
async def account_graph(account_id: str, hops: int = Query(2, ge=1, le=3)):
    if account_id not in engine.graph.accounts:
        raise HTTPException(status_code=404, detail="account not found")
    return engine.graph.build_subgraph(account_id, hops=hops)


@router.get("/accounts/{account_id}/features", response_model=FeatureReport)
async def account_features(account_id: str):
    if account_id not in engine.graph.accounts:
        raise HTTPException(status_code=404, detail="account not found")
    f = extract(engine.graph, account_id)
    s = score(f)
    e = explain(f, s)  # noqa: F841
    return FeatureReport(account_id=account_id, features=f, score=s["score"], tier=s["tier"],
                         patterns=s["patterns"], signals=s["signals"], reasons=e["reasons"], summary=e["summary"])
