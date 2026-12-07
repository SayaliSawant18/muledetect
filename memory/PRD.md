# MuleDetect: Production-Readiness Upgrade (PRD)

## Original problem
Upgrade the existing MuleDetect app (FastAPI + NetworkX + MongoDB, React+TS+Vite+Tailwind) so banks can adopt it as an
additional intelligence & recovery layer alongside existing fraud systems (e.g. RBIH MuleHunter.ai): 6 pillars:
Shadow/Enforce mode, account profiling + blacklist, fund tracing & recovery prioritisation, maker-checker approvals
(no auto-freeze), customer grievance mechanism, tests. Preserve the detection engine, live graph, 3-typology
simulation, STR export, and the DESIGN_BRIEF design system.

## User choices
- Checker = real staff login with a checker role (Emergent-managed Clerk, email+password + Google)
- Customer portal = separate public /grievance page
- Admin email: skipped (ADMIN_EMAIL not set)

## Architecture
- backend: engine/{pipeline,scorer,features,explain,recovery,graph}.py; routers/{alerts,approvals,grievances,system,metrics,simulate,...}
  staff.py (roles admin/checker/investigator in Mongo `users`, /api/me, /api/users), clerk_auth.py
- Mongo collections added: settings (mode), approvals, grievances, users
- frontend: App.tsx (ClerkAuthProvider, gated "/", public /grievance, /sign-in, /sign-up), Desk tabs: Cases, Approvals,
  Grievances, Live Feed, Benchmarks, Staff (admin)

## Implemented (2026-12-07)
- SHADOW (default) / ENFORCE mode, GET/POST /api/system/mode (checker/admin); shadow = no status change, no blocks,
  shadow_recommended_action + shadow_would_protect_inr; ENFORCE = temporary 15m holds only; never auto-freeze
- Account types incl. trader; seeded 8 traders, 4 receive-only accounts, 3 blacklist hits; scoring: +35 watchlist,
  receive-only safeguard (cap at MONITOR, Recovery Sink), merchant/trader dampening with explanatory notes
- Fund trace /api/alerts/{id}/fund-trace (recoverable / at-risk / exited, priority, targets); alerts list has recovery fields
- Maker-checker: /api/alerts/{id}/freeze-request, /api/approvals, /api/approvals/{id}/decide (own request blocked)
- Grievances: /api/grievances/lookup, POST /api/grievances, GET by id (public), staff list + resolve; 3 seeded samples
- Frozen accounts can only be released by a Checker (triage clear/monitor -> 409; grievance unfreeze needs checker)
- UI: mode switcher + pill, Shadow Evaluation panel, badges, classification check, fund trace panel, sort-by,
  freeze request modal, approvals queue, grievances desk, customer portal, staff roles page
- Tests: backend/tests/test_engine.py (33 pass); `npm run build` passes

## Security hardening (2026-12-07, iteration 2-3)
- All desk/control routers use router-level Depends(require_staff); only /health, /clerk/config, grievance lookup,
  grievance submit and GET grievance by id are public. /reset and /demo/reset need checker/admin.
- Onboarding: role PENDING_ACCESS by default; access via ADMIN_EMAIL, ALLOWED_STAFF_EMAILS / ALLOWED_STAFF_DOMAINS
  (verified email) or Checker/admin invite (POST /api/staff/invites). Pending users see the "Request Bank Admin Access" screen.
- Grievance lookup/submit need registered_contact_last4 or otp_demo_code (GRIEVANCE_DEMO_OTP, disabled in Live);
  the same 403 for unknown and mismatched references; rate limit 10/min per real client IP (TRUSTED_PROXY_HOPS=2)
  and 10 failed tries/min per reference; ticket GET 60/min per IP.
- Frontend uses same-origin /api (VITE_BACKEND_URL removed; runtime override window.MULEDETECT_API_URL).
- 39 pytest pass; npm run build passes.

## Backlog
- P1: real SMS OTP provider (replace demo OTP 123456); Redis-backed rate limiter for multi-worker deploys
- P1: set ADMIN_EMAIL so a real admin can promote checkers; gate /demo/reset and triage endpoints to staff
- P1: rate limit / OTP on public grievance lookup
- P2: per-target checkboxes in freeze request; UNFREEZE approval type; split MoneyTrail.tsx; code-split bundle
