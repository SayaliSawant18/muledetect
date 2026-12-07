import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Timer } from "lucide-react";
import { apiGet } from "@/lib/api";
import type { FundTrace } from "@/lib/types";
import { PRIORITY_META, inr } from "@/lib/format";
import { Badge, Skeleton, Surface, cn } from "@/components/ds/primitives";
import AccountBadges from "@/components/AccountBadges";

const CLASS_META = {
  recoverable: { label: "Recoverable", tone: "safe" as const },
  at_risk: { label: "At risk (moving)", tone: "hold" as const },
  exited: { label: "Exited", tone: "neutral" as const },
};

function Kpi({ label, value, color, testId }: { label: string; value: number; color: string; testId: string }) {
  return (
    <div className="min-w-0 flex-1 px-5 py-4" data-testid={testId}>
      <div className="text-[12px] text-ink-muted">{label}</div>
      <div className="mt-1 font-mono text-[18px] font-semibold tabular-nums" style={{ color }}>
        {inr(value)}
      </div>
    </div>
  );
}

export function useFundTrace(alertId: string | null | undefined) {
  return useQuery({
    queryKey: ["fund-trace", alertId],
    queryFn: () => apiGet<FundTrace>(`/alerts/${alertId}/fund-trace`),
    enabled: !!alertId,
    refetchInterval: 4000,
    retry: false,
  });
}

export default function FundTracePanel({ alertId, onSelect }: { alertId: string; onSelect: (id: string) => void }) {
  const { data: t, isLoading } = useFundTrace(alertId);
  if (isLoading || !t) return <Skeleton className="h-48 w-full" />;
  const p = PRIORITY_META[t.recovery_priority];
  const arrow = <ArrowRight className="hidden size-4 shrink-0 self-center text-ink-muted sm:block" aria-hidden="true" />;

  return (
    <Surface testId="fund-trace-panel">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-6 py-4">
        <div>
          <h3 className="text-[14px] font-semibold text-ink">Fund Trace &amp; Recovery</h3>
          <p className="mt-0.5 text-[12.5px] text-ink-muted">
            Suspicious inflow traced forward up to 4 hops. Freeze the top targets first to save the most money.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={p.tone} testId="recovery-priority-badge">Priority: {p.label}</Badge>
          <Badge tone={t.golden_hour_active ? "high" : "neutral"} testId="golden-hour-indicator">
            <Timer className="size-3" aria-hidden="true" />
            {t.golden_hour_active ? `Golden Hour: ${Math.max(0, Math.round(60 - t.minutes_since_first_inflow))}m left` : `${Math.round(t.minutes_since_first_inflow)}m since inflow`}
          </Badge>
        </div>
      </div>

      <div className="flex flex-col divide-y divide-line border-b border-line sm:flex-row sm:divide-y-0">
        <Kpi label="Suspicious inflow" value={t.total_traced_inflow_inr} color="#111827" testId="kpi-suspicious-inflow" />
        {arrow}
        <Kpi label="Potentially recoverable" value={t.recoverable_amount_inr} color="#047857" testId="kpi-recoverable" />
        {arrow}
        <Kpi label="At risk (moving)" value={t.at_risk_layering_inr} color="#B45309" testId="kpi-at-risk" />
        {arrow}
        <Kpi label="Exited / unrecoverable" value={t.exited_unrecoverable_inr} color="#6B7280" testId="kpi-exited" />
      </div>

      <div className="px-6 py-4">
        <div className="mb-3 flex items-baseline justify-between">
          <span className="text-[13px] font-semibold text-ink">Recovery targets</span>
          <span className="font-mono text-[12px] text-ink-muted tabular-nums" data-testid="recovery-rate">
            {t.recovery_rate_pct.toFixed(1)}% recoverable, {t.active_trails} active trail{t.active_trails === 1 ? "" : "s"}
          </span>
        </div>
        {t.recovery_targets.length === 0 ? (
          <p className="text-[13px] text-ink-muted">No downstream balances traced yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px]" data-testid="recovery-targets-table">
              <thead className="text-ink-muted">
                <tr className="border-b border-line">
                  <th className="py-2 pr-3 font-medium">Hop</th>
                  <th className="py-2 pr-3 font-medium">Account</th>
                  <th className="py-2 pr-3 font-medium">Profile</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 text-right font-medium">Est. held</th>
                  <th className="py-2 text-right font-medium">Elapsed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {t.recovery_targets.map((r) => (
                  <tr key={r.account_id} data-testid={`recovery-target-${r.account_id}`}>
                    <td className="py-2 pr-3 font-mono text-ink">{r.hop === 0 ? "Subject" : `Hop ${r.hop}`}</td>
                    <td className="py-2 pr-3">
                      <button onClick={() => onSelect(r.account_id)} className="text-left hover:text-accent">
                        <div className="font-medium text-ink">{r.holder_name}</div>
                        <div className="font-mono text-[11.5px] text-ink-muted">{r.account_id}</div>
                      </button>
                    </td>
                    <td className="py-2 pr-3">
                      <AccountBadges type={r.account_type} receiveOnly={r.is_receive_only} blacklisted={r.is_blacklisted} compact idPrefix={`rt-${r.account_id}`} />
                    </td>
                    <td className="py-2 pr-3">
                      <Badge tone={CLASS_META[r.classification].tone} className="px-1.5 py-0 text-[11px]">
                        {CLASS_META[r.classification].label}
                      </Badge>
                      <span className="ml-1.5 capitalize text-ink-muted">{r.status}</span>
                    </td>
                    <td className="py-2 pr-3 text-right font-mono font-semibold text-ink tabular-nums">{inr(r.held_inr)}</td>
                    <td className={cn("py-2 text-right font-mono tabular-nums", r.golden_hour ? "text-[#C81E1E]" : "text-ink-muted")}>
                      {Math.round(r.minutes_elapsed)}m{r.golden_hour ? " · GH" : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Surface>
  );
}
