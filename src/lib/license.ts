/**
 * RungLab Trial & License Validation Module
 * -----------------------------------------
 * Handles:
 *  1. 30-day local trial tracking with tamper-evident SHA-256 checksums across
 *     browser localStorage and server-persisted `.runglab-license.json`.
 *  2. Online license activation via `/api/verify-license` (Lemon Squeezy, Gumroad,
 *     Polar, or Keygen — all secret admin/API keys stay strictly server-side).
 *  3. Air-gapped offline activation via ECDSA P-256 signed `RUNGLAB1.<payload>.<sig>`
 *     license tokens verified with the embedded public key (no private keys in client).
 *
 * DEMO / DEV TESTING NOTE:
 * Append `?simulateExpired=true` to the URL (e.g. `http://localhost:3000/?simulateExpired=true`)
 * to immediately force `daysRemaining = 0` and test the expired 30-day paywall,
 * read-only grace mode, and license activation flow without changing system clocks.
 */

export const TRIAL_DURATION_DAYS = 30;
export const MS_PER_DAY = 86_400_000;
const DEFAULT_CHECKOUT_URL = 'https://runglab.dev/pricing';

function sanitizeCheckoutUrl(candidate: string | undefined): string {
  const trimmed = typeof candidate === 'string' ? candidate.trim() : '';
  if (!trimmed) return DEFAULT_CHECKOUT_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fall back to default URL
  }
  return DEFAULT_CHECKOUT_URL;
}

export const PRICING_CHECKOUT_URL = sanitizeCheckoutUrl(
  typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_CHECKOUT_URL === 'string'
    ? import.meta.env.VITE_CHECKOUT_URL
    : undefined
);

/**
 * Supports same-origin local Express (`/api/...`) by default, or an Open-Core
 * hosted backend URL when `VITE_API_BASE_URL` is configured at build time.
 */
export function getApiUrl(endpoint: string): string {
  const base =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_API_BASE_URL === 'string'
      ? import.meta.env.VITE_API_BASE_URL.trim().replace(/\/+$/, '')
      : '';
  return base ? `${base}${endpoint}` : endpoint;
}

const TRIAL_STORAGE_KEY = 'runglab.trial.v1';
const LICENSE_STORAGE_KEY = 'runglab.license.v1';
const TRIAL_CHECKSUM_SALT = 'runglab-offline-trial-v1';

/**
 * ECDSA P-256 SPKI Public Key (base64 DER) for air-gapped offline token verification.
 * Only the public verification key resides in client code; signing keys remain offline.
 */
const RUNGLAB_OFFLINE_PUBLIC_KEY_SPKI_B64 =
  'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEd1K3ufeT3jLxLMW2wnMh670owqeJgZM+4Wli2FAKR/Ohob7gAd2v43JFkWqqFjBb7LN/FECtMUil/TMLzE5LQQ==';

function getOfflinePublicKeySpkiB64(): string {
  const envKey =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_RUNGLAB_OFFLINE_PUBLIC_KEY === 'string'
      ? import.meta.env.VITE_RUNGLAB_OFFLINE_PUBLIC_KEY.trim()
      : '';
  return envKey || RUNGLAB_OFFLINE_PUBLIC_KEY_SPKI_B64;
}

export function isOfflineSignedToken(key: string): boolean {
  const trimmed = key.trim();
  return trimmed.startsWith('RLPREM1.') || trimmed.startsWith('RUNGLAB1.');
}

export interface TrialRecord {
  installId: string;
  firstRunTimestamp: number;
  checksum: string;
}

export interface ActiveLicenseRecord {
  licenseKey: string;
  plan: 'RungLab Premium';
  mode: 'online_provider' | 'offline_signed_token';
  provider?: string;
  customerEmail?: string;
  activatedAt: string;
  expiresAt?: string | null;
}

