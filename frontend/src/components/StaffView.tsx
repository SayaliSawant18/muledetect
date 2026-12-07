import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MailPlus } from "lucide-react";
import { apiGet, apiPatch, apiPost, describeApiError } from "@/lib/api";
import type { Me, StaffUser } from "@/lib/types";
import { Badge, Button, Surface } from "@/components/ds/primitives";

const LABEL: Record<string, string> = {
  admin: "Administrator & Checker",
  checker: "Bank-Authorized Officer (Checker)",
  investigator: "Investigator (Maker)",
  PENDING_ACCESS: "Pending access (no data)",
};
type Invite = { email: string; role: string; invited_by: string; invited_at: string };

function InviteForm({ me }: { me: Me }) {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("investigator");
  const roles = me.role === "admin" ? ["investigator", "checker", "admin"] : ["investigator"];
  const invites = useQuery({ queryKey: ["invites"], queryFn: () => apiGet<Invite[]>("/staff/invites") });
  const m = useMutation({
    mutationFn: () => apiPost<Invite>("/staff/invites", { email: email.trim(), role }),
    onSuccess: (r) => {
      toast.success(`Invited ${r.email} as ${LABEL[r.role]}`);
      setEmail("");
      qc.invalidateQueries({ queryKey: ["invites"] });
      qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => toast.error("Invite failed", { description: describeApiError(err, "invite this staff member") }),
  });
  return (
    <Surface className="p-5" testId="staff-invite-panel">
      <h2 className="text-[14px] font-semibold text-ink">Invite staff</h2>
      <p className="mt-0.5 text-[12.5px] text-ink-muted">Only invited or allowlisted emails get desk access. Everyone else stays pending.</p>
      <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (email.includes("@")) m.mutate(); }}>
        <input data-testid="invite-email-input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="officer@bank.in"
          className="h-9 min-w-[220px] flex-1 rounded-[6px] border border-line-strong px-3 text-[13px] focus:border-accent focus:outline-none" />
        <select data-testid="invite-role-select" value={role} onChange={(e) => setRole(e.target.value)} className="h-9 rounded-[6px] border border-line-strong bg-surface px-2 text-[13px]">
          {roles.map((r) => <option key={r} value={r}>{LABEL[r]}</option>)}
        </select>
        <Button type="submit" variant="primary" size="md" className="h-9" loading={m.isPending} data-testid="invite-submit-button">
          <MailPlus className="size-4" aria-hidden="true" />Invite
        </Button>
      </form>
      {(invites.data ?? []).length > 0 && (
        <div className="mt-4 divide-y divide-line text-[12.5px]">
          {invites.data!.map((i) => (
            <div key={i.email} className="flex justify-between py-1.5" data-testid={`invite-row-${i.email}`}>
              <span className="font-mono text-ink">{i.email}</span>
              <span className="text-ink-muted">{LABEL[i.role]} · by {i.invited_by}</span>
            </div>
          ))}
        </div>
      )}
    </Surface>
  );
}

function UserList() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["users"], queryFn: () => apiGet<{ roles: string[]; users: StaffUser[] }>("/users") });
  const m = useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) => apiPatch(`/users/${id}/role`, { role }),
    onSuccess: () => {
      toast.success("Staff role updated");
      qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => toast.error("Could not change role", { description: describeApiError(err, "change the role") }),
  });
  const users = [...(q.data?.users ?? [])].sort((a, b) => Number(b.role === "PENDING_ACCESS") - Number(a.role === "PENDING_ACCESS"));
  return (
    <Surface className="divide-y divide-line">
      {users.map((u) => (
        <div key={u.user_id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3" data-testid={`staff-row-${u.user_id}`}>
          <div>
            <div className="flex items-center gap-2 text-[13.5px] font-medium text-ink">
              {u.name ?? u.email ?? u.user_id}
              {u.role === "PENDING_ACCESS" && <Badge tone="hold" className="px-1.5 py-0 text-[11px]">{u.access_requested_at ? "Access requested" : "Pending"}</Badge>}
            </div>
            <div className="font-mono text-[12px] text-ink-muted">{u.email}</div>
          </div>
          <select data-testid={`staff-role-select-${u.user_id}`} value={u.role} disabled={m.isPending}
            onChange={(e) => m.mutate({ id: u.user_id, role: e.target.value })}
            className="h-8 rounded-[6px] border border-line-strong bg-surface px-2 text-[13px]">
            {(q.data?.roles ?? []).map((r) => <option key={r} value={r}>{LABEL[r] ?? r}</option>)}
          </select>
        </div>
      ))}
    </Surface>
  );
}

export default function StaffView({ me }: { me: Me }) {
  return (
    <div className="desk-scroll min-h-0 flex-1 overflow-y-auto bg-canvas" data-testid="staff-view">
      <div className="mx-auto max-w-3xl space-y-4 p-6">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">Staff &amp; Roles</h1>
          <p className="mt-1 text-[13.5px] text-ink-secondary">Checkers approve freezes. Investigators raise requests. Unlisted sign-ups wait as pending with no data access.</p>
        </div>
        <InviteForm me={me} />
        {me.can_manage_users && <UserList />}
      </div>
    </div>
  );
}
