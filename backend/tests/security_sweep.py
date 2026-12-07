"""Manual security sweep against the PUBLIC preview URL (not collected by pytest). Run: python tests/security_sweep.py"""
import json
import os
import sys
import uuid

import requests

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from tests.conftest import _bapi, mongo, raw_token, staff_headers  # noqa: E402

U = [l.split("=", 1)[1].strip() for l in open("/app/frontend/.env") if l.startswith("REACT_APP_BACKEND_URL")][0] + "/api"
spec = requests.get("http://localhost:8001/openapi.json").json()
PUBLIC = {("GET", "/api/"), ("GET", "/api/health"), ("GET", "/api/clerk/config"), ("POST", "/api/grievances/lookup"),
          ("POST", "/api/grievances"), ("GET", "/api/grievances/{grievance_id}")}
res = {"anon_fail": [], "pending_fail": [], "staff_fail": []}
H = staff_headers("investigator")
alerts = requests.get(U + "/alerts", headers=H).json()
aid = alerts[0]["alert_id"] if alerts else "X"
acc = alerts[0]["account_id"] if alerts else "X"
print("alerts", len(alerts), aid, acc)

def url(p):
    return U + p[4:].replace("{alert_id}", aid).replace("{account_id}", acc).replace("{pattern}", "rapid_pass_through") \
        .replace("{approval_id}", "APR-X").replace("{grievance_id}", "GRV-X").replace("{user_id}", "u_x").replace("{path}", "x")

routes = [(m.upper(), p) for p, v in spec["paths"].items() for m in v if "__clerk" not in p]
for m, p in routes:
    r = requests.request(m, url(p), json={}, headers={"X-Forwarded-For": f"10.9.{uuid.uuid4().int % 250}.1"})
    pub = (m, p) in PUBLIC
    if (not pub and r.status_code != 401) or (pub and r.status_code == 401):
        res["anon_fail"].append((m, p, r.status_code))
print("ANON", res["anon_fail"])

# staff GETs should be 200
for m, p in routes:
    if m == "GET" and (m, p) not in PUBLIC and p not in ("/api/users", "/api/staff/invites"):
        r = requests.get(url(p), headers=H)
        if r.status_code != 200:
            res["staff_fail"].append((p, r.status_code, r.text[:120]))
print("STAFF GET", res["staff_fail"])

# pending outsider
email = "outsider2+clerk_test@example.com"
db = mongo()
existing = _bapi("/users?email_address=" + requests.utils.quote(email), method="GET")
if existing:
    db.users.delete_one({"user_id": existing[0]["id"]})
db.staff_invites.delete_one({"email": email})
PH, uid = raw_token(email)
db.users.delete_one({"user_id": uid})
me = requests.get(U + "/me", headers=PH).json()
print("PENDING /me", me)
for m, p in routes:
    if (m, p) in PUBLIC or p.startswith("/api/me"):
        continue
    r = requests.request(m, url(p), json={}, headers=PH)
    if r.status_code != 403:
        res["pending_fail"].append((m, p, r.status_code))
print("PENDING non-403", res["pending_fail"])
print("access-request", requests.post(U + "/me/access-request", json={"note": "TEST_"}, headers=PH).json())
C = staff_headers("checker")
print("checker invite checker", requests.post(U + "/staff/invites", json={"email": email, "role": "checker"}, headers=C).status_code)
print("maker invite", requests.post(U + "/staff/invites", json={"email": email, "role": "investigator"}, headers=H).status_code)
print("checker invite inv", requests.post(U + "/staff/invites", json={"email": email, "role": "investigator"}, headers=C).status_code)
print("after invite /me", requests.get(U + "/me", headers=PH).json()["role"], requests.get(U + "/alerts", headers=PH).status_code)
db.staff_invites.delete_one({"email": email})
db.users.delete_one({"user_id": uid})
print("after cleanup /me", requests.get(U + "/me", headers=PH).json()["role"])
db.users.delete_one({"user_id": uid})
json.dump(res, open("/tmp/sweep.json", "w"), default=str)
