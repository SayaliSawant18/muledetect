import { Ban, ArrowDownToLine } from "lucide-react";
import type { AccountType } from "@/lib/types";
import { Badge, cn } from "@/components/ds/primitives";

const ROLE_TONE: Record<AccountType, "accent" | "hold" | "neutral"> = {
  merchant: "accent",
  trader: "accent",
  savings: "neutral",
  current: "neutral",
};

export function RoleBadge({ type, testId }: { type?: AccountType | null; testId?: string }) {
  if (!type) return null;
  return (
    <Badge tone={ROLE_TONE[type]} testId={testId} className="px-1.5 py-0 font-mono text-[10.5px] font-semibold tracking-normal">
      {type.toUpperCase()}
    </Badge>
  );
}

export function ReceiveOnlyBadge({ testId, compact }: { testId?: string; compact?: boolean }) {
  return (
    <Badge tone="safe" testId={testId} className="px-1.5 py-0 font-mono text-[10.5px] font-semibold">
      <ArrowDownToLine className="size-3" aria-hidden="true" />
      {compact ? "RECEIVE-ONLY" : "RECEIVE-ONLY (NO OUTBOUND)"}
    </Badge>
  );
}

export function BlacklistBadge({ source, testId }: { source?: string | null; testId?: string }) {
  return (
    <span title={source ?? "Watchlist match"} data-testid={testId}>
      <Badge tone="high" className="px-1.5 py-0 font-mono text-[10.5px] font-semibold">
        <Ban className="size-3" aria-hidden="true" />
        BLACKLISTED{source ? ` · ${source}` : ""}
      </Badge>
    </span>
  );
}

export default function AccountBadges({
  type,
  receiveOnly,
  blacklisted,
  blacklistSource,
  idPrefix,
  compact,
  className,
}: {
  type?: AccountType | null;
  receiveOnly?: boolean;
  blacklisted?: boolean;
  blacklistSource?: string | null;
  idPrefix: string;
  compact?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1", className)}>
      <RoleBadge type={type} testId={`${idPrefix}-role-badge`} />
      {receiveOnly && <ReceiveOnlyBadge compact={compact} testId={`${idPrefix}-receive-only-badge`} />}
      {blacklisted && <BlacklistBadge source={compact ? null : blacklistSource} testId={`${idPrefix}-blacklist-badge`} />}
    </span>
  );
}
