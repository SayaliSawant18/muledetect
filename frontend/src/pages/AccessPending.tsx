import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SignOutButton } from "@clerk/react";
import { Clock, KeyRound, LogOut, ShieldAlert } from "lucide-react";
import { apiGet, apiPost, describeApiError } from "@/lib/api";
import type { Me } from "@/lib/types";
import { BrandMark, Button, ErrorBanner, Surface } from "@/components/ds/primitives";

/** Gate for the staff desk: PENDING_ACCESS users see a request-access screen instead of any bank data. */
export default function AccessPending({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: () => apiGet<Me>("/me"), staleTime: 30_000, retry: 2,
    refetchInterval: (q) => (q.state.data?.is_pending ? 10_000 : false) });
  const req = useMutation({
    mutationFn: () => apiPost("/me/access-request", { note: "" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });

  if (me.isLoading) return null;
  if (me.data && !me.data.is_pending) return <>{children}</>;

  const requested = !!me.data?.access_requested_at || req.isSuccess;
  return (
    <div className="flex min-h-svh items-center justify-center bg-canvas p-6" data-testid="access-pending-screen">
      <Surface className="w-full max-w-md p-8">
        <div className="flex items-center gap-2.5">
          <BrandMark className="size-6" />
          <span className="text-[15px] font-semibold text-ink">MuleDetect</span>
        </div>
        <div className="mt-6 flex items-start gap-3">
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-[#B45309]" aria-hidden="true" />
          <div>
            <h1 className="text-[18px] font-semibold text-ink">Bank staff access required</h1>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-secondary">
              You are signed in as <strong className="text-ink">{me.data?.email ?? "this account"}</strong>, but this
              account is not on the bank&apos;s staff list yet. No case data is shown until a bank administrator or
              Checker grants access.
            </p>
          </div>
        </div>
        {me.isError && (
          <div className="mt-4">
            <ErrorBanner title="Could not check access" detail={describeApiError(me.error, "check your staff access")} />
          </div>
        )}
        <div className="mt-6 flex flex-wrap gap-2">
          {requested ? (
            <div className="flex items-center gap-2 rounded-[6px] border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-[13px] text-[#065F46]" data-testid="access-requested-note">
              <Clock className="size-4" aria-hidden="true" />
              Request sent. This page unlocks once access is granted.
            </div>
          ) : (
            <Button variant="primary" size="md" loading={req.isPending} onClick={() => req.mutate()} data-testid="request-access-button">
              <KeyRound className="size-4" aria-hidden="true" />
              Request Bank Admin Access
            </Button>
          )}
          <SignOutButton>
            <Button variant="secondary" size="md" data-testid="pending-sign-out-button">
              <LogOut className="size-4" aria-hidden="true" />
              Sign out
            </Button>
          </SignOutButton>
        </div>
        <a href="/grievance" className="mt-6 block text-[13px] font-medium text-accent hover:underline">
          Customer? Check your account status instead
        </a>
      </Surface>
    </div>
  );
}
