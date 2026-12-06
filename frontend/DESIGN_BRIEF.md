# MuleDetect Design Brief (v2 — Institutional Minimalist Redesign)

> Read this document before making any UI, layout, copy, or visual change to `frontend`.

## 1. Product Purpose & Audience
**MuleDetect** is a real-time mule account investigation desk for Indian banking payment rails (UPI, IMPS, NEFT).
The user is a fraud operations analyst — or a hackathon judge evaluating clarity in under 90 seconds — who needs to immediately answer three questions:
1. **Which account is suspicious right now?**
2. **Where did the money come from, and where did it go?**
3. **What action stops the cash-out without hurting legitimate customers?**

## 2. Visual Direction — Institutional Swiss Banking Desk
We deliberately reject the dark-mode cyber-neon aesthetic (glowing halos, purple gradients, glassmorphic floating pills, overcrowded 6-pane cockpits).
Instead, MuleDetect adopts a crisp, daylight-legible institutional aesthetic inspired by modern financial instruments (Stripe Radar, Mercury, Linear Light):
- **Calm, spacious light surfaces** with strict hairline borders instead of heavy drop shadows.
- **High typographic clarity** so rupee amounts, percentages, and account IDs read like a ledger.
- **Restraint**: one brand accent color, one corner radius (`6px`), one spacing rhythm, and semantic colors strictly reserved for real risk and money states.

## 3. Design Tokens

### Color Palette
| Role | Token | Hex | Usage |
|---|---|---|---|
| Canvas | `--bg-canvas` | `#F7F8FA` | App backdrop, subtle chrome |
| Primary Surface | `--bg-surface` | `#FFFFFF` | Main investigation workspace, tables, panels |
| Subtle Surface | `--bg-subtle` | `#F1F3F6` | Inactive tab tracks, table headers, quiet pills |
| Hairline Border | `--border` | `#E2E6EC` | Structural dividers and outlines |
| Strong Border | `--border-strong` | `#CBD2DC` | Interactive hover/focus borders |
| Primary Ink | `--ink` | `#111827` | Headings, account names, figures |
| Secondary Ink | `--ink-secondary` | `#4B5563` | Evidence descriptions, supporting text |
| Muted Ink | `--ink-muted` | `#6B7280` | Timestamps, secondary metadata |
| **Brand Accent (1 only)** | `--accent` | `#1D4ED8` | Primary CTAs, active tabs, focus rings, chart line |
| Accent Hover | `--accent-hover` | `#1E40AF` | Primary CTA hover |
| Accent Tint | `--accent-soft` | `#EFF6FF` | Subtle active selection backgrounds |

### Semantic Status Colors (Strict — Never Decorative)
- **Escalate / Blocked / High Risk**: `#C81E1E` on `#FEF2F2`
- **Hold / Caution**: `#B45309` on `#FFFBEB`
- **Safe / Protected / Live**: `#047857` on `#ECFDF5`
- **Frozen / Locked**: `#1F2937` on `#F3F4F6` (Authoritative charcoal — **no purple anywhere**)

### Typography (No Inter)
- **Sans / UI**: `IBM Plex Sans` (400, 500, 600, 700)
- **Monospace / Ledger Numerics**: `IBM Plex Mono` (400, 500, 600) with `font-variant-numeric: tabular-nums`
- **Rules**: Sentence case everywhere. No all-caps tracked-out eyebrow labels above every heading. No middle-dot metadata strings.

### Spacing & Radius
- **Spacing Scale**: `4px`, `8px`, `12px`, `16px`, `24px`, `32px`, `48px`
- **Single Corner Radius**: `6px` (`--radius: 6px`) on every button, card, badge, input, modal, and tooltip. Only 6–8px status indicator dots and the investigator avatar are circular.

## 4. Layout & Information Architecture
Collapse 6 competing panes into **1 clean 56px header** and **3 focused destinations**:
1. **Cases** (2-column split: 300px Flagged Accounts queue + spacious single-focus Case Investigation Stage).
   - **Money Trail** defaults to a structured 3-column left-to-right **Flow Map** (`Senders -> Subject Account -> Payees`) with zero overlapping nodes, visible rupee amounts, and clear circular-return arcs — plus a toggle to a clean **Network View** (`1-hop` / `2-hop`).
   - Contextual **Triage Action Bar**: at most 2 primary buttons + 1 overflow menu instead of 7 simultaneous colored buttons.
2. **Live Feed** (Dedicated full-height live UPI/IMPS/NEFT ledger with filtering and one-click jump to any account).
3. **Benchmarks** (Clean 3-metric header, MuleDetect vs Static ₹50,000 Rule comparison, clean latency chart vs 50 ms SLA, alert tier bar, and plain-English false-positive safeguards).

## 5. Non-Negotiable Craft Checklist
- Zero purple gradients or neon glows.
- Zero emojis in UI copy (strict `lucide-react` icons only).
- Custom browser title and clean geometric SVG favicon.
- Purposeful motion only (`animejs` directional money-flow trace & money-protected counter; respects `prefers-reduced-motion`).
- Designed empty states, realistic skeletons, honest Render cold-start loading indicator, custom 404 route, React error boundary, and actionable error messages.
- Authentic, direct copy in active voice — no marketing buzzwords or AI filler.
