"""Pydantic v2 models for MuleDetect. Mirrored by frontend/src/lib/types.ts — keep in sync."""

import uuid
from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

AccountType = Literal["savings", "current", "merchant", "trader"]
KycLevel = Literal["full", "minimal"]
AccountStatus = Literal["active", "held", "frozen"]
Tier = Literal["NORMAL", "MONITOR", "HOLD", "ESCALATE"]
Channel = Literal["UPI", "IMPS", "NEFT"]
TxnSource = Literal["benign", "sim_pass_through", "sim_circular", "sim_hub_spoke", "sim_cashout"]
AlertStatus = Literal["OPEN", "MONITORING", "HELD", "ESCALATED", "FROZEN", "CLEARED"]
Pattern = Literal["pass_through", "circular", "hub_spoke"]
EngineMode = Literal["SHADOW", "ENFORCE"]
RecoveryPriority = Literal["CRITICAL_GOLDEN_HOUR", "HIGH", "MEDIUM", "LOW"]
ApprovalType = Literal["FREEZE_RING", "FREEZE_ACCOUNT", "EXTEND_HOLD"]
ApprovalStatus = Literal["PENDING", "APPROVED", "REJECTED"]
GrievanceCategory = Literal[
    "LEGITIMATE_MERCHANT_SETTLEMENT", "TRADER_VOLUME", "FAMILY_OR_PERSONAL_TRANSFER", "SALARY_OR_LOAN", "OTHER"]
GrievanceStatus = Literal["SUBMITTED", "UNDER_REVIEW", "RESOLVED_UNFROZEN", "ADDITIONAL_INFO_REQUIRED", "REJECTED"]


class HealthResponse(BaseModel):
    status: str
    service: str
    time: str


# ---------- accounts ----------
class AccountPublic(BaseModel):
    account_id: str
    holder_name: str
    upi_id: str
    account_type: AccountType
    created_at: datetime
    last_active_at: datetime
    kyc_level: KycLevel
    device_id: str
    is_dormant: bool
    is_new: bool
    status: AccountStatus = "active"
    risk_score: int = 0
    tier: Tier = "NORMAL"
    is_blacklisted: bool = False
    blacklist_source: Optional[str] = None
    blacklist_reason: Optional[str] = None
    is_receive_only_profile: bool = False  # collection / escrow / charity accounts that never send


class Account(AccountPublic):
    registered_mobile: Optional[str] = None  # used only for customer self-service verification
    """Stored shape. is_mule_truth is hidden ground truth — never returned by the API."""

    is_mule_truth: bool = False


# ---------- transactions ----------
class Transaction(BaseModel):
    txn_id: str = Field(default_factory=lambda: "TXN-" + uuid.uuid4().hex[:12].upper())
    from_account: str
    to_account: str
    amount: float
    channel: Channel
    timestamp: datetime
    device_id: str
    is_new_beneficiary: bool = False
    source: TxnSource = "benign"
    ring_id: Optional[str] = None
    blocked: bool = False
    shadow_would_block: bool = False  # SHADOW mode: MuleDetect would have blocked this debit
    seed: bool = False  # historical backfill; not counted as a live event


class TransactionView(Transaction):
    from_name: Optional[str] = None
    to_name: Optional[str] = None


# ---------- alerts / actions ----------
class Subgraph(BaseModel):
    nodes: list[dict[str, Any]] = Field(default_factory=list)
    edges: list[dict[str, Any]] = Field(default_factory=list)


class Reason(BaseModel):
    text: str
    points: int
    signal: str


class Signal(BaseModel):
    key: str
    label: str
    points: int


class Alert(BaseModel):
    alert_id: str = Field(default_factory=lambda: "ALT-" + uuid.uuid4().hex[:10].upper())
    account_id: str
    score: int
    tier: Tier
    patterns: list[str] = Field(default_factory=list)
    reasons: list[Reason] = Field(default_factory=list)
    summary: str = ""
    features: dict[str, Any] = Field(default_factory=dict)
    subgraph: Subgraph = Field(default_factory=Subgraph)
    status: AlertStatus = "OPEN"
    hold_until: Optional[datetime] = None
    mode_at_detection: EngineMode = "SHADOW"
    shadow_recommended_action: Optional[str] = None
    shadow_hold_until: Optional[datetime] = None
    shadow_would_protect_inr: float = 0.0
    created_at: datetime
    updated_at: datetime


class Action(BaseModel):
    alert_id: Optional[str] = None
    account_id: str
    action: str
    actor: Literal["auto", "investigator"]
    note: str = ""
    at: datetime


