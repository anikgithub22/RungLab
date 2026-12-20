# RungLab Licensing & Commercial Admin Guide

This guide is for maintainers distributing **RungLab** under the **Source-Available Commercial Evaluation License** (`LICENSE-COMMERCIAL.md`). It covers checkout links, online license providers, air-gapped `RLPREM1` token issuance, key rotation, and QA testing.

---

## 1. Configure Your Checkout URL (`VITE_CHECKOUT_URL`)

The **Buy Premium** button inside the **Upgrade to RungLab Premium** modal reads `VITE_CHECKOUT_URL` at build time (defaulting to `https://runglab.dev/pricing` if unset).

1. Add `VITE_CHECKOUT_URL` to `.env` (or your CI/CD build environment):
   ```bash
   VITE_CHECKOUT_URL="https://checkout.yourdomain.com/runglab-premium"
   ```
2. Rebuild the frontend (`npm run build`) so Vite bakes the updated URL into the client bundle.
3. Update the top-level **Buy Premium License** link in `README.md` to match.

---

## 2. Connect an Online License Provider (`/api/verify-license`)

All admin/provider API keys live strictly on the backend (`server.ts`) and are never shipped to the browser.

Set the following server-side environment variables:

```bash
LICENSE_PROVIDER="lemonsqueezy"   # lemonsqueezy | gumroad | polar | keygen
LICENSE_API_KEY="your_server_side_secret_key"
LICENSE_PRODUCT_ID="your_product_or_policy_id"
# Required only for Keygen:
LICENSE_ACCOUNT_ID="your_keygen_account_id"
```

When an engineer pastes a key online, `src/lib/license.ts` sends `POST /api/verify-license` with `{ licenseKey, installId }`. The server validates it against your provider, persists the activation to `.runglab-license.json`, and returns `{ valid: true, license }`.

---

## 3. Issue Air-Gapped Offline Tokens (`RLPREM1`)

Controls engineers working on offline plant laptops cannot reach `/api/verify-license`. RungLab solves this using asymmetric **ECDSA P-256** signatures: only the **public** key ships in the app, while the **private** signing key stays on your secure admin machine.

### Step A — Generate Your Keypair (Once)

```bash
npm run license:keygen
```

This creates `.runglab-keys/private.pem` (gitignored — back this up securely in a password manager/HSM; **never commit it**) and prints the **SPKI Base64 public key**.

### Step B — Embed / Configure the Public Key

Set both variables in your build/release environment (never place the private `.pem` key in `.env`):

```bash
RUNGLAB_OFFLINE_PUBLIC_KEY="<SPKI_BASE64_PUBLIC_KEY>"
VITE_RUNGLAB_OFFLINE_PUBLIC_KEY="<SPKI_BASE64_PUBLIC_KEY>"
```

### Step C — Sign a Customer Token

```bash
npm run license:sign -- \
  --email engineer@customer-plant.com \
  --license-id RL-2026-0042 \
  --expires 2027-12-31
```

This prints an `RLPREM1.<payload>.<signature>` token you can email or include on an invoice/delivery portal. The customer pastes the token directly into **Enter License Key** inside RungLab; Web Crypto verifies the signature locally with zero internet access.

*(Legacy `RUNGLAB1.*` tokens continue to verify cleanly.)*

---

## 4. Rotating Signing Keys

1. Generate a new keypair with `npm run license:keygen` into a new backup folder before overwriting `.runglab-keys/`.
2. Update `RUNGLAB_OFFLINE_PUBLIC_KEY` and `VITE_RUNGLAB_OFFLINE_PUBLIC_KEY` in the next RungLab release.
3. Keep note of which release version shipped with each public key so you can support renewals or reinstalls.

---

## 5. Desktop & Open-Core Packaging Notes

- **Local Browser / Node ZIP:** Engineers run `npm install && npm run dev`. Trial state persists in both `localStorage` and `.runglab-license.json`.
- **Desktop Wrapper (Tauri / Electron):** Set `RUNGLAB_DATA_DIR` to the OS app-data folder (`%APPDATA%\RungLab`, `~/Library/Application Support/RungLab`, or `~/.config/RungLab`) so trial records survive browser cache clears.
- **Open-Core Hosted API:** Host `server.ts` on Cloud Run / Render / Fly.io with `GEMINI_API_KEY`, `LICENSE_PROVIDER`, `LICENSE_API_KEY`, and `CORS_ORIGIN`. Point the public frontend build to it via `VITE_API_BASE_URL`.

---

## 6. QA Checklist: Testing Trial Expiration

- **Preview Read-Only Grace Mode:** Open `http://localhost:3000/?simulateExpired=true`.
- **Verify Local Offline Scan Remains Available:** Even when expired, engineers can run **Run Offline Scan**, browse **Saved Review History**, and inspect/export `decisions.log`.
- **Verify Gated Actions:** AI Deep Review, Cross-Vendor AI Translation, **Export Report (.md)**, and **Export Findings (.csv)** prompt the **Upgrade to RungLab Premium** modal.
- **Verify Air-Gapped Activation:** Disconnect network / disable Wi-Fi (or set browser DevTools to Offline), paste a signed `RLPREM1.*` token, and confirm immediate activation to **Premium**.
- **Reset Local State for Testing:** Delete `.runglab-license.json` and clear `runglab.trial.v1` / `runglab.license.v1` in browser `localStorage`.
