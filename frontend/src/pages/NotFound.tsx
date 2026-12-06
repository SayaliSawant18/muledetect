import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, Compass } from "lucide-react";
import { BrandMark, Button, Surface } from "@/components/ds/primitives";

export default function NotFound() {
  const { pathname } = useLocation();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas p-6" data-testid="not-found-page">
      <Surface className="w-full max-w-md p-8 text-center">
        <div className="mx-auto mb-5 flex items-center justify-center gap-2">
          <BrandMark className="size-6" />
          <span className="text-[15px] font-semibold text-ink">MuleDetect</span>
        </div>

        <div className="mx-auto mb-4 flex size-11 items-center justify-center rounded-[6px] border border-line bg-subtle text-ink-secondary">
          <Compass className="size-5" aria-hidden="true" />
        </div>

        <div className="font-mono text-[12px] font-semibold text-accent">Error 404</div>
        <h1 className="mt-1 text-[19px] font-semibold text-ink">Page not found</h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-ink-secondary">
          No investigation view exists at{" "}
          <span className="font-mono text-ink">{pathname}</span>. Return to the main cases desk to continue reviewing alerts.
        </p>

        <div className="mt-6 flex justify-center">
          <Link to="/">
            <Button variant="primary" size="md">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to Cases Desk
            </Button>
          </Link>
        </div>
      </Surface>
    </div>
  );
}