# ---------- API responses ----------
class StreamStatus(BaseModel):
    running: bool
    events_emitted: int
    started_at: Optional[datetime] = None
    last_heartbeat_at: Optional[datetime] = None
    stopped_reason: Optional[str] = None


class HeartbeatResponse(BaseModel):
    ok: bool
    time: datetime
    stream_running: bool


class SimulateResult(BaseModel):
    pattern: Pattern
    ring_id: str
    accounts_involved: list[str]
    transactions_created: int


class ResetResult(BaseModel):
    alerts_deleted: int
    actions_deleted: int
    transactions_deleted: int
    accounts_reset: int
    stream_stopped: bool
    graph_edges: int


class AlertView(Alert):
    holder_name: Optional[str] = None
    upi_id: Optional[str] = None
    account_type: Optional[AccountType] = None
    is_blacklisted: bool = False
    blacklist_source: Optional[str] = None
    is_receive_only: bool = False
    recoverable_amount_inr: float = 0.0
    recovery_rate_pct: float = 0.0
    recovery_priority: RecoveryPriority = "LOW"
    actions: list[Action] = Field(default_factory=list)


class FeatureReport(BaseModel):
    account_id: str
    features: dict[str, Any]
    score: int
    tier: Tier
    patterns: list[str]
    signals: list[Signal]
    reasons: list[Reason]
    summary: str


class ComparisonEntry(BaseModel):
    rings_detected: int
    mule_accounts_flagged: int
    false_positives: int


class Comparison(BaseModel):
    muledetect: ComparisonEntry
    static_rule: ComparisonEntry


class LatencyPoint(BaseModel):
    index: int
    latency_ms: float


class ActionRequest(BaseModel):
    action: Literal["monitor", "hold", "escalate", "clear"]
    note: Optional[str] = None


class ActionResult(BaseModel):
    alert: AlertView
    frozen_accounts: list[str] = Field(default_factory=list)


class FreezePreview(BaseModel):
    alert_id: str
    account_id: str
    targets: list[str]  # exact accounts Freeze Ring would freeze (focus first)
    target_profiles: list[dict[str, Any]] = Field(default_factory=list)


class CashoutResult(BaseModel):
    txn_id: str
    from_account: str
    to_account: str
    amount: float
    blocked: bool
    money_protected: float
    mode: EngineMode = "SHADOW"
    shadow_would_block: bool = False
    shadow_would_protect_inr: float = 0.0


class EvidencePacket(BaseModel):
    generated_at: datetime
    case_id: str
    account: AccountPublic
    risk_score: int
    tier: Tier
    status: AlertStatus
    patterns: list[str]
    summary: str
    reasons: list[Reason]
    features: dict[str, Any]
    subgraph: Subgraph
    audit_trail: list[Action]


class Metrics(BaseModel):
    events_processed: int
    avg_latency_ms: float
    p95_latency_ms: float
    latency_history: list[LatencyPoint]
    queue_depth: int
    graph_edges: int
    alerts_by_tier: dict[str, int]
    open_alerts: int
    rings_simulated: int
    money_protected: float
    comparison: Comparison
    mode: EngineMode = "SHADOW"
    shadow_alerts: int = 0
    shadow_would_protect_inr: float = 0.0
    false_positives_prevented: int = 0
    integration_mode: str = "Shadow Tap (read-only mirror of CBS / UPI switch)"
    pending_approvals: int = 0
    open_grievances: int = 0


class AccountDetail(BaseModel):
    account: AccountPublic
    transactions: list[TransactionView]


class BasicStats(BaseModel):
    accounts: int
    transactions: int
    benign_transactions: int
    simulated_transactions: int
    simulated_rings: int
    rings_by_pattern: dict[str, int]


class ModeRequest(BaseModel):
    mode: EngineMode


class ModeStatus(BaseModel):
    mode: EngineMode
    description: str
    changed_at: Optional[datetime] = None
    changed_by: Optional[str] = None


class BlacklistRequest(BaseModel):
    is_blacklisted: bool
    blacklist_source: Optional[str] = None
    blacklist_reason: Optional[str] = None


# ---------- fund tracing ----------
class RecoveryTarget(BaseModel):
    account_id: str
    holder_name: str
    hop: int
    account_type: Optional[str] = None
    status: str
    is_receive_only: bool = False
    is_blacklisted: bool = False
    held_inr: float
    classification: Literal["recoverable", "at_risk", "exited"]
    first_arrival_at: Optional[datetime] = None
    minutes_elapsed: float = 0.0
    golden_hour: bool = False


