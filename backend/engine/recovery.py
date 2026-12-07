"""Downstream fund tracing + recoverable-amount estimation over the live MultiDiGraph.

Tainted value enters the focus account through suspicious inflows, then propagates forward hop by hop along
time-ordered outbound edges (proportional split, each edge's capacity consumed once). Value left at each reached
account is classified as recoverable (retained / held / frozen / receive-only sink), at-risk (sitting in an unheld
account that is actively forwarding), or exited (cash-out, beyond max hops, or aged past the recovery window).
"""

from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from engine.graph import TxnGraph

MAX_HOPS = 4
TRACE_WINDOW_MIN = 60
GOLDEN_HOUR_MIN = 60
RECOVERY_WINDOW = timedelta(hours=6)
EXIT_SOURCES = {"sim_cashout"}
HOLDING = {"held", "frozen"}


def _priority(recoverable: float, golden: bool, trails: int) -> str:
    if golden and recoverable >= 10_000:
        return "CRITICAL_GOLDEN_HOUR"
    if recoverable >= 25_000 or (recoverable >= 5_000 and trails >= 2):
        return "HIGH"
    if recoverable >= 5_000:
        return "MEDIUM"
    return "LOW"


def trace(g: TxnGraph, account_id: str, now: Optional[datetime] = None, max_hops: int = MAX_HOPS) -> dict[str, Any]:
    now = now or datetime.now(timezone.utc)
    G, accts = g.G, g.accounts
    empty = {"total_traced_inflow_inr": 0.0, "recoverable_in_network_inr": 0.0, "at_risk_layering_inr": 0.0,
             "exited_unrecoverable_inr": 0.0, "recoverable_amount_inr": 0.0, "recovery_rate_pct": 0.0,
             "recovery_priority": "LOW", "minutes_since_first_inflow": 0.0, "golden_hour_active": False,
             "active_trails": 0, "hops": [], "recovery_targets": []}
    ref = g.last_ts.get(account_id)
    if ref is None or account_id not in G:
        return empty

    lo = ref - timedelta(minutes=TRACE_WINDOW_MIN)
    inflows = [d for _, _, d in G.in_edges(account_id, data=True) if lo <= d["timestamp"] <= ref]
    suspicious = [d for d in inflows if d.get("source", "benign") != "benign"]
    seeds = suspicious or inflows
    if not seeds:
        return empty
    total_in = round(sum(d["amount"] for d in seeds), 2)
    first_ts = min(d["timestamp"] for d in seeds)

    capacity: dict[str, float] = {}  # edge txn_id -> unconsumed amount
    retained: dict[str, float] = defaultdict(float)
    forwarded: dict[str, float] = defaultdict(float)
    arrival: dict[str, datetime] = {}
    hop_of: dict[str, int] = {}
    exited = 0.0

    # frontier packets: (node, amount, arrival_ts, hop)
    frontier: list[tuple[str, float, datetime, int]] = [(account_id, total_in, first_ts, 0)]
    while frontier:
        nxt: list[tuple[str, float, datetime, int]] = []
        for node, amt, ts, hop in sorted(frontier, key=lambda p: p[2]):
            if node not in arrival or ts < arrival[node]:
                arrival[node] = ts
            hop_of[node] = min(hop_of.get(node, hop), hop)
            outs = [(v, d) for _, v, d in G.out_edges(node, data=True) if d["timestamp"] >= ts]
            outs = [(v, d, capacity.setdefault(d["txn_id"], d["amount"])) for v, d in outs]
            outs = [(v, d, c) for v, d, c in outs if c > 0.01]
            avail = sum(c for _, _, c in outs)
            fwd = min(amt, avail)
            retained[node] += amt - fwd
            if fwd <= 0:
                continue
            forwarded[node] += fwd
            for v, d, c in outs:
                share = fwd * c / avail
                capacity[d["txn_id"]] = c - share
                if d.get("source") in EXIT_SOURCES or v not in accts or hop + 1 > max_hops:
                    exited += share
                else:
                    nxt.append((v, share, d["timestamp"], hop + 1))
        frontier = nxt

    recoverable = at_risk = 0.0
    targets: list[dict[str, Any]] = []
    hop_amt: dict[int, list[float]] = defaultdict(list)
    for node, amt in retained.items():
        if amt < 1:
            continue
        m = accts.get(node, {})
        status = m.get("status", "active")
        receive_only = G.out_degree(node) == 0
        age = now - arrival[node]
        if age > RECOVERY_WINDOW:
            cls = "exited"
            exited += amt
        elif status in HOLDING or receive_only or forwarded[node] <= 0:
            cls = "recoverable"
            recoverable += amt
        else:
            cls = "at_risk"
            at_risk += amt
        mins = round(age.total_seconds() / 60, 1)
        hop_amt[hop_of[node]].append(amt)
        targets.append({
            "account_id": node, "holder_name": m.get("holder_name", node), "hop": hop_of[node],
            "account_type": m.get("account_type"), "status": status, "is_receive_only": receive_only,
            "is_blacklisted": bool(m.get("is_blacklisted")), "held_inr": round(amt, 2), "classification": cls,
            "first_arrival_at": arrival[node], "minutes_elapsed": mins, "golden_hour": mins <= GOLDEN_HOUR_MIN,
        })

    rank = {"recoverable": 0, "at_risk": 1, "exited": 2}
    targets.sort(key=lambda t: (rank[t["classification"]], -t["held_inr"]))
    mins_since = round((now - first_ts).total_seconds() / 60, 1)
    golden = mins_since <= GOLDEN_HOUR_MIN
    trails = sum(1 for t in targets if t["classification"] != "exited" and t["account_id"] != account_id)
    rec_amount = round(recoverable, 2)
    return {
        "total_traced_inflow_inr": total_in,
        "recoverable_in_network_inr": round(recoverable, 2),
        "at_risk_layering_inr": round(at_risk, 2),
        "exited_unrecoverable_inr": round(exited, 2),
        "recoverable_amount_inr": rec_amount,
        "recovery_rate_pct": round(100 * rec_amount / total_in, 1) if total_in else 0.0,
        "recovery_priority": _priority(rec_amount + 0.5 * at_risk, golden, trails),
        "minutes_since_first_inflow": mins_since,
        "golden_hour_active": golden,
        "active_trails": trails,
        "hops": [{"hop": h, "accounts": len(v), "amount_inr": round(sum(v), 2)} for h, v in sorted(hop_amt.items())],
        "recovery_targets": targets[:25],
    }