export interface LicenseStatus {
  loading: boolean;
  isLicensed: boolean;
  isTrialExpired: boolean;
  isReadOnlyGrace: boolean;
  simulateExpired: boolean;
  daysRemaining: number;
  firstRunTimestamp: number;
  installId: string;
  tamperedDetected: boolean;
  activeLicense: ActiveLicenseRecord | null;
}

export interface LicenseActivationResult {
  valid: boolean;
  message: string;
  license?: ActiveLicenseRecord;
}

export function isSimulateExpiredEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('simulateExpired') === 'true';
}

export function calculateDaysRemaining(
  firstRunTimestamp: number,
  nowMs: number = Date.now(),
  simulateExpired: boolean = false
): number {
  if (simulateExpired) return 0;
  const elapsedDays = Math.floor(Math.max(0, nowMs - firstRunTimestamp) / MS_PER_DAY);
  return Math.max(0, TRIAL_DURATION_DAYS - elapsedDays);
}

export async function computeTrialChecksum(
  installId: string,
  firstRunTimestamp: number
): Promise<string> {
  const raw = `${TRIAL_CHECKSUM_SALT}:${installId}:${firstRunTimestamp}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const bytes = new TextEncoder().encode(raw);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(64, '0');
}

async function isValidTrialRecord(record: unknown): Promise<boolean> {
  if (!record || typeof record !== 'object') return false;
  const r = record as Partial<TrialRecord>;
  if (
    typeof r.installId !== 'string' ||
    r.installId.length < 8 ||
    typeof r.firstRunTimestamp !== 'number' ||
    !Number.isFinite(r.firstRunTimestamp) ||
    r.firstRunTimestamp <= 0 ||
    typeof r.checksum !== 'string'
  ) {
    return false;
  }
  const expected = await computeTrialChecksum(r.installId, r.firstRunTimestamp);
  return r.checksum === expected;
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function readLocalJson<T>(key: string): { present: boolean; value: T | null } {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { present: false, value: null };
    return { present: true, value: JSON.parse(raw) as T };
  } catch {
    return { present: true, value: null };
  }
}

function writeLocalJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in restricted contexts
  }
}

function base64UrlToUint8Array(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const b64 = padded + '='.repeat(padLen);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(view: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  return copy.buffer;
}

function normalizeEcdsaSignature(sigBytes: Uint8Array): Uint8Array {
  // Web Crypto ECDSA P-256 requires raw 64-byte IEEE P1363 (r || s).
  if (sigBytes.length === 64) return sigBytes;
  // Convert ASN.1 DER SEQUENCE { INTEGER r, INTEGER s } -> 64-byte P1363
  if (sigBytes[0] === 0x30 && sigBytes.length > 8) {
    let offset = 2;
    if (sigBytes[1] & 0x80) {
      offset = 2 + (sigBytes[1] & 0x7f);
    }
    if (sigBytes[offset] === 0x02) {
      const rLen = sigBytes[offset + 1];
      const rStart = offset + 2;
      const rSlice = sigBytes.slice(rStart, rStart + rLen);
      const sTagIdx = rStart + rLen;
      if (sigBytes[sTagIdx] === 0x02) {
        const sLen = sigBytes[sTagIdx + 1];
        const sStart = sTagIdx + 2;
        const sSlice = sigBytes.slice(sStart, sStart + sLen);

        const trimPad = (bytes: Uint8Array): Uint8Array => {
          let i = 0;
          while (i < bytes.length - 1 && bytes[i] === 0) i++;
          const stripped = bytes.slice(i);
          if (stripped.length > 32) {
            return stripped.slice(stripped.length - 32);
          }
          const out = new Uint8Array(32);
          out.set(stripped, 32 - stripped.length);
          return out;
        };

        const out = new Uint8Array(64);
        out.set(trimPad(rSlice), 0);
        out.set(trimPad(sSlice), 32);
        return out;
      }
    }
  }
  return sigBytes;
}

/**
 * Verifies an air-gapped offline token formatted as:
 *   RLPREM1.<base64url(JSON_payload)>.<base64url(ECDSA_P256_SHA256_signature)>
 *   (also supports legacy RUNGLAB1.* prefix)
 */
export async function verifyOfflineLicenseToken(
  token: string,
  overridePublicKeySpkiB64?: string
): Promise<LicenseActivationResult> {
  const trimmed = token.trim();
  if (!isOfflineSignedToken(trimmed)) {
    return {
      valid: false,
      message:
        'Unrecognized offline token format. Expected RLPREM1.<payload>.<signature>.',
    };
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3 || !parts[1] || !parts[2]) {
    return {
      valid: false,
      message: 'Malformed offline license token structure.',
    };
  }

  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return {
      valid: false,
      message: 'Web Crypto API unavailable for offline signature verification.',
    };
  }

  try {
    const payloadBytes = base64UrlToUint8Array(parts[1]);
    const rawSigBytes = base64UrlToUint8Array(parts[2]);
    const sigBytes = normalizeEcdsaSignature(rawSigBytes);
    const spkiBytes = base64ToUint8Array(
      overridePublicKeySpkiB64?.trim() || getOfflinePublicKeySpkiB64()
    );

    const publicKey = await crypto.subtle.importKey(
      'spki',
      toArrayBuffer(spkiBytes),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );

    const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const verified = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      toArrayBuffer(sigBytes),
      toArrayBuffer(signedData)
    );

    if (!verified) {
      return {
        valid: false,
        message: 'Offline license token signature failed cryptographic check.',
      };
    }

    const payloadJson = JSON.parse(new TextDecoder().decode(payloadBytes)) as {
      product?: string;
      licenseId?: string;
      email?: string;
      expiresAt?: string;
    };

    if (payloadJson.product !== 'runglab-premium' || !payloadJson.licenseId) {
      return {
        valid: false,
        message: 'Token payload is not valid for RungLab Premium.',
      };
    }

    if (payloadJson.expiresAt) {
      const exp = Date.parse(payloadJson.expiresAt);
      if (!Number.isNaN(exp) && Date.now() > exp) {
        return {
          valid: false,
          message: `Offline license token expired on ${payloadJson.expiresAt}.`,
        };
      }
    }

    return {
      valid: true,
      message: 'Air-gapped offline license token activated.',
      license: {
        licenseKey: `${payloadJson.licenseId}`,
        plan: 'RungLab Premium',
        mode: 'offline_signed_token',
        customerEmail: payloadJson.email,
        activatedAt: new Date().toISOString(),
        expiresAt: payloadJson.expiresAt ?? null,
      },
    };
  } catch {
    return {
      valid: false,
      message: 'Unable to parse or verify offline license token.',
    };
  }
}

export async function initializeLicenseState(): Promise<LicenseStatus> {
  const simulateExpired = isSimulateExpiredEnabled();
  const now = Date.now();

  const localTrialRead = readLocalJson<TrialRecord>(TRIAL_STORAGE_KEY);
  const localLicenseRead = readLocalJson<ActiveLicenseRecord>(LICENSE_STORAGE_KEY);

  const localTrialValid: TrialRecord | null =
    localTrialRead.present &&
    localTrialRead.value &&
    (await isValidTrialRecord(localTrialRead.value))
      ? localTrialRead.value
      : null;

  let tamperedDetected = localTrialRead.present && !localTrialValid;

  let serverTrial: TrialRecord | null = null;
  let serverLicense: ActiveLicenseRecord | null = null;

  try {
    const resp = await fetch(getApiUrl('/api/license/state'));
    if (resp.ok) {
      const data = (await resp.json()) as {
        trial?: TrialRecord | null;
        license?: ActiveLicenseRecord | null;
      };
      if (data.trial && (await isValidTrialRecord(data.trial))) {
        serverTrial = data.trial;
      } else if (data.trial) {
        tamperedDetected = true;
      }
      if (data.license && typeof data.license.licenseKey === 'string') {
        serverLicense = data.license;
      }
    }
  } catch {
    // Offline or wrapper unavailable — rely on localStorage + checksum
  }

  let reconciledTrial: TrialRecord;

  if (localTrialValid && serverTrial) {
    reconciledTrial =
      localTrialValid.firstRunTimestamp <= serverTrial.firstRunTimestamp
        ? localTrialValid
        : serverTrial;
  } else if (serverTrial) {
    reconciledTrial = serverTrial;
  } else if (localTrialValid) {
    reconciledTrial = localTrialValid;
  } else if (tamperedDetected) {
    // Tampered local record with no valid backup: expire trial immediately
    const installId = generateUuid();
    const expiredTs = now - (TRIAL_DURATION_DAYS + 1) * MS_PER_DAY;
    reconciledTrial = {
      installId,
      firstRunTimestamp: expiredTs,
      checksum: await computeTrialChecksum(installId, expiredTs),
    };
  } else {
    // Clean first launch
    const installId = generateUuid();
    reconciledTrial = {
      installId,
      firstRunTimestamp: now,
      checksum: await computeTrialChecksum(installId, now),
    };
  }

  writeLocalJson(TRIAL_STORAGE_KEY, reconciledTrial);

  // Sync reconciled trial record to `.runglab-license.json` via local/hosted server
  try {
    await fetch(getApiUrl('/api/license/state'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trial: reconciledTrial }),
    });
  } catch {
    // Offline mode: localStorage copy remains authoritative
  }

  let activeLicense: ActiveLicenseRecord | null =
    serverLicense ?? localLicenseRead.value ?? null;

  if (activeLicense?.expiresAt) {
    const exp = Date.parse(activeLicense.expiresAt);
    if (!Number.isNaN(exp) && now > exp) {
      activeLicense = null;
    }
  }

  if (activeLicense) {
    writeLocalJson(LICENSE_STORAGE_KEY, activeLicense);
  }

  const isLicensed = Boolean(activeLicense);
  const daysRemaining = calculateDaysRemaining(
    reconciledTrial.firstRunTimestamp,
    now,
    simulateExpired
  );
  const isTrialExpired = !isLicensed && daysRemaining <= 0;

  return {
    loading: false,
    isLicensed,
    isTrialExpired,
    isReadOnlyGrace: isTrialExpired,
    simulateExpired,
    daysRemaining,
    firstRunTimestamp: reconciledTrial.firstRunTimestamp,
    installId: reconciledTrial.installId,
    tamperedDetected,
    activeLicense,
  };
}

export async function activateLicenseKey(
  rawKey: string,
  installId: string
): Promise<LicenseActivationResult> {
  const key = rawKey.trim();
  if (!key) {
    return { valid: false, message: 'Enter a license key or offline token.' };
  }

  // If offline or unreachable, verify signed offline token directly in browser
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const offlineRes = await verifyOfflineLicenseToken(key);
    if (offlineRes.valid && offlineRes.license) {
      writeLocalJson(LICENSE_STORAGE_KEY, offlineRes.license);
    }
    return offlineRes;
  }

  try {
    const resp = await fetch(getApiUrl('/api/verify-license'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ licenseKey: key, installId }),
    });
    const data = (await resp.json()) as LicenseActivationResult;
    if (resp.ok && data.valid && data.license) {
      writeLocalJson(LICENSE_STORAGE_KEY, data.license);
      return data;
    }
    return {
      valid: false,
      message: data.message || 'License key could not be validated.',
    };
  } catch {
    // Network unreachable — fall back to offline public-key token verification
    if (isOfflineSignedToken(key)) {
      const offlineRes = await verifyOfflineLicenseToken(key);
      if (offlineRes.valid && offlineRes.license) {
        writeLocalJson(LICENSE_STORAGE_KEY, offlineRes.license);
      }
      return offlineRes;
    }
    return {
      valid: false,
      message:
        'Unable to reach /api/verify-license. For air-gapped activation, paste a signed RLPREM1 offline token.',
    };
  }
}

export function clearStoredLicense(): void {
  try {
    localStorage.removeItem(LICENSE_STORAGE_KEY);
  } catch {
    // ignore
  }
}
