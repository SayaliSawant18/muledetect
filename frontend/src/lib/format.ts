import type { AlertStatus, Pattern, Tier, TxnSource } from "@/lib/types";
import type { BadgeTone } from "@/components/ds/primitives";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export const inr = (n: number) => inrFormatter.format(n);

export const TIER_LABEL: Record<Tier, string> = {
  ESCALATE: "High Risk",
  HOLD: "Hold",
  MONITOR: "Monitor",
  NORMAL: "Normal",
};

export const TIER_TONE: Record<Tier, BadgeTone> = {
  ESCALATE: "high",
  HOLD: "hold",
  MONITOR: "accent",
  NORMAL: "neutral",
};

export const TIER_HEX: Record<Tier, string> = {
  ESCALATE: "#C81E1E",
  HOLD: "#B45309",
  MONITOR: "#1D4ED8",
  NORMAL: "#6B7280",
};

export const STATUS_LABEL: Record<AlertStatus, string> = {
  OPEN: "Open",
  MONITORING: "Monitoring",
  HELD: "Outbound Held",
  ESCALATED: "Escalated",
  FROZEN: "Frozen",
  CLEARED: "Cleared",
};

export const STATUS_TONE: Record<AlertStatus, BadgeTone> = {
  OPEN: "neutral",
  MONITORING: "accent",
  HELD: "hold",
  ESCALATED: "high",
  FROZEN: "frozen",
  CLEARED: "safe",
};

export const PATTERN_NAME: Record<Pattern, string> = {
  pass_through: "Rapid Pass-Through",
  circular: "Circular Flow",
  hub_spoke: "Hub-and-Spoke",
};

export const SOURCE_META: Record<TxnSource, { label: string; tone: BadgeTone }> = {
  benign: { label: "Regular", tone: "neutral" },
  sim_pass_through: { label: "Pass-Through", tone: "hold" },
  sim_circular: { label: "Circular Loop", tone: "high" },
  sim_hub_spoke: { label: "Hub-and-Spoke", tone: "high" },
  sim_cashout: { label: "Cash-Out Attempt", tone: "frozen" },
};

export function relTime(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}

export const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

export function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

export function sentenceCase(s: string): string {
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replaceAll("_", " ");
}
