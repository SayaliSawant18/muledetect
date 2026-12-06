# MuleDetect — Real-Time Mule Account Detection

> *"Follow the money, not just the single transaction — catch coordinated mule rings before stolen funds leave the network."*

[![Track: FinTech](https://img.shields.io/badge/Builders'%20Sprint%202026-FinTech%20Track-1D4ED8?style=flat-square)](https://unstop.com/p/yukticart-presents-builders-sprint-2026-yukticart-1834799)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.141-047857?style=flat-square)](https://fastapi.tiangolo.com)
[![React + Vite](https://img.shields.io/badge/React%20%2B%20Vite-TypeScript-1D4ED8?style=flat-square)](https://vitejs.dev)
[![NetworkX](https://img.shields.io/badge/Graph-NetworkX%203.6-B45309?style=flat-square)](https://networkx.org)
[![MongoDB Atlas](https://img.shields.io/badge/Database-MongoDB%20Atlas-047857?style=flat-square)](https://www.mongodb.com/atlas)
[![License: MIT](https://img.shields.io/badge/License-MIT-334155?style=flat-square)](LICENSE)

---

## Live Links

| Resource | Link |
|---|---|
| **Live Web App** | https://muledetect-frontend.onrender.com |
| **1-Click Auto-Demo** | https://muledetect-frontend.onrender.com/?demo=1 |
| **Backend Health Check** | https://muledetect-backend.onrender.com/api/health |
| **Demo Video (< 2 min, MP4)** | `<PASTE_GOOGLE_DRIVE_SHARE_LINK_HERE>` |
| **GitHub Repository** | https://github.com/SayaliSawant18/muledetect |

---

## 1. The Problem

Digital payment fraud across instant rails (UPI, IMPS, NEFT) rarely stops at one account:

1. **Rapid mule layering:** Stolen funds jump across dormant or newly opened, minimal-KYC accounts within minutes.
2. **Micro-splitting defeats static rules:** A traditional rule like *"flag single transfers > ₹50,000"* misses ₹45,000 split into five ₹8,000–₹9,500 hops, while falsely flagging legitimate ₹65,000 salary credits.
3. **Late batch reviews lose funds:** By the time end-of-day reviews flag an anomaly, the money has already been cashed out.

---

## 2. Our Solution

**MuleDetect** maintains a live directed account-to-account transaction graph, scores velocity and network topology in sub-millisecond engine time, explains every alert in plain English with exact rupee figures, and applies **graduated responses** that pause outbound cash-outs without disrupting legitimate inbound receipts.

### Three Mule Typologies Detected

| Typology | How It Operates | How MuleDetect Catches It |
|---|---|---|
| **Rapid Pass-Through** | ₹40k–₹60k enters a dormant/new account; within 2–8 minutes, ≥80% is micro-split (`< ₹10,000`) to 4–5 new payees. | Pass-through ratio (`outflow / inflow`), sub-10-min dwell time, micro-split count, new-beneficiary burst, dormancy/KYC context. |
| **Circular Flow** | Funds loop `A → B → C → D → A` across 3–5 time-ordered hops within an hour to obscure origin. | Time-ordered directed cycle detection (`≤ 5 hops`) on a live NetworkX `MultiDiGraph` with clickable loop trace. |
| **Hub-and-Spoke** | 6–10 spoke accounts funnel transfers into a central mule hub that fans out to new beneficiaries, often sharing the same device ID. | Fan-in / fan-out burst counters + shared device cluster matching + rapid outbound forwarding. |

---

## 3. Investigation Desk Features

- **Structured Money Trail (Flow Map + Network View):** Defaults to a readable 3-column left-to-right **Flow Map** (`Inbound Senders → Subject Account → Outbound Payees`) displaying exact rupee amounts, micro-split tags, shared device callouts, and circular return arcs — plus a deterministic zero-overlap concentric **Network View** (`1-hop` / `2-hop`).
- **Focused Three-Tab Navigation:** Clean separation between **Cases** (flagged queue + active investigation), **Live Feed** (full-height searchable UPI/IMPS/NEFT ledger), and **Benchmarks** (MuleDetect vs static ₹50,000 rule, per-event scoring latency vs `50 ms SLA`, alert tier breakdown, and false-positive safeguards).
- **Explainable 0–100 Risk Scoring:** Plain-English reason list citing real rupee amounts, dwell times, shared devices, and point contributions.
- **Graduated Triage Controls (`Monitor`, `Hold Outbound 15m`, `Escalate`, `Freeze Ring`, `Clear`):**
  - Outbound holds pause debits while keeping inbound credits open.
  - **Test Cash-Out Block** demonstrates live blocking (`Blocked` tag + animated **Money Protected ₹** counter).
  - **Freeze Ring** previews exact linked accounts before freezing them together with a full **Case Audit Trail**.
- **RBI / FIU-IND Ready STR Evidence Packet:** Downloadable printable HTML dossier and raw JSON (`MD-STR-*`).

---

## 4. Detection Engine Scoring Rubric

Every transaction updates the live graph and scores counterparties across an additive 0–100 scale (capped at 100):

| Signal | Condition (15-min rolling window) | Points |
|---|---|---:|
| **Rapid Pass-Through** | `pass_through_ratio >= 0.80` AND `inflow >= ₹10,000` | **+25** |
| **Circular Flow** | Time-ordered directed cycle (`≤ 5 hops`, within 60 min) | **+20** |
| **New-Beneficiary Burst** | `>= 4` distinct first-time outbound payees | **+15** |
| **Fast Dwell Time** | Median inbound → outbound dwell `< 10 min` AND `outflow >= ₹5,000` | **+10** |
| **Fan-In Burst** | `>= 5` distinct inbound senders | **+10** |
| **Shared Device Cluster** | Shares `device_id` with `>= 2` other accounts | **+10** |
| **Dormant / New Account** | Dormant (`90+` days) or new (`< 30` days), counted **only** with a behavioral signal | **+10** |
| **Micro-Splitting** | `>= 3` outbound transfers `< ₹10,000` after `>= ₹15,000` inflow | **+5** |

### Risk Tiers
- `0–39` **Normal** — zero friction, no alert
- `40–59` **Monitor** — silent tracking; customer unaffected
- `60–79` **Hold** — 15-minute outbound debit hold (inbound unaffected)
- `80–100` **High Risk** — immediate escalation + outbound hold + ring triage

---

## 5. Architecture & Stack

- **Backend (`backend/`):** Python 3.12, FastAPI, `asyncio.Queue` ingest pipeline, `NetworkX` rolling `MultiDiGraph`, Motor async MongoDB driver, in-memory alert cache.
- **Frontend (`frontend/`):** React 19, TypeScript, Vite, Tailwind CSS v4, `IBM Plex Sans` + `IBM Plex Mono`, `lucide-react`, `recharts`, `animejs`, `@tanstack/react-query`. Design standards documented in [`frontend/DESIGN_BRIEF.md`](frontend/DESIGN_BRIEF.md).
- **Database:** MongoDB Atlas (auto-seeds `225` accounts and `1,500` benign baseline transactions on an empty database).

---

## 6. One-Click Deployment (Render Blueprint)

This repository includes [`render.yaml`](render.yaml) configuring both `muledetect-backend` (Python Web Service) and `muledetect-frontend` (Static Site):

1. Create a free MongoDB Atlas M0 cluster and allow network access `0.0.0.0/0`.
2. In Render → **New + → Blueprint** → connect `SayaliSawant18/muledetect`.
3. Paste your `mongodb+srv://...` URI into `MONGO_URL` and click **Deploy Blueprint**.

---

## 7. Running Locally

### Backend
```bash
cd backend
pip install -r requirements.txt
# Set MONGO_URL, DB_NAME=muledetect, CORS_ORIGINS=*
uvicorn server:app --reload --port 8000
```

### Frontend
```bash
cd frontend
cp .env.example .env.local   # set VITE_BACKEND_URL=http://localhost:8000
npm ci
npm run dev
```

---

## 8. Team Fantastic Four

*Watumull Institute of Engineering and Technology — Builders' Sprint 2026 (FinTech Track)*

- **Ariba Gazi** — Team Lead
- **Sayali Sawant** — Team Member
- **Pragati Kawade** — Team Member
- **Rutuja Gawade** — Team Member

---

## License

Released under the [MIT License](LICENSE).
