"""MuleDetect detection engine tests: live API (rings, metrics, reset) + in-process false-positive checks."""

from datetime import datetime, timedelta, timezone

import pytest

from engine.explain import explain
from engine.features import extract
from engine.graph import TxnGraph
from engine.recovery import trace
from engine.scorer import score
import random

import httpx

from tests.conftest import API_URL, mongo, raw_token, staff_headers

DEMO_OTP = {"otp_demo_code": "123456"}


def _ip():
    return f"10.{random.randint(0, 255)}.{random.randint(0, 255)}.{random.randint(1, 254)}"


def _xff():
    return f"{_ip()}, 172.70.0.1, 34.8.0.1"  # real client, CDN edge, load balancer (TRUSTED_PROXY_HOPS=2)


@pytest.fixture
def client():
    """Signed-in investigator by default (every desk endpoint is staff-only); unique IP per test for rate limits."""
    with httpx.Client(base_url=API_URL, timeout=30.0,
                      headers={**staff_headers("investigator"), "X-Forwarded-For": _xff()}) as c:
        yield c


@pytest.fixture
def anon():
    with httpx.Client(base_url=API_URL, timeout=30.0, headers={"X-Forwarded-For": _xff()}) as c:
        yield c


def _mode(client, mode):
    r = client.post("/system/mode", json={"mode": mode}, headers=staff_headers("checker"))
    assert r.status_code == 200 and r.json()["mode"] == mode


@pytest.fixture(autouse=True)
def _reset(client):
    assert client.post("/demo/reset").status_code == 403  # investigators cannot wipe the desk
    assert client.post("/demo/reset", headers=staff_headers("checker")).status_code == 200
    _mode(client, "SHADOW")
    yield


def _approve_freeze(client, alert_id, action_type="FREEZE_RING"):
    req = client.post(f"/alerts/{alert_id}/freeze-request", headers=staff_headers("investigator"),
                      json={"action_type": action_type, "justification_note": "Ring confirmed by graph evidence"})
    assert req.status_code == 200, req.text
    d = client.post(f"/approvals/{req.json()['approval_id']}/decide", headers=staff_headers("checker"),
                    json={"decision": "approve", "authorizer_name": "R. Iyer", "note": "Evidence verified"})
    assert d.status_code == 200, d.text
    return req.json(), d.json()


def _ring_alerts(client, result):
    involved = set(result["accounts_involved"])
    alerts = client.get("/alerts", params={"limit": 500}).json()
    return [a for a in alerts if a["account_id"] in involved]


def test_pass_through_ring_detected(client):
    r = client.post("/simulate/pass_through").json()
    hits = [a for a in _ring_alerts(client, r) if a["score"] >= 60 and "Rapid Pass-Through" in a["patterns"]]
    assert hits, "expected a HOLD+ Rapid Pass-Through alert"
    texts = [x["text"] for x in hits[0]["reasons"]]
    pts = [x["points"] for x in hits[0]["reasons"]]
    assert pts == sorted(pts, reverse=True)
    assert any("₹" in t and "forwarded" in t.lower() for t in texts)
    assert hits[0]["summary"]


def test_circular_ring_detected(client):
    r = client.post("/simulate/circular").json()
    hits = [a for a in _ring_alerts(client, r) if a["score"] >= 60 and "Circular Flow" in a["patterns"]]
    assert hits
    assert any("looped back" in x["text"] for x in hits[0]["reasons"])


def test_hub_spoke_ring_detected(client):
    r = client.post("/simulate/hub_spoke").json()
    hits = [a for a in _ring_alerts(client, r) if a["score"] >= 75 and "Hub-and-Spoke" in a["patterns"]]
    assert hits
    detail = client.get(f"/alerts/{hits[0]['alert_id']}").json()
    assert detail["subgraph"]["nodes"] and detail["actions"]
    assert all("is_mule_truth" not in n for n in detail["subgraph"]["nodes"])


def test_latency_under_50ms(client):
    for p in ("pass_through", "circular", "hub_spoke"):
        client.post(f"/simulate/{p}")
    m = client.get("/metrics").json()
    assert m["events_processed"] > 0
    assert m["avg_latency_ms"] < 50, m
    assert m["comparison"]["muledetect"]["rings_detected"] >= 2


