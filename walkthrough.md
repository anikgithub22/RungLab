# Security Summary

**Reviewed Files**
- `server.ts` (API routes, request handling, license verification, trial persistence, headers, rate limiting)
- `src/lib/license.ts` (checkout URL validation and client license helper)
- `src/utils/exporters.ts` (CSV, Markdown, and JSON audit log exports)
- `src/utils/historyStorage.ts` (local review history and `decisions.log` import validation)
- `src/utils/tagSearch.ts` (cross-file tag search and regex escaping)
- `src/utils/safetyGuard.ts` (shared safety-rated PLC logic exclusion filter)
- `scripts/generate-offline-token.ts` and `src/components/LicenseModal.tsx` (key handling and activation flow)

**Issues Resolved**
8 issues fixed across backend routes and client export/import helpers, plus 5 baseline safeguards verified clean.

### Issues Resolved

| Area | Issue Found | Fix Applied |
| --- | --- | --- |
| Request flooding & abuse | `/api/analyze`, `/api/verify-license`, and `/api/license/state` had no per-client throttling | Added a bounded sliding-window rate limiter (`15 / 10 min` for `/api/analyze`, `12 / 10 min` for `/api/verify-license`, `60 / 10 min` for `/api/license/state`) returning HTTP `429` with `Retry-After`. |
| Cross-origin requests & headers | Mutating `/api/*` routes accepted cross-site browser origins, `CORS_ORIGIN` did not use a strict allowlist, and browser hardening headers were missing | Disabled `X-Powered-By`, set `trust proxy`, added `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and HTTPS-only HSTS (without `X-Frame-Options` so embedded preview still works). Replaced open CORS with an exact-match allowlist and blocked untrusted cross-origin `POST`/`PUT`/`PATCH`/`DELETE` requests with HTTP `403`. |
| Trial timestamp tampering | Future-dated trial timestamps could be saved if signed with a valid checksum, and checksum comparison was not constant-time | Enforced a 5-minute clock-skew limit rejecting future timestamps, validated `installId` length/charset, and switched checksum comparison to constant-time comparison. |
| Client-only safety logic guard | Direct API callers could bypass browser-side filtering and send safety-rated PLC blocks straight to analysis | Reused `runSafetyLogicGuard` on the server inside `POST /api/analyze`, rejecting safety-only submissions with HTTP `400` and stripping excluded safety blocks from mixed files before calling the AI service. |
| Input validation & timeouts | Analysis inputs, image MIME types, vendor options, license key lengths, and outbound provider calls lacked strict bounds and timeouts | Enforced strict allowlists for vendors, SOP focus, artifact roles, and image MIME types (`image/png`, `image/jpeg`, `image/webp`); capped artifact/image counts, sizes, and key lengths; sanitized artifact names; added clean JSON errors for malformed/oversized bodies; and added a 10-second timeout to all 4 external license provider requests. |
| Error message leakage | Non-transient upstream failures returned raw internal error messages to callers | Logged full errors server-side and returned a generic user-safe error message on non-transient failures. |
| Checkout URL & CSV formula safety | Configurable checkout URL accepted arbitrary URL schemes, and CSV export could pass spreadsheet formulas verbatim | Restricted `VITE_CHECKOUT_URL` to `http:` and `https:` with safe fallback to the default pricing URL. Prefixed CSV cells starting with `=`, `+`, `-`, `@`, tab, or carriage return with `'` (while keeping plain numeric values like `-42.5` intact). |
| Audit import & search bounds | Imported `decisions.log` files had no file/entry size limits, and tag searches accepted unbounded queries | Added a 5 MB file limit, a 1,000-entry decision cap, and per-field length caps in `parseImportedDecisionsLog`, and capped tag search queries at 128 characters with escaped regex matching. |

### Safeguards Verified

| Check | Result |
| --- | --- |
| Dependency vulnerability scan (`bun audit`) | Passed — 0 vulnerabilities found across 282 packages. |
| Unsafe HTML / script execution sinks (`src/`, `server.ts`, `scripts/`) | Passed — zero occurrences of raw HTML injection, `eval`, `new Function`, shell execution, or popup APIs. |
| Secret & key isolation | Passed — `GEMINI_API_KEY`, license provider API keys, and private signing keys remain strictly server-side / outside the repository. |
| Malformed JSON handling | Passed — returns HTTP `400` with `{ "error": "Invalid JSON request body." }` instead of stack traces. |
| Embedded preview compatibility | Passed — `X-Frame-Options` is intentionally omitted while `nosniff`, `Referrer-Policy`, `Permissions-Policy`, and conditional HSTS are enabled. |

## PoC Verification

All checks below were executed in-process against the hardened Express app on an ephemeral loopback port (`127.0.0.1`) and against the client helper modules directly (`RUNGLAB_NO_LISTEN=1`). Every assertion passed.

1. **Cross-origin deactivation & analysis block**
   - Action: Sent `DELETE /api/license/active` and `POST /api/analyze` with `Origin: https://evil.example`.
   - Result: Both requests were rejected with HTTP `403` before touching license state or analysis logic. Same-origin `POST /api/license/state` passed the origin guard.
2. **Future-dated trial forgery**
   - Action: Sent `POST /api/license/state` with `firstRunTimestamp` set to `2099-01-01T00:00:00Z` and a matching valid SHA-256 checksum.
   - Result: Rejected with HTTP `400` (`Trial timestamp cannot be in the future.`).
3. **Server-side safety logic guard bypass attempt**
   - Action: Sent `POST /api/analyze` directly with a Structured Text `FUNCTION_BLOCK` calling `SF_EmergencyStop()`.
   - Result: Rejected with HTTP `400` and `safetyExcluded: true` before any upstream AI request was made.
4. **Unsupported image upload & oversized license key**
   - Action: Sent `POST /api/analyze` with MIME type `image/svg+xml`, and `POST /api/verify-license` with a 5,000-character key.
   - Result: Both rejected with HTTP `400`.
5. **Request burst throttling**
   - Action: Sent repeated requests to `/api/verify-license` (15 attempts) and `/api/analyze` (16 attempts).
   - Result: Both endpoints returned HTTP `429` with a `Retry-After` header once the window limit was reached.
6. **Hardening headers & error hygiene**
   - Action: Requested `GET /api/health` (plain and with `x-forwarded-proto: https`) and sent invalid JSON to `POST /api/license/state`.
   - Result: Confirmed `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, HTTPS-only `Strict-Transport-Security`, no `X-Powered-By`, no `X-Frame-Options`, and clean `400` JSON on malformed bodies.
7. **Client export, import, URL, and search protections**
   - Action: Exported CSV containing `=CMD|calc`, `+SUM(A1:A2)`, `@evil`, `-CMD|run`, and `-42.5`; imported a >5 MB JSON string and a 1,200-entry `decisions.log` with oversized strings; ran tag search with a 500-character query and nested regex metacharacters; verified `sanitizeCheckoutUrl` protocol restriction.
   - Result: Formula-prefixed cells were neutralized while `-42.5` remained numeric; oversized import was rejected; valid import was capped to 1,000 decisions, 4,000-char notes, and 160-char metadata fields; tag search bounded queries to 128 chars with 0 matches and no slowdown; checkout URL allows only `http:` / `https:`.
