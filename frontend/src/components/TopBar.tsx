import { useState } from "react";
import {
  Activity,
  BarChart3,
  BookOpen,
  Briefcase,
  Play,
  RotateCcw,
  ShieldAlert,
  Square,
} from "lucide-react";
import type { Metrics, SimPattern, StreamStatus } from "@/lib/types";
import {
  ActionMenu,
  BrandMark,
  Button,
  Modal,
  cn,
  type MenuOption,
} from "@/components/ds/primitives";

export type DeskTab = "cases" | "feed" | "benchmarks";

const NAV_ITEMS: { id: DeskTab; label: string; icon: typeof Briefcase }[] = [
  { id: "cases", label: "Cases", icon: Briefcase },
  { id: "feed", label: "Live Feed", icon: Activity },
  { id: "benchmarks", label: "Benchmarks", icon: BarChart3 },
];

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
}: {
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
  const [avatarFailed, setAvatarFailed] = useState(false);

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
            {NAV_ITEMS.map((item) => {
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
                  <span>{item.label}</span>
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
            <span>{running ? "Stream Live" : "Start Stream"}</span>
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

          <Button
            variant="ghost"
            size="sm"
            disabled={busy.reset}
            onClick={() => setConfirmReset(true)}
            data-testid="reset-demo-button"
            title="Reset demo alerts and simulated rings"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">Reset</span>
          </Button>

          <div
            className="ml-1 hidden items-center gap-2 border-l border-line pl-3 md:flex"
            title="Ariba Gazi — Lead Fraud Analyst"
          >
            {avatarFailed ? (
              <div className="flex size-7 items-center justify-center rounded-full bg-subtle text-[11px] font-semibold text-ink">
                AG
              </div>
            ) : (
              <img
                src="/analyst-avatar.jpg"
                alt="Ariba Gazi"
                onError={() => setAvatarFailed(true)}
                className="size-7 rounded-full border border-line object-cover"
              />
            )}
            <div className="hidden leading-tight 2xl:block">
              <div className="text-[12.5px] font-medium text-ink">Ariba Gazi</div>
              <div className="text-[11px] text-ink-muted">Fraud Ops</div>
            </div>
          </div>
        </div>
      </header>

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