def test_reset_clears_everything(client):
    client.headers.update(staff_headers("checker"))
    client.post("/simulate/hub_spoke")
    assert client.get("/alerts").json()
    body = client.post("/demo/reset").json()
    assert body["graph_edges"] > 0
    assert client.get("/alerts").json() == []
    m = client.get("/metrics").json()
    assert m["events_processed"] == 0 and m["rings_simulated"] == 0 and m["open_alerts"] == 0
    assert m["comparison"]["muledetect"]["rings_detected"] == 0
    assert m["comparison"]["static_rule"] == {"rings_detected": 0, "mule_accounts_flagged": 0, "false_positives": 0}
    assert client.get("/stats/basic").json()["simulated_rings"] == 0


# ---------- Phase 4/5: triage, blocking, freeze ring, restart consistency ----------
def _top_alert(client, result):
    return sorted(_ring_alerts(client, result), key=lambda a: -a["score"])[0]


def test_triage_actions_and_blocked_cashout(client):
    _mode(client, "ENFORCE")
    a = _top_alert(client, client.post("/simulate/pass_through").json())
    aid, acc = a["alert_id"], a["account_id"]
    assert client.post(f"/alerts/{aid}/action", json={"action": "bogus"}).status_code == 422
    assert client.post("/alerts/ALT-NOPE/action", json={"action": "hold"}).status_code == 404
    r = client.post(f"/alerts/{aid}/action", json={"action": "monitor"}).json()
    assert r["alert"]["status"] == "MONITORING" and r["alert"]["hold_until"] is None
    assert client.post(f"/accounts/{acc}/attempt-cashout").json()["blocked"] is False
    r = client.post(f"/alerts/{aid}/action", json={"action": "hold"}).json()
    assert r["alert"]["status"] == "HELD" and r["alert"]["hold_until"]
    before = client.get("/metrics").json()["money_protected"]
    c = client.post(f"/accounts/{acc}/attempt-cashout").json()
    assert c["blocked"] is True and c["money_protected"] == pytest.approx(before + c["amount"])
    feed = client.get("/transactions/recent", params={"limit": 50}).json()
    assert any(t["txn_id"] == c["txn_id"] and t["blocked"] for t in feed)
    assert client.post(f"/alerts/{aid}/action", json={"action": "escalate"}).json()["alert"]["status"] == "ESCALATED"
    r = client.post(f"/alerts/{aid}/action", json={"action": "clear"}).json()
    assert r["alert"]["status"] == "CLEARED" and r["alert"]["score"] == a["score"]


def test_freeze_ring_requires_checker_approval(client, anon, maker, checker):
    a = _top_alert(client, client.post("/simulate/hub_spoke").json())
    aid, acc = a["alert_id"], a["account_id"]
    assert client.post(f"/alerts/{aid}/action", json={"action": "freeze_ring"}).status_code == 422  # no instant freeze
    preview = client.get(f"/alerts/{aid}/freeze-preview").json()
    assert preview["targets"][0] == acc and len(preview["target_profiles"]) == len(preview["targets"])
    body = {"action_type": "FREEZE_RING", "justification_note": "Hub with shared device, 8 spokes"}
    assert anon.post(f"/alerts/{aid}/freeze-request", json=body).status_code == 401
    req = client.post(f"/alerts/{aid}/freeze-request", json=body, headers=maker).json()
    assert req["status"] == "PENDING" and req["target_accounts"] == preview["targets"]
    assert client.post(f"/alerts/{aid}/freeze-request", json=body, headers=maker).status_code == 409
    for t in req["target_accounts"]:  # nothing frozen while pending
        assert client.get(f"/accounts/{t}").json()["account"]["status"] != "frozen"
    pending = client.get("/approvals", params={"status": "PENDING"}, headers=maker).json()
    assert [p["approval_id"] for p in pending] == [req["approval_id"]]
    decision = {"decision": "approve", "authorizer_name": "R. Iyer", "note": "Verified"}
    assert client.post(f"/approvals/{req['approval_id']}/decide", json=decision, headers=maker).status_code == 403
    r = client.post(f"/approvals/{req['approval_id']}/decide", json=decision, headers=checker).json()
    assert r["approval"]["status"] == "APPROVED" and r["frozen_accounts"] == preview["targets"]
    assert client.post(f"/approvals/{req['approval_id']}/decide", json=decision, headers=checker).status_code == 409
    trail = [x["action"] for x in client.get(f"/alerts/{aid}").json()["actions"]]
    assert trail.count("FREEZE_REQUESTED") == 1 and trail.count("FREEZE_APPROVED_BY_AUTHORIZER") == 1
    assert client.get(f"/alerts/{aid}").json()["status"] == "FROZEN"
    for t in r["frozen_accounts"]:
        assert client.get(f"/accounts/{t}").json()["account"]["status"] == "frozen"
        assert client.post(f"/accounts/{t}/attempt-cashout").json()["blocked"] is True


