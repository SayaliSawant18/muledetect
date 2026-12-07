"""Startup seeding: 200 benign accounts, 25 mule-pool accounts, 1,500 benign backfill txns (only if empty)."""

import random
import re
import uuid
from datetime import datetime, timedelta, timezone

from db import ACCOUNTS, GRIEVANCES, TRANSACTIONS, db
from models import Account, Grievance
from simulator.generator import backfill_benign, load_cache
from simulator.indian_data import (
    BLACKLIST_HITS,
    BUSINESS_SUFFIXES,
    RECEIVE_ONLY,
    TRADERS,
    EMPLOYERS,
    FIRST_NAMES,
    SHOP_MERCHANTS,
    SURNAMES,
    UPI_HANDLES,
    UTILITY_MERCHANTS,
)


def _device() -> str:
    return "DEV-" + uuid.uuid4().hex[:8].upper()


SEED_TXNS = 1500


async def tag_legacy_seed() -> int:
    """Pre-Phase-5 databases lack seed=true: tag the first-inserted benign backfill rows so Reset Demo keeps them."""
    if await db[TRANSACTIONS].count_documents({"seed": True}, limit=1):
        return 0
    ids = [d["_id"] async for d in db[TRANSACTIONS].find({"source": "benign"}, {"_id": 1}).sort("_id", 1).limit(SEED_TXNS)]
    if not ids:
        return 0
    return (await db[TRANSACTIONS].update_many({"_id": {"$in": ids}}, {"$set": {"seed": True}})).modified_count


def _profile_accounts(now: datetime) -> list[dict]:
    out = []
    for i, name in enumerate(TRADERS):
        local = re.sub(r"[^a-z0-9.]", "", name.lower().replace(" ", "."))[:24]
        out.append(Account(account_id=f"ACC-{2001 + i}", holder_name=name, upi_id=f"{local}@okhdfcbank",
                           account_type="trader", created_at=now - timedelta(days=random.uniform(900, 4000)),
                           last_active_at=now - timedelta(hours=random.uniform(0.5, 6)), kyc_level="full",
                           device_id=_device(), is_dormant=False, is_new=False).model_dump())
    for i, (name, typ) in enumerate(RECEIVE_ONLY):
        local = re.sub(r"[^a-z0-9.]", "", name.lower().replace(" ", "."))[:24]
        out.append(Account(account_id=f"ACC-{3001 + i}", holder_name=name, upi_id=f"{local}@oksbi",
                           account_type=typ, created_at=now - timedelta(days=random.uniform(700, 3000)),  # type: ignore[arg-type]
                           last_active_at=now - timedelta(hours=random.uniform(1, 30)), kyc_level="full",
                           device_id=_device(), is_dormant=False, is_new=False,
                           is_receive_only_profile=True).model_dump())
    return out


async def ensure_profiles() -> None:
    """Idempotent: trader + receive-only accounts, 3 watchlist hits on mule-pool accounts, sample grievances."""
    now = datetime.now(timezone.utc)
    for a in _profile_accounts(now):
        await db[ACCOUNTS].update_one({"account_id": a["account_id"]}, {"$setOnInsert": a}, upsert=True)
    async for a in db[ACCOUNTS].find({"registered_mobile": None}, {"account_id": 1}):
        mobile = f"+91 9{random.randint(100000000, 999999999)}"
        await db[ACCOUNTS].update_one({"_id": a["_id"]}, {"$set": {"registered_mobile": mobile}})
    if not await db[ACCOUNTS].count_documents({"is_blacklisted": True}, limit=1):
        mules = await db[ACCOUNTS].find({"is_mule_truth": True}, {"account_id": 1}).sort("account_id", 1).to_list(3)
        for m, (src, why) in zip(mules, BLACKLIST_HITS):
            await db[ACCOUNTS].update_one({"account_id": m["account_id"]}, {"$set": {
                "is_blacklisted": True, "blacklist_source": src, "blacklist_reason": why}})
    await reset_sample_grievances()


