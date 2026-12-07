import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiGet, apiPatch, describeApiError } from "@/lib/api";
import type { StaffUser } from "@/lib/types";
import { Surface } from "@/components/ds/primitives";

const LABEL: Record<string, string> = {
  admin: "Administrator & Checker",
  checker: "Bank-Authorized Officer (Checker)",
  investigator: "Investigator (Maker)",
};

export default function StaffView() {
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
  return (
    <div className="desk-scroll min-h-0 flex-1 overflow-y-auto bg-canvas" data-testid="staff-view">
      <div className="mx-auto max-w-3xl space-y-4 p-6">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">Staff &amp; Roles</h1>
          <p className="mt-1 text-[13.5px] text-ink-secondary">Checkers approve freezes. Investigators raise requests. New staff start as Investigators.</p>
        </div>
        <Surface className="divide-y divide-line">
          {(q.data?.users ?? []).map((u) => (
            <div key={u.user_id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3" data-testid={`staff-row-${u.user_id}`}>
              <div>
                <div className="text-[13.5px] font-medium text-ink">{u.name ?? u.email ?? u.user_id}</div>
                <div className="font-mono text-[12px] text-ink-muted">{u.email}</div>
              </div>
              <select
                data-testid={`staff-role-select-${u.user_id}`}
                value={u.role}
                disabled={m.isPending}
                onChange={(e) => m.mutate({ id: u.user_id, role: e.target.value })}
                className="h-8 rounded-[6px] border border-line-strong bg-surface px-2 text-[13px]"
              >
                {(q.data?.roles ?? []).map((r) => <option key={r} value={r}>{LABEL[r] ?? r}</option>)}
              </select>
            </div>
          ))}
        </Surface>
      </div>
    </div>
  );
}
