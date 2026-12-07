import { useEffect, useRef } from "react";
import { animate } from "animejs";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CheckCircle2, Eye, ShieldCheck } from "lucide-react";
import type { Metrics } from "@/lib/types";
import { inr } from "@/lib/format";
import { Skeleton, Surface } from "@/components/ds/primitives";

function AnimatedRupees({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(value);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || prev.current === value) {
      el.textContent = inr(value);
      prev.current = value;
      return;
    }
    const state = { v: prev.current };
    const anim = animate(state, {
      v: value,
      duration: 500,
      ease: "outCubic",
      onUpdate: () => {
        el.textContent = inr(Math.round(state.v));
      },
    });
    prev.current = value;
    return () => {
      anim.pause();
    };
  }, [value]);

  return (
    <span ref={ref} className="font-mono tabular-nums">
      {inr(value)}
    </span>
  );
}

function ComparisonRow({
  label,
  mtVal,
  staticVal,
  lowerIsBetter = false,
}: {
  label: string;
  mtVal: number;
  staticVal: number;
  lowerIsBetter?: boolean;
}) {
  const max = Math.max(mtVal, staticVal, 1);
  return (
    <div className="space-y-2 py-4 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between text-[13.5px]">
        <span className="font-medium text-ink">{label}</span>
        <span className="text-[12px] text-ink-muted">
          {lowerIsBetter ? "Lower is better" : "Higher is better"}
        </span>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center gap-3">
          <span className="w-28 shrink-0 text-[12.5px] font-medium text-ink">MuleDetect</span>
          <div className="h-2.5 flex-1 overflow-hidden rounded-[6px] bg-subtle">
            <div
              className="h-full rounded-[6px] transition-all duration-300"
              style={{
                width: `${Math.max(mtVal > 0 ? 4 : 0, (mtVal / max) * 100)}%`,
                backgroundColor: lowerIsBetter && mtVal > 0 ? "#C81E1E" : "#1D4ED8",
              }}
            />
          </div>
          <span className="w-10 text-right font-mono text-[13px] font-semibold text-ink tabular-nums">
            {mtVal}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="w-28 shrink-0 text-[12.5px] text-ink-muted">Static ₹50k Rule</span>
          <div className="h-2.5 flex-1 overflow-hidden rounded-[6px] bg-subtle">
            <div
              className="h-full rounded-[6px] bg-[#9CA3AF] transition-all duration-300"
              style={{
                width: `${Math.max(staticVal > 0 ? 4 : 0, (staticVal / max) * 100)}%`,
              }}
            />
          </div>
          <span className="w-10 text-right font-mono text-[13px] text-ink-muted tabular-nums">
            {staticVal}
          </span>
        </div>
      </div>
    </div>
  );
}

function ShadowRow({ label, ours, base, testId }: { label: string; ours: React.ReactNode; base: React.ReactNode; testId: string }) {
  return (
    <div className="grid grid-cols-[1.4fr_1fr_1fr] items-center gap-4 py-3 text-[13.5px]" data-testid={testId}>
      <span className="text-ink">{label}</span>
      <span className="font-mono font-semibold text-ink tabular-nums">{ours}</span>
      <span className="font-mono text-ink-muted tabular-nums">{base}</span>
    </div>
  );
}

function ShadowComparison({ m }: { m: Metrics }) {
  const st = m.comparison.static_rule;
  return (
    <Surface className="p-6" testId="shadow-evaluation-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            <Eye className="size-4 text-ink" aria-hidden="true" />
            Shadow Evaluation &amp; Existing-System Comparison
          </h2>
          <p className="mt-0.5 text-[12.5px] text-ink-muted">
            Value added by the MuleDetect network-graph layer over existing account-level / static systems, measured without touching customers
          </p>
        </div>
        <span
          className={`rounded-[6px] border px-2 py-0.5 text-[12px] font-medium ${m.mode === "SHADOW" ? "border-[#D1D5DB] bg-[#F3F4F6] text-[#1F2937]" : "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"}`}
          data-testid="shadow-panel-mode"
        >
          {m.mode === "SHADOW" ? "Shadow Mode (Read-Only Tap)" : "Enforce Mode"}
        </span>
      </div>
      <div className="mt-4 grid grid-cols-[1.4fr_1fr_1fr] gap-4 border-b border-line pb-2 text-[12px] font-medium text-ink-muted">
        <span>Metric</span>
        <span>MuleDetect Network Graph Layer</span>
        <span>Existing Baseline (static ₹50k rule)</span>
      </div>
      <div className="divide-y divide-line">
        <ShadowRow testId="shadow-row-alerts" label="Shadow alerts generated" ours={m.shadow_alerts} base={`${st.mule_accounts_flagged + st.false_positives} flagged`} />
        <ShadowRow testId="shadow-row-protected" label="Shadow ₹ protected before cash-out" ours={<AnimatedRupees value={m.shadow_would_protect_inr} />} base="₹0 (no network context)" />
        <ShadowRow testId="shadow-row-fp-prevented" label="False positives prevented via account profiling" ours={m.false_positives_prevented} base={`${st.false_positives} false positives`} />
        <ShadowRow testId="shadow-row-rings" label="Mule rings detected" ours={m.comparison.muledetect.rings_detected} base={st.rings_detected} />
        <ShadowRow testId="shadow-row-integration" label="Integration mode" ours={<span className="font-sans text-[13px] font-medium">{m.integration_mode}</span>} base={<span className="font-sans text-[13px]">Inline core-banking rules</span>} />
      </div>
    </Surface>
  );
}

