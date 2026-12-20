# RungLab

**Offline-first, read-only AI engineering workbench for PLC, HMI/SCADA, and controls engineers.**

[Try Free for 30 Days](#try-free-for-30-days-source-available) • [GitHub](https://github.com/anikgithub22/RungLab) • [Download Local Release](https://github.com/anikgithub22/RungLab/releases) • [Buy Premium License](https://runglab.dev/pricing) • [Licensing Admin Guide](./LICENSING-ADMIN-GUIDE.md)

> **Safety Boundary:** RungLab never connects to, polls, or writes to live PLCs, fieldbuses, or production equipment. Local scans are labeled **"Local deterministic scan — offline, not simulated or hardware-tested"** and AI outputs are labeled **"AI-traced draft — not simulated or hardware-tested"**. All outputs must be reviewed and commissioned in the vendor IDE by a qualified controls or functional-safety engineer.

---

## Try Free for 30 Days (Source-Available)

The full source code is open for inspection and security auditing right here on GitHub. Clone or download it, run it locally on your own workstation for **30 days free**, and activate a **RungLab Premium** key when you are ready to continue.

```bash
git clone https://github.com/anikgithub22/RungLab.git
cd RungLab
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env (optional if using only Local Offline Scan)
npm run dev
```

After 30 days without a Premium key, RungLab enters **Read-Only Grace Mode**—the deterministic **Local Offline Scan**, previously saved review history, source artifacts, and `decisions.log` audit trails remain accessible while new AI analyses, translations, and `.pdf`/`.md`/`.csv` report exports require activation. *(Air-gapped plant laptop? Premium supports ECDSA-signed `RLPREM1` offline activation tokens generated via `npm run license:keygen` and `npm run license:sign` and verified locally without internet access.)*

---

## What RungLab Does

- **Dual Engine — Local Offline Scan + AI Deep Review:** Run instant, zero-API deterministic checks in the browser (works offline and in Read-Only Grace Mode), or run deep Gemini-powered engineering reviews strictly through your backend `/api/analyze` route.
- **Logic & Fault Reviewer:** Catch interlock flaws, divide-by-zero risks, latches never cleared, double-coil writes, conditional timers, missing edge triggers, and scan-order traps in ST, `.L5X`, SimaticML `.xml`, PLCopen XML, TwinCAT `.TcPOU`, or ladder screenshots.
- **Tag & I/O Auditor:** Detect duplicate physical addresses, orphaned tags, missing descriptions, and naming inconsistencies in CSV/XML tag exports.
- **HMI & Alarm Rationalizer:** Audit HMI screenshots and alarm history CSVs against ISA-101 and ISA-18.2 with visual priority distributions, peak 10-minute flood rate, zero-delay/deadband counts, auto-ack flags, and chattering tag lists.
- **Cross-Vendor Translator & Lock-In Analyzer:** Convert between Allen-Bradley Logix, Siemens S7-1500 SCL, CODESYS, TwinCAT, and OpenPLC with migration effort, lock-in scoring, and a side-by-side line-numbered diff viewer.
- **Offline Troubleshooter:** Correlate exported alarm/historian CSVs with PLC logic to trace probable line stops (`What to check first` & `What was NOT checked`).
- **SOP, FDS & Test Plan Generator:** Draft commissioning checklists and scenario-based offline test tables.
- **Workspace Productivity & Trust:**
  - Built-in **Quick-Start Guide** modal (plus a dismissible welcome banner) for new users explaining what RungLab does and how to run reviews.
  - **Tag Watchlist & Cross-File Search Sidebar** docked on the right to pin critical tags, mine candidate tags (excluding IEC keywords), filter references (`write`, `read`, `decl`, `csv`, `comment`), and click any hit to jump straight to the source line.
  - Clickable finding citations that switch file tabs and highlight the exact source line in the editor.
  - Side-by-side line-numbered diff viewer for translated code and suggested finding fixes.
  - Visual severity, review-gate progress, evidence-basis, and ISA-18.2 alarm charts.
  - Purely client-side **De-sanitization toggle** to restore `[REDACTED_*]` / `SITE1_` placeholders when viewing or exporting local fixes (never sent to any backend).
  - Persistent **Saved Review History** in browser `localStorage` with one-click snapshot reload and bounded **`decisions.log` JSON import** (5 MB / 1,000-entry safety cap).
  - **Audit-Ready Exports:** Export formatted **PDF reports (`.pdf`)**, **Markdown reports (`.md`)**, **formula-safe CSVs (`.csv`)**, and structured **`decisions.log` JSON** audit trails.
- **Safety Logic Guard (Client & Server):** Automatically detects and excludes safety-rated POUs (`Class="Safety"`, GuardLogix, Siemens F-blocks, PLCopen `SF_*`, TwinSAFE) both in the browser and inside `POST /api/analyze` so direct API calls cannot bypass the boundary.
- **Client-Side Privacy Sanitizer:** Redacts IPs/CIDR/MACs, emails, plant names, and user-defined tag prefixes in the browser *before* any payload leaves the workstation.
- **Security Hardening:** Includes per-client rate limiting on `/api/analyze`, `/api/verify-license`, and `/api/license/state`; strict cross-origin protection on mutating routes; browser hardening headers (`nosniff`, `Referrer-Policy`, `Permissions-Policy`, HTTPS HSTS); constant-time trial checksum checks with future-timestamp rejection; strict artifact/image/key allowlists and size caps; 10-second timeouts on external license checks; sanitized error responses; spreadsheet-formula-safe CSV exports; `http:`/`https:`-only checkout URLs; and regex-escaped bounded tag searches.
- **Human Review Gate & `decisions.log`:** Export locks whenever any `CRITICAL` finding remains `OPEN`; audit logs record the input SHA-256 fingerprint, finding IDs, Approve/Reject decisions, timestamps, and engineer notes.

---

## Packaging & Distribution Options

1. **Browser / Node ZIP (Easiest Local Download):** Distribute the repository ZIP; users run `npm install && npm run dev`, and `src/lib/license.ts` + `server.ts` track the 30-day trial in `localStorage` and `.runglab-license.json`.
2. **Desktop App (Tauri / Electron):** Package `npm run build` with `server.ts` as a local sidecar and set `RUNGLAB_DATA_DIR` to the OS application-data folder (`%APPDATA%\RungLab`, `~/Library/Application Support/RungLab`, `~/.config/RungLab`) so trial/license records persist outside browser storage.
3. **Open-Core Hosted Server (Hardest to Bypass):** Keep the UI visible on GitHub while routing `/api/analyze` and `/api/verify-license` via `VITE_API_BASE_URL` to a hosted Cloud Run / Vercel backend holding `GEMINI_API_KEY`, `LICENSE_PROVIDER`, `LICENSE_API_KEY`, and `CORS_ORIGIN`.

---

## Testing Trial Expiration Locally

Append `?simulateExpired=true` to the app URL (e.g. `http://localhost:3000/?simulateExpired=true`) to immediately preview Read-Only Grace Mode and the **Upgrade to RungLab Premium** paywall modal without changing system clocks.

---

## Licensing, Admin Guide & Attribution

- Licensed under [LICENSE-COMMERCIAL.md](./LICENSE-COMMERCIAL.md) (Source-Available 30-day free local evaluation; RungLab Premium license required after 30 days).
- Maintainers issuing licenses or configuring checkout: see [LICENSING-ADMIN-GUIDE.md](./LICENSING-ADMIN-GUIDE.md).
- See [NOTICE.md](./NOTICE.md) for MIT attribution to `rungstone` and open-source runtime dependencies.

