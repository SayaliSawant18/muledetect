"""Staff roles (stored in Mongo, enforced server-side): admin / checker (Bank-Authorized Officer) / investigator (Maker)."""

import os
import re
from datetime import datetime, timezone

import requests
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from pymongo import ReturnDocument
from starlette.concurrency import run_in_threadpool

from clerk_auth import require_user
from db import STAFF_INVITES, USERS, db

# The role list is code, so every publish ships it to Live. Highest first; keep `admin`.
PENDING = "PENDING_ACCESS"
ROLES = ["admin", "checker", "investigator", PENDING]
DEFAULT_ROLE = PENDING  # no self-service staff access: allowlist, ADMIN_EMAIL or a Checker invite only
RETIRED_ROLES: dict[str, str] = {}
RANK = {r: len(ROLES) - i for i, r in enumerate(ROLES)}
ROLE_LABEL = {"admin": "Administrator & Checker", "checker": "Bank-Authorized Officer (Checker)",
              "investigator": "Investigator (Maker)", PENDING: "Pending bank admin approval"}
CHECKER_ROLES = ("admin", "checker")

ENV = "live" if os.environ.get("CLERK_PUBLISHABLE_KEY", "").startswith("pk_live_") else "preview"
IN_ENV = {"env": {"$in": [ENV, None]}}

router = APIRouter()


def effective_role(role) -> str:
    role = RETIRED_ROLES.get(role, role)
    return role if role in ROLES else DEFAULT_ROLE


async def move_retired_roles() -> None:
    for old, new in RETIRED_ROLES.items():
        await db[USERS].update_many({"role": old}, {"$set": {"role": new}})


def _env_set(key: str) -> set[str]:
    return {e.strip().lower() for e in os.environ.get(key, "").split(",") if e.strip()}


def _allowlisted(email: str) -> bool:
    email = (email or "").lower()
    return bool(email) and (email in _env_set("ALLOWED_STAFF_EMAILS")
                            or email.rsplit("@", 1)[-1] in _env_set("ALLOWED_STAFF_DOMAINS"))


async def _granted_role(email: str) -> str | None:
    """Role from a Checker/admin invite or the env allowlist (verified primary email only)."""
    if not email:
        return None
    inv = await db[STAFF_INVITES].find_one({"email": email.lower()}, {"_id": 0, "role": 1})
    if inv:
        return inv["role"]
    return "investigator" if _allowlisted(email) else None


