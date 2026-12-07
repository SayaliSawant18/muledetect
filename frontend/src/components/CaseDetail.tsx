import { useState } from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Eye,
  FileJson,
  Hourglass,
  Lock,
  MoreHorizontal,
  ShieldCheck,
  Timer,
  TriangleAlert,
} from "lucide-react";
import type { AlertView, ApprovalType, EngineMode, FeatureReport, FreezePreview, Subgraph, TriageAction } from "@/lib/types";
import {
  STATUS_LABEL,
  STATUS_TONE,
  TIER_HEX,
  TIER_LABEL,
  TIER_TONE,
  clock,
  countdown,
  inr,
  sentenceCase,
} from "@/lib/format";
import {
  ActionMenu,
  Badge,
  Button,
  ErrorBanner,
  Skeleton,
  Surface,
  type MenuOption,
} from "@/components/ds/primitives";
import MoneyTrail from "@/components/MoneyTrail";
import AccountBadges from "@/components/AccountBadges";
import FundTracePanel from "@/components/FundTracePanel";
import FreezeRequestModal from "@/components/FreezeRequestModal";
import ClassificationCheck from "@/components/ClassificationCheck";

export default function CaseDetail({
  alert,
  report,
  accountId,
  holderName,
  accountStatus,
  graph,
  graphLoading,
  graphError,
  onGraphRetry,
  hops,
  onHops,
  onSelectNode,
  freezePreview,
  freezeLoading,
  onFreezeOpen,
  freezeBusy,
  onRequestFreeze,
  mode,
  busy,
  error,
  onRetry,
  onAction,
  onCashout,
  onEvidence,
  previousAccountId,
  onBack,
  now,
}: {
  alert?: AlertView;
  report?: FeatureReport;
  accountId: string;
  holderName?: string | null;
  accountStatus?: "active" | "held" | "frozen";
  graph?: Subgraph;
  graphLoading: boolean;
  graphError: boolean;
  onGraphRetry: () => void;
  hops: 1 | 2;
  onHops: (h: 1 | 2) => void;
  onSelectNode: (id: string) => void;
  freezePreview?: FreezePreview;
  freezeLoading: boolean;
  onFreezeOpen: () => void;
  freezeBusy: boolean;
  onRequestFreeze: (kind: ApprovalType, note: string) => Promise<unknown>;
  mode?: EngineMode;
  busy: boolean;
  error: boolean;
  onRetry: () => void;
  onAction: (action: TriageAction) => void;
  onCashout: () => void;
  onEvidence: (kind: "html" | "json") => void;
  previousAccountId?: string | null;
  onBack?: () => void;
  now: number;
}) {
  const [freezeKind, setFreezeKind] = useState<ApprovalType | null>(null);
  const [timelineOpen, setTimelineOpen] = useState(false);

  const src = alert ?? report;
  const f = alert?.features ?? report?.features;
  const reasons = src?.reasons ?? [];
  const holdMs = alert?.hold_until ? new Date(alert.hold_until).getTime() - now : 0;
  const holdActive = holdMs > 0 && (alert?.status === "HELD" || alert?.status === "ESCALATED");
  const isHeldOrFrozen =
    accountStatus === "held" ||
    accountStatus === "frozen" ||
    alert?.status === "FROZEN" ||
    (mode !== "SHADOW" && (alert?.status === "HELD" || alert?.status === "ESCALATED"));

  const shadow = mode === "SHADOW";
  const shadowHoldMs = alert?.shadow_hold_until ? new Date(alert.shadow_hold_until).getTime() - now : 0;
  const shadowWouldBlock = shadow && !!alert && alert.status !== "CLEARED" && (shadowHoldMs > 0 || alert.status === "ESCALATED");
  const openFreeze = (kind: ApprovalType) => {
    onFreezeOpen();
    setFreezeKind(kind);
  };

  if (error && !src) {
    return (
      <div className="p-6">
        <ErrorBanner
          testId="risk-panel-error"
          title={`Could not load risk analysis for ${accountId}`}
          detail="The backend did not return account risk details. Check server connectivity or retry."
          onRetry={onRetry}
        />
      </div>
    );
  }

  if (!src) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 p-6" data-testid="risk-panel-skeleton">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-72" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-9 w-28" />
            <Skeleton className="h-9 w-28" />
          </div>
        </div>
        <Skeleton className="h-[300px] w-full" />
        <Skeleton className="h-36 w-full" />
      </div>
    );
  }

  const secondaryOptions: MenuOption[] = alert
    ? [
        {
          id: "triage-monitor-button",
          label: "Move to Monitor",
          hint: "Release debit hold and keep silent tracking active",
          icon: <Eye className="size-3.5 text-accent" />,
          onSelect: () => onAction("monitor"),
        },
        {
          id: "request-freeze-account-button",
          label: "Request Account Freeze (Maker)",
          hint: "Subject account only; needs Checker approval",
          icon: <Lock className="size-3.5 text-ink" />,
          onSelect: () => openFreeze("FREEZE_ACCOUNT"),
        },
        {
          id: "request-extend-hold-button",
          label: "Request 24h Hold Extension (Maker)",
          hint: "Extends outbound review hold after Checker approval",
          icon: <Timer className="size-3.5 text-[#B45309]" />,
          onSelect: () => openFreeze("EXTEND_HOLD"),
        },
        {
          id: "triage-hold-button",
          label: "Hold Outbound (15 min)",
          hint: "Pause outbound transfers; inbound credits remain open",
          icon: <Hourglass className="size-3.5 text-[#B45309]" />,
          onSelect: () => onAction("hold"),
        },
        {
          id: "triage-escalate-button",
          label: "Escalate to Fraud Ops",
          hint: "Maintain hold and flag for senior review",
          icon: <TriangleAlert className="size-3.5 text-[#C81E1E]" />,
          onSelect: () => onAction("escalate"),
        },
        {
          id: "triage-clear-button",
          label: "Clear as False Positive",
          hint: "Close alert and restore full outbound access",
          icon: <ShieldCheck className="size-3.5 text-[#047857]" />,
          onSelect: () => onAction("clear"),
        },
        {
          id: "evidence-html-button",
          label: "Download STR Evidence (HTML)",
          hint: "Printable FIU-IND dossier with trail and audit log",
          icon: <Download className="size-3.5 text-ink-secondary" />,
          dividerBefore: true,
          onSelect: () => onEvidence("html"),
        },
        {
          id: "evidence-json-button",
          label: "Export Evidence JSON",
          hint: "Structured machine-readable case packet",
          icon: <FileJson className="size-3.5 text-ink-secondary" />,
          onSelect: () => onEvidence("json"),
        },
      ]
    : [];

  return (
    <div className="desk-scroll min-h-0 flex-1 overflow-y-auto bg-canvas" data-testid="risk-panel">
      <div className="mx-auto max-w-5xl space-y-6 p-6">
        {previousAccountId && onBack && (
          <div>
            <button
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-[12.5px] font-medium text-ink-secondary transition-colors hover:bg-subtle hover:text-ink"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back to <span className="font-mono text-ink">{previousAccountId}</span>
            </button>
          </div>
        )}

        {error && (
          <ErrorBanner
            testId="risk-panel-stale-warning"
            title="Live refresh paused"
            detail="Showing the last confirmed risk snapshot while the connection recovers."
            onRetry={onRetry}
          />
        )}

        {/* Case Header */}
        <Surface className="p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1
                  data-testid="risk-holder-name"
                  className="text-[20px] font-semibold tracking-[-0.02em] text-ink"
                >
                  {alert?.holder_name ?? holderName ?? accountId}
                </h1>
                <Badge tone={TIER_TONE[src.tier]} testId="risk-tier-badge">
                  <span className="font-mono font-semibold" data-testid="risk-gauge-score">
                    {src.score}/100
                  </span>
                  <span>{TIER_LABEL[src.tier]}</span>
                </Badge>
                {alert && (
                  <Badge tone={STATUS_TONE[alert.status]} testId="risk-status-badge">
                    {shadow && alert.status === "HELD" && !alert.hold_until ? "Shadow Hold" : STATUS_LABEL[alert.status]}
                  </Badge>
                )}
                {alert?.shadow_recommended_action && shadow && (
                  <Badge tone="frozen" testId="shadow-recommendation-badge">
                    Shadow: {alert.shadow_recommended_action.replaceAll("_", " ")}
                  </Badge>
                )}
              </div>
              <AccountBadges
                type={alert?.account_type ?? f?.account_role}
                receiveOnly={alert?.is_receive_only ?? f?.is_receive_only}
                blacklisted={alert?.is_blacklisted ?? f?.is_blacklisted}
                blacklistSource={alert?.blacklist_source ?? f?.blacklist_source}
                idPrefix="case"
              />

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-secondary">
                <span className="font-mono text-ink" data-testid="risk-account-id">
                  {accountId}
                </span>
                {alert?.upi_id && <span className="font-mono text-ink-muted">{alert.upi_id}</span>}
                {alert?.account_type && (
                  <span className="capitalize text-ink-muted">{alert.account_type} account</span>
                )}
              </div>
            </div>

            {/* Restrained Contextual Actions (max 2 primary buttons + overflow menu) */}
            {alert ? (
              <div className="flex flex-wrap items-center gap-2">
                {isHeldOrFrozen || shadowWouldBlock ? (
                  <Button
                    variant="safe"
                    size="md"
                    disabled={busy}
                    onClick={onCashout}
                    data-testid="test-cashout-button"
                  >
                    <ShieldCheck className="size-4" aria-hidden="true" />
                    {shadowWouldBlock && !isHeldOrFrozen ? "Test Cash-Out (Shadow)" : "Test Cash-Out Block"}
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="md"
                    disabled={busy}
                    onClick={() => onAction("hold")}
                    data-testid="triage-primary-hold"
                  >
                    <Hourglass className="size-4" aria-hidden="true" />
                    {shadow ? "Record Hold (Shadow)" : "Hold Outbound 15m"}
                  </Button>
                )}

                {alert.status !== "FROZEN" && (
                  <Button
                    variant="dark"
                    size="md"
                    disabled={busy}
                    data-testid="request-bank-freeze-button"
                    onClick={() => openFreeze("FREEZE_RING")}
                  >
                    <Lock className="size-3.5" aria-hidden="true" />
                    Request Bank Freeze (Maker)
                  </Button>
                )}

                <ActionMenu
                  label="Actions"
                  icon={<MoreHorizontal className="size-4" aria-hidden="true" />}
                  variant="secondary"
                  size="md"
                  disabled={busy}
                  options={secondaryOptions}
                  testId="triage-more-actions"
                />
              </div>
            ) : (
              <Badge tone="neutral">No active alert</Badge>
            )}
          </div>

          <p className="mt-4 max-w-3xl text-[14px] leading-relaxed text-ink-secondary" data-testid="risk-summary">
            {src.summary}
          </p>

          {shadowWouldBlock && !holdActive && (
            <div
              data-testid="shadow-hold-banner"
              className="mt-4 flex items-center gap-2 rounded-[6px] border border-[#D1D5DB] bg-[#F3F4F6] px-3.5 py-2 text-[13px] text-[#1F2937]"
            >
              <Eye className="size-4 shrink-0" aria-hidden="true" />
              <span>
                Shadow Mode: MuleDetect would hold outbound debits here
                {shadowHoldMs > 0 ? <> for <strong className="font-mono tabular-nums">{countdown(shadowHoldMs)}</strong></> : ""}. The customer&apos;s account is untouched.
                {alert && alert.shadow_would_protect_inr > 0 && <> Would have protected <strong className="font-mono">{inr(alert.shadow_would_protect_inr)}</strong>.</>}
              </span>
            </div>
          )}

          {holdActive && (
            <div
              data-testid="hold-countdown"
              className="mt-4 flex items-center gap-2 rounded-[6px] border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2 text-[13px] text-[#92400E]"
            >
              <Clock className="size-4 shrink-0 text-[#B45309]" aria-hidden="true" />
              <span>
                Outbound debits paused for{" "}
                <strong className="font-mono font-semibold tabular-nums">{countdown(holdMs)}</strong>.
                Inbound UPI credits remain open so legitimate receipts are not disrupted.
              </span>
            </div>
          )}
        </Surface>

        {/* Money Trail Diagram (Flow Map default + Network toggle) */}
        <MoneyTrail
          graph={graph}
          features={f}
          focusId={accountId}
          hops={hops}
          onHops={onHops}
          onSelectNode={onSelectNode}
          loading={graphLoading}
          error={graphError}
          onRetry={onGraphRetry}
        />

        {alert && <FundTracePanel alertId={alert.alert_id} onSelect={onSelectNode} />}

        {f && <ClassificationCheck f={f} />}

        {/* Evidence + 4 Key Indicators */}
        <Surface className="divide-y divide-line">
          <div className="p-6">
            <div className="flex items-baseline justify-between gap-4">
              <div>
                <h3 className="text-[14px] font-semibold text-ink">Why this account was flagged</h3>
                <p className="mt-0.5 text-[12.5px] text-ink-muted">
                  Deterministic rule breakdown in plain English
                </p>
              </div>
              <span className="font-mono text-[13px] font-semibold text-ink tabular-nums">
                {src.score} / 100 pts
              </span>
            </div>

            {reasons.length === 0 ? (
              <p className="mt-4 text-[13.5px] text-ink-muted">
                No suspicious velocity or network signals triggered for this account.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-line" data-testid="reason-list">
                {reasons.map((r) => r.points === 0 ? (
                  <li key={r.signal} data-testid={`reason-${r.signal}`} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                    <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#047857]" aria-hidden="true" />
                    <span className="text-[13.5px] leading-relaxed text-[#065F46]">{r.text}</span>
                    <span className="ml-auto shrink-0 rounded-[6px] border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[11.5px] font-medium text-[#047857]">Safeguard</span>
                  </li>
                ) : (
                  <li
                    key={r.signal}
                    data-testid={`reason-${r.signal}`}
                    className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-1.5 size-2 shrink-0 rounded-full"
                        style={{
                          backgroundColor:
                            r.points >= 20 ? "#C81E1E" : r.points >= 10 ? "#B45309" : "#6B7280",
                        }}
                      />
                      <span className="text-[13.5px] leading-relaxed text-ink">{r.text}</span>
                    </div>
                    <span className="shrink-0 rounded-[6px] border border-line bg-subtle px-2 py-0.5 font-mono text-[12px] font-semibold text-ink tabular-nums">
                      +{r.points}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {f && (
            <div className="grid grid-cols-2 divide-y divide-line sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="px-6 py-4" data-testid="signal-metric-pt">
                <div className="text-[12px] text-ink-muted">Pass-through (15m)</div>
                <div
                  className="mt-1 font-mono text-[18px] font-semibold tabular-nums"
                  style={{
                    color:
                      f.pass_through_ratio >= 0.8 && f.inflow_15m >= 10000
                        ? TIER_HEX.ESCALATE
                        : "#111827",
                  }}
                >
                  {Math.round(f.pass_through_ratio * 100)}%
                </div>
                <div className="mt-0.5 font-mono text-[11.5px] text-ink-muted">
                  {inr(f.outflow_15m)} of {inr(f.inflow_15m)}
                </div>
              </div>

              <div className="px-6 py-4" data-testid="signal-metric-dwell">
                <div className="text-[12px] text-ink-muted">Median dwell</div>
                <div
                  className="mt-1 font-mono text-[18px] font-semibold tabular-nums"
                  style={{
                    color:
                      f.dwell_minutes != null && f.dwell_minutes < 10 ? TIER_HEX.HOLD : "#111827",
                  }}
                >
                  {f.dwell_minutes == null ? "N/A" : `${f.dwell_minutes.toFixed(1)} min`}
                </div>
                <div className="mt-0.5 text-[11.5px] text-ink-muted">Time funds stayed</div>
              </div>

              <div className="px-6 py-4" data-testid="signal-metric-fan">
                <div className="text-[12px] text-ink-muted">Counterparties (15m)</div>
                <div className="mt-1 font-mono text-[18px] font-semibold text-ink tabular-nums">
                  {f.fan_in_15m} in / {f.fan_out_15m} out
                </div>
                <div className="mt-0.5 text-[11.5px] text-ink-muted">
                  {f.new_beneficiary_count_15m} new payees ({f.micro_split_count_15m} splits)
                </div>
              </div>

              <div className="px-6 py-4" data-testid="signal-metric-dormancy">
                <div className="text-[12px] text-ink-muted">Account profile</div>
                <div className="mt-1 font-mono text-[18px] font-semibold text-ink tabular-nums">
                  {f.is_dormant
                    ? `${f.dormant_days}d idle`
                    : f.is_new
                      ? `${f.account_age_days}d old`
                      : "Active"}
                </div>
                <div className="mt-0.5 text-[11.5px] text-ink-muted">
                  {sentenceCase(f.kyc_level)} KYC, {f.shared_device_count} shared device
                </div>
              </div>
            </div>
          )}
        </Surface>

        {/* Collapsible Case Timeline */}
        {alert && (
          <Surface data-testid="audit-trail">
            <button
              data-testid="audit-trail-toggle"
              aria-expanded={timelineOpen}
              onClick={() => setTimelineOpen((o) => !o)}
              className="flex w-full items-center justify-between px-6 py-3.5 text-left transition-colors hover:bg-canvas"
            >
              <span className="text-[13.5px] font-semibold text-ink">
                Case Audit Trail
                <span className="ml-2 font-mono text-[12px] font-normal text-ink-muted tabular-nums">
                  ({alert.actions.length} events)
                </span>
              </span>
              {timelineOpen ? (
                <ChevronUp className="size-4 text-ink-muted" />
              ) : (
                <ChevronDown className="size-4 text-ink-muted" />
              )}
            </button>

            {timelineOpen && (
              <div className="border-t border-line px-6 py-4">
                <ol className="space-y-3 border-l border-line pl-4">
                  {alert.actions.map((entry, idx) => (
                    <li key={`${entry.at}-${idx}`} className="relative" data-testid="audit-entry">
                      <span
                        aria-hidden="true"
                        className="absolute top-1.5 -left-[20.5px] size-2 rounded-full border border-surface"
                        style={{ backgroundColor: entry.actor === "auto" ? "#1D4ED8" : "#111827" }}
                      />
                      <div className="flex items-baseline justify-between gap-4">
                        <span className="text-[13px] font-medium text-ink">
                          {sentenceCase(entry.action)}
                          <span className="ml-2 text-[12px] font-normal text-ink-muted">
                            by {entry.actor === "auto" ? "MuleDetect Engine" : "Investigator"}
                          </span>
                        </span>
                        <span className="font-mono text-[12px] text-ink-muted tabular-nums">
                          {clock(entry.at)}
                        </span>
                      </div>
                      {entry.note && (
                        <p className="mt-0.5 text-[12.5px] text-ink-secondary">{entry.note}</p>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </Surface>
        )}
      </div>

      <FreezeRequestModal
        open={freezeKind !== null}
        onClose={() => setFreezeKind(null)}
        kind={freezeKind ?? "FREEZE_RING"}
        preview={freezePreview}
        loading={freezeLoading}
        busy={freezeBusy}
        onSubmit={(note) => {
          if (!freezeKind) return;
          onRequestFreeze(freezeKind, note).then(() => setFreezeKind(null)).catch(() => {});
        }}
      />
    </div>
  );
}
