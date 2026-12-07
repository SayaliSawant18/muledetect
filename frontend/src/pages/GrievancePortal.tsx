import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, FileText, Search, ShieldCheck, TicketCheck } from "lucide-react";
import { apiGet, apiPost, describeApiError } from "@/lib/api";
import type { GrievanceCategory, GrievancePublic, LookupResult } from "@/lib/types";
import { GRIEVANCE_CATEGORY, GRIEVANCE_STATUS, RESTRICTION_META, countdown } from "@/lib/format";
import { Badge, BrandMark, Button, ErrorBanner, Surface } from "@/components/ds/primitives";

const inputCls =
  "h-10 w-full rounded-[6px] border border-line-strong bg-surface px-3 text-[14px] text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none";

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function TicketCard({ g, now }: { g: GrievancePublic; now: number }) {
  const meta = GRIEVANCE_STATUS[g.status];
  const left = new Date(g.sla_deadline).getTime() - now;
  const open = g.status === "SUBMITTED" || g.status === "UNDER_REVIEW";
  return (
    <div className="rounded-[6px] border border-line bg-surface p-4" data-testid={`ticket-${g.grievance_id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[14px] font-semibold text-ink">{g.grievance_id}</span>
        <Badge tone={meta.tone} testId={`ticket-status-${g.grievance_id}`}>{meta.label}</Badge>
      </div>
      <div className="mt-2 text-[13px] text-ink-secondary">{GRIEVANCE_CATEGORY[g.category]}</div>
      {open && (
        <div className="mt-3 flex items-center gap-2 text-[13px] text-[#92400E]" data-testid="ticket-sla-countdown">
          <Clock className="size-4 text-[#B45309]" aria-hidden="true" />
          {left > 0 ? (
            <span>
              Bank response due in <strong className="font-mono tabular-nums">{countdown(left)}</strong>
            </span>
          ) : (
            <span>Response window passed. Your case has been escalated to a senior officer.</span>
          )}
        </div>
      )}
      {g.resolution_note && <p className="mt-2 text-[13px] text-ink">Bank note: {g.resolution_note}</p>}
    </div>
  );
}

export type Verification = { registered_contact_last4?: string; otp_demo_code?: string };

function LookupPanel({ onFound }: { onFound: (r: LookupResult, v: Verification) => void }) {
  const [ref, setRef] = useState("");
  const [method, setMethod] = useState<"last4" | "otp">("last4");
  const [code, setCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const need = method === "last4" ? 4 : 6;
  const v: Verification = method === "last4" ? { registered_contact_last4: code } : { otp_demo_code: code };
  const m = useMutation({
    mutationFn: () => apiPost<LookupResult>("/grievances/lookup", { reference: ref.trim(), ...v }),
    onSuccess: (r) => onFound(r, v),
  });
  const ready = ref.trim().length >= 3 && code.length === need;
  return (
    <Surface className="p-6">
      <h2 className="text-[15px] font-semibold text-ink">1. Check your account status</h2>
      <p className="mt-1 text-[13px] text-ink-secondary">Enter your account number (e.g. ACC-2001) or the case reference from the bank SMS, then verify it is you.</p>
      <form
        className="mt-4 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) m.mutate();
        }}
      >
        <input data-testid="portal-reference-input" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="ACC-2001 or ALT-..." className={inputCls} />
        <div className="flex gap-1 rounded-[6px] bg-subtle p-0.5 text-[12.5px]" role="group" aria-label="Verification method">
          {(["last4", "otp"] as const).map((k) => (
            <button key={k} type="button" data-testid={`verify-method-${k}`} aria-pressed={method === k}
              onClick={() => { setMethod(k); setCode(""); }}
              className={`h-8 flex-1 rounded-[6px] font-medium ${method === k ? "bg-surface text-ink shadow-sm" : "text-ink-secondary"}`}>
              {k === "last4" ? "Last 4 digits of registered mobile" : "One-time SMS code"}
            </button>
          ))}
        </div>
        {method === "otp" && (
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <Button type="button" variant="secondary" size="sm" disabled={ref.trim().length < 3} onClick={() => setOtpSent(true)} data-testid="send-otp-button">
              {otpSent ? "Resend code" : "Send code to registered mobile"}
            </Button>
            {otpSent && (
              <span className="rounded-[6px] border border-[#FDE68A] bg-[#FFFBEB] px-2 py-1 text-[#92400E]" data-testid="demo-otp-hint">
                Demo only: no real SMS is sent. Use simulated OTP <strong className="font-mono">123456</strong>.
              </span>
            )}
          </div>
        )}
        <div className="flex gap-2">
          <input data-testid="portal-verification-input" value={code} inputMode="numeric" maxLength={need}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, need))}
            placeholder={method === "last4" ? "e.g. 4821" : "6-digit code"} className={inputCls} />
          <Button type="submit" variant="primary" size="md" className="h-10" disabled={!ready} loading={m.isPending} data-testid="portal-lookup-button">
            <Search className="size-4" aria-hidden="true" />
            Check
          </Button>
        </div>
      </form>
      {m.isError && <div className="mt-3"><ErrorBanner testId="portal-lookup-error" title="Could not verify" detail={describeApiError(m.error, "look up this reference")} /></div>}
    </Surface>
  );
}

function StatusPanel({ r, now }: { r: LookupResult; now: number }) {
  const meta = RESTRICTION_META[r.restriction_status];
  return (
    <Surface className="p-6" testId="portal-status-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-mono text-[13px] text-ink-muted">{r.account_id}</div>
          <div className="text-[16px] font-semibold text-ink">{r.holder_name_masked}</div>
        </div>
        <Badge tone={meta.tone} testId="portal-restriction-status">{meta.label}</Badge>
      </div>
      <p className="mt-4 text-[14px] leading-relaxed text-ink" data-testid="portal-plain-reason">{r.plain_reason}</p>
      <div className="mt-4 flex flex-wrap gap-4 text-[13px] text-ink-secondary">
        <span className="flex items-center gap-1.5">
          <CheckCircle2 className="size-4 text-[#047857]" aria-hidden="true" />
          {r.inbound_credits_open ? "Incoming payments are working" : "Incoming payments paused"}
        </span>
        <span className="flex items-center gap-1.5">
          <Clock className="size-4 text-ink-muted" aria-hidden="true" />
          Fast-track review within {r.review_sla_hours} hours
        </span>
      </div>
      {r.grievances.length > 0 && (
        <div className="mt-5 space-y-2">
          <div className="text-[13px] font-medium text-ink">Your review requests</div>
          {r.grievances.map((g) => <TicketCard key={g.grievance_id} g={g} now={now} />)}
        </div>
      )}
    </Surface>
  );
}

function AppealForm({ reference, verification, onSubmitted }: { reference: string; verification: Verification; onSubmitted: (g: GrievancePublic) => void }) {
  const [form, setForm] = useState({ customer_name: "", contact_info: "", category: "LEGITIMATE_MERCHANT_SETTLEMENT" as GrievanceCategory, explanation: "", supporting_reference: "" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  const m = useMutation({
    mutationFn: () => apiPost<GrievancePublic>("/grievances", { reference, ...verification, ...form, supporting_reference: form.supporting_reference || null }),
    onSuccess: onSubmitted,
  });
  const valid = form.customer_name.length >= 2 && form.contact_info.length >= 5 && form.explanation.length >= 10;
  return (
    <Surface className="p-6" testId="portal-appeal-form">
      <h2 className="text-[15px] font-semibold text-ink">2. Request a review</h2>
      <p className="mt-1 text-[13px] text-ink-secondary">Tell us why these transfers were genuine. A bank officer, not a machine, makes the decision.</p>
      <form className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (valid) m.mutate(); }}>
        <input data-testid="appeal-name-input" className={inputCls} placeholder="Full name" value={form.customer_name} onChange={set("customer_name")} />
        <input data-testid="appeal-contact-input" className={inputCls} placeholder="Mobile or email" value={form.contact_info} onChange={set("contact_info")} />
        <select data-testid="appeal-category-select" className={inputCls} value={form.category} onChange={set("category")}>
          {Object.entries(GRIEVANCE_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input data-testid="appeal-reference-input" className={inputCls} placeholder="Invoice / UTR / receipt number" value={form.supporting_reference} onChange={set("supporting_reference")} />
        <textarea data-testid="appeal-explanation-input" className={`${inputCls} h-28 py-2 sm:col-span-2`} placeholder="Explain the transfers (at least 10 characters)" value={form.explanation} onChange={set("explanation")} />
        {m.isError && <div className="sm:col-span-2"><ErrorBanner title="Could not submit" detail={describeApiError(m.error, "submit your review request")} /></div>}
        <div className="sm:col-span-2">
          <Button type="submit" variant="primary" size="md" disabled={!valid} loading={m.isPending} data-testid="appeal-submit-button">
            <FileText className="size-4" aria-hidden="true" />
            Submit review request
          </Button>
        </div>
      </form>
    </Surface>
  );
}

function TrackPanel({ ticketId, setTicketId, now }: { ticketId: string; setTicketId: (s: string) => void; now: number }) {
  const [input, setInput] = useState(ticketId);
  useEffect(() => setInput(ticketId), [ticketId]);
  const q = useQuery({
    queryKey: ["ticket", ticketId],
    queryFn: () => apiGet<GrievancePublic>(`/grievances/${ticketId}`),
    enabled: ticketId.length > 4,
    refetchInterval: 5000,
    retry: false,
  });
  return (
    <Surface className="p-6" testId="portal-track-panel">
      <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
        <TicketCheck className="size-4 text-accent" aria-hidden="true" />
        Track a ticket
      </h2>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); setTicketId(input.trim().toUpperCase()); }}>
        <input data-testid="track-ticket-input" className={inputCls} placeholder="GRV-XXXXXXXX" value={input} onChange={(e) => setInput(e.target.value)} />
        <Button type="submit" variant="secondary" size="md" className="h-10" data-testid="track-ticket-button">Track</Button>
      </form>
      <div className="mt-3">
        {q.data && <TicketCard g={q.data} now={now} />}
        {q.isError && <p className="text-[13px] text-[#C81E1E]">No ticket found with that number.</p>}
      </div>
    </Surface>
  );
}

export default function GrievancePortal() {
  const now = useNow();
  const [result, setResult] = useState<LookupResult | null>(null);
  const [verification, setVerification] = useState<Verification>({});
  const [ticketId, setTicketId] = useState("");
  const [submitted, setSubmitted] = useState<GrievancePublic | null>(null);

  return (
    <div className="desk-scroll h-svh overflow-y-auto bg-canvas" data-testid="grievance-portal">
      <header className="flex h-14 items-center justify-between border-b border-line bg-surface px-6">
        <div className="flex items-center gap-2.5">
          <BrandMark className="size-6" />
          <span className="text-[15px] font-semibold text-ink">Account Review Centre</span>
        </div>
        <Link to="/sign-in" className="text-[13px] font-medium text-ink-secondary hover:text-ink" data-testid="portal-staff-link">
          Bank staff sign in
        </Link>
      </header>
      <div className="mx-auto max-w-3xl space-y-5 p-6">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Payment paused or account flagged?</h1>
          <p className="mt-1 flex items-start gap-2 text-[14px] text-ink-secondary">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#047857]" aria-hidden="true" />
            Genuine customers get a fast, fair review. No account is ever frozen without a bank officer&apos;s approval.
          </p>
        </div>
        <LookupPanel onFound={(r, v) => { setResult(r); setVerification(v); setSubmitted(null); }} />
        {result && <StatusPanel r={result} now={now} />}
        {result && result.restriction_status !== "NO_RESTRICTION" && !submitted && (
          <AppealForm reference={result.account_id} verification={verification} onSubmitted={(g) => { setSubmitted(g); setTicketId(g.grievance_id); }} />
        )}
        {submitted && (
          <Surface className="border-[#A7F3D0] bg-[#ECFDF5] p-5" testId="appeal-success">
            <div className="text-[14px] font-semibold text-[#065F46]">Review request received</div>
            <p className="mt-1 text-[13.5px] text-[#065F46]">
              Your ticket number is <strong className="font-mono" data-testid="appeal-ticket-id">{submitted.grievance_id}</strong>. Keep it to track progress below.
            </p>
          </Surface>
        )}
        <TrackPanel ticketId={ticketId} setTicketId={setTicketId} now={now} />
      </div>
    </div>
  );
}
