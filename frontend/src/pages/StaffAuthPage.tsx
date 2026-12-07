import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { SignIn, SignUp } from "@clerk/react";
import { ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/ds/primitives";
import { API_BASE } from "@/lib/api";

const TEST_ACCOUNTS = [
  ["Investigator (Maker)", "maker+clerk_test@example.com"],
  ["Checker (Bank-Authorized Officer)", "checker+clerk_test@example.com"],
  ["Admin", "admin+clerk_test@example.com"],
];

/** Shown only on the Clerk development instance (pk_test_): these allowlisted test accounts cannot exist in production. */
function TestAccess() {
  const [dev, setDev] = useState(false);
  useEffect(() => {
    fetch(`${API_BASE}/clerk/config`).then((r) => r.json()).then((c) => setDev(String(c.publishable_key).startsWith("pk_test_"))).catch(() => {});
  }, []);
  if (!dev) return null;
  return (
    <details className="w-full max-w-[400px] rounded-[6px] border border-line bg-surface px-4 py-3 text-[12.5px] text-ink-secondary" data-testid="test-staff-access">
      <summary className="cursor-pointer font-medium text-ink">Evaluator test staff access (preview only)</summary>
      <p className="mt-2">Only allowlisted accounts reach the desk. Other sign-ups wait for bank admin approval.</p>
      <ul className="mt-2 space-y-1 font-mono text-[12px] text-ink">
        {TEST_ACCOUNTS.map(([role, email]) => <li key={email}><span className="font-sans text-ink-muted">{role}:</span> {email}</li>)}
      </ul>
      <p className="mt-2">Password <span className="font-mono text-ink">Test-pass-12345!</span>. If asked for an email code, use <span className="font-mono text-ink">424242</span>.</p>
    </details>
  );
}

export default function StaffAuthPage({ mode }: { mode: "sign-in" | "sign-up" }) {
  return (
    <div className="flex min-h-svh bg-canvas" data-testid={`${mode}-page`}>
      <aside className="hidden w-[440px] shrink-0 flex-col justify-between border-r border-line bg-surface p-10 lg:flex">
        <div className="flex items-center gap-2.5">
          <BrandMark className="size-7" />
          <span className="text-[16px] font-semibold tracking-[-0.015em] text-ink">MuleDetect</span>
        </div>
        <div className="space-y-4">
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink">
            Bank staff investigation desk
          </h1>
          <p className="text-[14px] leading-relaxed text-ink-secondary">
            Investigators raise freeze requests. Only a Bank-Authorized Officer can approve them. Every decision is
            written to the case audit trail.
          </p>
          <div className="flex items-start gap-2.5 rounded-[6px] border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-3 text-[13px] text-[#065F46]">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>Runs alongside your existing fraud systems. Shadow Mode leaves customer accounts untouched.</span>
          </div>
        </div>
        <Link to="/grievance" className="text-[13px] font-medium text-accent hover:underline" data-testid="auth-customer-portal-link">
          Are you a customer? Check your account status
        </Link>
      </aside>
      <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
        {mode === "sign-in" ? (
          <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp />
        ) : (
          <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" />
        )}
        <TestAccess />
        <Link to="/grievance" className="text-[13px] font-medium text-accent hover:underline lg:hidden">
          Customer? Check your account status
        </Link>
      </main>
    </div>
  );
}
