import { useState } from "react";
import { Activity, Play, Search, ShieldOff, Square } from "lucide-react";
import type { TransactionView } from "@/lib/types";
import { SOURCE_META, clock, inr } from "@/lib/format";
import { Badge, Button, EmptyState, Surface, cn } from "@/components/ds/primitives";

type FeedFilter = "all" | "flagged" | "blocked";

export default function LiveFeedView({
  txns,
  streaming,
  streamBusy,
  onToggleStream,
  onInspectAccount,
}: {
  txns: TransactionView[];
  streaming: boolean;
  streamBusy: boolean;
  onToggleStream: () => void;
  onInspectAccount: (accountId: string) => void;
}) {
  const [filter, setFilter] = useState<FeedFilter>("all");
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();
  const rows = txns.filter((t) => {
    if (filter === "flagged" && t.source === "benign") return false;
    if (filter === "blocked" && !t.blocked) return false;
    if (!q) return true;
    return (
      t.from_account.toLowerCase().includes(q) ||
      t.to_account.toLowerCase().includes(q) ||
      (t.from_name ?? "").toLowerCase().includes(q) ||
      (t.to_name ?? "").toLowerCase().includes(q) ||
      t.channel.toLowerCase().includes(q)
    );
  });

  return (
    <div className="desk-scroll min-h-0 flex-1 overflow-y-auto bg-canvas" data-testid="txn-feed-panel">
      <div className="mx-auto max-w-6xl space-y-6 p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">
              Live Payment Ledger
            </h1>
            <p className="mt-1 text-[13.5px] text-ink-secondary">
              Real-time UPI, IMPS, and NEFT transfers evaluated by the graph engine. Click any row to inspect the sender account.
            </p>
          </div>

          <Button
            variant={streaming ? "secondary" : "primary"}
            size="md"
            loading={streamBusy}
            onClick={onToggleStream}
          >
            {streaming ? <Square className="size-3.5 fill-current" /> : <Play className="size-3.5 fill-current" />}
            {streaming ? "Pause Stream" : "Start Live Stream"}
          </Button>
        </div>

        <Surface className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
            <div className="flex rounded-[6px] bg-subtle p-1" role="tablist">
              {(
                [
                  ["all", "All transfers"],
                  ["flagged", "Ring transfers"],
                  ["blocked", "Blocked"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={filter === id}
                  onClick={() => setFilter(id)}
                  className={cn(
                    "rounded-[6px] px-3 py-1 text-[12.5px] font-medium transition-colors",
                    filter === id ? "bg-surface text-ink shadow-xs" : "text-ink-secondary hover:text-ink",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-muted" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search account, name, or rail"
                aria-label="Search transactions"
                className="h-8 w-full rounded-[6px] border border-line bg-canvas pr-3 pl-8 text-[13px] text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
              />
            </div>
          </div>

          {rows.length === 0 ? (
            <EmptyState
              testId="txn-feed-empty"
              icon={<Activity className="size-5" />}
              title={txns.length === 0 ? "No recent transfers yet" : "No transfers match your filter"}
              description={
                txns.length === 0
                  ? "Start the live synthetic UPI/IMPS stream or simulate a mule ring to watch events arrive in real time."
                  : "Adjust the classification tab or clear the search field to see all recent transfers."
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]" data-testid="txn-feed-table">
                <thead>
                  <tr className="border-b border-line bg-subtle/60 text-[12px] font-medium text-ink-muted">
                    <th className="px-4 py-2.5">Time</th>
                    <th className="px-4 py-2.5">Sender</th>
                    <th className="px-4 py-2.5">Recipient</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                    <th className="px-4 py-2.5">Rail</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((t) => {
                    const meta = SOURCE_META[t.source];
                    return (
                      <tr
                        key={t.txn_id}
                        data-testid={`txn-row-${t.txn_id}`}
                        onClick={() => onInspectAccount(t.from_account)}
                        className={cn(
                          "cursor-pointer transition-colors",
                          t.blocked ? "bg-[#FEF2F2]/70 hover:bg-[#FEF2F2]" : "hover:bg-canvas",
                        )}
                      >
                        <td className="px-4 py-3 font-mono text-[12px] text-ink-muted tabular-nums">
                          {clock(t.timestamp)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-ink">{t.from_name ?? "Unknown"}</div>
                          <div className="font-mono text-[11.5px] text-ink-muted">{t.from_account}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-ink">{t.to_name ?? "Unknown"}</div>
                          <div className="font-mono text-[11.5px] text-ink-muted">{t.to_account}</div>
                        </td>
                        <td
                          className={cn(
                            "px-4 py-3 text-right font-mono font-semibold tabular-nums",
                            t.blocked ? "text-[#C81E1E] line-through" : "text-ink",
                          )}
                        >
                          {inr(t.amount)}
                        </td>
                        <td className="px-4 py-3 font-mono text-[12px] text-ink-secondary">
                          {t.channel}
                        </td>
                        <td className="px-4 py-3">
                          {t.blocked ? (
                            <Badge tone="high" testId={`txn-blocked-${t.txn_id}`}>
                              <ShieldOff className="size-3" aria-hidden="true" />
                              Blocked
                            </Badge>
                          ) : (
                            <Badge tone={meta.tone}>{meta.label}</Badge>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
}