def test_rejected_freeze_leaves_accounts_unfrozen(client, maker, checker):
    a = _top_alert(client, client.post("/simulate/pass_through").json())
    req = client.post(f"/alerts/{a['alert_id']}/freeze-request", headers=maker,
                      json={"action_type": "FREEZE_ACCOUNT", "justification_note": "Pass-through suspected"}).json()
    assert req["target_accounts"] == [a["account_id"]]
    r = client.post(f"/approvals/{req['approval_id']}/decide", headers=checker,
                    json={"decision": "reject", "authorizer_name": "R. Iyer", "note": "Insufficient evidence"}).json()
    assert r["approval"]["status"] == "REJECTED" and r["frozen_accounts"] == []
    assert client.get(f"/accounts/{a['account_id']}").json()["account"]["status"] == "active"
    trail = [x["action"] for x in client.get(f"/alerts/{a['alert_id']}").json()["actions"]]
    assert "FREEZE_REJECTED" in trail and "FREEZE_APPROVED_BY_AUTHORIZER" not in trail


def test_engine_never_auto_freezes(client):
    _mode(client, "ENFORCE")
    for p in ("pass_through", "circular", "hub_spoke"):
        r = client.post(f"/simulate/{p}").json()
        for acc in r["accounts_involved"]:
            assert client.get(f"/accounts/{acc}").json()["account"]["status"] != "frozen"


def test_shadow_mode_alerts_without_touching_accounts(client, anon):
    assert client.get("/system/mode").json()["mode"] == "SHADOW"
    r = client.post("/simulate/hub_spoke").json()
    alerts = _ring_alerts(client, r)
    assert alerts and all(x["shadow_recommended_action"] for x in alerts)
    assert any(x["shadow_recommended_action"] in ("WOULD_HOLD_15M", "WOULD_ESCALATE") for x in alerts)
    for acc in r["accounts_involved"]:
        assert client.get(f"/accounts/{acc}").json()["account"]["status"] == "active"
    top = max(alerts, key=lambda x: x["score"])
    c = client.post(f"/accounts/{top['account_id']}/attempt-cashout").json()
    assert c["blocked"] is False and c["shadow_would_block"] is True and c["mode"] == "SHADOW"
    m = client.get("/metrics").json()
    assert m["mode"] == "SHADOW" and m["shadow_alerts"] > 0 and m["money_protected"] == 0
    assert m["shadow_would_protect_inr"] == pytest.approx(c["amount"])
    detail = client.get(f"/alerts/{top['alert_id']}").json()
    assert detail["shadow_recommended_action"] == "WOULD_BLOCK_CASHOUT"
    assert detail["shadow_would_protect_inr"] == pytest.approx(c["amount"])
    assert anon.post("/system/mode", json={"mode": "ENFORCE"}).status_code == 401
    assert client.post("/system/mode", json={"mode": "ENFORCE"},
                       headers=staff_headers("investigator")).status_code == 403


def test_grievance_unfreeze_and_clear(client, anon, maker):
    _mode(client, "ENFORCE")
    a = _top_alert(client, client.post("/simulate/pass_through").json())
    acc = a["account_id"]
    client.post(f"/alerts/{a['alert_id']}/action", json={"action": "hold"})
    look = anon.post("/grievances/lookup", json={"reference": a["alert_id"], **DEMO_OTP}).json()
    assert look["account_id"] == acc and look["restriction_status"] == "OUTBOUND_HOLD"
    assert "score" not in look["plain_reason"].lower() and "i4c" not in look["plain_reason"].lower()
    g = anon.post("/grievances", json={
        "reference": acc, **DEMO_OTP, "customer_name": "Test Customer", "contact_info": "+91 9000000000",
        "category": "FAMILY_OR_PERSONAL_TRANSFER", "explanation": "These were transfers to my family members.",
        "supporting_reference": "UTR 1234567890"}).json()
    assert g["grievance_id"].startswith("GRV-") and g["status"] == "SUBMITTED"
    assert anon.get("/grievances").status_code == 401
    assert any(x["grievance_id"] == g["grievance_id"] for x in client.get("/grievances", headers=maker).json())
    r = client.post(f"/grievances/{g['grievance_id']}/resolve", headers=maker,
                    json={"action": "unfreeze_and_clear", "note": "Verified family transfers"}).json()
    assert r["status"] == "RESOLVED_UNFROZEN"
    assert anon.get(f"/grievances/{g['grievance_id']}").json()["status"] == "RESOLVED_UNFROZEN"
    assert client.get(f"/accounts/{acc}").json()["account"]["status"] == "active"
    alert = client.get(f"/alerts/{a['alert_id']}").json()
    assert alert["status"] == "CLEARED"
    assert "GRIEVANCE_CLEARED_FALSE_POSITIVE" in [x["action"] for x in alert["actions"]]
    assert client.post(f"/accounts/{acc}/attempt-cashout").json()["blocked"] is False


