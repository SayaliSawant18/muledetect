"""Manual iteration_3 probe against the PUBLIC preview URL (not collected by pytest). Run: python tests/iter3_probe.py"""
import os
import sys
import time
import uuid

import requests

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from tests import conftest  # noqa: E402
from tests.conftest import _bapi, mongo, raw_token, staff_headers  # noqa: E402

conftest.STAFF["admin"] = "admin+clerk_test@example.com"
U = [l.split("=", 1)[1].strip() for l in open("/app/frontend/.env") if l.startswith("REACT_APP_BACKEND_URL")][0] + "/api"
L = "http://localhost:8001/api"
R = {}


def rip():
    return f"10.{uuid.uuid4().int % 250}.{uuid.uuid4().int % 250}.{uuid.uuid4().int % 250}"


def check(name, ok, info=""):
    R[name] = ok
    print(("PASS " if ok else "FAIL ") + name, info)


phase = sys.argv[1] if len(sys.argv) > 1 else "all"

if phase in ("all", "xff"):
    codes = [requests.post(U + "/grievances/lookup", headers={"X-Forwarded-For": rip()},
                           json={"reference": f"ACC-{9100 + i}", "otp_demo_code": "000000"}).status_code for i in range(12)]
    check("public forged XFF -> 10x403 then 429", codes == [403] * 10 + [429, 429], codes)

if phase in ("all", "ref"):
    # local (simulate distinct real clients behind the 2 trusted proxies)
    def lk(ref, otp):
        return requests.post(L + "/grievances/lookup", json={"reference": ref, "otp_demo_code": otp},
                             headers={"X-Forwarded-For": f"{rip()}, 172.70.0.1, 34.8.0.1"}).status_code
    succ = [lk("ACC-2006", "123456") for _ in range(12)]
    check("12 owner successes on one ref from distinct IPs all 200", succ == [200] * 12, succ)
    fails = [lk("ACC-2007", "000000") for _ in range(10)]
    after = lk("ACC-2007", "123456")
    other = lk("ACC-2008", "123456")
    check("10 failures lock ref -> 429 even with correct OTP; other ref ok",
          fails == [403] * 10 and after == 429 and other == 200, (fails, after, other))

if phase in ("all", "ticket"):
    g = mongo().grievances.find_one({}, {"_id": 0, "grievance_id": 1})
    gid = g["grievance_id"] if g else "GRV-NOPE0000"
    codes = [requests.get(U + f"/grievances/{gid}", headers={"X-Forwarded-For": rip()}).status_code for _ in range(62)]
    check("GET ticket 60/min per IP (forged XFF ignored)", set(codes[:60]) <= {200, 404} and codes[60:] == [429, 429],
          (gid, codes[55:]))

if phase in ("all", "reset"):
    a = requests.post(U + "/demo/reset").status_code
    a2 = requests.post(U + "/reset").status_code
    i = requests.post(U + "/demo/reset", headers=staff_headers("investigator")).status_code
    i2 = requests.post(U + "/reset", headers=staff_headers("investigator")).status_code
    c = requests.post(U + "/demo/reset", headers=staff_headers("checker"))
    ad = requests.post(U + "/reset", headers=staff_headers("admin"))
    check("reset gate anon401/inv403/checker200/admin200", (a, a2, i, i2, c.status_code, ad.status_code) ==
          (401, 401, 403, 403, 200, 200), (a, a2, i, i2, c.status_code, ad.status_code, c.text[:100]))

if phase in ("all", "pending"):
    db = mongo()
    email = "outsider4+clerk_test@example.com"
    PH, uid = raw_token(email)
    db.users.delete_one({"user_id": uid})
    db.staff_invites.delete_one({"email": email})
    me = requests.get(U + "/me", headers=PH).json()
    check("fresh outsider is PENDING", me["role"] == "PENDING_ACCESS", me)
    r1 = requests.post(U + "/me/access-request", headers=PH, json={"note": "TEST_first"}).json()
    time.sleep(1.5)
    r2 = requests.post(U + "/me/access-request", headers=PH, json={"note": "TEST_second"}).json()
    doc = db.users.find_one({"user_id": uid}, {"_id": 0})
    check("access-request throttled 1/h", r1["status"] == r2["status"] == "requested"
          and r1["access_requested_at"] == r2["access_requested_at"] and doc.get("access_note") == "TEST_first", (r1, r2, doc.get("access_note")))
    # forged mongo email (allowlisted) + unverified: Clerk re-check must replace email, no upgrade
    db.users.update_one({"user_id": uid}, {"$set": {"email": "maker+clerk_test@example.com", "email_verified": False}})
    me = requests.get(U + "/me", headers=PH).json()
    doc = db.users.find_one({"user_id": uid}, {"_id": 0})
    check("unverified doc w/ allowlisted email not upgraded; email refreshed from Clerk",
          me["role"] == "PENDING_ACCESS" and doc["email"] == email and doc["email_verified"] is True, (me["role"], doc["email"]))
    # invite does not promote unverified users
    db.users.update_one({"user_id": uid}, {"$set": {"email_verified": False}})
    inv = requests.post(U + "/staff/invites", headers=staff_headers("checker"), json={"email": email, "role": "investigator"})
    doc = db.users.find_one({"user_id": uid}, {"_id": 0})
    check("invite skips unverified pending doc", inv.status_code == 200 and doc["role"] == "PENDING_ACCESS", (inv.status_code, doc["role"]))
    db.staff_invites.delete_one({"email": email})
    db.users.update_one({"user_id": uid}, {"$set": {"email_verified": True}})
    # regression: verified outsider invited -> immediate access
    inv = requests.post(U + "/staff/invites", headers=staff_headers("checker"), json={"email": email, "role": "investigator"})
    doc = db.users.find_one({"user_id": uid}, {"_id": 0})
    me = requests.get(U + "/me", headers=PH).json()
    al = requests.get(U + "/alerts", headers=PH).status_code
    check("verified outsider invited -> investigator immediately", doc["role"] == "investigator" and me["role"] == "investigator"
          and al == 200, (doc["role"], me["role"], al))
    # cleanup
    db.staff_invites.delete_one({"email": email})
    db.users.delete_one({"user_id": uid})
    try:
        _bapi(f"/users/{uid}", method="DELETE")
    except Exception as e:  # noqa: BLE001
        print("clerk delete", e)

print("SUMMARY", sum(R.values()), "/", len(R))
