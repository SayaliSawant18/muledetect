"""Dev helper: create/find a Clerk test user, force its MuleDetect role, print a one-time sign-in ticket.
Usage: python scripts/clerk_test_ticket.py checker|investigator|admin"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from tests.conftest import _bapi, _clerk_user  # noqa: E402
from pymongo import MongoClient  # noqa: E402

role = sys.argv[1] if len(sys.argv) > 1 else "checker"
email = {"investigator": "maker+clerk_test@example.com", "checker": "checker+clerk_test@example.com",
         "admin": "admin+clerk_test@example.com"}[role]
uid = _clerk_user(email)
MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]["users"].update_one(
    {"user_id": uid}, {"$set": {"role": role, "email": email, "name": f"Test {role.title()}", "env": "preview"}},
    upsert=True)
print(_bapi("/sign_in_tokens", {"user_id": uid, "expires_in_seconds": 600})["token"])
