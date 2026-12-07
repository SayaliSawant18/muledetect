"""Engine metrics + MuleDetect vs static-rule comparison."""

from fastapi import APIRouter, Depends

from db import ALERTS, APPROVALS, GRIEVANCES, db
from engine.pipeline import engine
from models import Metrics

from staff import require_staff  # noqa: E402

router = APIRouter(dependencies=[Depends(require_staff)])  # staff only

OPEN_STATUSES = ["OPEN", "MONITORING", "HELD", "ESCALATED"]


@router.get("/metrics", response_model=Metrics)
async def metrics():
    avg, p95 = engine.latency_stats()
    by_tier = {"MONITOR": 0, "HOLD": 0, "ESCALATE": 0}
    for r in await db[ALERTS].aggregate([{"$group": {"_id": "$tier", "n": {"$sum": 1}}}]).to_list(None):
        if r["_id"] in by_tier:
            by_tier[r["_id"]] = r["n"]
    return Metrics(
        events_processed=engine.events_processed,
        avg_latency_ms=avg,
        p95_latency_ms=p95,
        latency_history=engine.latency_history(),
        queue_depth=engine.queue.qsize(),
        graph_edges=engine.graph.edge_count,
        alerts_by_tier=by_tier,
        open_alerts=await db[ALERTS].count_documents({"status": {"$in": OPEN_STATUSES}}),
        rings_simulated=len(engine.ring_accounts),
        money_protected=engine.money_protected,
        comparison=engine.comparison(),
        mode=engine.mode,  # type: ignore[arg-type]
        shadow_alerts=await db[ALERTS].count_documents({"shadow_recommended_action": {"$ne": None},
                                                        "mode_at_detection": "SHADOW"}),
        shadow_would_protect_inr=engine.shadow_protected,
        false_positives_prevented=len(engine.fp_prevented),
        integration_mode="Shadow Tap (read-only mirror of CBS / UPI switch)" if engine.mode == "SHADOW"
        else "Async Webhook (inline review-hold callbacks to CBS)",
        pending_approvals=await db[APPROVALS].count_documents({"status": "PENDING"}),
        open_grievances=await db[GRIEVANCES].count_documents({"status": {"$in": ["SUBMITTED", "UNDER_REVIEW",
                                                                                  "ADDITIONAL_INFO_REQUIRED"]}}),
    )
