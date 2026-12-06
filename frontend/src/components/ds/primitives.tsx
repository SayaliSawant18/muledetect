import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, ChevronDown, Loader2, X } from "lucide-react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/* ---------- Brand Mark ---------- */
export function BrandMark({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="6" fill="#1D4ED8" />
      <path
        d="M8 22V10L16 17L24 10V22"
        stroke="#FFFFFF"
        strokeWidth="2.6"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <circle cx="8" cy="10" r="2" fill="#FFFFFF" />
      <circle cx="16" cy="17" r="2" fill="#FFFFFF" />
      <circle cx="24" cy="10" r="2" fill="#FFFFFF" />
    </svg>
  );
}

/* ---------- Button (single 6px radius, restrained variants) ---------- */
export type ButtonVariant = "primary" | "secondary" | "dark" | "danger" | "safe" | "ghost";
export type ButtonSize = "sm" | "md";

const BTN_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-white border border-accent hover:bg-accent-hover hover:border-accent-hover",
  secondary:
    "bg-surface text-ink border border-line-strong hover:bg-subtle",
  dark:
    "bg-[#1F2937] text-white border border-[#1F2937] hover:bg-[#111827]",
  danger:
    "bg-[#C81E1E] text-white border border-[#C81E1E] hover:bg-[#9B1C1C]",
  safe:
    "bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] hover:bg-[#D1FAE5]",
  ghost:
    "bg-transparent text-ink-secondary border border-transparent hover:bg-subtle hover:text-ink",
};

const BTN_SIZES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[13px]",
  md: "h-9 px-3.5 text-[13.5px]",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export function Button({
  variant = "secondary",
  size = "sm",
  loading = false,
  disabled,
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-[6px] font-medium whitespace-nowrap transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50",
        BTN_VARIANTS[variant],
        BTN_SIZES[size],
        className,
      )}
      {...rest}
    >
      {loading && <Loader2 className="size-3.5 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}

/* ---------- Badge (strict semantic tones, 6px radius) ---------- */
export type BadgeTone = "neutral" | "accent" | "high" | "hold" | "safe" | "frozen";

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: "bg-subtle text-ink-secondary border-line",
  accent: "bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]",
  high: "bg-[#FEF2F2] text-[#C81E1E] border-[#FECACA]",
  hold: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]",
  safe: "bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]",
  frozen: "bg-[#F3F4F6] text-[#1F2937] border-[#D1D5DB]",
};

export function Badge({
  tone = "neutral",
  className,
  children,
  testId,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <span
      data-testid={testId}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-[12px] font-medium whitespace-nowrap",
        BADGE_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ---------- Surface Container ---------- */
export function Surface({
  className,
  children,
  testId,
}: {
  className?: string;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      className={cn("rounded-[6px] border border-line bg-surface", className)}
    >
      {children}
    </div>
  );
}

/* ---------- Empty State ---------- */
export function EmptyState({
  icon,
  title,
  description,
  actions,
  testId,
  className,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  actions?: React.ReactNode;
  testId?: string;
  className?: string;
}) {
  return (
    <div
      data-testid={testId}
      className={cn("flex flex-col items-center justify-center px-8 py-12 text-center", className)}
    >
      <div className="mb-4 flex size-11 items-center justify-center rounded-[6px] border border-line bg-subtle text-ink-secondary">
        {icon}
      </div>
      <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
      <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-ink-secondary">
        {description}
      </p>
      {actions && <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">{actions}</div>}
    </div>
  );
}

/* ---------- Skeleton ---------- */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("desk-skeleton", className)} aria-hidden="true" />;
}

/* ---------- Actionable Error Banner ---------- */
export function ErrorBanner({
  title,
  detail,
  onRetry,
  testId,
}: {
  title: string;
  detail: string;
  onRetry?: () => void;
  testId?: string;
}) {
  return (
    <div
      role="alert"
      data-testid={testId}
      className="flex flex-wrap items-start justify-between gap-4 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#C81E1E]" aria-hidden="true" />
        <div>
          <div className="text-[13.5px] font-semibold text-[#991B1B]">{title}</div>
          <p className="mt-0.5 text-[13px] text-[#7F1D1D]">{detail}</p>
        </div>
      </div>
      {onRetry && (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

/* ---------- Modal Dialog (accessible, Escape to close) ---------- */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  maxWidth = "max-w-lg",
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
  testId?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        data-testid={testId}
        className={cn(
          "w-full rounded-[6px] border border-line bg-surface shadow-lg",
          maxWidth,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div>
            <h2 className="text-[16px] font-semibold text-ink">{title}</h2>
            {description && (
              <p className="mt-1 text-[13.5px] leading-relaxed text-ink-secondary">{description}</p>
            )}
          </div>
          <button
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-[6px] p-1 text-ink-muted hover:bg-subtle hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>
        {children && <div className="px-6 py-5">{children}</div>}
        {footer && (
          <div className="flex items-center justify-end gap-2.5 border-t border-line bg-canvas px-6 py-3.5 rounded-b-[6px]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Dropdown Menu ---------- */
export interface MenuOption {
  id: string;
  label: string;
  hint?: string;
  icon?: React.ReactNode;
  tone?: "default" | "danger";
  disabled?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

export function ActionMenu({
  label,
  icon,
  variant = "secondary",
  size = "sm",
  options,
  align = "right",
  disabled = false,
  loading = false,
  testId,
}: {
  label: string;
  icon?: React.ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  options: MenuOption[];
  align?: "left" | "right";
  disabled?: boolean;
  loading?: boolean;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative inline-block">
      <Button
        variant={variant}
        size={size}
        disabled={disabled}
        loading={loading}
        data-testid={testId}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
      >
        {icon}
        <span>{label}</span>
        <ChevronDown className="size-3.5 opacity-75" aria-hidden="true" />
      </Button>

      {open && (
        <div
          role="menu"
          className={cn(
            "absolute z-40 mt-1.5 w-64 rounded-[6px] border border-line-strong bg-surface p-1 shadow-md",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {options.map((opt) => (
            <React.Fragment key={opt.id}>
              {opt.dividerBefore && <div className="my-1 h-px bg-line" />}
              <button
                role="menuitem"
                data-testid={opt.id}
                disabled={opt.disabled}
                onClick={() => {
                  setOpen(false);
                  opt.onSelect();
                }}
                className={cn(
                  "flex w-full items-start gap-2.5 rounded-[6px] px-2.5 py-2 text-left transition-colors disabled:opacity-50",
                  opt.tone === "danger"
                    ? "text-[#C81E1E] hover:bg-[#FEF2F2]"
                    : "text-ink hover:bg-subtle",
                )}
              >
                {opt.icon && <span className="mt-0.5 shrink-0">{opt.icon}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium leading-tight">{opt.label}</span>
                  {opt.hint && (
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-ink-muted">
                      {opt.hint}
                    </span>
                  )}
                </span>
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
