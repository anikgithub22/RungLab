# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **RungLab**, please report it privately instead of opening a public issue:

- **Email:** `aniketelectrical22@gmail.com`
- **What to include:** Steps to reproduce, affected file/endpoint, and impact assessment.

Please allow up to 7 days for an initial response before public disclosure.

## Security Model & Boundaries

- **Read-Only Offline Design:** RungLab never connects to, polls, or writes to live PLCs, fieldbuses, or production equipment.
- **No Secrets in Source:** `GEMINI_API_KEY`, `LICENSE_API_KEY`, `LICENSE_PRODUCT_ID`, `LICENSE_ACCOUNT_ID`, `RUNGLAB_ADMIN_TOKEN`, and offline signing private keys (`*.pem`) must remain strictly server-side or offline and are excluded by `.gitignore`.
- **Client & Server Safety Guard:** Safety-rated PLC logic (`Class="Safety"`, GuardLogix, Siemens F-blocks, PLCopen `SF_*`, TwinSAFE) is filtered on both the browser and `POST /api/analyze`.
- **Masked License Responses:** The backend never returns raw license keys or full customer email addresses over HTTP.
- **Hosted Deployments:** Always set `NODE_ENV=production`, configure `CORS_ORIGIN` with exact origins, and set `RUNGLAB_ADMIN_TOKEN` if remote license deactivation is required.
- **Local Evaluation Disclaimer:** Because the source code is public for inspection, local client-side and self-hosted trial checks are intended as tamper-evident evaluation controls rather than DRM. For strict multi-user licensing, run the hosted backend separately with private API keys.