def test_seeded_profiles_and_grievances(client, maker):
    gs = client.get("/grievances", headers=maker).json()
    assert len(gs) >= 3 and {"trader", "merchant"} <= {g["account_type"] for g in gs}
    assert client.get("/accounts/ACC-2001").json()["account"]["account_type"] == "trader"


async def test_restart_rebuilds_metrics(client):
    from engine.pipeline import Engine

    _mode(client, "ENFORCE")
    for p in ("pass_through", "circular", "hub_spoke"):
        client.post(f"/simulate/{p}")
    a = _top_alert(client, client.post("/simulate/pass_through").json())
    client.post(f"/alerts/{a['alert_id']}/action", json={"action": "hold"})
    client.post(f"/accounts/{a['account_id']}/attempt-cashout")
    live = client.get("/metrics").json()
    fresh = Engine()
    await fresh.load()  # exactly what startup does after a backend restart
    assert fresh.events_processed == live["events_processed"] > 0
    assert len(fresh.ring_accounts) == live["rings_simulated"] == 4
    assert fresh.money_protected == pytest.approx(live["money_protected"]) and fresh.money_protected > 0
    assert fresh.comparison() == live["comparison"]
    assert live["comparison"]["muledetect"]["rings_detected"] >= 3


def test_simulation_rejected_when_mule_pool_frozen(client):
    for _ in range(15):
        res = client.post("/simulate/hub_spoke")
        if res.status_code == 409:
            assert "Reset the demo" in res.json()["detail"]
            return
        top = [x for x in _ring_alerts(client, res.json()) if x["status"] != "FROZEN"]
        if top:
            _approve_freeze(client, max(top, key=lambda x: x["score"])["alert_id"])
    pytest.fail("expected 409 once the mule pool is frozen")


# ---------- in-process false-positive safety ----------
NOW = datetime.now(timezone.utc)


def _acct(aid, typ="savings", device=None, **kw):
    return {
        "account_id": aid, "holder_name": aid, "account_type": typ, "device_id": device or f"DEV-{aid}",
        "is_dormant": False, "is_new": False, "kyc_level": "full",
        "created_at": NOW - timedelta(days=900), "last_active_at": NOW - timedelta(hours=2), **kw,
    }


def _txn(i, src, dst, amount, minutes_ago, new=False):
    return {"txn_id": f"T{i}", "from_account": src, "to_account": dst, "amount": amount,
            "timestamp": NOW - timedelta(minutes=minutes_ago), "source": "benign", "is_new_beneficiary": new}


def test_busy_merchant_stays_normal():
    g = TxnGraph()
    g.set_accounts([_acct("M1", "merchant")] + [_acct(f"C{i}") for i in range(20)])
    for i in range(20):
        g.add_txn(_txn(i, f"C{i}", "M1", 150 + i * 90, 14 - i * 0.6))
    f = extract(g, "M1")
    s = score(f)
    assert s["score"] < 40 and s["tier"] == "NORMAL", s
    assert f["is_receive_only"] and f["account_role"] == "merchant" and f["is_merchant_or_trader"]
    assert s["signals"] == [] and {n["key"] for n in s["notes"]} >= {"receive_only_protection"}


def test_salary_credit_stays_normal():
    g = TxnGraph()
    g.set_accounts([_acct("E1", "current"), _acct("S1")])
    g.add_txn(_txn(1, "E1", "S1", 65_000, 5))
    s = score(extract(g, "S1"))
    assert s["score"] == 0 and s["tier"] == "NORMAL"


def test_bill_split_stays_normal():
    g = TxnGraph()
    g.set_accounts([_acct("P1")] + [_acct(f"F{i}") for i in range(4)])
    for i in range(4):
        g.add_txn(_txn(i, "P1", f"F{i}", 600, 3 - i * 0.5, new=True))
    s = score(extract(g, "P1"))
    assert s["score"] < 40 and s["tier"] == "NORMAL", s