async def reset_sample_grievances() -> None:
    now = datetime.now(timezone.utc)
    await db[GRIEVANCES].delete_many({})
    merchant = await db[ACCOUNTS].find_one({"account_type": "merchant"}, {"account_id": 1, "holder_name": 1},
                                           sort=[("account_id", 1)])
    samples = [
        ("ACC-2001", "Navkar Commodity Traders", "accounts@navkarcommodity.in", "TRADER_VOLUME",
         "We are a registered commodity wholesaler. The burst of ₹2-4 lakh transfers this morning were mandi "
         "settlements with five counter-traders, all GST-invoiced.", "GST-INV-24-11873 / UTR 432198765012",
         "UNDER_REVIEW", 1.2),
        (merchant["account_id"], merchant["holder_name"], "+91 98450 22117", "LEGITIMATE_MERCHANT_SETTLEMENT",
         "Our shop received many small UPI payments during the Diwali sale. These are customer purchases, "
         "not transfers from other accounts.", "POS batch settlement BATCH-7781", "SUBMITTED", 0.4),
        ("ACC-3001", "Helping Hands Charitable Trust", "trustee@helpinghands.org", "OTHER",
         "We are a registered 80G charity collecting donations for flood relief. We never send money out "
         "from this collection account.", "80G Reg AAATH1234F / Donation receipt series DR-2025", "SUBMITTED", 2.5),
    ]
    for acc, name, contact, cat, expl, ref, status, hrs_ago in samples:
        created = now - timedelta(hours=hrs_ago)
        await db[GRIEVANCES].insert_one(Grievance(
            account_id=acc, customer_name=name, contact_info=contact, category=cat, explanation=expl,  # type: ignore[arg-type]
            supporting_reference=ref, status=status, sla_deadline=created + timedelta(hours=4),  # type: ignore[arg-type]
            created_at=created, updated_at=created, seed=True).model_dump())


async def seed_if_empty() -> bool:
    if await db[ACCOUNTS].count_documents({}, limit=1):
        await tag_legacy_seed()
        await ensure_profiles()
        await load_cache()
        return False

    now = datetime.now(timezone.utc)
    ids = iter(random.sample([f"ACC-{1001 + i}" for i in range(225)], 225))  # mules not clustered by id
    used_upi: set[str] = set()
    accounts: list[dict] = []

    def upi(local: str, handle: str | None = None) -> str:
        base = re.sub(r"[^a-z0-9.]", "", local.lower().replace(" ", "."))
        cand = base
        while cand + (handle or "") in used_upi or not handle:
            handle = handle or random.choice(UPI_HANDLES)
            if cand + handle in used_upi:
                cand = f"{base}{random.randint(10, 99)}"
        used_upi.add(cand + handle)
        return cand + handle

    def add(name, local, typ, created, last_active, kyc="full", device=None, dormant=False, new=False, mule=False):
        accounts.append(
            Account(
                account_id=next(ids), holder_name=name, upi_id=upi(local), account_type=typ,
                created_at=created, last_active_at=last_active, kyc_level=kyc, device_id=device or _device(),
                is_dormant=dormant, is_new=new, is_mule_truth=mule,
            ).model_dump()
        )

    def aged() -> tuple[datetime, datetime]:
        return now - timedelta(days=random.uniform(365, 8 * 365)), now - timedelta(hours=random.uniform(0.5, 72))

    def kyc() -> str:
        return "full" if random.random() < 0.95 else "minimal"

    for _ in range(150):
        f, s = random.choice(FIRST_NAMES), random.choice(SURNAMES)
        add(f"{f} {s}", f"{f}.{s}", "savings", *aged(), kyc=kyc())
    for e in EMPLOYERS:
        add(e, e, "current", *aged())
    for _ in range(20):
        s = random.choice(SURNAMES)
        name = f"{s} {random.choice(BUSINESS_SUFFIXES)}"
        add(name, name, "current", *aged(), kyc=kyc())
    for m in random.sample(SHOP_MERCHANTS, 16) + random.sample(UTILITY_MERCHANTS, 4):
        add(m, m, "merchant", *aged())

    # 25 mule pool: 13 dormant, 12 newly opened; device groups of 4/3/3 share a phone
    shared = [_device() for _ in range(3)]
    devices = [shared[0]] * 4 + [shared[1]] * 3 + [shared[2]] * 3 + [None] * 15
    random.shuffle(devices)
    kinds = ["dormant"] * 13 + ["new"] * 12
    random.shuffle(kinds)
    for kind, dev in zip(kinds, devices):
        f, s = random.choice(FIRST_NAMES), random.choice(SURNAMES)
        if kind == "dormant":
            created = now - timedelta(days=random.uniform(550, 6 * 365))
            last = now - timedelta(days=random.uniform(90, 400))
        else:
            created = now - timedelta(days=random.uniform(2, 29))
            last = created + timedelta(hours=random.uniform(0.2, 6))
        add(f"{f} {s}", f"{f}.{s}", "savings", created, last, kyc="minimal", device=dev,
            dormant=kind == "dormant", new=kind == "new", mule=True)

    await db[ACCOUNTS].insert_many(accounts + _profile_accounts(now))
    await ensure_profiles()
    await load_cache()
    await backfill_benign(SEED_TXNS)  # mule pool gets no benign activity (generator only uses benign accounts)
    return True
