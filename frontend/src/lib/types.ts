// Mirrors backend/models.py Pydantic schemas.

export type AccountType = "savings" | "current" | "merchant" | "trader";
export type EngineMode = "SHADOW" | "ENFORCE";
export type RecoveryPriority = "CRITICAL_GOLDEN_HOUR" | "HIGH" | "MEDIUM" | "LOW";
export type Tier = "NORMAL" | "MONITOR" | "HOLD" | "ESCALATE";
export type Channel = "UPI" | "IMPS" | "NEFT";
export type TxnSource = "benign" | "sim_pass_through" | "sim_circular" | "sim_hub_spoke" | "sim_cashout";
export type AlertStatus = "OPEN" | "MONITORING" | "HELD" | "ESCALATED" | "FROZEN" | "CLEARED";
export type Pattern = "pass_through" | "circular" | "hub_spoke";
export type SimPattern = "random" | Pattern;

export interface AccountPublic {
  account_id: string;
  holder_name: string;
  upi_id: string;
  account_type: AccountType;
  created_at: string;
  last_active_at: string;
  kyc_level: "full" | "minimal";
  device_id: string;
  is_dormant: boolean;
  is_new: boolean;
  status: "active" | "held" | "frozen";
  risk_score: number;
  tier: Tier;
  is_blacklisted: boolean;
  blacklist_source: string | null;
  blacklist_reason: string | null;
  is_receive_only_profile: boolean;
}

export interface Transaction {
  txn_id: string;
  from_account: string;
  to_account: string;
  amount: number;
  channel: Channel;
  timestamp: string;
  device_id: string;
  is_new_beneficiary: boolean;
  source: TxnSource;
  ring_id: string | null;
  blocked: boolean;
  shadow_would_block: boolean;
  seed: boolean;
}

export interface TransactionView extends Transaction {
  from_name: string | null;
  to_name: string | null;
}

export interface GraphNode {
  id: string;
  name: string;
  account_type: AccountType | null;
  tier: Tier;
  score: number;
  status: "active" | "held" | "frozen";
  is_focus: boolean;
  device_id: string | null;
  is_blacklisted?: boolean;
  blacklist_source?: string | null;
  is_receive_only?: boolean;
}

export interface GraphEdge {
  source: string;
  target: string;
  amount: number;
  timestamp: string;
  txn_id: string;
  source_type: TxnSource;
}

export interface Subgraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface Reason {
  text: string;
  points: number;
  signal: string;
}

export interface Signal {
  key: string;
  label: string;
  points: number;
}

export interface Features {
  inflow_15m: number;
  outflow_15m: number;
  pass_through_ratio: number;
  dwell_minutes: number | null;
  new_beneficiary_count_15m: number;
  micro_split_count_15m: number;
  fan_in_15m: number;
  fan_out_15m: number;
  in_cycle: boolean;
  cycle_path: string[];
  cycle_span_minutes: number | null;
  shared_device_count: number;
  is_dormant: boolean;
  dormant_days: number;
  is_new: boolean;
  account_age_days: number;
  kyc_level: "full" | "minimal";
  account_type: AccountType;
  pass_through_span_minutes: number | null;
  fan_in_span_minutes: number;
  inbound_count_15m: number;
  outbound_count_15m: number;
  account_role?: AccountType;
  is_merchant_or_trader?: boolean;
  total_inbound_count?: number;
  total_outbound_count?: number;
  is_receive_only?: boolean;
  tainted_inflow_15m?: number;
  tainted_inbound_count_15m?: number;
  is_blacklisted?: boolean;
  blacklist_source?: string | null;
  blacklist_reason?: string | null;
}

export interface Action {
  alert_id: string | null;
  account_id: string;
  action: string;
  actor: "auto" | "investigator";
  note: string;
  at: string;
}

export interface AlertView {
  alert_id: string;
  account_id: string;
  score: number;
  tier: Tier;
  patterns: string[];
  reasons: Reason[];
  summary: string;
  features: Features;
  subgraph: Subgraph;
  status: AlertStatus;
  hold_until: string | null;
  mode_at_detection: EngineMode;
  shadow_recommended_action: string | null;
  shadow_hold_until: string | null;
  shadow_would_protect_inr: number;
  created_at: string;
  updated_at: string;
  holder_name: string | null;
  upi_id: string | null;
  account_type: AccountType | null;
  is_blacklisted: boolean;
  blacklist_source: string | null;
  is_receive_only: boolean;
  recoverable_amount_inr: number;
  recovery_rate_pct: number;
  recovery_priority: RecoveryPriority;
  actions: Action[];
}

export interface FeatureReport {
  account_id: string;
  features: Features;
  score: number;
  tier: Tier;
  patterns: string[];
  signals: Signal[];
  reasons: Reason[];
  summary: string;
}

export interface StreamStatus {
  running: boolean;
  events_emitted: number;
  started_at: string | null;
  last_heartbeat_at: string | null;
  stopped_reason: string | null;
}

export interface HeartbeatResponse {
  ok: boolean;
  time: string;
  stream_running: boolean;
}

export interface SimulateResult {
  pattern: Pattern;
  ring_id: string;
  accounts_involved: string[];
  transactions_created: number;
}

export interface ResetResult {
  alerts_deleted: number;
  actions_deleted: number;
  transactions_deleted: number;
  accounts_reset: number;
  stream_stopped: boolean;
  graph_edges: number;
}

export type TriageAction = "monitor" | "hold" | "escalate" | "clear";

export interface ActionResult {
  alert: AlertView;
  frozen_accounts: string[];
}

export interface FreezePreview {
  alert_id: string;
  account_id: string;
  targets: string[];
  target_profiles: AccountProfile[];
}

