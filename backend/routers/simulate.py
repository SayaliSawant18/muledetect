"""Mule ring injection + demo reset."""

from typing import Literal

from fastapi import APIRouter, Depends

from db import ACCOUNTS, ACTIONS, ALERTS, APPROVALS, TRANSACTIONS, db
from engine.pipeline import engine, flush_queue
from models import ResetResult, SimulateResult
from simulator.generator import simulate
from simulator.seed import reset_sample_grievances
from simulator.stream import stream

from staff import CHECKER_ROLES, require_role, require_staff  # noqa: E402

router = APIRouter(dependencies=[Depends(require_staff)])  # staff only


@router.post("/simulate/{pattern}", response_model=SimulateResult)
async def simulate_pattern(pattern: Literal["pass_through", "circular", "hub_spoke", "random"]):
    result = await simulate(pattern)
    await flush_queue()  # alerts are ready when the response returns
    return result


@router.post("/reset", response_model=ResetResult, dependencies=[Depends(require_role(*CHECKER_ROLES))])
@router.post("/demo/reset", response_model=ResetResult, dependencies=[Depends(require_role(*CHECKER_ROLES))])
async def demo_reset():
    stopped = await stream.stop("stopped by demo reset")

    async def purge():
        # runs under engine.lock after the queue is drained, so no in-flight worker can re-write a stale alert
        alerts = await db[ALERTS].delete_many({})
        actions = await db[ACTIONS].delete_many({})
        # back to the seeded baseline: removes simulated rings, live stream traffic and blocked attempts
        txns = await db[TRANSACTIONS].delete_many({"seed": {"$ne": True}})
        accts = await db[ACCOUNTS].update_many({}, {"$set": {"status": "active", "risk_score": 0, "tier": "NORMAL"},
                                                     "$unset": {"safeguard_prevented": ""}})
        await db[APPROVALS].delete_many({})
        await reset_sample_grievances()
        return alerts, actions, txns, accts

    # then rebuild graph from remaining benign txns; clear latency/detection/static counters
    alerts, actions, txns, accts = await engine.reset(purge)
    return ResetResult(
        alerts_deleted=alerts.deleted_count,
        actions_deleted=actions.deleted_count,
        transactions_deleted=txns.deleted_count,
        accounts_reset=accts.matched_count,
        stream_stopped=stopped,
        graph_edges=engine.graph.edge_count,
    )
