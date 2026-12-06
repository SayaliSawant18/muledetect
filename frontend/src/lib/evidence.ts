import type { EvidencePacket } from "@/lib/types";
import { inr } from "@/lib/format";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const dt = (iso: string) => new Date(iso).toLocaleString("en-IN", { hour12: false });

function triggerDownload(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const downloadEvidenceJson = (p: EvidencePacket) =>
  triggerDownload(`${p.case_id}.json`, JSON.stringify(p, null, 2), "application/json");

export function downloadEvidenceHtml(p: EvidencePacket) {
  const a = p.account;
  const f = p.features;
  const names = Object.fromEntries(p.subgraph.nodes.map((n) => [n.id, n.name]));
  const row = (k: string, v: unknown) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`;

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(p.case_id)} — Suspicious Transaction Evidence</title>
<style>
body{font:13px/1.55 "IBM Plex Sans",-apple-system,Segoe UI,sans-serif;color:#111827;max-width:880px;margin:32px auto;padding:0 24px}
h1{font-size:20px;margin:0}h2{font-size:13px;letter-spacing:.04em;border-bottom:1.5px solid #111827;padding-bottom:4px;margin-top:28px}
.top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111827;padding-bottom:14px}
.mono{font-family:"IBM Plex Mono",Consolas,monospace}.badge{display:inline-block;padding:2px 8px;border:1px solid #111827;border-radius:4px;font-weight:600;font-size:11px}
table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #D1D5DB;padding:6px 10px;text-align:left;vertical-align:top}th{background:#F7F8FA;width:30%}
.score{font-size:32px;font-weight:700}.muted{color:#4B5563;font-size:12px}ol li{margin-bottom:5px}
@media print{body{margin:0}button{display:none}}
</style></head><body>
<div class="top"><div><div class="muted">CONFIDENTIAL — FIU-IND STR Filing / Internal Fraud Operations</div>
<h1>Suspicious Transaction Report — Evidence Packet</h1>
<div class="mono">Case ID: ${esc(p.case_id)} | Generated: ${esc(dt(p.generated_at))}</div></div>
<div style="text-align:right"><div class="score">${p.risk_score}/100</div><span class="badge">${esc(p.tier)}</span> <span class="badge">${esc(p.status)}</span></div></div>
<p><strong>Summary:</strong> ${esc(p.summary)}</p>
<h2>1. Subject Account</h2><table>
${row("Account ID", a.account_id)}${row("Holder Name", a.holder_name)}${row("UPI ID", a.upi_id)}${row("Account Type", a.account_type)}
${row("KYC Level", a.kyc_level)}${row("Opened", dt(a.created_at))}${row("Last Active Before Burst", dt(a.last_active_at))}
${row("Device ID", a.device_id)}${row("Current Status", a.status)}${row("Detected Patterns", p.patterns.join(", ") || "None")}</table>
<h2>2. Grounds for Suspicion</h2><ol>${p.reasons.map((r) => `<li>${esc(r.text)} <span class="muted">(+${r.points} pts, ${esc(r.signal)})</span></li>`).join("")}</ol>
<h2>3. 15-Minute Velocity Indicators</h2><table>
${row("Inflow", inr(f.inflow_15m))}${row("Outflow", inr(f.outflow_15m))}${row("Pass-Through Ratio", `${Math.round(f.pass_through_ratio * 100)}%`)}
${row("Median Dwell Time", f.dwell_minutes == null ? "N/A" : `${f.dwell_minutes} min`)}${row("Fan-In / Fan-Out", `${f.fan_in_15m} / ${f.fan_out_15m}`)}
${row("New Beneficiaries", f.new_beneficiary_count_15m)}${row("Micro-Splits (< ₹10,000)", f.micro_split_count_15m)}
${row("Circular Path", f.cycle_path.length ? f.cycle_path.join(" -> ") : "None")}${row("Shared Device Accounts", f.shared_device_count)}
${row("Account Activity", f.is_dormant ? `Dormant ${f.dormant_days} days` : f.is_new ? `New account (${f.account_age_days} days)` : "Active")}</table>
<h2>4. Linked Money Trail (${p.subgraph.edges.length} transfers across ${p.subgraph.nodes.length} accounts)</h2>
<table><tr><th style="width:auto">Time</th><th style="width:auto">From</th><th style="width:auto">To</th><th style="width:auto">Amount</th><th style="width:auto">Classification</th></tr>
${[...p.subgraph.edges].sort((x, y) => x.timestamp.localeCompare(y.timestamp)).map((e) => `<tr><td class="mono">${esc(dt(e.timestamp))}</td><td>${esc(names[e.source] ?? "")} <span class="mono">${esc(e.source)}</span></td><td>${esc(names[e.target] ?? "")} <span class="mono">${esc(e.target)}</span></td><td class="mono">${esc(inr(e.amount))}</td><td>${esc(e.source_type === "benign" ? "Regular" : "Flagged ring")}</td></tr>`).join("")}</table>
<h2>5. Case Audit Trail</h2><table><tr><th style="width:auto">Time</th><th style="width:auto">Actor</th><th style="width:auto">Action</th><th style="width:auto">Note</th></tr>
${p.audit_trail.map((x) => `<tr><td class="mono">${esc(dt(x.at))}</td><td>${x.actor === "auto" ? "MuleDetect Engine" : "Investigator"}</td><td class="mono">${esc(x.action)}</td><td>${esc(x.note)}</td></tr>`).join("")}</table>
<p class="muted" style="margin-top:28px">Generated by MuleDetect. Risk scores are deterministic and explainable; this packet supports investigator review.</p>
<button onclick="window.print()">Print or Save PDF</button>
</body></html>`;

  triggerDownload(`${p.case_id}.html`, html, "text/html");
}
