"""Mongo connection helper and MuleDetect collection names + indexes.

Re-exports the shared motor `client`/`db` handle from lib.db (reads MONGO_URL / DB_NAME
from backend/.env). Index specs are registered into lib.db.INDEXES, applied at startup.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

from lib.db import INDEXES, client, db, ensure_indexes  # noqa: F401

TRANSACTIONS = "transactions"
ACCOUNTS = "accounts"
ALERTS = "alerts"
ACTIONS = "actions"
SETTINGS = "settings"
APPROVALS = "approvals"
GRIEVANCES = "grievances"
USERS = "users"
STAFF_INVITES = "staff_invites"

INDEXES.update(
    {
        ACCOUNTS: [IndexModel([("account_id", ASCENDING)], name="account_id", unique=True)],
        TRANSACTIONS: [
            IndexModel([("txn_id", ASCENDING)], name="txn_id", unique=True),
            IndexModel([("from_account", ASCENDING), ("timestamp", DESCENDING)], name="from_ts"),
            IndexModel([("to_account", ASCENDING), ("timestamp", DESCENDING)], name="to_ts"),
            IndexModel([("ring_id", ASCENDING)], name="ring_id"),
            IndexModel([("timestamp", DESCENDING)], name="ts_desc"),
            IndexModel([("source", ASCENDING)], name="source"),
        ],
        ALERTS: [
            IndexModel([("account_id", ASCENDING)], name="account_id", unique=True),
            IndexModel([("status", ASCENDING), ("score", DESCENDING)], name="status_score"),
            IndexModel([("score", DESCENDING), ("updated_at", DESCENDING)], name="score_updated"),
            IndexModel([("alert_id", ASCENDING)], name="alert_id", unique=True),
        ],
        ACTIONS: [IndexModel([("alert_id", ASCENDING), ("at", DESCENDING)], name="alert_at")],
        APPROVALS: [
            IndexModel([("approval_id", ASCENDING)], name="approval_id", unique=True),
            IndexModel([("status", ASCENDING), ("requested_at", DESCENDING)], name="status_at"),
            IndexModel([("alert_id", ASCENDING)], name="alert_id"),
        ],
        GRIEVANCES: [
            IndexModel([("grievance_id", ASCENDING)], name="grievance_id", unique=True),
            IndexModel([("account_id", ASCENDING)], name="account_id"),
            IndexModel([("status", ASCENDING), ("created_at", DESCENDING)], name="status_at"),
        ],
        USERS: [IndexModel([("user_id", ASCENDING)], name="user_id", unique=True)],
        STAFF_INVITES: [IndexModel([("email", ASCENDING)], name="email", unique=True)],
    }
)
