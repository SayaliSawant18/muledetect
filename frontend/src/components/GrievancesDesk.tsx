import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Clock, FileQuestion, Inbox, ShieldCheck, ShieldX, UserRoundCheck } from "lucide-react";
import { apiGet, apiPost, describeApiError } from "@/lib/api";
import type { GrievanceStaffView } from "@/lib/types";
import { GRIEVANCE_CATEGORY, GRIEVANCE_STATUS, STATUS_LABEL, countdown, relTime } from "@/lib/format";
import { Badge, Button, EmptyState, Surface } from "@/components/ds/primitives";
import AccountBadges from "@/components/AccountBadges";

type Resolve = "start_review" | "unfreeze_and_clear" | "request_kyc" | "uphold_restriction";
const OPEN = new Set(["SUBMITTED", "UNDER_REVIEW", "ADDITIONAL_INFO_REQUIRED"]);
const DONE_MSG: Record<Resolve, string> = {
  start_review: "Ticket moved to Under Review",
  unfreeze_and_clear: "Verified: account restored to active and alert cleared",
  request_kyc: "Customer asked for additional KYC / documents",
  uphold_restriction: "Restriction upheld",
};

function GrievanceRow({ g, now, onOpenCase }: { g: GrievanceStaffView; now: number; onOpenCase: (id: string) => void }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: (action: Resolve) => apiPost(`/grievances/${g.grievance_id}/resolve`, { action, note: "" }),
    onSuccess: (_, a) => {
      toast.success(DONE_MSG[a], { description: `${g.grievance_id} · ${g.account_id}` });
      qc.invalidateQueries();
    },
    onError: (err) => toast.error("Could not update ticket", { description: describeApiError(err, "resolve the grievance") }),
  });
  const left = new Date(g.sla_deadline).getTime() - now;
  const open = OPEN.has(g.status);
  const st = GRIEVANCE_STATUS[g.status];

  return (
    <Surface className="p-5" testId={`grievance-row-${g.grievance_id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[13px] font-semibold text-ink">{g.grievance_id}</span>
            <Badge tone={st.tone} testId={`grievance-status-${g.grievance_id}`}>{st.label}</Badge>
            <AccountBadges type={g.account_type} receiveOnly={g.is_receive_only} compact idPrefix={`gr-${g.grievance_id}`} />
          </div>
          <div className="mt-1.5 text-[14px] font-medium text-ink">{g.customer_name}</div>
          <button onClick={() => onOpenCase(g.account_id)} className="font-mono text-[12px] text-accent hover:underline">{g.account_id}</button>
          <span className="ml-2 text-[12px] text-ink-muted">
            Account {g.account_status ?? "active"}{g.alert_status ? ` · alert ${STATUS_LABEL[g.alert_status]}` : " · no alert"}
          </span>
        </div>
        {open ? (
          <div className={`flex items-center gap-1.5 font-mono text-[12.5px] tabular-nums ${left < 3600_000 ? "text-[#C81E1E]" : "text-[#B45309]"}`} data-testid={`grievance-sla-${g.grievance_id}`}>
            <Clock className="size-3.5" aria-hidden="true" />
            {left > 0 ? `SLA ${countdown(left)}` : "SLA breached"}
          </div>
        ) : (
          <span className="text-[12px] text-ink-muted">Updated {relTime(g.updated_at, now)}</span>
        )}
      </div>
      <div className="mt-3 text-[12.5px] font-medium text-ink-secondary">{GRIEVANCE_CATEGORY[g.category]}</div>
      <p className="mt-1 text-[13.5px] leading-relaxed text-ink">{g.explanation}</p>
      {g.supporting_reference && <div className="mt-1.5 font-mono text-[12px] text-ink-muted">Ref: {g.supporting_reference}</div>}
      {open && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="safe" size="sm" loading={m.isPending && m.variables === "unfreeze_and_clear"} disabled={m.isPending} onClick={() => m.mutate("unfreeze_and_clear")} data-testid={`grievance-verify-${g.grievance_id}`}>
            <ShieldCheck className="size-3.5" aria-hidden="true" />Verify &amp; Unfreeze
          </Button>
          <Button variant="secondary" size="sm" disabled={m.isPending} onClick={() => m.mutate("request_kyc")} data-testid={`grievance-request-info-${g.grievance_id}`}>
            <FileQuestion className="size-3.5" aria-hidden="true" />Request Info
          </Button>
          <Button variant="ghost" size="sm" disabled={m.isPending} onClick={() => m.mutate("uphold_restriction")} data-testid={`grievance-uphold-${g.grievance_id}`}>
            <ShieldX className="size-3.5" aria-hidden="true" />Uphold
          </Button>
          {g.status === "SUBMITTED" && (
            <Button variant="ghost" size="sm" disabled={m.isPending} onClick={() => m.mutate("start_review")} data-testid={`grievance-start-review-${g.grievance_id}`}>
              <UserRoundCheck className="size-3.5" aria-hidden="true" />Start review
            </Button>
          )}
        </div>
      )}
      {g.reviewed_by && !open && <p className="mt-3 text-[12.5px] text-ink-secondary">Reviewed by {g.reviewed_by}</p>}
    </Surface>
  );
}

export default function GrievancesDesk({ now, onOpenCase }: { now: number; onOpenCase: (id: string) => void }) {
  const q = useQuery({ queryKey: ["grievances"], queryFn: () => apiGet<GrievanceStaffView[]>("/grievances"), refetchInterval: 4000 });
  const list = q.data ?? [];
  const open = list.filter((g) => OPEN.has(g.status));
  const closed = list.filter((g) => !OPEN.has(g.status));
  return (
    <div className="desk-scroll min-h-0 flex-1 overflow-y-auto bg-canvas" data-testid="grievances-view">
      <div className="mx-auto max-w-4xl space-y-5 p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">Customer Grievances</h1>
            <p className="mt-1 text-[13.5px] text-ink-secondary">Appeals from customers who believe they were flagged in error. Fast-track SLA: 4 hours.</p>
          </div>
          <a href="/grievance" target="_blank" rel="noreferrer" className="text-[13px] font-medium text-accent hover:underline" data-testid="open-customer-portal-link">Open customer portal</a>
        </div>
        {list.length === 0 && <Surface><EmptyState icon={<Inbox className="size-5" />} title="No grievances" description="Customer appeals submitted through the portal appear here." /></Surface>}
        {open.length > 0 && <h2 className="text-[13px] font-semibold text-ink">Open ({open.length})</h2>}
        {open.map((g) => <GrievanceRow key={g.grievance_id} g={g} now={now} onOpenCase={onOpenCase} />)}
        {closed.length > 0 && <h2 className="pt-2 text-[13px] font-semibold text-ink">Closed ({closed.length})</h2>}
        {closed.map((g) => <GrievanceRow key={g.grievance_id} g={g} now={now} onOpenCase={onOpenCase} />)}
      </div>
    </div>
  );
}
