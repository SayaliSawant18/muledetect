import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { BrandMark, Button, Surface } from "@/components/ds/primitives";

interface State {
  hasError: boolean;
  message: string;
}

export default class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || "An unexpected interface error occurred.",
    };
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-canvas p-6">
        <Surface className="w-full max-w-md p-8 text-center">
          <div className="mx-auto mb-5 flex items-center justify-center gap-2">
            <BrandMark className="size-6" />
            <span className="text-[15px] font-semibold text-ink">MuleDetect</span>
          </div>

          <div className="mx-auto mb-4 flex size-11 items-center justify-center rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] text-[#C81E1E]">
            <AlertTriangle className="size-5" aria-hidden="true" />
          </div>

          <h1 className="text-[18px] font-semibold text-ink">Something interrupted the desk</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-ink-secondary">
            The interface encountered a rendering error and stopped safely so no triage actions were misdirected.
          </p>

          <div className="mt-4 rounded-[6px] border border-line bg-subtle px-3 py-2 text-left font-mono text-[12px] text-ink-secondary">
            {this.state.message}
          </div>

          <div className="mt-6 flex justify-center">
            <Button variant="primary" size="md" onClick={() => window.location.reload()}>
              <RotateCcw className="size-4" aria-hidden="true" />
              Reload Investigation Desk
            </Button>
          </div>
        </Surface>
      </div>
    );
  }
}
