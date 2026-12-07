"""Additive 0-100 risk score, tiers and pattern labels, with account-profile safeguards."""

from typing import Any

TIER_RANK = {"NORMAL": 0, "MONITOR": 1, "HOLD": 2, "ESCALATE": 3}
BEHAVIORAL = {
    "rapid_pass_through", "fast_dwell", "new_beneficiary_burst", "fan_in_burst", "circular_flow", "micro_splitting",
}
LAYERING = {"rapid_pass_through", "fast_dwell", "new_beneficiary_burst", "micro_splitting"}
# merchant / trader dampening: settlement-like signals scaled down unless strong mule indicators exist
DAMPEN = {"fan_in_burst": 0, "rapid_pass_through": 10, "fast_dwell": 5, "new_beneficiary_burst": 8, "micro_splitting": 2}
RECEIVE_ONLY_MAX = 59  # receive-only accounts (not blacklisted) never reach HOLD


def tier_for(score: int) -> str:
    if score >= 80:
        return "ESCALATE"
    if score >= 60:
        return "HOLD"
    if score >= 40:
        return "MONITOR"
    return "NORMAL"


def _raw_signals(f: dict[str, Any]) -> list[dict[str, Any]]:
    signals: list[dict[str, Any]] = []

    def add(key: str, label: str, pts: int) -> None:
        signals.append({"key": key, "label": label, "points": pts})

    if f.get("is_blacklisted"):
        add("watchlist_blacklist_hit", "Watchlist / blacklist hit", 35)
    if f["pass_through_ratio"] >= 0.80 and f["inflow_15m"] >= 10_000:
        add("rapid_pass_through", "Rapid pass-through", 25)
    if f["dwell_minutes"] is not None and f["dwell_minutes"] < 10 and f["outflow_15m"] >= 5_000:
        add("fast_dwell", "Fast dwell time", 10)
    if f["new_beneficiary_count_15m"] >= 4:
        add("new_beneficiary_burst", "New-beneficiary burst", 15)
    if f["fan_in_15m"] >= 5:
        add("fan_in_burst", "Fan-in burst", 10)
    if f["in_cycle"]:
        add("circular_flow", "Circular flow", 20)
    if f["shared_device_count"] >= 2:
        add("shared_device", "Shared device cluster", 10)
    if f["micro_split_count_15m"] >= 3:
        add("micro_splitting", "Micro-splitting", 5)
    if f.get("is_receive_only") and f.get("tainted_inflow_15m", 0) >= 5_000:
        add("tainted_sink", "Receives funds from flagged upstream accounts", 15)
    if (f["is_dormant"] or f["is_new"]) and any(s["key"] in BEHAVIORAL for s in signals):
        add("dormant_or_new", "Dormant / newly opened account", 10)
    return signals


def score(f: dict[str, Any]) -> dict[str, Any]:
    signals = _raw_signals(f)
    raw_total = min(100, sum(s["points"] for s in signals))
    notes: list[dict[str, str]] = []
    blacklisted = bool(f.get("is_blacklisted"))
    receive_only = bool(f.get("is_receive_only"))

    # Receive-only safeguard: cannot be a pass-through layering mule
    if receive_only:
        dropped = [s for s in signals if s["key"] in LAYERING or s["key"] == "fan_in_burst"]
        signals = [s for s in signals if s not in dropped]
        if not any(s["key"] in BEHAVIORAL or s["key"] in ("tainted_sink", "watchlist_blacklist_hit") for s in signals):
            signals = [s for s in signals if s["key"] != "dormant_or_new"]
        notes.append({"key": "receive_only_protection",
                      "text": "Receive-Only Account (0 outbound transfers): cannot act as a pass-through layering mule, "
                              "so layering and fan-in signals are suppressed."})

    # Merchant / trader dampening (verified business accounts only)
    strong = f["in_cycle"] or f["shared_device_count"] >= 2 or blacklisted
    verified_biz = (f.get("is_merchant_or_trader") and f.get("kyc_level") == "full"
                    and not f["is_dormant"] and not f["is_new"] and not blacklisted)
    if verified_biz and not strong:
        changed = False
        for s in signals:
            if s["key"] in DAMPEN and s["points"] != DAMPEN[s["key"]]:
                s["points"] = DAMPEN[s["key"]]
                changed = True
        signals = [s for s in signals if s["points"] > 0]
        if changed or f["fan_in_15m"] >= 5:
            notes.append({"key": "merchant_trader_dampening",
                          "text": f"Verified {f.get('account_role', 'business')} account (full KYC, established): "
                                  "settlement-style fan-in and volume dampened; no circular flow, shared device "
                                  "or watchlist hit present."})

    total = min(100, sum(s["points"] for s in signals))
    if receive_only and not blacklisted:
        total = min(total, RECEIVE_ONLY_MAX)
    tier = tier_for(total)
    if blacklisted and tier == "NORMAL":
        tier = "MONITOR"  # a watchlist hit always surfaces for review

    keys = {s["key"] for s in signals}
    fi, fo, sd = f["fan_in_15m"], f["fan_out_15m"], f["shared_device_count"]
    patterns = []
    if "rapid_pass_through" in keys and not verified_biz:
        patterns.append("Rapid Pass-Through")
    if "circular_flow" in keys:
        patterns.append("Circular Flow")
    if not receive_only and not (verified_biz and not strong) and (
            (fi >= 5 and fo >= 3) or (fi >= 5 and sd >= 2) or (fo >= 4 and sd >= 2)):
        patterns.append("Hub-and-Spoke")
    if receive_only and "tainted_sink" in keys:
        patterns.append("Recovery Sink")
    if blacklisted:
        patterns.append("Watchlist Hit")
    if TIER_RANK[tier] >= 1 and not patterns:
        patterns.append("Anomalous Velocity")

    signals.sort(key=lambda s: -s["points"])
    return {"score": total, "tier": tier, "patterns": patterns, "signals": signals, "notes": notes,
            "raw_score": raw_total, "safeguard_applied": bool(notes) and tier_for(raw_total) != tier}
