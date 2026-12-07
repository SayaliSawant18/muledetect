import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Inbox, Lock, ShieldAlert, XCircle } from "lucide-react";
import { apiGet, apiPost, describeApiError } from "@/lib/api";
import type { ApprovalRequest, DecisionResult, Me } from "@/lib/types";
import { APPROVAL_LABEL, PRIORITY_META, inr, relTime } from "@/lib/format";
import { Badge, Button, EmptyState, Surface, cn } from "@/components/ds/primitives";
import AccountBadges from "@/components/AccountBadges";

const STATUS_TONE = { PENDING: "hold", APPROVED: "frozen", REJECTED: "safe" } as const;

function DecisionForm({ a, me }: { a: ApprovalRequest; me?: Me }) {
  const qc = useQueryClient();
  const [name, setName] = useState(me?.name ?? "");
  const [note, setNote] = useState("");
  useEffect(() => setName(me?.name ?? ""), [me?.name, a.approval_id]);
  const own = me?.user_id === a.requested_by_user_id;
  const m = useMutation({
    mutationFn: (decision: "approve" | "reject") =>
      apiPost<DecisionResult>(`/approvals/${a.approval_id}/decide`, {
        decision,
        authorizer_name: name.trim(),
        authorizer_role: me?.role_label ?? "Bank-Authorized Officer",
        note: note.trim(),
      }),
    onSuccess: (r) => {
      if (r.approval.status === "APPROVED") toast.success(`Approved: ${r.frozen_accounts.length} account(s) restricted`, { description: r.frozen_accounts.join(", ") });
      else toast(`Request ${a.approval_id} rejected. Accounts remain unfrozen.`);
      qc.invalidateQueries();
    },
    onError: (err) => toast.error("Decision failed", { description: describeApiError(err, "record the decision") }),
  });

  if (!me?.can_approve)
    return <p className="text-[13px] text-ink-secondary" data-testid="checker-only-note">Only a Bank-Authorized Officer (Checker) can approve or reject. Your role: {me?.role_label ?? "Investigator"}.</p>;
  if (own) return <p className="text-[13px] text-[#B45309]" data-testid="own-request-note">You raised this request. Maker-checker rules require a different officer to decide it.</p>;
  return (
    <div className="space-y-3" data-testid="checker-decision-form">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input data-testid="authorizer-name-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Authorizer name" className="h-9 rounded-[6px] border border-line-strong px-3 text-[13px] focus:border-accent focus:outline-none" />
        <input data-testid="decision-note-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Decision note" className="h-9 rounded-[6px] border border-line-strong px-3 text-[13px] focus:border-accent focus:outline-none" />
      </div>
      <div className="flex gap-2">
        <Button variant="dark" size="md" disabled={name.trim().length < 2} loading={m.isPending && m.variables === "approve"} onClick={() => m.mutate("approve")} data-testid="approve-freeze-button">
          <Lock className="size-3.5" aria-hidden="true" />
          {a.action_type === "EXTEND_HOLD" ? "Approve & Extend Hold" : "Approve & Freeze"}
        </Button>
        <Button variant="secondary" size="md" disabled={name.trim().length < 2} loading={m.isPending && m.variables === "reject"} onClick={() => m.mutate("reject")} data-testid="reject-request-button">
          <XCircle className="size-3.5" aria-hidden="true" />
          Reject Request
        </Button>
      </div>
    </div>
  );
}

