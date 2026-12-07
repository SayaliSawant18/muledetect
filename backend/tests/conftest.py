"""Pre-scaffolded pytest fixtures for the FastAPI backend.

Tests hit the live uvicorn process managed by supervisor (not an in-process ASGI app), so
the app under test is the same one the frontend and Playwright see. Do NOT re-create this
file — add app-specific fixtures below the marker at the bottom.
"""

import os

import httpx
import pytest
import pytest_asyncio

BACKEND_URL = os.environ.get("BACKEND_URL", "http://localhost:8001")
API_URL = f"{BACKEND_URL}/api"


def api_url(path: str = "") -> str:
    """Absolute URL for an /api route: api_url("/status") -> http://localhost:8001/api/status."""
    return f"{API_URL}{path}"


@pytest.fixture(scope="session")
def backend_url() -> str:
    return BACKEND_URL


@pytest.fixture
def client():
    """Sync httpx client rooted at /api — the default for endpoint tests.

    Example:
        def test_status(client):
            assert client.get("/status").status_code == 200
    """
    with httpx.Client(base_url=API_URL, timeout=30.0) as c:
        yield c


@pytest_asyncio.fixture
async def aclient():
    """Async variant, for tests that also await motor/backend helpers directly."""
    async with httpx.AsyncClient(base_url=API_URL, timeout=30.0) as c:
        yield c


# --- app-specific fixtures below this line ---
import json as _json
import time as _time
import urllib.parse as _up
import urllib.request as _ur

from dotenv import load_dotenv as _load_dotenv
from pymongo import MongoClient as _MongoClient

_load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))
STAFF = {"investigator": "maker+clerk_test@example.com", "checker": "checker+clerk_test@example.com"}
_tokens: dict[str, tuple[float, str]] = {}


def _bapi(path: str, body=None, method: str = "POST"):
    req = _ur.Request("https://api.clerk.com/v1" + path, method=method,
                      data=_json.dumps(body).encode() if body is not None else None,
                      headers={"Authorization": "Bearer " + os.environ["CLERK_SECRET_KEY"],
                               "Content-Type": "application/json", "User-Agent": "emergent-test"})
    return _json.load(_ur.urlopen(req))


def _clerk_user(email: str) -> str:
    found = _bapi("/users?" + _up.urlencode({"email_address": email}), method="GET")
    if found:
        return found[0]["id"]
    return _bapi("/users", {"email_address": [email], "password": "Test-pass-12345!", "skip_password_checks": True})["id"]


def staff_headers(role: str) -> dict:
    """Bearer header for a Clerk test user whose app role is forced to `role` in Mongo."""
    exp, tok = _tokens.get(role, (0.0, ""))
    if _time.time() > exp:
        uid = _clerk_user(STAFF[role])
        _MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]["users"].update_one(
            {"user_id": uid}, {"$set": {"role": role, "email": STAFF[role], "name": f"Test {role}",
                                        "env": "preview"}}, upsert=True)
        sid = _bapi("/sessions", {"user_id": uid})["id"]
        tok = _bapi(f"/sessions/{sid}/tokens", {"expires_in_seconds": 900})["jwt"]
        _tokens[role] = (_time.time() + 800, tok)
    return {"Authorization": f"Bearer {tok}"}


def raw_token(email: str) -> dict:
    """Bearer for a Clerk user WITHOUT forcing an app role (exercises first sign-in onboarding)."""
    uid = _clerk_user(email)
    sid = _bapi("/sessions", {"user_id": uid})["id"]
    return {"Authorization": "Bearer " + _bapi(f"/sessions/{sid}/tokens", {"expires_in_seconds": 600})["jwt"]}, uid


def mongo():
    return _MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]


@pytest.fixture
def maker():
    return staff_headers("investigator")


@pytest.fixture
def checker():
    return staff_headers("checker")
