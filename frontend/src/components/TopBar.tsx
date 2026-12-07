import { useState } from "react";
import {
  Activity,
  BarChart3,
  BookOpen,
  Briefcase,
  Eye,
  MessageSquareWarning,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Stamp,
  Users,
} from "lucide-react";
import { UserButton } from "@clerk/react";
import type { EngineMode, Me, Metrics, SimPattern, StreamStatus } from "@/lib/types";
import {
  ActionMenu,
  BrandMark,
  Button,
  Modal,
  cn,
  type MenuOption,
} from "@/components/ds/primitives";

export type DeskTab = "cases" | "feed" | "benchmarks" | "approvals" | "grievances" | "staff";

const NAV_ITEMS: { id: DeskTab; label: string; icon: typeof Briefcase }[] = [
  { id: "cases", label: "Cases", icon: Briefcase },
  { id: "approvals", label: "Approvals", icon: Stamp },
  { id: "grievances", label: "Grievances", icon: MessageSquareWarning },
  { id: "feed", label: "Live Feed", icon: Activity },
  { id: "benchmarks", label: "Benchmarks", icon: BarChart3 },
  { id: "staff", label: "Staff", icon: Users },
];

export const SHADOW_PILL =
  "Non-intrusive intelligence overlay alongside CBS / MuleHunter.ai — zero live customer disruption";

