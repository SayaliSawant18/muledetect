import { Ban, CheckCircle2, Store, ArrowDownToLine } from "lucide-react";
import type { Features } from "@/lib/types";
import { Surface } from "@/components/ds/primitives";

function Row({ icon, q, a, tone, testId }: { icon: React.ReactNode; q: string; a: string; tone: "safe" | "warn" | "risk" | "neutral"; testId: string }) {
  const color = { safe: "#047857", warn: "#B45309", risk: "#C81E1E", neutral: "#4B5563" }[tone];
  return (
    <div className="flex items-start gap-3 px-6 py-3.5" data-testid={testId}>
      <span className="mt-0.5 shrink-0" style={{ color }}>{icon}</span>
      <div className="min-w-0">
        <div className="text-[13px] font-semibold text-ink">{q}</div>
        <div className="mt-0.5 text-[13px] leading-relaxed" style={{ color }}>{a}</div>
      </div>
    </div>
  );
}

export default function ClassificationCheck({ f }: { f: Features }) {
  const role = f.account_role ?? f.account_type;
  const biz = role === "merchant" || role === "trader";
  const verifiedBiz = biz && f.kyc_level === "full" && !f.is_dormant && !f.is_new && !f.is_blacklisted;
  const out = f.total_outbound_count ?? 0;
  const inn = f.total_inbound_count ?? 0;
  return (
    <Surface className="divide-y divide-line" testId="classification-check">
      <div className="px-6 py-4">
        <h3 className="text-[14px] font-semibold text-ink">Account Classification &amp; Safeguard Check</h3>
        <p className="mt-0.5 text-[12.5px] text-ink-muted">Checked before any action so legitimate customers are not disrupted</p>
      </div>
      <Row
        testId="check-merchant-trader"
        icon={<Store className="size-4" />}
        q="1. Merchant / Trader check"
        tone={verifiedBiz ? "safe" : biz ? "warn" : "neutral"}
        a={
          verifiedBiz
            ? `Verified ${role} account (full KYC, established). Settlement-style fan-in and volume are dampened unless circular flow, a shared device or a watchlist hit appears.`
            : biz
              ? `${role === "trader" ? "Trader" : "Merchant"} account, but not verified for dampening (${f.is_blacklisted ? "watchlist hit" : f.is_new ? "newly opened" : f.is_dormant ? "dormant" : `${f.kyc_level} KYC`}).`
              : `Not a business account: classified as ${role}. No merchant or trader dampening applied.`
        }
      />
      <Row
        testId="check-receive-only"
        icon={<ArrowDownToLine className="size-4" />}
        q="2. Receive-only check (never sends money)"
        tone={f.is_receive_only ? "safe" : "neutral"}
        a={
          f.is_receive_only
            ? `Receive-Only Account: ${inn} inbound, 0 outbound transfers. Cannot be a pass-through layering mule; at most a Potential Recovery Sink.`
            : `Two-way account: ${inn} inbound and ${out} outbound transfers in the live graph.`
        }
      />
      <Row
        testId="check-blacklist"
        icon={f.is_blacklisted ? <Ban className="size-4" /> : <CheckCircle2 className="size-4" />}
        q="3. Blacklist / registry match"
        tone={f.is_blacklisted ? "risk" : "safe"}
        a={
          f.is_blacklisted
            ? `Match: ${f.blacklist_source ?? "watchlist"}${f.blacklist_reason ? `. ${f.blacklist_reason}` : ""}.`
            : "No match in I4C Suspect Registry, bank internal blacklist or RBI caution list."
        }
      />
    </Surface>
  );
}
