import { useState } from "react";
import { Inbox, Search } from "lucide-react";
import type { AlertView } from "@/lib/types";
import { PRIORITY_META, STATUS_LABEL, STATUS_TONE, TIER_HEX, TIER_LABEL, inr, relTime } from "@/lib/format";
import { Badge, EmptyState, Skeleton, cn } from "@/components/ds/primitives";
import AccountBadges from "@/components/AccountBadges";

type QueueFilter = "open" | "all" | "resolved";
type SortBy = "recovery" | "risk" | "recent";
const SORTERS: Record<SortBy, (a: AlertView, b: AlertView) => number> = {
  recovery: (a, b) =>
    PRIORITY_META[b.recovery_priority].rank - PRIORITY_META[a.recovery_priority].rank ||
    b.recoverable_amount_inr - a.recoverable_amount_inr ||
    b.score - a.score,
  risk: (a, b) => b.score - a.score || b.updated_at.localeCompare(a.updated_at),
  recent: (a, b) => b.updated_at.localeCompare(a.updated_at),
};
const RESOLVED = new Set(["FROZEN", "CLEARED"]);

function matchesFilter(a: AlertView, filter: QueueFilter): boolean {
  if (filter === "all") return true;
  if (filter === "resolved") return RESOLVED.has(a.status);
  return !RESOLVED.has(a.status);
}

export default function CaseList({
  alerts,
  loading,
  selectedAlertId,
  onSelect,
  now,
  onSimulate,
}: {
  alerts: AlertView[];
  loading: boolean;
  selectedAlertId: string | null;
  onSelect: (a: AlertView) => void;
  now: number;
  onSimulate: () => void;
}) {
  const [filter, setFilter] = useState<QueueFilter>("open");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("recovery");

  const openCount = alerts.filter((a) => !RESOLVED.has(a.status)).length;
  const resolvedCount = alerts.filter((a) => RESOLVED.has(a.status)).length;

  const q = query.trim().toLowerCase();
  const visible = alerts.filter((a) => {
    if (!matchesFilter(a, filter)) return false;
    if (!q) return true;
    return (
      a.account_id.toLowerCase().includes(q) ||
      (a.holder_name ?? "").toLowerCase().includes(q) ||
      a.patterns.some((p) => p.toLowerCase().includes(q))
    );
  }).sort(SORTERS[sortBy]);

  const tabs: { id: QueueFilter; label: string; count: number }[] = [
    { id: "open", label: "Open", count: openCount },
    { id: "all", label: "All", count: alerts.length },
    { id: "resolved", label: "Resolved", count: resolvedCount },
  ];

  return (
    <aside
      className="flex min-h-0 w-[312px] shrink-0 flex-col border-r border-line bg-surface"
      data-testid="alert-list-panel"
      aria-label="Flagged accounts queue"
    >
      <div className="border-b border-line px-4 pt-4 pb-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-ink">Flagged Accounts</h2>
          <span className="font-mono text-[12px] text-ink-muted tabular-nums">{alerts.length}</span>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-1 rounded-[6px] bg-subtle p-1" role="tablist">
          {tabs.map((t) => {
            const active = filter === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={active}
                data-testid={`alert-filter-${t.id}`}
                onClick={() => setFilter(t.id)}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-[6px] py-1 text-[12.5px] font-medium transition-colors",
                  active ? "bg-surface text-ink shadow-xs" : "text-ink-secondary hover:text-ink",
                )}
              >
                <span>{t.label}</span>
                <span className="font-mono text-[11px] text-ink-muted tabular-nums">{t.count}</span>
              </button>
            );
          })}
        </div>

        <label className="mt-2.5 flex items-center gap-2 text-[12px] text-ink-muted">
          <span className="shrink-0">Sort by</span>
          <select
            data-testid="case-sort-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortBy)}
            className="h-7 flex-1 rounded-[6px] border border-line bg-canvas px-2 text-[12.5px] text-ink focus:border-accent focus:outline-none"
          >
            <option value="recovery">Recovery Priority (₹ Recoverable)</option>
            <option value="risk">Risk Score</option>
            <option value="recent">Most Recent</option>
          </select>
        </label>

        {alerts.length > 4 && (
          <div className="relative mt-2.5">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by name or ID"
              aria-label="Filter flagged accounts"
              className="h-8 w-full rounded-[6px] border border-line bg-canvas pr-3 pl-8 text-[13px] text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
            />
          </div>
        )}
      </div>

      <div className="desk-scroll min-h-0 flex-1 overflow-y-auto" data-testid="alert-list">
        {loading ? (
          <div className="space-y-3 p-4" data-testid="alert-list-skeleton">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="space-y-2 border-b border-line pb-3 last:border-b-0">
                <div className="flex items-center justify-between">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-5 w-8" />
                </div>
                <Skeleton className="h-3.5 w-44" />
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            testId="alert-list-empty"
            className="h-full py-10"
            icon={<Inbox className="size-5" />}
            title={alerts.length === 0 ? "Queue is clear" : "No matching cases"}
            description={
              alerts.length === 0
                ? "No suspicious accounts detected yet. Simulate a mule ring to test detection."
                : "Try switching tabs or clearing the search filter."
            }
            actions={
              alerts.length === 0 ? (
                <button
                  onClick={onSimulate}
                  className="text-[13px] font-medium text-accent hover:underline"
                >
                  Simulate a mule ring
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="divide-y divide-line">
            {visible.map((a) => {
              const selected = a.alert_id === selectedAlertId;
              const scoreHex = RESOLVED.has(a.status) ? "#4B5563" : TIER_HEX[a.tier];
              const primaryPattern = a.patterns[0] ?? TIER_LABEL[a.tier];

              return (
                <button
                  key={a.alert_id}
                  data-testid={`alert-card-${a.account_id}`}
                  aria-current={selected ? "true" : undefined}
                  onClick={() => onSelect(a)}
                  className={cn(
                    "relative block w-full px-4 py-3.5 text-left transition-colors duration-150",
                    selected ? "bg-accent-soft" : "bg-surface hover:bg-canvas",
                  )}
                >
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 bottom-0 left-0 w-[3px] bg-accent"
                    />
                  )}

                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-semibold text-ink">
                        {a.holder_name ?? "Unknown holder"}
                      </div>
                      <div className="mt-0.5 font-mono text-[12px] text-ink-muted">
                        {a.account_id}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div
                        data-testid={`alert-score-${a.account_id}`}
                        className="font-mono text-[16px] font-semibold leading-none tabular-nums"
                        style={{ color: scoreHex }}
                      >
                        {a.score}
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-ink-muted tabular-nums">
                        {relTime(a.updated_at, now)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <AccountBadges
                      type={a.account_type}
                      receiveOnly={a.is_receive_only}
                      blacklisted={a.is_blacklisted}
                      compact
                      idPrefix={`alert-${a.account_id}`}
                    />
                    <Badge
                      tone={a.recoverable_amount_inr > 0 ? PRIORITY_META[a.recovery_priority].tone : "neutral"}
                      testId={`alert-recoverable-${a.account_id}`}
                      className="shrink-0 px-1.5 py-0 font-mono text-[11px]"
                    >
                      {inr(a.recoverable_amount_inr)} recoverable
                    </Badge>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="truncate text-[12px] text-ink-secondary">
                      {primaryPattern}
                      {a.patterns.length > 1 ? ` +${a.patterns.length - 1}` : ""}
                    </span>
                    {a.status !== "OPEN" && (
                      <Badge tone={STATUS_TONE[a.status]} className="px-1.5 py-0 text-[11px]">
                        {STATUS_LABEL[a.status]}
                      </Badge>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
