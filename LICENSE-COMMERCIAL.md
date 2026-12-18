# RungLab Source-Available & Commercial Evaluation License

Copyright (c) 2026 RungLab. All rights reserved.

This repository is distributed under a **Source-Available Commercial Evaluation License** (modeled after Business Source License / PolyForm Source-Available principles), **not** an open-source MIT license. Source code is published visibly so PLC, SCADA, and industrial safety engineers can independently inspect client-side sanitization, safety logic exclusion, and offline boundaries prior to local use.

---

## 1. Permitted Use — 30-Day Free Local Evaluation
- You may download, build, and run RungLab locally on a single workstation for **30 days** at no cost for offline engineering evaluation, validation, and testing.
- Trial start metadata (`firstRunTimestamp`, `installId`, and SHA-256 verification checksum) is persisted locally in `localStorage` and `.runglab-license.json` (or `RUNGLAB_DATA_DIR` when packaged as a desktop app).

## 2. Read-Only Grace Mode After Day 30
- Upon expiration of the 30-day evaluation period without an active **RungLab Premium** license key, RungLab transitions automatically to **Read-Only Grace Mode**:
  - Previously analyzed results, source artifacts, and `decisions.log` audit exports remain readable so engineers are never locked out of their own data.
  - Running new AI reviews, Cross-Vendor Translations, and Report Exports (`.md` / `.csv`) is locked until a valid RungLab Premium license key is activated.

## 3. RungLab Premium Commercial License
- Continued usage beyond 30 days, team/plant deployment, or commercial consulting use requires a **RungLab Premium** license purchased at:
  - https://runglab.example.com/pricing
- Activation supports:
  1. **Online Provider Validation** via `/api/verify-license` (Lemon Squeezy, Gumroad, Polar, or Keygen using server-side credentials).
  2. **Air-Gapped Offline Tokens** (`RUNGLAB1.<payload>.<signature>`) cryptographically verified offline via the embedded ECDSA P-256 public key for plant laptops without internet access.

## 4. Explicit Restrictions (Non-MIT)
Without a separate written commercial OEM, enterprise, or redistribution agreement with RungLab, you may **NOT**:
1. Strip, disable, circumvent, or alter the 30-day trial timer, Read-Only Grace Mode, or license validation logic (`src/lib/license.ts` and license gates in `server.ts`).
2. Rebrand, repackage, or redistribute RungLab (in source or compiled form) as a free, hosted, or competing commercial product or service.
3. Sublicense, sell, or provide RungLab as a multi-tenant SaaS offering to third parties.

## 5. Third-Party Attributions
- Third-party open-source packages and inspiration credits (including `rungstone`, MIT License) are documented separately in `NOTICE.md` under their respective licenses. Those attributions do not alter the source-available commercial terms governing RungLab itself.

## 6. Industrial Safety Disclaimer & Limitation of Liability
- RungLab is a **read-only offline engineering aid** that never connects to, polls, or writes to live PLCs, fieldbuses, or production equipment.
- All outputs are **"AI-traced draft — not simulated or hardware-tested"**. RungLab does not certify or verify functional safety, SIL, or Performance Level (PL) ratings. All control logic modifications must be reviewed, simulated, and commissioned in the vendor IDE by a qualified controls or functional-safety engineer.
- THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED.
