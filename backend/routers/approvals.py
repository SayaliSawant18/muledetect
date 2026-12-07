"""Maker-checker approvals for destructive actions (freeze ring / freeze account / extend hold)."""

from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException

from db import ACTIONS, ALERTS, APPROVALS, db
from engine.pipeline import engine
from engine.recovery import trace
from models import Action, ApprovalRequest, ApprovalStatus, DecisionBody, DecisionResult, FreezeRequestBody
from staff import CHECKER_ROLES, current_member, require_role

router = APIRouter()


@router.post("/alerts/{alert_id}/freeze-request", response_model=ApprovalRequest)
async def request_freeze(alert_id: str, body: FreezeRequestBody, member: dict = Depends(current_member)):
    alert = await db[ALERTS].find_one({"alert_id": alert_id}, {"_id": 0, "subgraph": 0})
    if not alert:
        raise HTTPException(status_code=404, detail="alert not found")
    if await db[APPROVALS].count_documents({"alert_id": alert_id, "status": "PENDING"}, limit=1):
        raise HTTPException(status_code=409, detail="A request for this case is already awaiting Checker approval")
    acc = alert["account_id"]
    targets = await engine.freeze_targets(acc) if body.action_type == "FREEZE_RING" else [acc]
    t = trace(engine.graph, acc)
    now = datetime.now(timezone.utc)
    maker = body.requested_by or member.get("name") or member.get("email") or member["user_id"]
    appr = ApprovalRequest(
        alert_id=alert_id, account_id=acc, action_type=body.action_type, target_accounts=targets,
        target_profiles=[engine.profile(x) for x in targets], requested_by=maker,
        requested_by_user_id=member["user_id"], requested_at=now, justification_note=body.justification_note,
        evidence_summary=f"{alert['summary']} Patterns: {', '.join(alert['patterns']) or 'none'}. "
                         f"Score {alert['score']}/100.",
        recovery_snapshot={k: t[k] for k in ("total_traced_inflow_inr", "recoverable_amount_inr",
                                             "at_risk_layering_inr", "exited_unrecoverable_inr", "recovery_priority",
                                             "recovery_targets")},
    )
    await db[APPROVALS].insert_one(appr.model_dump())
    await db[ACTIONS].insert_one(Action(alert_id=alert_id, account_id=acc, action="FREEZE_REQUESTED",
                                        actor="investigator", at=now,
                                        note=f"{appr.approval_id} ({body.action_type}, {len(targets)} accounts) "
                                             f"by {maker}: {body.justification_note}").model_dump())
    return appr


@router.get("/approvals", response_model=list[ApprovalRequest])
async def list_approvals(status: Optional[ApprovalStatus] = None, _: dict = Depends(current_member)):
    q = {"status": status} if status else {}
    docs = await db[APPROVALS].find(q, {"_id": 0}).sort("requested_at", -1).to_list(200)
    return [ApprovalRequest(**d) for d in docs]


@router.post("/approvals/{approval_id}/decide", response_model=DecisionResult)
async def decide(approval_id: str, body: DecisionBody, member: dict = Depends(require_role(*CHECKER_ROLES))):
    doc = await db[APPROVALS].find_one({"approval_id": approval_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="approval request not found")
    if doc["status"] != "PENDING":
        raise HTTPException(status_code=409, detail=f"Request already {doc['status'].lower()}")
    if doc["requested_by_user_id"] == member["user_id"]:
        raise HTTPException(status_code=403, detail="Maker-checker rule: you cannot decide your own request")
    now = datetime.now(timezone.utc)
    checker = f"{body.authorizer_name} ({member.get('email') or member['user_id']})"
    # claim atomically so a double click cannot execute twice
    claimed = await db[APPROVALS].find_one_and_update(
        {"approval_id": approval_id, "status": "PENDING"},
        {"$set": {"status": "APPROVED" if body.decision == "approve" else "REJECTED", "reviewed_by": checker,
                  "reviewed_by_role": body.authorizer_role, "reviewed_at": now, "decision_note": body.note}},
        projection={"_id": 0})
    if not claimed:
        raise HTTPException(status_code=409, detail="Request already decided")
    frozen: list[str] = []
    if body.decision == "approve":
        frozen = await engine.execute_approved(doc, checker)
    else:
        await db[ACTIONS].insert_one(Action(alert_id=doc["alert_id"], account_id=doc["account_id"],
                                            action="FREEZE_REJECTED", actor="investigator", at=now,
                                            note=f"{approval_id} rejected by {checker}: {body.note}").model_dump())
    final = await db[APPROVALS].find_one({"approval_id": approval_id}, {"_id": 0})
    return DecisionResult(approval=ApprovalRequest(**final), frozen_accounts=frozen)