class HopSummary(BaseModel):
    hop: int
    accounts: int
    amount_inr: float


class FundTrace(BaseModel):
    alert_id: str
    account_id: str
    total_traced_inflow_inr: float
    recoverable_in_network_inr: float
    at_risk_layering_inr: float
    exited_unrecoverable_inr: float
    recoverable_amount_inr: float
    recovery_rate_pct: float
    recovery_priority: RecoveryPriority
    minutes_since_first_inflow: float
    golden_hour_active: bool
    active_trails: int
    hops: list[HopSummary] = Field(default_factory=list)
    recovery_targets: list[RecoveryTarget] = Field(default_factory=list)


# ---------- maker-checker ----------
class FreezeRequestBody(BaseModel):
    action_type: ApprovalType = "FREEZE_RING"
    justification_note: str = Field(min_length=10, max_length=2000)
    requested_by: Optional[str] = None


class ApprovalRequest(BaseModel):
    approval_id: str = Field(default_factory=lambda: "APR-" + uuid.uuid4().hex[:8].upper())
    alert_id: str
    account_id: str
    action_type: ApprovalType
    target_accounts: list[str]
    target_profiles: list[dict[str, Any]] = Field(default_factory=list)
    requested_by: str
    requested_by_user_id: str
    requested_at: datetime
    justification_note: str
    evidence_summary: str
    recovery_snapshot: dict[str, Any] = Field(default_factory=dict)
    status: ApprovalStatus = "PENDING"
    reviewed_by: Optional[str] = None
    reviewed_by_role: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    decision_note: Optional[str] = None


class DecisionBody(BaseModel):
    decision: Literal["approve", "reject"]
    authorizer_name: str = Field(min_length=2, max_length=120)
    authorizer_role: str = Field(default="Bank-Authorized Supervisor", max_length=120)
    note: str = Field(default="", max_length=2000)


class DecisionResult(BaseModel):
    approval: ApprovalRequest
    frozen_accounts: list[str] = Field(default_factory=list)


# ---------- grievances ----------
class Grievance(BaseModel):
    grievance_id: str = Field(default_factory=lambda: "GRV-" + uuid.uuid4().hex[:8].upper())
    account_id: str
    alert_id: Optional[str] = None
    customer_name: str
    contact_info: str
    category: GrievanceCategory
    explanation: str
    supporting_reference: Optional[str] = None
    status: GrievanceStatus = "SUBMITTED"
    sla_deadline: datetime
    created_at: datetime
    updated_at: datetime
    resolution_note: Optional[str] = None
    reviewed_by: Optional[str] = None
    seed: bool = False


class CustomerVerification(BaseModel):
    """Second factor for the public portal: last 4 digits of the registered mobile, or the (demo) SMS OTP."""
    registered_contact_last4: Optional[str] = Field(default=None, pattern=r"^\d{4}$")
    otp_demo_code: Optional[str] = Field(default=None, pattern=r"^\d{6}$")


class GrievanceCreate(CustomerVerification):
    reference: str = Field(min_length=3, max_length=40)  # account_id or alert_id
    customer_name: str = Field(min_length=2, max_length=120)
    contact_info: str = Field(min_length=5, max_length=120)
    category: GrievanceCategory
    explanation: str = Field(min_length=10, max_length=2000)
    supporting_reference: Optional[str] = Field(default=None, max_length=120)


class GrievancePublic(BaseModel):
    grievance_id: str
    account_id: str
    status: GrievanceStatus
    category: GrievanceCategory
    sla_deadline: datetime
    created_at: datetime
    updated_at: datetime
    resolution_note: Optional[str] = None


class GrievanceStaffView(Grievance):
    account_type: Optional[str] = None
    holder_name: Optional[str] = None
    account_status: Optional[str] = None
    is_receive_only: bool = False
    alert_status: Optional[str] = None
    alert_score: Optional[int] = None


class LookupRequest(CustomerVerification):
    reference: str = Field(min_length=3, max_length=40)


class LookupResult(BaseModel):
    account_id: str
    holder_name_masked: str
    restriction_status: Literal["NO_RESTRICTION", "UNDER_REVIEW", "OUTBOUND_HOLD", "FROZEN", "CLEARED"]
    plain_reason: str
    inbound_credits_open: bool
    review_sla_hours: int
    grievances: list[GrievancePublic] = Field(default_factory=list)


class ResolveBody(BaseModel):
    action: Literal["start_review", "unfreeze_and_clear", "request_kyc", "uphold_restriction"]
    note: str = Field(default="", max_length=2000)
    reviewer_name: Optional[str] = None
