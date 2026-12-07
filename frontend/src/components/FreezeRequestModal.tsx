import { useEffect, useState } from "react";
import { Send, TriangleAlert } from "lucide-react";
import type { ApprovalType, FreezePreview } from "@/lib/types";
import { APPROVAL_LABEL } from "@/lib/format";
import { Button, Modal, Skeleton } from "@/components/ds/primitives";
import AccountBadges from "@/components/AccountBadges";

export default function FreezeRequestModal({
  open,
  onClose,
  kind,
  preview,
  loading,
  busy,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  kind: ApprovalType;
  preview?: FreezePreview;
  loading: boolean;
  busy: boolean;
  onSubmit: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  useEffect(() => {
    if (open) setNote("");
  }, [open]);
  const profiles = preview?.target_profiles ?? [];
  const shown = kind === "FREEZE_RING" ? profiles : profiles.filter((p) => p.account_id === preview?.account_id);
  const flagged = shown.filter((p) => p.warnings.length > 0);
  const valid = note.trim().length >= 10;

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="max-w-2xl"
      title={`Request: ${APPROVAL_LABEL[kind]} (Maker)`}
      description="Nothing is frozen now. A Bank-Authorized Officer (Checker) must review the evidence and approve before any account is restricted."
      testId="freeze-request-dialog"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="dark" disabled={!valid || loading || shown.length === 0} loading={busy} data-testid="freeze-request-submit" onClick={() => onSubmit(note.trim())}>
            <Send className="size-3.5" aria-hidden="true" />
            Send to Checker ({shown.length} account{shown.length === 1 ? "" : "s"})
          </Button>
        </>
      }
    >
      {loading ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <div className="space-y-4">
          {flagged.length > 0 && (
            <div className="flex items-start gap-2.5 rounded-[6px] border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-3 text-[13px] text-[#92400E]" data-testid="freeze-request-warning">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-[#B45309]" aria-hidden="true" />
              <span>
                {flagged.length === 1 ? "1 account in this request is" : `${flagged.length} accounts in this request are`} merchant, trader or receive-only.
                These are often legitimate businesses or victims. Check them before requesting a freeze.
              </span>
            </div>
          )}
          <div className="max-h-56 space-y-1.5 overflow-y-auto" data-testid="freeze-target-list">
            {shown.map((p) => (
              <div key={p.account_id} className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-line px-3 py-2">
                <div>
                  <span className="font-mono text-[12.5px] font-medium text-ink">{p.account_id}</span>
                  <span className="ml-2 text-[12.5px] text-ink-secondary">{p.holder_name}</span>
                  {p.account_id === preview?.account_id && <span className="ml-1 text-[12px] text-ink-muted">(subject)</span>}
                  {p.warnings.map((w) => <div key={w} className="text-[11.5px] text-[#B45309]">{w}</div>)}
                </div>
                <AccountBadges type={p.account_type} receiveOnly={p.is_receive_only} blacklisted={p.is_blacklisted} blacklistSource={p.blacklist_source} compact idPrefix={`fr-${p.account_id}`} />
              </div>
            ))}
          </div>
          <label className="block">
            <span className="text-[12.5px] font-medium text-ink">Justification note (required)</span>
            <textarea
              data-testid="freeze-justification-input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Summarise the evidence the Checker should verify (at least 10 characters)"
              className="mt-1 h-24 w-full rounded-[6px] border border-line-strong px-3 py-2 text-[13.5px] focus:border-accent focus:outline-none"
            />
          </label>
        </div>
      )}
    </Modal>
  );
}