export default function BenchmarksView({ m }: { m?: Metrics }) {
  if (!m) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 p-6" data-testid="impact-loading">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }

  const mt = m.comparison.muledetect;
  const st = m.comparison.static_rule;
  const tierCounts = [
    { key: "ESCALATE", label: "High Risk (80–100)", count: m.alerts_by_tier.ESCALATE ?? 0, color: "#C81E1E" },
    { key: "HOLD", label: "Hold (60–79)", count: m.alerts_by_tier.HOLD ?? 0, color: "#B45309" },
    { key: "MONITOR", label: "Monitor (40–59)", count: m.alerts_by_tier.MONITOR ?? 0, color: "#1D4ED8" },
  ];
  const totalAlerts = tierCounts.reduce((sum, t) => sum + t.count, 0);

  return (
    <div className="desk-scroll min-h-0 flex-1 overflow-y-auto bg-canvas" data-testid="impact-view">
      <div className="mx-auto max-w-6xl space-y-6 p-6">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">
            Detection Benchmarks
          </h1>
          <p className="mt-1 text-[13.5px] text-ink-secondary">
            Live comparison between MuleDetect graph detection and a traditional single-transaction ₹50,000 threshold rule.
          </p>
        </div>

        <ShadowComparison m={m} />

        {/* 3 Clean Headline Metrics */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Surface className="p-5" testId="impact-money-protected">
            <div className="text-[12.5px] font-medium text-ink-muted">Money Protected</div>
            <div className="mt-2 text-[28px] font-semibold leading-none tracking-[-0.02em] text-[#047857]">
              <AnimatedRupees value={m.money_protected} />
            </div>
            <p className="mt-2 text-[12.5px] text-ink-secondary">
              Outbound cash-outs stopped before exiting held or frozen accounts
            </p>
          </Surface>

          <Surface className="p-5" testId="impact-rings">
            <div className="text-[12.5px] font-medium text-ink-muted">Mule Rings Caught</div>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span className="font-mono text-[28px] font-semibold leading-none text-ink tabular-nums">
                {mt.rings_detected}
              </span>
              <span className="text-[13.5px] text-ink-muted">
                vs <strong className="font-mono font-medium text-ink-secondary">{st.rings_detected}</strong> by static rule
              </span>
            </div>
            <p className="mt-2 text-[12.5px] text-ink-secondary">
              Out of {m.rings_simulated} simulated ring{m.rings_simulated === 1 ? "" : "s"} injected this session
            </p>
          </Surface>

          <Surface className="p-5" testId="impact-latency">
            <div className="text-[12.5px] font-medium text-ink-muted">Engine Scoring Latency</div>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span className="font-mono text-[28px] font-semibold leading-none text-ink tabular-nums">
                {m.avg_latency_ms.toFixed(2)} ms
              </span>
              <span className="font-mono text-[12.5px] text-ink-muted">
                p95 {m.p95_latency_ms.toFixed(2)} ms
              </span>
            </div>
            <p className="mt-2 text-[12.5px] text-ink-secondary">
              Target SLA under 50 ms across {m.events_processed.toLocaleString("en-IN")} scored events
            </p>
          </Surface>
        </div>

        {/* Comparison + Latency */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Surface className="p-6" testId="chart-comparison">
            <h2 className="text-[15px] font-semibold text-ink">MuleDetect vs Static ₹50,000 Rule</h2>
            <p className="mt-0.5 text-[12.5px] text-ink-muted">
              Measured across the exact same live and simulated payment stream
            </p>

            <div className="mt-5 divide-y divide-line">
              <ComparisonRow
                label="Mule rings detected"
                mtVal={mt.rings_detected}
                staticVal={st.rings_detected}
              />
              <ComparisonRow
                label="Mule accounts flagged"
                mtVal={mt.mule_accounts_flagged}
                staticVal={st.mule_accounts_flagged}
              />
              <ComparisonRow
                label="False positives on benign customers"
                mtVal={mt.false_positives}
                staticVal={st.false_positives}
                lowerIsBetter
              />
            </div>
          </Surface>

          <Surface className="flex flex-col p-6" testId="chart-latency">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-ink">Per-Event Scoring Latency</h2>
                <p className="mt-0.5 text-[12.5px] text-ink-muted">
                  Milliseconds per transaction (last 30 scored events)
                </p>
              </div>
              <span className="font-mono text-[12px] font-medium text-[#047857]">50 ms SLA</span>
            </div>

            <div className="mt-5 h-[220px] w-full">
              {m.latency_history.length === 0 ? (
                <div
                  className="flex h-full items-center justify-center rounded-[6px] border border-dashed border-line text-[13px] text-ink-muted"
                  data-testid="latency-empty"
                >
                  Start the live stream or simulate a ring to measure real-time scoring latency.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={m.latency_history} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid stroke="#E2E6EC" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="index"
                      tick={{ fill: "#6B7280", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: "#6B7280", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      domain={[0, (max: number) => Math.max(55, Math.ceil(max))]}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#FFFFFF",
                        border: "1px solid #E2E6EC",
                        borderRadius: "6px",
                        fontSize: "12px",
                        boxShadow: "0 4px 12px rgba(17,24,39,0.08)",
                      }}
                      formatter={(val) => [
                        typeof val === "number" ? `${val.toFixed(2)} ms` : String(val ?? ""),
                        "Latency",
                      ]}
                      labelFormatter={(l) => `Event #${l}`}
                    />
                    <ReferenceLine
                      y={50}
                      stroke="#047857"
                      strokeDasharray="4 4"
                      strokeWidth={1.25}
                    />
                    <Area
                      type="monotone"
                      dataKey="latency_ms"
                      stroke="#1D4ED8"
                      strokeWidth={2}
                      fill="#EFF6FF"
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </Surface>
        </div>

        {/* Alert Distribution + False Positive Protection */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Surface className="p-6" testId="chart-tiers">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[15px] font-semibold text-ink">Alert Distribution by Tier</h2>
              <span className="font-mono text-[13px] font-semibold text-ink tabular-nums">
                {totalAlerts} total
              </span>
            </div>

            {totalAlerts === 0 ? (
              <p className="mt-4 text-[13px] text-ink-muted">
                No alerts generated yet. Simulate a mule ring to inspect tier routing.
              </p>
            ) : (
              <div className="mt-5 space-y-4">
                <div className="flex h-3 w-full overflow-hidden rounded-[6px] bg-subtle">
                  {tierCounts.map((t) =>
                    t.count > 0 ? (
                      <div
                        key={t.key}
                        style={{
                          width: `${(t.count / totalAlerts) * 100}%`,
                          backgroundColor: t.color,
                        }}
                        title={`${t.label}: ${t.count}`}
                      />
                    ) : null,
                  )}
                </div>

                <div className="divide-y divide-line">
                  {tierCounts.map((t) => (
                    <div key={t.key} className="flex items-center justify-between py-2.5 text-[13px]">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="size-2.5 rounded-full"
                          style={{ backgroundColor: t.color }}
                          aria-hidden="true"
                        />
                        <span className="text-ink">{t.label}</span>
                      </div>
                      <span className="font-mono font-semibold text-ink tabular-nums">
                        {t.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Surface>

          <Surface className="p-6" testId="callout-false-positive">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-[#047857]" aria-hidden="true" />
              <h2 className="text-[15px] font-semibold text-ink">
                Why Merchants and Salary Accounts Stay Safe
              </h2>
            </div>

            <ul className="mt-4 space-y-3 text-[13.5px] leading-relaxed text-ink-secondary">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#047857]" aria-hidden="true" />
                <span>
                  A busy kirana store receiving 20 small UPI payments scores only Fan-In (+10, Normal) because funds remain in the account rather than leaving immediately.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#047857]" aria-hidden="true" />
                <span>
                  A <span className="font-mono font-medium text-ink">₹65,000</span> salary credit left untouched scores 0, whereas a static ₹50,000 threshold falsely alerts on both employer and employee.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#047857]" aria-hidden="true" />
                <span>
                  Dormancy and minimal-KYC points apply only alongside an active behavioral signal, and outbound holds never block inbound UPI credits.
                </span>
              </li>
            </ul>
          </Surface>
        </div>
      </div>
    </div>
  );
}
