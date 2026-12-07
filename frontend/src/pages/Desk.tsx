import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Play, ShieldAlert, WifiOff } from "lucide-react";
import { apiGet, apiPost, describeApiError } from "@/lib/api";
import type {
  ActionResult,
  AlertView,
  ApprovalRequest,
  ApprovalType,
  EngineMode,
  Me,
  ModeStatus,
  CashoutResult,
  EvidencePacket,
  FreezePreview,
  ResetResult,
  SimPattern,
  SimulateResult,
  StreamStatus,
  TriageAction,
} from "@/lib/types";
import { PATTERN_NAME, inr } from "@/lib/format";
import { downloadEvidenceHtml, downloadEvidenceJson } from "@/lib/evidence";
import { useDeskPolling, type Selection } from "@/hooks/useDeskPolling";
import { Button, EmptyState, Surface } from "@/components/ds/primitives";
import TopBar, { type DeskTab } from "@/components/TopBar";
import CaseList from "@/components/CaseList";
import CaseDetail from "@/components/CaseDetail";
import LiveFeedView from "@/components/LiveFeedView";
import BenchmarksView from "@/components/BenchmarksView";
import GuideModal from "@/components/GuideModal";
import ApprovalsView from "@/components/ApprovalsView";
import GrievancesDesk from "@/components/GrievancesDesk";
import StaffView from "@/components/StaffView";

const ACTION_FEEDBACK: Record<TriageAction, string> = {
  monitor: "Account moved to Monitor. Outbound debits are open.",
  hold: "Outbound debits paused for 15 minutes. Inbound credits remain open.",
  escalate: "Case escalated to Fraud Ops with outbound hold active.",
  clear: "Alert closed as false positive and account access restored.",
};
const SHADOW_FEEDBACK: Partial<Record<TriageAction, string>> = {
  hold: "Shadow Mode: hold recommendation recorded. No live debit was paused.",
  escalate: "Shadow Mode: case escalated for review. Customer account untouched.",
};
const TABS: DeskTab[] = ["cases", "feed", "benchmarks", "approvals", "grievances", "staff"];

let autoDemoTriggered = false;