function ModeSwitcher({ mode, me, busy, onSetMode }: { mode?: EngineMode; me?: Me; busy: boolean; onSetMode: (m: EngineMode) => void }) {
  const canSwitch = !!me?.can_approve;
  const opts: { id: EngineMode; label: string; icon: typeof Eye }[] = [
    { id: "SHADOW", label: "Shadow Mode (Read-Only Tap)", icon: Eye },
    { id: "ENFORCE", label: "Enforce Mode", icon: ShieldCheck },
  ];
  return (
    <div className="flex rounded-[6px] bg-subtle p-0.5" role="group" aria-label="Engine mode" data-testid="mode-switcher"
      title={canSwitch ? "Switch engine operating mode" : "Only a Checker can change the engine mode"}>
      {opts.map((o) => {
        const active = mode === o.id;
        const Icon = o.icon;
        return (
          <button key={o.id} data-testid={`mode-option-${o.id.toLowerCase()}`} aria-pressed={active}
            disabled={busy || !canSwitch || active} onClick={() => onSetMode(o.id)}
            className={cn("flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] font-medium transition-colors disabled:cursor-default",
              active ? (o.id === "SHADOW" ? "bg-[#1F2937] text-white" : "bg-[#B45309] text-white") : "text-ink-secondary hover:text-ink")}>
            <Icon className="size-3.5" aria-hidden="true" />
            <span className="hidden whitespace-nowrap min-[2200px]:inline">{o.label}</span>
            <span className="whitespace-nowrap min-[2200px]:hidden">{o.id === "SHADOW" ? "Shadow" : "Enforce"}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function TopBar({
  tab,
  onTab,
  metrics,
  stream,
  busy,
  onToggleStream,
  onSimulate,
  onReset,
  onOpenGuide,
  mode,
  me,
  modeBusy,
  onSetMode,
}: {
  mode?: EngineMode;
  me?: Me;
  modeBusy: boolean;
  onSetMode: (m: EngineMode) => void;
  tab: DeskTab;
  onTab: (t: DeskTab) => void;
  metrics?: Metrics;
  stream?: StreamStatus;
  busy: { stream: boolean; sim: boolean; reset: boolean };
  onToggleStream: () => void;
  onSimulate: (pattern: SimPattern) => void;
  onReset: () => void;
  onOpenGuide: () => void;
}) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmMode, setConfirmMode] = useState<EngineMode | null>(null);

  const running = !!stream?.running;
  const openCount = metrics?.open_alerts ?? 0;

  const simOptions: MenuOption[] = [
    {
      id: "simulate-option-random",
      label: "Random mule ring",
      hint: "Injects any of the three mule patterns",
      onSelect: () => onSimulate("random"),
    },
    {
      id: "simulate-option-pass_through",
      label: "Rapid Pass-Through",
      hint: "Large credit micro-split to new payees within minutes",
      dividerBefore: true,
      onSelect: () => onSimulate("pass_through"),
    },
    {
      id: "simulate-option-circular",
      label: "Circular Flow",
      hint: "Funds loop back to origin across 3 to 5 accounts",
      onSelect: () => onSimulate("circular"),
    },
    {
      id: "simulate-option-hub_spoke",
      label: "Hub-and-Spoke",
      hint: "Many senders funnel into one hub sharing a device",
      onSelect: () => onSimulate("hub_spoke"),
    },
  ];

  return (
    <>
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line bg-surface px-6">
        <div className="flex items-center gap-6">
          <button
            onClick={() => onTab("cases")}
            className="flex items-center gap-2.5 text-left"
            data-testid="app-title"
          >
            <BrandMark className="size-6" />
            <span className="text-[15px] font-semibold tracking-[-0.015em] text-ink">
              MuleDetect
            </span>
          </button>

          <nav className="flex items-center gap-1" aria-label="Primary navigation">
            {NAV_ITEMS.filter((i) => i.id !== "staff" || me?.can_invite).map((item) => {
              const active = tab === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  data-testid={`nav-${item.id}`}
                  aria-current={active ? "page" : undefined}
                  onClick={() => onTab(item.id)}
                  className={cn(
                    "flex h-8 items-center gap-2 rounded-[6px] px-3 text-[13.5px] font-medium transition-colors duration-150",
                    active
                      ? "bg-accent-soft text-accent"
                      : "text-ink-secondary hover:bg-subtle hover:text-ink",
                  )}
                >
                  <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">{item.label}</span>
                  {item.id === "approvals" && (metrics?.pending_approvals ?? 0) > 0 && (
                    <span data-testid="nav-approvals-badge" className="rounded-[6px] bg-[#B45309] px-1.5 py-px font-mono text-[11px] font-semibold text-white tabular-nums">
                      {metrics?.pending_approvals}
                    </span>
                  )}
                  {item.id === "grievances" && (metrics?.open_grievances ?? 0) > 0 && (
                    <span data-testid="nav-grievances-badge" className={cn("rounded-[6px] px-1.5 py-px font-mono text-[11px] font-semibold tabular-nums", active ? "bg-accent text-white" : "bg-subtle text-ink-secondary")}>
                      {metrics?.open_grievances}
                    </span>
                  )}
                  {item.id === "cases" && openCount > 0 && (
                    <span
                      className={cn(
                        "rounded-[6px] px-1.5 py-px font-mono text-[11px] font-semibold tabular-nums",
                        active ? "bg-accent text-white" : "bg-subtle text-ink-secondary",
                      )}
                    >
                      {openCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <ModeSwitcher mode={mode} me={me} busy={modeBusy} onSetMode={(m) => setConfirmMode(m)} />
          <button
            data-testid="stream-toggle-button"
            disabled={busy.stream}
            onClick={onToggleStream}
            title={running ? "Pause live payment stream" : "Start live UPI/IMPS/NEFT stream"}
            className={cn(
              "inline-flex h-8 items-center gap-2 rounded-[6px] border px-3 text-[13px] font-medium transition-colors disabled:opacity-50",
              running
                ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5]"
                : "border-line-strong bg-surface text-ink-secondary hover:bg-subtle hover:text-ink",
            )}
          >
            <span
              className={cn(
                "size-2 rounded-full",
                running ? "live-indicator bg-[#047857]" : "bg-[#9CA3AF]",
              )}
              aria-hidden="true"
            />
            <span className="whitespace-nowrap">{running ? "Stream Live" : "Start Stream"}</span>
            {running ? (
              <Square className="size-3 fill-current opacity-80" aria-hidden="true" />
            ) : (
              <Play className="size-3 fill-current opacity-80" aria-hidden="true" />
            )}
          </button>

          <ActionMenu
            label="Simulate Ring"
            icon={<ShieldAlert className="size-3.5" aria-hidden="true" />}
            variant="primary"
            loading={busy.sim}
            disabled={busy.sim}
            options={simOptions}
            testId="simulate-ring-button"
          />

          <div className="mx-1 h-5 w-px bg-line" aria-hidden="true" />

          <Button
            variant="ghost"
            size="sm"
            onClick={onOpenGuide}
            data-testid="how-it-works-button"
            title="How MuleDetect detects mule rings"
          >
            <BookOpen className="size-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">Guide</span>
          </Button>

          {me?.can_approve && (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy.reset}
              onClick={() => setConfirmReset(true)}
              data-testid="reset-demo-button"
              title="Reset demo alerts and simulated rings (Checker/Admin only)"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">Reset</span>
            </Button>
          )}

          <div className="ml-1 flex items-center gap-2 border-l border-line pl-3" data-testid="staff-identity">
            <div className="hidden text-right leading-tight 2xl:block">
              <div className="text-[12.5px] font-medium text-ink">{me?.name ?? "Staff"}</div>
              <div className="text-[11px] text-ink-muted" data-testid="staff-role-label">{me?.role_label ?? ""}</div>
            </div>
            <UserButton />
          </div>
        </div>
      </header>

      {mode && (
        <div
          data-testid="mode-status-pill"
          className={cn("flex h-8 shrink-0 items-center gap-2 border-b px-6 text-[12.5px]",
            mode === "SHADOW" ? "border-line bg-[#F3F4F6] text-[#1F2937]" : "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]")}
        >
          {mode === "SHADOW" ? <Eye className="size-3.5" aria-hidden="true" /> : <ShieldCheck className="size-3.5" aria-hidden="true" />}
          <strong className="font-semibold">{mode === "SHADOW" ? "Shadow Mode (Read-Only Tap)" : "Enforce Mode"}</strong>
          <span className="truncate">
            {mode === "SHADOW"
              ? SHADOW_PILL
              : "Automated protection capped at temporary 15-minute outbound review holds. Freezes need Checker approval."}
          </span>
        </div>
      )}

      <Modal
        open={confirmMode !== null}
        onClose={() => setConfirmMode(null)}
        title={confirmMode === "ENFORCE" ? "Switch to Enforce Mode?" : "Switch to Shadow Mode?"}
        description={
          confirmMode === "ENFORCE"
            ? "MuleDetect will place temporary 15-minute outbound review holds on HOLD and ESCALATE tier accounts. Inbound credits stay open. No account is ever frozen without Checker approval."
            : "MuleDetect becomes a read-only tap: alerts and would-have-blocked metrics only. Any temporary holds are released; Checker-approved freezes remain."
        }
        testId="mode-confirm-dialog"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmMode(null)}>Cancel</Button>
            <Button variant="primary" loading={modeBusy} data-testid="mode-confirm-button"
              onClick={() => { if (confirmMode) onSetMode(confirmMode); setConfirmMode(null); }}>
              Switch mode
            </Button>
          </>
        }
      />

      <Modal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Reset demo environment?"
        description="All alerts, triage actions, and simulated mule transfers will be cleared. The 1,500 baseline benign transactions remain intact and the live stream will pause."
        testId="reset-confirm-dialog"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmReset(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={busy.reset}
              data-testid="reset-confirm-button"
              onClick={() => {
                setConfirmReset(false);
                onReset();
              }}
            >
              Reset demo
            </Button>
          </>
        }
      />
    </>
  );
}