# ---------- account profiling, blacklist, fund tracing (in-process) ----------
def _settlement_graph(typ, **kw):
    """Account X receives 6 settlements then pays out most of it to 4 counterparties within minutes."""
    g = TxnGraph()
    g.set_accounts([_acct("X", typ, **kw)] + [_acct(f"P{i}", "trader") for i in range(10)])
    for i in range(6):
        g.add_txn(_txn(i, f"P{i}", "X", 50_000, 14 - i))
    for i in range(4):
        g.add_txn(_txn(10 + i, "X", f"P{6 + i}", 70_000, 6 - i, new=True))
    return g


def test_trader_and_merchant_dampening_reduces_false_positives():
    raw = score(extract(_settlement_graph("savings"), "X"))
    for typ in ("trader", "merchant"):
        f = extract(_settlement_graph(typ), "X")
        s = score(f)
        assert f["is_merchant_or_trader"] and not f["is_receive_only"]
        assert s["score"] < raw["score"] and s["tier"] == "NORMAL", (raw, s)
        assert "fan_in_burst" not in {x["key"] for x in s["signals"]}
        assert any(n["key"] == "merchant_trader_dampening" for n in s["notes"])
        assert any(r["signal"] == "merchant_trader_dampening" for r in explain(f, s)["reasons"])
    assert raw["tier"] != "NORMAL"
    # strong mule indicator (shared device cluster) cancels the dampening
    g = _settlement_graph("trader", device="DEV-SHARED")
    g.set_accounts(list(g.accounts.values()) + [_acct("Z1", device="DEV-SHARED"), _acct("Z2", device="DEV-SHARED")])
    for i, t in enumerate(list(_settlement_graph("trader").G.edges(data=True))):
        g.add_txn({**t[2], "from_account": t[0], "to_account": t[1], "txn_id": f"R{i}"})
    assert score(extract(g, "X"))["score"] > score(extract(_settlement_graph("trader"), "X"))["score"]


def test_receive_only_never_pass_through():
    g = TxnGraph()
    g.set_accounts([_acct("R1", is_new=True, kyc_level="minimal")] + [_acct(f"S{i}") for i in range(8)])
    for i in range(8):
        g.add_txn(_txn(i, f"S{i}", "R1", 9_000, 12 - i))
    f = extract(g, "R1")
    s = score(f)
    assert f["is_receive_only"] and f["total_outbound_count"] == 0 and f["total_inbound_count"] == 8
    assert f["pass_through_ratio"] == 0
    keys = {x["key"] for x in s["signals"]}
    assert not keys & {"rapid_pass_through", "fast_dwell", "micro_splitting", "fan_in_burst"}
    assert s["tier"] in ("NORMAL", "MONITOR") and "Rapid Pass-Through" not in s["patterns"]


def test_receive_only_tainted_sink_labelled():
    g = TxnGraph()
    g.set_accounts([_acct("SINK"), _acct("MULE", tier="HOLD")])
    g.add_txn({**_txn(1, "MULE", "SINK", 40_000, 3), "source": "sim_pass_through"})
    f = extract(g, "SINK")
    s = score(f)
    assert f["is_receive_only"] and "Recovery Sink" in s["patterns"] and s["tier"] in ("NORMAL", "MONITOR")
    assert "Potential Recovery Sink" in explain(f, s)["summary"] or s["tier"] == "NORMAL"


def test_blacklist_triggers_watchlist_signal():
    g = TxnGraph()
    g.set_accounts([_acct("B1", is_blacklisted=True, blacklist_source="I4C Suspect Registry",
                          blacklist_reason="NCRP complaint match"), _acct("C1")])
    g.add_txn(_txn(1, "C1", "B1", 2_000, 2))
    f = extract(g, "B1")
    s = score(f)
    assert f["is_blacklisted"] and f["blacklist_source"] == "I4C Suspect Registry"
    hit = [x for x in s["signals"] if x["key"] == "watchlist_blacklist_hit"]
    assert hit and hit[0]["points"] == 35 and s["tier"] != "NORMAL" and "Watchlist Hit" in s["patterns"]
    text = next(r["text"] for r in explain(f, s)["reasons"] if r["signal"] == "watchlist_blacklist_hit")
    assert "I4C Suspect Registry" in text and "NCRP complaint match" in text