def _clerk_profile(user_id: str) -> dict:
    """One Clerk lookup on first sign-in, never per request."""
    admins = _env_set("ADMIN_EMAIL")
    r = requests.get(f"https://api.clerk.com/v1/users/{user_id}", timeout=10,
                     headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"})
    r.raise_for_status()
    u = r.json()
    emails = u.get("email_addresses", [])
    prim = next((e for e in emails if e["id"] == u.get("primary_email_address_id")), emails[0] if emails else None)
    verified = bool(prim) and (prim.get("verification") or {}).get("status") == "verified"
    primary = prim["email_address"] if prim else ""
    is_admin = any(e["email_address"].lower() in admins and (e.get("verification") or {}).get("status") == "verified"
                   for e in emails)
    name = " ".join(x for x in (u.get("first_name"), u.get("last_name")) if x) or primary.split("@")[0]
    return {"email": primary, "name": name, "is_admin": is_admin, "verified": verified}


async def current_member(user: dict = Depends(require_user)) -> dict:
    uid = user["user_id"]
    member = await db[USERS].find_one({"user_id": uid}, {"_id": 0})
    if member is None or not member.get("role"):
        p = await run_in_threadpool(_clerk_profile, uid)
        role = "admin" if p["is_admin"] else ((await _granted_role(p["email"])) if p["verified"] else None) or PENDING
        await db[USERS].update_one({"user_id": uid, "role": {"$in": [None, ""]}},
                                   {"$set": {"role": role, "email_verified": p["verified"]}})
        member = await db[USERS].find_one_and_update(
            {"user_id": uid}, {"$setOnInsert": {"user_id": uid, "role": role, "email": p["email"], "name": p["name"],
                                                "email_verified": p["verified"]}},
            upsert=True, projection={"_id": 0}, return_document=ReturnDocument.AFTER)
    if member.get("env") != ENV:
        await db[USERS].update_one({"user_id": uid}, {"$set": {"env": ENV}})
    if member["role"] == PENDING:  # an invite / allowlist entry added after first sign-in takes effect now
        if not member.get("email_verified"):  # re-check with Clerk until the email is verified
            p = await run_in_threadpool(_clerk_profile, uid)
            if p["verified"]:
                await db[USERS].update_one({"user_id": uid}, {"$set": {"email_verified": True, "email": p["email"]}})
                member.update(email_verified=True, email=p["email"])
        granted = await _granted_role(member.get("email", "")) if member.get("email_verified") else None
        if granted:
            await db[USERS].update_one({"user_id": uid, "role": PENDING}, {"$set": {"role": granted}})
            member["role"] = granted
    return {**member, "env": ENV, "role": effective_role(member["role"])}


async def require_staff(member: dict = Depends(current_member)) -> dict:
    """Every staff read/control endpoint: signed in AND granted a staff role."""
    if member["role"] == PENDING:
        raise HTTPException(status_code=403, detail="PENDING_ACCESS: your account is awaiting bank admin approval")
    return member


def require_role(*roles: str):
    async def check(member: dict = Depends(require_staff)) -> dict:
        if member["role"] not in roles:
            raise HTTPException(status_code=403, detail="Not allowed for your staff role")
        return member
    return check


@router.get("/me")
async def me(member: dict = Depends(current_member)):
    return {"user_id": member["user_id"], "role": member["role"], "role_label": ROLE_LABEL[member["role"]],
            "email": member.get("email"), "name": member.get("name"), "is_pending": member["role"] == PENDING,
            "access_requested_at": member.get("access_requested_at"),
            "can_approve": member["role"] in CHECKER_ROLES, "can_manage_users": member["role"] == "admin",
            "can_invite": member["role"] in CHECKER_ROLES}


class AccessRequestIn(BaseModel):
    note: str = Field(default="", max_length=500)


@router.post("/me/access-request")
async def request_access(body: AccessRequestIn, member: dict = Depends(current_member)):
    if member["role"] != PENDING:
        return {"status": "already_granted", "role": member["role"]}
    now = datetime.now(timezone.utc)
    last = member.get("access_requested_at")
    if last and (now - (last if last.tzinfo else last.replace(tzinfo=timezone.utc))).total_seconds() < 3600:
        return {"status": "requested", "access_requested_at": last}  # at most one request per hour
    await db[USERS].update_one({"user_id": member["user_id"]},
                               {"$set": {"access_requested_at": now, "access_note": body.note}})
    return {"status": "requested", "access_requested_at": now}


class InviteIn(BaseModel):
    email: str = Field(min_length=5, max_length=200, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    role: str = "investigator"


@router.get("/staff/invites")
async def list_invites(_: dict = Depends(require_role(*CHECKER_ROLES))):
    return await db[STAFF_INVITES].find({}, {"_id": 0}).sort("invited_at", -1).to_list(500)


@router.post("/staff/invites")
async def invite(body: InviteIn, inviter: dict = Depends(require_role(*CHECKER_ROLES))):
    allowed = ["investigator"] if inviter["role"] == "checker" else ["admin", "checker", "investigator"]
    if body.role not in allowed:
        raise HTTPException(status_code=403, detail=f"You can only invite: {', '.join(allowed)}")
    doc = {"email": body.email.strip().lower(), "role": body.role, "invited_by": inviter.get("email") or inviter["user_id"],
           "invited_at": datetime.now(timezone.utc)}
    await db[STAFF_INVITES].update_one({"email": doc["email"]}, {"$set": doc}, upsert=True)
    await db[USERS].update_many({"email": {"$regex": f"^{re.escape(doc['email'])}$", "$options": "i"}, "role": PENDING,
                                 "email_verified": True}, {"$set": {"role": body.role}})
    return doc


@router.get("/users")
async def list_users(admin: dict = Depends(require_role("admin"))):  # includes PENDING_ACCESS requests
    people = await db[USERS].find(IN_ENV, {"_id": 0}).to_list(1000)
    return {"roles": [r for r in ROLES if RANK[r] <= RANK[admin["role"]]],
            "users": [{**p, "role": effective_role(p.get("role"))} for p in people]}


class RoleIn(BaseModel):
    role: str


@router.patch("/users/{user_id}/role")
async def set_role(user_id: str, body: RoleIn, admin: dict = Depends(require_role("admin"))):
    if body.role not in ROLES or RANK[body.role] > RANK[admin["role"]]:
        raise HTTPException(status_code=403, detail="Not allowed")
    target = await db[USERS].find_one({"user_id": user_id, **IN_ENV}, {"_id": 0})
    if target is None:
        raise HTTPException(status_code=404, detail="Not found")
    if (effective_role(target.get("role")) == "admin" and body.role != "admin"
            and await db[USERS].count_documents({"role": "admin", **IN_ENV}) <= 1):
        raise HTTPException(status_code=409, detail="Keep at least one admin")
    await db[USERS].update_one({"user_id": user_id}, {"$set": {"role": body.role}})
    return {"user_id": user_id, "role": body.role}