export default function Desk() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<DeskTab>(() => {
    const q = new URLSearchParams(window.location.search).get("tab");
    return TABS.includes(q as DeskTab) ? (q as DeskTab) : "cases";
  });
  const [sel, setSel] = useState<Selection>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [hops, setHops] = useState<1 | 2>(2);
  const [guideOpen, setGuideOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [offlineSince, setOfflineSince] = useState<number | null>(null);

  const poll = useDeskPolling(sel, hops);
  const alerts = useMemo(() => poll.alerts.data ?? [], [poll.alerts.data]);
  const streaming = !!poll.stream.data?.running;

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (poll.offline && offlineSince === null) setOfflineSince(Date.now());
    if (!poll.offline && offlineSince !== null) setOfflineSince(null);
  }, [poll.offline, offlineSince]);

  // Auto-select top alert when alerts arrive and nothing is selected
  useEffect(() => {
    if (sel || alerts.length === 0) return;
    const top = alerts[0];
    setSel({ accountId: top.account_id, alertId: top.alert_id });
  }, [alerts, sel]);

  // Upgrade plain account inspection to alert view if an alert appears for it
  useEffect(() => {
    if (!sel || sel.alertId) return;
    const match = alerts.find((a) => a.account_id === sel.accountId);
    if (match) setSel({ accountId: match.account_id, alertId: match.alert_id });
  }, [alerts, sel]);

  const refreshAll = () => qc.invalidateQueries();

  const meQ = useQuery({ queryKey: ["me"], queryFn: () => apiGet<Me>("/me"), staleTime: 30_000, retry: 2 });
  const modeQ = useQuery({ queryKey: ["mode"], queryFn: () => apiGet<ModeStatus>("/system/mode"), refetchInterval: 5000 });
  const mode: EngineMode | undefined = modeQ.data?.mode ?? poll.metrics.data?.mode;

  const modeMut = useMutation({
    mutationFn: (m: EngineMode) => apiPost<ModeStatus>("/system/mode", { mode: m }),
    onSuccess: (r) => {
      qc.setQueryData(["mode"], r);
      toast.success(r.mode === "SHADOW" ? "Shadow Mode on: read-only intelligence tap" : "Enforce Mode on: temporary review holds active", { description: r.description });
      refreshAll();
    },
    onError: (err) => toast.error("Mode change failed", { description: describeApiError(err, "change the engine mode") }),
  });

  const freezeReqMut = useMutation({
    mutationFn: ({ kind, note }: { kind: ApprovalType; note: string }) =>
      apiPost<ApprovalRequest>(`/alerts/${sel?.alertId}/freeze-request`, {
        action_type: kind,
        justification_note: note,
        requested_by: meQ.data?.name ?? meQ.data?.email ?? undefined,
      }),
    onSuccess: (r) => {
      toast.success(`Request ${r.approval_id} sent to Checker`, {
        description: `${r.target_accounts.length} account(s). Nothing is frozen until a Bank-Authorized Officer approves.`,
      });
      refreshAll();
    },
    onError: (err) => toast.error("Freeze request failed", { description: describeApiError(err, "create the freeze request") }),
  });

  const freezePreview = useQuery({
    queryKey: ["freeze-preview", sel?.alertId],
    queryFn: () => apiGet<FreezePreview>(`/alerts/${sel?.alertId}/freeze-preview`),
    enabled: !!sel?.alertId,
    refetchInterval: 3000,
    retry: false,
  });

  const streamMut = useMutation({
    mutationFn: () => apiPost<StreamStatus>(streaming ? "/stream/stop" : "/stream/start"),
    onSuccess: (s) => {
      qc.setQueryData(["stream"], s);
      toast(s.running ? "Live payment stream started" : "Live payment stream paused", {
        description: s.running ? "Evaluating synthetic Indian UPI, IMPS, and NEFT transfers." : undefined,
      });
    },
    onError: (err) => toast.error("Stream toggle failed", { description: describeApiError(err, "toggle the live stream") }),
  });

  const simMut = useMutation({
    mutationFn: async (pattern: SimPattern) => ({
      started: new Date(Date.now() - 2000).toISOString(),
      result: await apiPost<SimulateResult>(`/simulate/${pattern}`),
    }),
    onSuccess: async ({ started, result }) => {
      toast.success(`${PATTERN_NAME[result.pattern]} ring injected`, {
        description: `${result.accounts_involved.length} accounts across ${result.transactions_created} transfers (${result.ring_id})`,
      });
      try {
        const fresh = await apiGet<AlertView[]>("/alerts?limit=200");
        qc.setQueryData(["alerts"], fresh);
        const involved = new Set(result.accounts_involved);
        const candidates = fresh.filter((a) => involved.has(a.account_id));
        const recent = candidates.filter((a) => a.updated_at >= started);
        const best = (recent.length ? recent : candidates).sort((a, b) => b.score - a.score)[0];
        if (best) {
          setHistory([]);
          setSel({ accountId: best.account_id, alertId: best.alert_id });
          changeTab("cases");
        }
      } catch {
        // Polling catches up automatically
      }
      refreshAll();
    },
    onError: (err) => toast.error("Simulation failed", { description: describeApiError(err, "simulate a mule ring") }),
  });

  const resetMut = useMutation({
    mutationFn: () => apiPost<ResetResult>("/demo/reset"),
    onSuccess: (r) => {
      setHistory([]);
      setSel(null);
      toast("Demo environment reset", {
        description: `Cleared ${r.alerts_deleted} alerts and ${r.transactions_deleted} simulated transfers.`,
      });
      refreshAll();
    },
    onError: (err) => toast.error("Reset failed", { description: describeApiError(err, "reset the demo") }),
  });

  const actionMut = useMutation({
    mutationFn: (action: TriageAction) => apiPost<ActionResult>(`/alerts/${sel?.alertId}/action`, { action }),
    onSuccess: (r, action) => {
      qc.setQueryData(["alert", r.alert.alert_id], r.alert);
      toast.success((mode === "SHADOW" && SHADOW_FEEDBACK[action]) || ACTION_FEEDBACK[action], { description: r.alert.account_id });
      refreshAll();
    },
    onError: (err) => toast.error("Triage action failed", { description: describeApiError(err, "apply the triage action") }),
  });

  const cashoutMut = useMutation({
    mutationFn: () => apiPost<CashoutResult>(`/accounts/${sel?.accountId}/attempt-cashout`),
    onSuccess: (r) => {
      if (r.blocked) {
        toast.success(`Blocked ${inr(r.amount)} outbound cash-out`, {
          description: `Total money protected: ${inr(r.money_protected)}`,
        });
      } else if (r.shadow_would_block) {
        toast.success(`Shadow Mode: MuleDetect would have blocked ${inr(r.amount)}`, {
          description: `Transfer allowed (read-only tap). Shadow protected total: ${inr(r.shadow_would_protect_inr)}`,
        });
      } else {
        toast.warning(`${inr(r.amount)} transfer completed — account is not currently held`);
      }
      refreshAll();
    },
    onError: (err) => toast.error("Cash-out test failed", { description: describeApiError(err, "test outbound cash-out") }),
  });

  const handleEvidence = async (kind: "html" | "json") => {
    if (!sel?.alertId) return;
    try {
      const packet = await apiGet<EvidencePacket>(`/alerts/${sel.alertId}/evidence`);
      if (kind === "html") downloadEvidenceHtml(packet);
      else downloadEvidenceJson(packet);
      toast.success(`Downloaded ${packet.case_id}.${kind}`);
    } catch (err) {
      toast.error("Could not generate evidence packet", {
        description: describeApiError(err, "export the evidence packet"),
      });
    }
  };

  // Support ?demo=1 auto-play for judges
  useEffect(() => {
    if (autoDemoTriggered || new URLSearchParams(window.location.search).get("demo") !== "1") return;
    autoDemoTriggered = true;
    apiPost<StreamStatus>("/stream/start")
      .then((s) => qc.setQueryData(["stream"], s))
      .catch(() => {});
    setTimeout(() => simMut.mutate("hub_spoke"), 1800);
  }, [qc, simMut]);

  const changeTab = (next: DeskTab) => {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "cases") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState({}, "", url.toString());
  };

  const inspectAccount = (accountId: string) => {
    if (sel?.accountId && sel.accountId !== accountId) {
      setHistory((h) => [...h.slice(-9), sel.accountId]);
    }
    const existing = alerts.find((a) => a.account_id === accountId);
    setSel({ accountId, alertId: existing?.alert_id ?? null });
    changeTab("cases");
  };

  const goBackAccount = () => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const prevId = h[h.length - 1];
      const existing = alerts.find((a) => a.account_id === prevId);
      setSel({ accountId: prevId, alertId: existing?.alert_id ?? null });
      return h.slice(0, -1);
    });
  };

  const focusNode = poll.graph.data?.nodes.find((n) => n.id === sel?.accountId || n.is_focus);
  const focusName = focusNode?.name ?? alerts.find((a) => a.account_id === sel?.accountId)?.holder_name;
  const preview = freezePreview.data?.alert_id === sel?.alertId ? freezePreview.data : undefined;
  const detailError = sel?.alertId ? poll.alertDetail.isError : poll.features.isError;
  const offlineSeconds = offlineSince ? Math.max(0, Math.floor((now - offlineSince) / 1000)) : 0;

  return (
    <div className="flex h-svh flex-col overflow-hidden bg-canvas text-ink" data-testid="workbench">
      <TopBar
        tab={tab}
        onTab={changeTab}
        metrics={poll.metrics.data}
        stream={poll.stream.data}
        busy={{ stream: streamMut.isPending, sim: simMut.isPending, reset: resetMut.isPending }}
        onToggleStream={() => streamMut.mutate()}
        onSimulate={(p) => simMut.mutate(p)}
        onReset={() => resetMut.mutate()}
        onOpenGuide={() => setGuideOpen(true)}
        mode={mode}
        me={meQ.data}
        modeBusy={modeMut.isPending}
        onSetMode={(m) => modeMut.mutate(m)}
      />

      {poll.offline && (
        <div
          data-testid="reconnecting-banner"
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-4 border-b border-[#FDE68A] bg-[#FFFBEB] px-6 py-2 text-[13px] text-[#92400E]"
        >
          <div className="flex items-center gap-2">
            {offlineSeconds < 50 ? (
              <Loader2 className="size-3.5 animate-spin text-[#B45309]" aria-hidden="true" />
            ) : (
              <WifiOff className="size-3.5 text-[#B45309]" aria-hidden="true" />
            )}
            <span>
              Connecting to detection engine ({offlineSeconds}s). Free-tier servers may take up to 45 seconds to wake after idle.
            </span>
          </div>
          <Button size="sm" variant="secondary" onClick={refreshAll}>
            Retry now
          </Button>
        </div>
      )}

      {tab === "benchmarks" ? (
        <BenchmarksView m={poll.metrics.data} />
      ) : tab === "approvals" ? (
        <ApprovalsView me={meQ.data} now={now} onOpenCase={inspectAccount} />
      ) : tab === "grievances" ? (
        <GrievancesDesk now={now} onOpenCase={inspectAccount} />
      ) : tab === "staff" && meQ.data?.can_invite ? (
        <StaffView me={meQ.data} />
      ) : tab === "feed" ? (
        <LiveFeedView
          txns={poll.feed.data ?? []}
          streaming={streaming}
          streamBusy={streamMut.isPending}
          onToggleStream={() => streamMut.mutate()}
          onInspectAccount={inspectAccount}
        />
      ) : (
        <main className="flex min-h-0 flex-1 overflow-hidden">
          <CaseList
            alerts={alerts}
            loading={poll.initialLoading}
            selectedAlertId={sel?.alertId ?? null}
            onSelect={(a) => {
              setHistory([]);
              setSel({ accountId: a.account_id, alertId: a.alert_id });
            }}
            now={now}
            onSimulate={() => simMut.mutate("hub_spoke")}
          />

          {sel ? (
            <CaseDetail
              alert={sel.alertId ? poll.alertDetail.data : undefined}
              report={!sel.alertId ? poll.features.data : undefined}
              accountId={sel.accountId}
              holderName={focusName}
              accountStatus={focusNode?.status}
              graph={poll.graph.data}
              graphLoading={poll.graph.isLoading}
              graphError={poll.graph.isError}
              onGraphRetry={() => poll.graph.refetch()}
              hops={hops}
              onHops={setHops}
              onSelectNode={inspectAccount}
              freezePreview={preview}
              freezeLoading={freezePreview.isFetching && !preview}
              onFreezeOpen={() => freezePreview.refetch()}
              freezeBusy={freezeReqMut.isPending}
              onRequestFreeze={(kind, note) => freezeReqMut.mutateAsync({ kind, note })}
              mode={mode}
              busy={actionMut.isPending || cashoutMut.isPending}
              error={!!detailError}
              onRetry={() => (sel.alertId ? poll.alertDetail.refetch() : poll.features.refetch())}
              onAction={(a) => actionMut.mutate(a)}
              onCashout={() => cashoutMut.mutate()}
              onEvidence={handleEvidence}
              previousAccountId={history.length > 0 ? history[history.length - 1] : null}
              onBack={goBackAccount}
              now={now}
            />
          ) : (
            <div className="flex min-h-0 flex-1 items-center justify-center bg-canvas p-8">
              <Surface className="w-full max-w-lg">
                <EmptyState
                  testId="graph-empty-state"
                  icon={<ShieldAlert className="size-5 text-accent" />}
                  title="Ready to investigate mule networks"
                  description="Select a flagged account from the queue on the left, or inject a simulated mule ring to see real-time money flow tracing and graduated holds in action."
                  actions={
                    <>
                      <Button
                        variant="primary"
                        size="md"
                        loading={simMut.isPending}
                        onClick={() => simMut.mutate("hub_spoke")}
                      >
                        <ShieldAlert className="size-4" aria-hidden="true" />
                        Simulate Hub-and-Spoke Ring
                      </Button>
                      <Button
                        variant="secondary"
                        size="md"
                        loading={streamMut.isPending}
                        onClick={() => streamMut.mutate()}
                      >
                        <Play className="size-3.5 fill-current" aria-hidden="true" />
                        {streaming ? "Pause Live Stream" : "Start Live Stream"}
                      </Button>
                    </>
                  }
                />
              </Surface>
            </div>
          )}
        </main>
      )}

      <GuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