def test_fund_trace_partitions_recoverable_vs_exited():
    g = TxnGraph()
    g.set_accounts([_acct(a) for a in ("V", "M", "A", "B", "C")])
    sim = {"source": "sim_pass_through"}
    g.add_txn({**_txn(1, "V", "M", 50_000, 10), **sim})
    g.add_txn({**_txn(2, "M", "A", 20_000, 8), **sim})   # A keeps it (receive-only) -> recoverable
    g.add_txn({**_txn(3, "M", "B", 20_000, 7), **sim})   # B forwards everything to cash-out
    g.add_txn({**_txn(4, "B", "C", 20_000, 5), "source": "sim_cashout"})  # -> exited
    t = trace(g, "M")
    assert t["total_traced_inflow_inr"] == 50_000
    assert t["recoverable_amount_inr"] == pytest.approx(20_000)
    assert t["at_risk_layering_inr"] == pytest.approx(10_000)  # still in M, which is actively forwarding
    assert t["exited_unrecoverable_inr"] == pytest.approx(20_000)
    assert t["recovery_rate_pct"] == pytest.approx(40.0)
    assert t["recovery_targets"][0]["account_id"] == "A" and t["recovery_targets"][0]["hop"] == 1
    assert t["recovery_priority"] == "CRITICAL_GOLDEN_HOUR"
    g.accounts["M"]["status"] = "held"  # once M is held, its balance is recoverable
    assert trace(g, "M")["recoverable_amount_inr"] == pytest.approx(30_000)


# ---------- supplemental regression (auth gates, maker-checker edge cases) ----------
def _top(client, pattern="hub_spoke"):
    res = client.post(f"/simulate/{pattern}").json()
    inv = set(res["accounts_involved"])
    alerts = [a for a in client.get("/alerts", params={"limit": 500}).json() if a["account_id"] in inv
              and a["status"] not in ("FROZEN", "CLEARED")]
    assert alerts, "simulation produced no alerts"
    return max(alerts, key=lambda a: a["score"])


# --- system mode ---
def test_mode_get_shape(client):
    m = client.get("/system/mode").json()
    assert m["mode"] in ("SHADOW", "ENFORCE") and isinstance(m["description"], str)


def test_mode_invalid_value_rejected(client):
    r = client.post("/system/mode", json={"mode": "YOLO"}, headers=staff_headers("checker"))
    assert r.status_code == 422


# --- alerts list + fund trace ---
def test_alerts_have_recovery_fields_and_fund_trace(client):
    a = _top(client, "pass_through")
    for k in ("recoverable_amount_inr", "recovery_rate_pct", "recovery_priority", "account_type", "is_blacklisted",
              "is_receive_only", "shadow_recommended_action"):
        assert k in a, k
    ft = client.get(f"/alerts/{a['alert_id']}/fund-trace").json()
    assert ft["alert_id"] == a["alert_id"]
    total = ft["total_traced_inflow_inr"]
    parts = ft["recoverable_amount_inr"] + ft["at_risk_layering_inr"] + ft["exited_unrecoverable_inr"]
    assert total > 0 and parts == pytest.approx(total, rel=0.02)
    assert ft["recoverable_amount_inr"] == pytest.approx(a["recoverable_amount_inr"])
    assert isinstance(ft["recovery_targets"], list)


def test_fund_trace_404(client):
    assert client.get("/alerts/ALT-NOPE/fund-trace").status_code == 404


# --- auth gates ---
def test_auth_gates(anon):
    assert anon.get("/approvals").status_code == 401
    assert anon.get("/grievances").status_code == 401
    assert anon.get("/me").status_code == 401
    assert anon.post("/approvals/APR-X/decide", json={"decision": "approve", "authorizer_name": "Xy"}).status_code == 401


def test_me_and_users_roles(client):
    me = client.get("/me", headers=staff_headers("investigator")).json()
    assert me["role"] == "investigator" and me["can_approve"] is False and me["can_manage_users"] is False
    me = client.get("/me", headers=staff_headers("checker")).json()
    assert me["role"] == "checker" and me["can_approve"] is True
    assert client.get("/users", headers=staff_headers("checker")).status_code == 403
    assert client.get("/users", headers=staff_headers("investigator")).status_code == 403


# --- maker-checker edge cases ---
def test_checker_cannot_decide_own_request(client):
    a = _top(client, "circular")
    ck = staff_headers("checker")
    req = client.post(f"/alerts/{a['alert_id']}/freeze-request", headers=ck,
                      json={"action_type": "FREEZE_ACCOUNT", "justification_note": "TEST_ self-approval attempt"})
    assert req.status_code == 200, req.text
    r = client.post(f"/approvals/{req.json()['approval_id']}/decide", headers=ck,
                    json={"decision": "approve", "authorizer_name": "Self Check"})
    assert r.status_code == 403
    # clean up: reject by... nobody else is a checker in tests -> leave pending but verify not frozen
    assert client.get(f"/accounts/{a['account_id']}").json()["account"]["status"] != "frozen"


