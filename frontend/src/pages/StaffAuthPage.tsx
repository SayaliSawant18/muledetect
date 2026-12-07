import { Link } from "react-router-dom";
import { SignIn, SignUp } from "@clerk/react";
import { ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/ds/primitives";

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
        <Link to="/grievance" className="text-[13px] font-medium text-accent hover:underline lg:hidden">
          Customer? Check your account status
        </Link>
      </main>
    </div>
  );
}