export interface AccountProfile {
  account_id: string;
  holder_name: string;
  account_type: AccountType;
  status: "active" | "held" | "frozen";
  tier: Tier;
  is_receive_only: boolean;
  is_blacklisted: boolean;
  blacklist_source: string | null;
  warnings: string[];
}

export interface CashoutResult {
  txn_id: string;
  from_account: string;
  to_account: string;
  amount: number;
  blocked: boolean;
  money_protected: number;
  mode: EngineMode;
  shadow_would_block: boolean;
  shadow_would_protect_inr: number;
}

export interface EvidencePacket {
  generated_at: string;
  case_id: string;
  account: AccountPublic;
  risk_score: number;
  tier: Tier;
  status: AlertStatus;
  patterns: string[];
  summary: string;
  reasons: Reason[];
  features: Features;
  subgraph: Subgraph;
  audit_trail: Action[];
}

export interface ComparisonEntry {
  rings_detected: number;
  mule_accounts_flagged: number;
  false_positives: number;
}

export interface LatencyPoint {
  index: number;
  latency_ms: number;
}

export interface Metrics {
  events_processed: number;
  avg_latency_ms: number;
  p95_latency_ms: number;
  latency_history: LatencyPoint[];
  queue_depth: number;
  graph_edges: number;
  alerts_by_tier: Record<"MONITOR" | "HOLD" | "ESCALATE", number>;
  open_alerts: number;
  rings_simulated: number;
  money_protected: number;
  comparison: { muledetect: ComparisonEntry; static_rule: ComparisonEntry };
  mode: EngineMode;
  shadow_alerts: number;
  shadow_would_protect_inr: number;
  false_positives_prevented: number;
  integration_mode: string;
  pending_approvals: number;
  open_grievances: number;
}

export interface ModeStatus {
  mode: EngineMode;
  description: string;
  changed_at: string | null;
  changed_by: string | null;
}

export interface RecoveryTarget {
  account_id: string;
  holder_name: string;
  hop: number;
  account_type: AccountType | null;
  status: "active" | "held" | "frozen";
  is_receive_only: boolean;
  is_blacklisted: boolean;
  held_inr: number;
  classification: "recoverable" | "at_risk" | "exited";
  first_arrival_at: string | null;
  minutes_elapsed: number;
  golden_hour: boolean;
}

export interface FundTrace {
  alert_id: string;
  account_id: string;
  total_traced_inflow_inr: number;
  recoverable_in_network_inr: number;
  at_risk_layering_inr: number;
  exited_unrecoverable_inr: number;
  recoverable_amount_inr: number;
  recovery_rate_pct: number;
  recovery_priority: RecoveryPriority;
  minutes_since_first_inflow: number;
  golden_hour_active: boolean;
  active_trails: number;
  hops: { hop: number; accounts: number; amount_inr: number }[];
  recovery_targets: RecoveryTarget[];
}

export type ApprovalType = "FREEZE_RING" | "FREEZE_ACCOUNT" | "EXTEND_HOLD";
export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface ApprovalRequest {
  approval_id: string;
  alert_id: string;
  account_id: string;
  action_type: ApprovalType;
  target_accounts: string[];
  target_profiles: AccountProfile[];
  requested_by: string;
  requested_by_user_id: string;
  requested_at: string;
  justification_note: string;
  evidence_summary: string;
  recovery_snapshot: Partial<FundTrace>;
  status: ApprovalStatus;
  reviewed_by: string | null;
  reviewed_by_role: string | null;
  reviewed_at: string | null;
  decision_note: string | null;
}

export interface DecisionResult {
  approval: ApprovalRequest;
  frozen_accounts: string[];
}

export type GrievanceCategory =
  | "LEGITIMATE_MERCHANT_SETTLEMENT"
  | "TRADER_VOLUME"
  | "FAMILY_OR_PERSONAL_TRANSFER"
  | "SALARY_OR_LOAN"
  | "OTHER";
export type GrievanceStatus =
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "RESOLVED_UNFROZEN"
  | "ADDITIONAL_INFO_REQUIRED"
  | "REJECTED";

export interface GrievancePublic {
  grievance_id: string;
  account_id: string;
  status: GrievanceStatus;
  category: GrievanceCategory;
  sla_deadline: string;
  created_at: string;
  updated_at: string;
  resolution_note: string | null;
}

export interface GrievanceStaffView extends GrievancePublic {
  alert_id: string | null;
  customer_name: string;
  contact_info: string;
  explanation: string;
  supporting_reference: string | null;
  reviewed_by: string | null;
  account_type: AccountType | null;
  holder_name: string | null;
  account_status: "active" | "held" | "frozen" | null;
  is_receive_only: boolean;
  alert_status: AlertStatus | null;
  alert_score: number | null;
}

export interface LookupResult {
  account_id: string;
  holder_name_masked: string;
  restriction_status: "NO_RESTRICTION" | "UNDER_REVIEW" | "OUTBOUND_HOLD" | "FROZEN" | "CLEARED";
  plain_reason: string;
  inbound_credits_open: boolean;
  review_sla_hours: number;
  grievances: GrievancePublic[];
}

export interface Me {
  user_id: string;
  role: "admin" | "checker" | "investigator" | "PENDING_ACCESS";
  is_pending: boolean;
  can_invite: boolean;
  access_requested_at: string | null;
  role_label: string;
  email: string | null;
  name: string | null;
  can_approve: boolean;
  can_manage_users: boolean;
}

export interface StaffUser {
  user_id: string;
  role: string;
  access_requested_at?: string;
  access_note?: string;
  email?: string;
  name?: string;
}
