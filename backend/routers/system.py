"""Engine mode (SHADOW / ENFORCE) and watchlist management."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException

from db import ACCOUNTS, ACTIONS, db
from engine.pipeline import MODE_TEXT, engine
from models import Action, BlacklistRequest, ModeRequest, ModeStatus
from staff import CHECKER_ROLES, require_role, require_staff

router = APIRouter()


def _status() -> ModeStatus:
    return ModeStatus(mode=engine.mode, description=MODE_TEXT[engine.mode], changed_at=engine.mode_changed_at,  # type: ignore[arg-type]
                      changed_by=engine.mode_changed_by)


@router.get("/system/mode", response_model=ModeStatus, dependencies=[Depends(require_staff)])
async def get_mode():
    return _status()


@router.post("/system/mode", response_model=ModeStatus)
async def set_mode(body: ModeRequest, member: dict = Depends(require_role(*CHECKER_ROLES))):
    await engine.set_mode(body.mode, member.get("email") or member["user_id"])
    return _status()


@router.post("/accounts/{account_id}/blacklist")
async def set_blacklist(account_id: str, body: BlacklistRequest, member: dict = Depends(require_staff)):
    meta = engine.graph.accounts.get(account_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="account not found")
    upd = {"is_blacklisted": body.is_blacklisted,
           "blacklist_source": body.blacklist_source if body.is_blacklisted else None,
           "blacklist_reason": body.blacklist_reason if body.is_blacklisted else None}
    meta.update(upd)
    await db[ACCOUNTS].update_one({"account_id": account_id}, {"$set": upd})
    await db[ACTIONS].insert_one(Action(account_id=account_id, actor="investigator",
                                        action="WATCHLIST_ADDED" if body.is_blacklisted else "WATCHLIST_REMOVED",
                                        note=f"{upd['blacklist_source'] or ''} by {member.get('email') or member['user_id']}",
                                        at=datetime.now(timezone.utc)).model_dump())
    return {"account_id": account_id, **upd}
