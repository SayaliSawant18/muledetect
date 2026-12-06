import { Button, Modal } from "@/components/ds/primitives";

const PATTERNS = [
  {
    name: "Rapid Pass-Through",
    points: "Up to +65 pts",
    summary:
      "Victim funds enter a dormant or newly opened account, and at least 80% leaves within minutes in small transfers under ₹10,000 to first-time beneficiaries.",
  },
  {
    name: "Circular Flow",
    points: "+20 pts cycle match",
    summary:
      "Stolen funds loop across 3 to 5 accounts and return to the origin within an hour (with 1–3% skimmed per hop) to disguise the trail.",
  },
  {
    name: "Hub-and-Spoke",
    points: "+10 fan-in, +10 shared device",
    summary:
      "Multiple spoke accounts funnel smaller transfers into a central mule hub, which then fans out to new accounts — often operated from the same physical device.",
  },
];

const TIERS = [
  { range: "0 – 39", tier: "Normal", action: "Zero friction; no alert created." },
  { range: "40 – 59", tier: "Monitor", action: "Silent tracking in the queue; customer unaffected." },
  { range: "60 – 79", tier: "Hold", action: "15-minute outbound debit hold; inbound credits remain open." },
  { range: "80 – 100", tier: "High Risk", action: "Immediate escalation with outbound hold and ring triage." },
];

export default function GuideModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="max-w-2xl"
      title="How MuleDetect Works"
      description="MuleDetect tracks account-to-account money flow across UPI, IMPS, and NEFT in real time instead of judging single transfers against static rupee limits."
      testId="how-it-works-dialog"
      footer={
        <Button variant="primary" onClick={onClose}>
          Close guide
        </Button>
      }
    >
      <div className="space-y-6">
        <div>
          <h3 className="text-[13.5px] font-semibold text-ink">Three Mule Patterns Detected</h3>
          <div className="mt-3 divide-y divide-line rounded-[6px] border border-line">
            {PATTERNS.map((p) => (
              <div key={p.name} className="p-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[13.5px] font-semibold text-ink">{p.name}</span>
                  <span className="font-mono text-[11.5px] text-ink-muted">{p.points}</span>
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-ink-secondary">{p.summary}</p>
              </div>
            ))}
          </div>
        </div>

        <div>
          <h3 className="text-[13.5px] font-semibold text-ink">Graduated Risk Response</h3>
          <div className="mt-3 overflow-hidden rounded-[6px] border border-line">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-subtle text-[12px] text-ink-muted">
                <tr>
                  <th className="px-3.5 py-2 font-medium">Score</th>
                  <th className="px-3.5 py-2 font-medium">Tier</th>
                  <th className="px-3.5 py-2 font-medium">Automatic Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {TIERS.map((t) => (
                  <tr key={t.tier}>
                    <td className="px-3.5 py-2 font-mono text-[12px] text-ink">{t.range}</td>
                    <td className="px-3.5 py-2 font-medium text-ink">{t.tier}</td>
                    <td className="px-3.5 py-2 text-ink-secondary">{t.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Modal>
  );
}