def test_freeze_request_justification_required(client):
    a = _top(client, "pass_through")
    r = client.post(f"/alerts/{a['alert_id']}/freeze-request", headers=staff_headers("investigator"),
                    json={"action_type": "FREEZE_ACCOUNT", "justification_note": "short"})
    assert r.status_code == 422


def test_unauthenticated_clear_cannot_unfreeze_approved_freeze(client, anon):
    """SECURITY: an approved (maker-checker) freeze must not be undone by the open, unauthenticated triage endpoint."""
    a = _top(client, "pass_through")
    aid, acc = a["alert_id"], a["account_id"]
    req = client.post(f"/alerts/{aid}/freeze-request", headers=staff_headers("investigator"),
                      json={"action_type": "FREEZE_ACCOUNT", "justification_note": "TEST_ freeze then clear"}).json()
    d = client.post(f"/approvals/{req['approval_id']}/decide", headers=staff_headers("checker"),
                    json={"decision": "approve", "authorizer_name": "R. Iyer"}).json()
    assert d["frozen_accounts"] == [acc]
    assert anon.post(f"/alerts/{aid}/action", json={"action": "clear"}).status_code == 401
    r = client.post(f"/alerts/{aid}/action", json={"action": "clear"})  # signed-in investigator
    status = client.get(f"/accounts/{acc}").json()["account"]["status"]
    assert r.status_code in (401, 403, 409) or status == "frozen", \
        f"anonymous 'clear' returned {r.status_code} and account is now '{status}' (freeze bypassed)"


# --- grievances ---
def test_grievance_lookup_and_validation(anon):
    look = anon.post("/grievances/lookup", json={"reference": "ACC-2001", **DEMO_OTP})
    assert look.status_code == 200
    j = look.json()
    assert j["account_id"] == "ACC-2001" and "*" in j["holder_name_masked"]
    assert anon.post("/grievances/lookup", json={"reference": "ab", **DEMO_OTP}).status_code == 422
    assert anon.get("/grievances/GRV-NOPE").status_code == 404
    bad = anon.post("/grievances", json={"reference": "ACC-2001", **DEMO_OTP, "customer_name": "T",
                                         "contact_info": "x", "category": "OTHER", "explanation": "short"})
    assert bad.status_code == 422


def test_investigator_cannot_unfreeze_via_grievance(client):
    a = _top(client, "pass_through")
    _approve_freeze(client, a["alert_id"], "FREEZE_ACCOUNT")
    g = client.post("/grievances", json={"reference": a["account_id"], **DEMO_OTP, "customer_name": "Test Customer",
                                         "contact_info": "+91 9000000001", "category": "OTHER",
                                         "explanation": "Genuine transfers, please review."}).json()
    body = {"action": "unfreeze_and_clear", "note": "x"}
    assert client.post(f"/grievances/{g['grievance_id']}/resolve", json=body,
                       headers=staff_headers("investigator")).status_code == 403
    assert client.get(f"/accounts/{a['account_id']}").json()["account"]["status"] == "frozen"
    r = client.post(f"/grievances/{g['grievance_id']}/resolve", json=body, headers=staff_headers("checker"))
    assert r.status_code == 200 and client.get(f"/accounts/{a['account_id']}").json()["account"]["status"] == "active"



# ---------- hardening: staff-only API, onboarding, anti-enumeration ----------
PROTECTED = [
    ("GET", "/alerts"), ("GET", "/alerts/ALT-X"), ("GET", "/alerts/ALT-X/fund-trace"), ("GET", "/alerts/ALT-X/evidence"),
    ("GET", "/alerts/ALT-X/freeze-preview"), ("POST", "/alerts/ALT-X/action"), ("GET", "/accounts/ACC-1001/features"),
    ("GET", "/accounts/ACC-1001/graph"), ("POST", "/accounts/ACC-1001/attempt-cashout"), ("GET", "/accounts/ACC-1001"),
    ("GET", "/transactions/recent"), ("GET", "/metrics"), ("GET", "/system/mode"), ("POST", "/stream/start"),
    ("POST", "/stream/stop"), ("GET", "/stream/status"), ("GET", "/dashboard/heartbeat"), ("GET", "/stats/basic"),
    ("POST", "/simulate/pass_through"), ("POST", "/demo/reset"), ("POST", "/reset"),
]