function ApprovalDetail({ a, me, onOpenCase }: { a: ApprovalRequest; me?: Me; onOpenCase: (accountId: string) => void }) {
  const snap = a.recovery_snapshot;
  const warned = a.target_profiles.filter((p) => p.warnings.length > 0);
  return (
    <div className="space-y-4" data-testid="approval-detail">
      <Surface className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-mono text-[12.5px] text-ink-muted">{a.approval_id} · case {a.alert_id}</div>
            <h2 className="text-[18px] font-semibold text-ink">{APPROVAL_LABEL[a.action_type]}: {a.target_accounts.length} account{a.target_accounts.length === 1 ? "" : "s"}</h2>
          </div>
          <Badge tone={STATUS_TONE[a.status]} testId="approval-status-badge">{a.status}</Badge>
        </div>
        <p className="mt-3 text-[13.5px] text-ink-secondary">Requested by <strong className="text-ink">{a.requested_by}</strong> on {new Date(a.requested_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })} IST</p>
        <blockquote className="mt-2 border-l-2 border-accent pl-3 text-[13.5px] text-ink" data-testid="approval-justification">{a.justification_note}</blockquote>
        <p className="mt-3 text-[13px] text-ink-secondary" data-testid="approval-evidence">{a.evidence_summary}</p>
        <button onClick={() => onOpenCase(a.account_id)} className="mt-2 text-[13px] font-medium text-accent hover:underline" data-testid="approval-open-case">Open full case evidence</button>
        {a.reviewed_by && (
          <p className="mt-3 text-[13px] text-ink" data-testid="approval-review">Decided by {a.reviewed_by} ({a.reviewed_by_role}){a.decision_note ? `: ${a.decision_note}` : ""}</p>
        )}
      </Surface>

      {snap?.recovery_priority && (
        <Surface className="grid grid-cols-2 divide-x divide-line sm:grid-cols-4" testId="approval-recovery-snapshot">
          {[
            ["Traced inflow", snap.total_traced_inflow_inr ?? 0],
            ["Recoverable", snap.recoverable_amount_inr ?? 0],
            ["At risk", snap.at_risk_layering_inr ?? 0],
            ["Exited", snap.exited_unrecoverable_inr ?? 0],
          ].map(([l, v]) => (
            <div key={l as string} className="px-4 py-3">
              <div className="text-[12px] text-ink-muted">{l}</div>
              <div className="font-mono text-[15px] font-semibold text-ink tabular-nums">{inr(v as number)}</div>
            </div>
          ))}
        </Surface>
      )}

      <Surface className="p-6">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-[14px] font-semibold text-ink">Linked account classification</h3>
          {warned.length > 0 && <Badge tone="hold" testId="approval-warning-count">{warned.length} need care</Badge>}
        </div>
        <div className="space-y-1.5">
          {a.target_profiles.map((p) => (
            <div key={p.account_id} className={cn("flex flex-wrap items-center justify-between gap-2 rounded-[6px] border px-3 py-2", p.warnings.length ? "border-[#FDE68A] bg-[#FFFBEB]" : "border-line")} data-testid={`approval-target-${p.account_id}`}>
              <div>
                <span className="font-mono text-[12.5px] font-medium text-ink">{p.account_id}</span>
                <span className="ml-2 text-[12.5px] text-ink-secondary">{p.holder_name}</span>
                {p.warnings.map((w) => <div key={w} className="text-[11.5px] text-[#B45309]">{w}</div>)}
              </div>
              <AccountBadges type={p.account_type} receiveOnly={p.is_receive_only} blacklisted={p.is_blacklisted} blacklistSource={p.blacklist_source} compact idPrefix={`ap-${p.account_id}`} />
            </div>
          ))}
        </div>
      </Surface>

      {a.status === "PENDING" && <Surface className="p-6"><DecisionForm a={a} me={me} /></Surface>}
    </div>
  );
}

export default function ApprovalsView({ me, onOpenCase, now }: { me?: Me; onOpenCase: (accountId: string) => void; now: number }) {
  const q = useQuery({ queryKey: ["approvals"], queryFn: () => apiGet<ApprovalRequest[]>("/approvals"), refetchInterval: 3000 });
  const [selId, setSelId] = useState<string | null>(null);
  const list = q.data ?? [];
  const sel = list.find((a) => a.approval_id === selId) ?? list.find((a) => a.status === "PENDING") ?? list[0];

  return (
    <main className="flex min-h-0 flex-1 overflow-hidden" data-testid="approvals-view">
      <aside className="desk-scroll w-[340px] shrink-0 overflow-y-auto border-r border-line bg-surface">
        <div className="border-b border-line px-4 py-4">
          <h2 className="flex items-center gap-2 text-[14px] font-semibold text-ink"><ShieldAlert className="size-4 text-accent" aria-hidden="true" />Approvals Queue</h2>
          <p className="mt-0.5 text-[12px] text-ink-muted">Maker requests awaiting a Bank-Authorized Checker</p>
        </div>
        {list.length === 0 ? (
          <EmptyState testId="approvals-empty" icon={<Inbox className="size-5" />} title="No freeze requests" description="Requests raised from a case appear here for Checker review." />
        ) : (
          <div className="divide-y divide-line">
            {list.map((a) => (
              <button key={a.approval_id} onClick={() => setSelId(a.approval_id)} data-testid={`approval-card-${a.approval_id}`}
                className={cn("block w-full px-4 py-3 text-left transition-colors", sel?.approval_id === a.approval_id ? "bg-accent-soft" : "hover:bg-canvas")}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[12.5px] font-semibold text-ink">{a.account_id}</span>
                  <Badge tone={STATUS_TONE[a.status]} className="px-1.5 py-0 text-[11px]">{a.status}</Badge>
                </div>
                <div className="mt-1 text-[12.5px] text-ink-secondary">{APPROVAL_LABEL[a.action_type]} · {a.target_accounts.length} accts</div>
                <div className="mt-1 flex items-center justify-between text-[11.5px] text-ink-muted">
                  <span>{a.requested_by}</span>
                  <span className="font-mono">{relTime(a.requested_at, now)}</span>
                </div>
                {a.recovery_snapshot?.recovery_priority && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11.5px]">
                    <Badge tone={PRIORITY_META[a.recovery_snapshot.recovery_priority].tone} className="px-1.5 py-0 text-[10.5px]">{PRIORITY_META[a.recovery_snapshot.recovery_priority].label}</Badge>
                    <span className="font-mono text-ink">{inr(a.recovery_snapshot.recoverable_amount_inr ?? 0)} recoverable</span>
                  </div>
                )}
              </button>
            ))}
          </div>
        )}
      </aside>
      <section className="desk-scroll min-h-0 flex-1 overflow-y-auto bg-canvas p-6">
        <div className="mx-auto max-w-4xl">
          {sel ? <ApprovalDetail a={sel} me={me} onOpenCase={onOpenCase} /> : (
            <Surface><EmptyState icon={<CheckCircle2 className="size-5" />} title="Nothing to review" description="No account is ever frozen automatically. Freeze requests from investigators wait here." /></Surface>
          )}
        </div>
      </section>
    </main>
  );
}