def test_staff_endpoints_reject_anonymous(anon):
    for method, path in PROTECTED:
        assert anon.request(method, path, json={}).status_code == 401, (method, path)
    for path in ("/health", "/clerk/config"):
        assert anon.get(path).status_code == 200, path


def test_unlisted_signup_is_pending_until_invited(client, anon, checker):
    email = "outsider+clerk_test@example.com"
    db = mongo()
    db["staff_invites"].delete_many({"email": email})
    headers, uid = raw_token(email)
    db["users"].delete_many({"user_id": uid})
    me = anon.get("/me", headers=headers).json()
    assert me["role"] == "PENDING_ACCESS" and me["is_pending"] is True
    for method, path in [("GET", "/alerts"), ("GET", "/transactions/recent"), ("POST", "/stream/start"),
                         ("GET", "/approvals"), ("GET", "/grievances"), ("GET", "/metrics")]:
        assert anon.request(method, path, headers=headers).status_code == 403, path
    assert anon.post("/me/access-request", json={"note": "New analyst"}, headers=headers).json()["status"] == "requested"
    assert anon.post("/staff/invites", json={"email": email, "role": "investigator"}, headers=headers).status_code == 403
    # a checker can only invite investigators
    assert client.post("/staff/invites", json={"email": email, "role": "checker"}, headers=checker).status_code == 403
    assert client.post("/staff/invites", json={"email": email, "role": "investigator"}, headers=checker).status_code == 200
    assert anon.get("/me", headers=headers).json()["role"] == "investigator"
    assert anon.get("/alerts", headers=headers).status_code == 200
    db["staff_invites"].delete_many({"email": email})
    db["users"].delete_many({"user_id": uid})


def test_lookup_requires_second_factor_without_enumeration(anon):
    acct = mongo()["accounts"].find_one({"account_id": "ACC-2001"}, {"registered_mobile": 1})
    last4 = "".join(c for c in acct["registered_mobile"] if c.isdigit())[-4:]
    wrong = f"{(int(last4) + 1) % 10000:04d}"
    no_factor = anon.post("/grievances/lookup", json={"reference": "ACC-2001"})
    bad = anon.post("/grievances/lookup", json={"reference": "ACC-2001", "registered_contact_last4": wrong})
    bad_otp = anon.post("/grievances/lookup", json={"reference": "ACC-2001", "otp_demo_code": "000000"})
    unknown = anon.post("/grievances/lookup", json={"reference": "ACC-9999", "registered_contact_last4": wrong})
    assert no_factor.status_code == bad.status_code == bad_otp.status_code == unknown.status_code == 403
    assert bad.json() == unknown.json()  # unknown and existing-but-wrong are indistinguishable
    ok = anon.post("/grievances/lookup", json={"reference": "ACC-2001", "registered_contact_last4": last4})
    assert ok.status_code == 200 and ok.json()["account_id"] == "ACC-2001"
    sub = anon.post("/grievances", json={"reference": "ACC-2001", "registered_contact_last4": wrong,
                                         "customer_name": "Eve", "contact_info": "eve@example.com",
                                         "category": "OTHER", "explanation": "Trying to open a ticket."})
    assert sub.status_code == 403


def test_lookup_rate_limited_per_ip(anon):
    codes = [anon.post("/grievances/lookup", json={"reference": f"ACC-{1100 + i}", "registered_contact_last4": "0000"}
                       ).status_code for i in range(12)]
    assert codes[:10] == [403] * 10 and codes[10:] == [429, 429]


def test_forged_forwarded_for_cannot_dodge_limit():
    """Behind 2 trusted proxies the real client is the 3rd hop from the right; forged left-most hops are ignored."""
    real = _ip()
    codes = []
    for i in range(12):
        xff = f"{_ip()}, {real}, 172.70.0.1, 34.8.0.1"  # forged, real client, CDN edge, load balancer
        with httpx.Client(base_url=API_URL, headers={"X-Forwarded-For": xff}) as c:
            codes.append(c.post("/grievances/lookup", json={"reference": f"ACC-{1150 + i}",
                                                            "registered_contact_last4": "0000"}).status_code)
    assert codes[10:] == [429, 429], codes


def test_failed_guesses_lock_reference_not_successful_owner_checks(anon):
    for _ in range(10):  # owner's successful checks do not consume the per-reference failure budget
        assert anon.post("/grievances/lookup", json={"reference": "ACC-2002", **DEMO_OTP},
                         headers={"X-Forwarded-For": f"{_ip()}, 172.70.0.1, 34.8.0.1"}).status_code == 200
