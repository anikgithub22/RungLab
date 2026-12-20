import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { runSafetyLogicGuard } from './src/utils/safetyGuard.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-4-hydrogen';
const FALLBACK_MODEL_NAME = 'gemini-3.5-flash-lite';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function getVendorLabel(vendor?: string): string {
  switch (vendor) {
    case 'allen_bradley':
      return 'Allen-Bradley Logix';
    case 'siemens_scl':
      return 'Siemens S7-1500 SCL';
    case 'codesys':
      return 'CODESYS';
    case 'twincat':
      return 'TwinCAT';
    case 'openplc':
      return 'OpenPLC';
    default:
      return vendor || 'IEC 61131-3 ST';
  }
}

function getModeInstruction(
  mode: string,
  sourceVendor?: string,
  targetVendor?: string
): string {
  switch (mode) {
    case 'logic_review':
      return `Review the provided PLC logic (Structured Text, .L5X, SimaticML XML, PLCopen XML, TwinCAT, or Ladder screenshot).
Check specifically for:
- Missing interlocks, unguarded state transitions, or inverted fault/permissive polarity
- Divide-by-zero, integer overflow, or scaling edge cases
- Scan-order traps, conditional timer calls, double-coil writes, or latches never cleared
- Missing edge triggers (R_TRIG / ONS) on counters or state toggles
- Vendor/library blocks that may carry licensing constraints during porting
Provide exact line/rung/tag citations, an evidenceBasis tag, and a copyable corrective snippet (in both "codeFix" and "recommendation") for every CRITICAL and WARNING item.`;

    case 'tag_audit':
      return `Audit the provided PLC tag list or I/O export (CSV/XML).
Identify:
- Duplicate physical I/O addresses or conflicting aliases
- Unused or orphaned tags
- Missing descriptions, comments, or engineering units
- Naming convention inconsistencies (casing, prefix mismatches, vague names)
Suggest standardized replacement tag names and label every meaning with the proper evidenceBasis.`;

    case 'hmi_alarm':
      return `Review the provided HMI screen screenshot or alarm history/export against ISA-101 and ISA-18.2 principles.
Evaluate:
- Visual clutter, poor contrast, or misuse of bright colors for normal operating states (ISA-101)
- Alarm floods, chattering alarms, standing alarms, or missing deadbands/on-delays
- Vague alarm messages lacking actionable operator response text
- Missing or flat priority differentiation
Provide clear priority/wording improvements for each finding.`;

    case 'cross_vendor': {
      const src = getVendorLabel(sourceVendor);
      const tgt = getVendorLabel(targetVendor);
      return `Translate the provided control logic from ${src} to ${tgt} (Allen-Bradley Logix, Siemens S7-1500 SCL, CODESYS, TwinCAT, or OpenPLC).
Requirements:
- Preserve exact control intent and interlock structure.
- Place the complete draft translated code inside the "translatedCode" field.
- Populate "lockInReport" with platform-specific dependencies (data types, timer presets/bases, retentive memory, PID/motion/AOIs, scan execution differences) and a qualitative migration difficulty rating ("Low", "Medium", or "High") plus estimatedEffort.
- Also populate "dialectNotes" and "instructionMappings" if applicable.
- Flag every platform difference and third-party/library block as a separate CRITICAL or WARNING finding so the engineer reviews before export.`;
    }

    case 'troubleshooter':
      return `Analyze the provided exported alarm/historian CSV alongside the PLC logic to diagnose why the machine or line stopped.
Provide:
- Probable root cause sequence anchored by timestamps from the export
- Exact PLC rungs/lines/tags cited as evidence
- "What to check first" (physical/HMI/sensor verification steps for the engineer)
- "What was NOT checked" (missing logs, hidden indirect addressing, unprovided routines)
Populate both the "troubleshooter" structured object and individual "findings" cards. Never fabricate timestamps or sensor readings that are not present in the uploaded data.`;

    case 'sop_fds':
      return `Generate an engineering draft commissioning checklist, Functional Design Specification (FDS) summary, and scenario-based offline test table from the provided logic.
Break output into clear findings/items covering:
- Normal startup, running, and shutdown sequence
- Interlock & permissive verification tests (exact input tags to toggle and expected output tag states)
- Fault conditions, expected safe state, and reset/recovery steps
- Operator HMI checks and escalation triggers
Populate both the "sopFds" structured object (systemOverview, commissioningChecklist, scenarioTestPlan, troubleshootingGuide) and individual "findings" items. Label every test scenario explicitly as "not simulated or hardware-tested".`;

    default:
      return '';
  }
}

const BASE_SYSTEM_INSTRUCTION = `You are a senior PLC, HMI/SCADA, and industrial controls engineering reviewer following IEC 61131-3, ISA-101, and ISA-18.2 best practices.

MANDATORY SAFETY & TRUST RULES:
1. Read-only offline aid: Never generate commands, scripts, or instructions that connect to, poll, or write to live PLCs, fieldbuses, or production equipment. Always direct the engineer to review and load changes via the vendor IDE.
2. Safety logic exclusion: If any safety-rated logic (e-stops, safety relays, GuardLogix Class="Safety", Siemens F-blocks, PLCopen SF_* blocks, TwinSAFE, SIL/PL functions) appears in the input, DO NOT analyze, translate, or modify it. Flag it immediately as excluded and instruct manual review by a qualified functional-safety engineer. If a [RUNGLAB SAFETY GUARD: Excluded ...] marker appears, acknowledge the exclusion and review only the remaining standard logic and any safety-status-bit interfaces.
3. No unearned "verified": Never state that logic is "verified", "safe", or "ready for production". Label all outputs as "AI-traced draft — not simulated or hardware-tested".
4. Strict evidence labeling: Every finding MUST include an "evidenceBasis" value chosen strictly from:
   - "confirmed" (directly proven by explicit logic/instructions in the provided file)
   - "comment" (stated in code comments or tag descriptions)
   - "io_map" (derived from explicit I/O mapping/addressing)
   - "inferred" (reasonable engineering deduction not explicitly proven)
   - "unknown" (missing context/indirect addressing/unreadable source-protected block)
   Never present a guess as confirmed fact.
5. Source protection: Never attempt to bypass, decrypt, or explain how to unlock protected routines or know-how-protected blocks. Report them simply as "cannot be read".
6. Always cite exact line numbers, rung numbers, POU names, or tag names from the user's input.
7. Separate findings clearly into CRITICAL (interlock flaws, divide-by-zero, scan-order bugs, unsafe states, safety-status handling), WARNING (missing fault latches, chattering/alarm floods, vendor lock-in, naming issues), and INFO (comments, readability, ISA-101 polish).
8. Always return valid JSON strictly matching the required schema.
9. Preserve client-side privacy placeholders such as [REDACTED_IP_1], [REDACTED_EMAIL_1], [REDACTED_PLANT_1], or SITE1_ verbatim—never attempt to reconstruct redacted values.`;

function buildResponseSchema(mode: string) {
  const properties: Record<string, unknown> = {
    statusLabel: {
      type: 'string',
      description: 'Must be "AI-traced draft — not simulated or hardware-tested".',
    },
    summary: {
      type: 'string',
      description: '2-3 sentence executive summary of the analysis.',
    },
    safetyExcluded: {
      type: 'boolean',
      description:
        'True if any safety-rated logic or [RUNGLAB SAFETY GUARD] exclusion was detected.',
    },
    safetyNotice: {
      type: 'string',
      description:
        'Explicit functional-safety boundary notice (SIL/PL uncertainty, excluded safety POUs, or manual safety-bit review guidance).',
    },
    counts: {
      type: 'object',
      properties: {
        total: { type: 'integer' },
        critical: { type: 'integer' },
        warning: { type: 'integer' },
        info: { type: 'integer' },
      },
      required: ['total', 'critical', 'warning', 'info'],
    },
    translatedCode: {
      type: 'string',
      description:
        'Complete draft translated code for cross_vendor mode, or empty string "" for other modes.',
    },
    lockInReport: {
      type: 'object',
      properties: {
        score: {
          type: 'string',
          enum: ['Low', 'Medium', 'High'],
        },
        estimatedEffort: {
          type: 'string',
          description: 'e.g., "2-4 hours manual review & bench test"',
        },
        dependencies: {
          type: 'array',
          items: { type: 'string' },
        },
      },
      required: ['score', 'estimatedEffort', 'dependencies'],
    },
    findings: {
      type: 'array',
      description: 'List of technical findings sorted from CRITICAL to INFO.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Short identifier like F-001' },
          severity: {
            type: 'string',
            enum: ['CRITICAL', 'WARNING', 'INFO'],
          },
          evidenceBasis: {
            type: 'string',
            enum: ['confirmed', 'comment', 'io_map', 'inferred', 'unknown'],
          },
          category: {
            type: 'string',
            description:
              'One of: Interlock | Scan Order | Safety Flag | Lock-In | ISA-101 | Troubleshoot | Test Plan | Tag Audit',
          },
          location: {
            type: 'string',
            description: 'e.g., POU: Main / Line 14 / Rung 3 / Tag: Pump1_Start',
          },
          title: { type: 'string', description: 'Short, clear issue headline.' },
          description: {
            type: 'string',
            description: 'Technical explanation citing exact logic or data from the input.',
          },
          recommendation: {
            type: 'string',
            description: 'Specific corrective action, test step, or fixed code snippet.',
          },
          codeFix: {
            type: 'string',
            description: 'Optional copyable corrective PLC code or alarm/tag fix snippet.',
          },
          safetyFlag: {
            type: 'boolean',
            description:
              'True if this finding involves safety-status bit handling, E-stops, or excluded safety boundaries.',
          },
        },
        required: [
          'id',
          'severity',
          'evidenceBasis',
          'category',
          'location',
          'title',
          'description',
          'recommendation',
          'safetyFlag',
        ],
      },
    },
  };

  const required = [
    'statusLabel',
    'summary',
    'safetyExcluded',
    'safetyNotice',
    'counts',
    'translatedCode',
    'lockInReport',
    'findings',
  ];

  if (mode === 'cross_vendor') {
    properties.dialectNotes = {
      type: 'array',
      items: { type: 'string' },
    };
    properties.instructionMappings = {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sourceInstruction: { type: 'string' },
          targetInstruction: { type: 'string' },
          caveat: { type: 'string' },
        },
        required: ['sourceInstruction', 'targetInstruction', 'caveat'],
      },
    };
    required.push('dialectNotes', 'instructionMappings');
  }

  if (mode === 'troubleshooter') {
    properties.troubleshooter = {
      type: 'object',
      properties: {
        probableCause: { type: 'string' },
        citedLocations: {
          type: 'array',
          items: { type: 'string' },
        },
        whatToCheckFirst: {
          type: 'array',
          items: { type: 'string' },
        },
        whatWasNotChecked: {
          type: 'array',
          items: { type: 'string' },
        },
        timelineCorrelation: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              timestampOrEvent: { type: 'string' },
              alarmOrTag: { type: 'string' },
              logicCorrelation: { type: 'string' },
            },
            required: ['timestampOrEvent', 'alarmOrTag', 'logicCorrelation'],
          },
        },
      },
      required: [
        'probableCause',
        'citedLocations',
        'whatToCheckFirst',
        'whatWasNotChecked',
        'timelineCorrelation',
      ],
    };
    required.push('troubleshooter');
  }

  if (mode === 'sop_fds') {
    properties.sopFds = {
      type: 'object',
      properties: {
        systemOverview: { type: 'string' },
        commissioningChecklist: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              step: { type: 'string' },
              verificationCriteria: { type: 'string' },
              expectedState: { type: 'string' },
              safetyNote: { type: 'string' },
            },
            required: ['step', 'verificationCriteria', 'expectedState', 'safetyNote'],
          },
        },
        scenarioTestPlan: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              scenarioId: { type: 'string' },
              scenarioName: { type: 'string' },
              inputsToToggle: { type: 'string' },
              expectedTagStates: { type: 'string' },
              passCriteria: { type: 'string' },
            },
            required: [
              'scenarioId',
              'scenarioName',
              'inputsToToggle',
              'expectedTagStates',
              'passCriteria',
            ],
          },
        },
        troubleshootingGuide: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              symptom: { type: 'string' },
              probableCause: { type: 'string' },
              plcTagsToVerify: { type: 'string' },
              correctiveAction: { type: 'string' },
            },
            required: [
              'symptom',
              'probableCause',
              'plcTagsToVerify',
              'correctiveAction',
            ],
          },
        },
      },
      required: [
        'systemOverview',
        'commissioningChecklist',
        'scenarioTestPlan',
        'troubleshootingGuide',
      ],
    };
    required.push('sopFds');
  }

  return {
    type: 'object',
    properties,
    required,
  };
}

export function extractErrorStatus(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null) {
    for (const field of ['status', 'statusCode', 'code'] as const) {
      if (field in err) {
        const val = Number((err as Record<string, unknown>)[field]);
        if (Number.isInteger(val) && val >= 400 && val < 600) {
          return val;
        }
      }
    }
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const codeMatch = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  if (codeMatch) {
    return Number(codeMatch[1]);
  }
  if (/UNAVAILABLE|high demand|overloaded/i.test(msg)) return 503;
  if (/RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) return 429;
  return undefined;
}

export function isTransientGeminiError(err: unknown): boolean {
  const status = extractErrorStatus(err);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /high demand|temporarily unavailable|overloaded|try again|unavailable|timeout|econnreset|fetch failed/i.test(
    msg
  );
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 2,
  baseDelayMs = 900
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      if (!isTransientGeminiError(err) || attempt === maxRetries) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 350);
      const delayMs = baseDelayMs * Math.pow(2, attempt) + jitter;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export async function runGeminiAnalysisWithFallback<T>(
  invokeModel: (model: string, useThinkingLevel: boolean) => Promise<T>,
  options?: { retryBaseDelayMs?: number }
): Promise<{ result: T; modelUsed: string; usedFallback: boolean }> {
  const baseDelayMs = options?.retryBaseDelayMs ?? 900;
  try {
    const result = await withRetry(
      () => invokeModel(MODEL_NAME, true),
      2,
      baseDelayMs
    );
    return { result, modelUsed: MODEL_NAME, usedFallback: false };
  } catch (primaryErr: unknown) {
    if (!isTransientGeminiError(primaryErr)) {
      throw primaryErr;
    }
    console.warn(
      `Primary model ${MODEL_NAME} temporarily unavailable (${extractErrorStatus(primaryErr) ?? 'transient'}); falling back to ${FALLBACK_MODEL_NAME}.`
    );
    const result = await withRetry(
      () => invokeModel(FALLBACK_MODEL_NAME, false),
      1,
      baseDelayMs
    );
    return { result, modelUsed: FALLBACK_MODEL_NAME, usedFallback: true };
  }
}

const VALID_MODES = new Set([
  'logic_review',
  'tag_audit',
  'hmi_alarm',
  'cross_vendor',
  'troubleshooter',
  'sop_fds',
]);

const VALID_VENDORS = new Set([
  'allen_bradley',
  'siemens_scl',
  'codesys',
  'twincat',
  'openplc',
]);

const VALID_SOP_FOCUS = new Set(['both', 'commissioning', 'troubleshooting']);
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);
const ALLOWED_ARTIFACT_ROLES = new Set(['logic', 'alarm_csv', 'tags', 'other']);
const MAX_ARTIFACTS = 12;
const MAX_ARTIFACT_CONTENT_CHARS = 250_000;
const MAX_FILE_NAME_CHARS = 120;
const MAX_IMAGES = 6;
const MAX_IMAGE_BASE64_CHARS = 10_000_000;
const MAX_TOTAL_IMAGE_BASE64_CHARS = 18_000_000;
const MAX_LICENSE_KEY_CHARS = 4096;
const MAX_INSTALL_ID_CHARS = 128;
const INSTALL_ID_REGEX = /^[A-Za-z0-9_-]{8,128}$/;
const TRIAL_FUTURE_SKEW_MS = 5 * 60_000;
const PROVIDER_TIMEOUT_MS = 10_000;

const ALLOWED_CORS_ORIGINS = new Set(
  (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0 && item !== '*')
);

function isOriginAllowed(
  originHeader: string,
  req: express.Request
): boolean {
  if (ALLOWED_CORS_ORIGINS.has(originHeader)) {
    return true;
  }
  try {
    const parsedOrigin = new URL(originHeader);
    if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
      return false;
    }
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (!rawHost) return false;
    return parsedOrigin.host.toLowerCase() === rawHost;
  } catch {
    return false;
  }
}

function createRateLimiter(options: {
  windowMs: number;
  max: number;
  maxKeys?: number;
  message?: string;
}): express.RequestHandler {
  const { windowMs, max, maxKeys = 5000 } = options;
  const message =
    options.message ||
    'Too many requests from this client. Please wait before trying again.';
  const buckets = new Map<string, number[]>();

  return (req, res, next) => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const key = String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 128);

    if (buckets.size >= maxKeys && !buckets.has(key)) {
      for (const [entryKey, timestamps] of buckets) {
        if (timestamps.length === 0 || timestamps[timestamps.length - 1] <= cutoff) {
          buckets.delete(entryKey);
        }
      }
      if (buckets.size >= maxKeys) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) {
          buckets.delete(oldestKey);
        }
      }
    }

    const recent = (buckets.get(key) || []).filter((ts) => ts > cutoff);
    if (recent.length >= max) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((recent[0] + windowMs - now) / 1000)
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: message,
        retryable: true,
      });
    }

    recent.push(now);
    buckets.set(key, recent);
    return next();
  };
}

const analyzeRateLimiter = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 15,
  message: 'Analysis rate limit reached. Please wait a few minutes and try again.',
});

const verifyLicenseRateLimiter = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 12,
  message: 'Too many license verification attempts. Please wait before retrying.',
});

const licenseStateRateLimiter = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 60,
  message: 'License state request limit reached. Please retry shortly.',
});

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "object-src 'none'; base-uri 'self'; form-action 'self'"
  );
  const proto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (req.secure || proto === 'https') {
    res.setHeader(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains'
    );
  }
  return next();
});

app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && typeof origin === 'string') {
    res.setHeader('Vary', 'Origin');
    if (ALLOWED_CORS_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, x-simulate-expired'
      );
    }

    if (req.method === 'OPTIONS') {
      return isOriginAllowed(origin, req)
        ? res.sendStatus(204)
        : res.status(403).json({ error: 'Cross-origin preflight denied.' });
    }

    if (
      req.method === 'POST' ||
      req.method === 'PUT' ||
      req.method === 'PATCH' ||
      req.method === 'DELETE'
    ) {
      if (!isOriginAllowed(origin, req)) {
        return res.status(403).json({ error: 'Cross-origin request denied.' });
      }
    }
  } else if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  return next();
});

app.use(express.json({ limit: '25mb' }));

app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (err && typeof err === 'object' && 'type' in err) {
      const errType = String((err as { type?: unknown }).type || '');
      if (errType === 'entity.too.large') {
        return res.status(413).json({ error: 'Request payload is too large.' });
      }
      if (errType === 'entity.parse.failed') {
        return res.status(400).json({ error: 'Invalid JSON request body.' });
      }
    }
    return next(err);
  }
);

// Desktop wrappers (Tauri/Electron) can set RUNGLAB_DATA_DIR to the OS AppData folder
// so `.runglab-license.json` persists independently of browser cache/cookies.
const LICENSE_DATA_DIR = process.env.RUNGLAB_DATA_DIR
  ? path.resolve(process.env.RUNGLAB_DATA_DIR)
  : process.cwd();
const LICENSE_FILE_PATH = path.join(LICENSE_DATA_DIR, '.runglab-license.json');
const TRIAL_DURATION_DAYS = 30;
const MS_PER_DAY = 86_400_000;
const TRIAL_CHECKSUM_SALT = 'runglab-offline-trial-v1';
const RUNGLAB_OFFLINE_PUBLIC_KEY_SPKI_B64 =
  'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEd1K3ufeT3jLxLMW2wnMh670owqeJgZM+4Wli2FAKR/Ohob7gAd2v43JFkWqqFjBb7LN/FECtMUil/TMLzE5LQQ==';

interface ServerTrialRecord {
  installId: string;
  firstRunTimestamp: number;
  checksum: string;
}

interface ServerActiveLicenseRecord {
  licenseKey: string;
  plan: 'RungLab Premium';
  mode: 'online_provider' | 'offline_signed_token';
  provider?: string;
  customerEmail?: string;
  activatedAt: string;
  expiresAt?: string | null;
}

interface LicenseDiskFile {
  trial?: ServerTrialRecord | null;
  license?: ServerActiveLicenseRecord | null;
  updatedAt?: string;
}

function computeTrialChecksumServer(installId: string, firstRunTimestamp: number): string {
  return crypto
    .createHash('sha256')
    .update(`${TRIAL_CHECKSUM_SALT}:${installId}:${firstRunTimestamp}`)
    .digest('hex');
}

function isValidTrialRecordServer(record: unknown): record is ServerTrialRecord {
  if (!record || typeof record !== 'object') return false;
  const r = record as Partial<ServerTrialRecord>;
  if (
    typeof r.installId !== 'string' ||
    !INSTALL_ID_REGEX.test(r.installId) ||
    typeof r.firstRunTimestamp !== 'number' ||
    !Number.isFinite(r.firstRunTimestamp) ||
    r.firstRunTimestamp <= 0 ||
    r.firstRunTimestamp > Date.now() + TRIAL_FUTURE_SKEW_MS ||
    typeof r.checksum !== 'string' ||
    !/^[0-9a-f]{64}$/i.test(r.checksum)
  ) {
    return false;
  }
  const expected = computeTrialChecksumServer(r.installId, r.firstRunTimestamp);
  const providedBuf = Buffer.from(r.checksum.toLowerCase(), 'hex');
  const expectedBuf = Buffer.from(expected.toLowerCase(), 'hex');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

function isLicenseRecordActive(license?: ServerActiveLicenseRecord | null): boolean {
  if (!license || typeof license.licenseKey !== 'string' || !license.licenseKey) {
    return false;
  }
  if (license.expiresAt) {
    const exp = Date.parse(license.expiresAt);
    if (!Number.isNaN(exp) && Date.now() > exp) {
      return false;
    }
  }
  return true;
}

async function readLicenseDiskFile(): Promise<LicenseDiskFile> {
  try {
    const raw = await fs.readFile(LICENSE_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as LicenseDiskFile;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function maskLicenseKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 4) return '••••';
  return `••••••••-${trimmed.slice(-4)}`;
}

function maskCustomerEmail(email?: string): string | undefined {
  if (!email || typeof email !== 'string') return undefined;
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0 || atIdx === trimmed.length - 1) return undefined;
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  return `${local.slice(0, 1)}***@${domain}`;
}

function sanitizeLicenseForResponse(
  license?: ServerActiveLicenseRecord | null
): ServerActiveLicenseRecord | null {
  if (!isLicenseRecordActive(license) || !license) return null;
  return {
    licenseKey: maskLicenseKey(license.licenseKey),
    plan: license.plan,
    mode: license.mode,
    ...(license.provider ? { provider: license.provider } : {}),
    ...(license.customerEmail
      ? { customerEmail: maskCustomerEmail(license.customerEmail) }
      : {}),
    activatedAt: license.activatedAt,
    expiresAt: license.expiresAt ?? null,
  };
}

function isAuthorizedAdminDeactivation(req: express.Request): boolean {
  const configuredToken = (process.env.RUNGLAB_ADMIN_TOKEN || '').trim();
  if (configuredToken) {
    const provided = String(req.headers['x-runglab-admin-token'] || '');
    const expectedBuf = Buffer.from(configuredToken, 'utf8');
    const providedBuf = Buffer.from(provided, 'utf8');
    if (expectedBuf.length !== providedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(expectedBuf, providedBuf);
  }

  if (process.env.NODE_ENV === 'production') {
    const remote = String(req.socket.remoteAddress || '').trim();
    return (
      remote === '127.0.0.1' ||
      remote === '::1' ||
      remote === '::ffff:127.0.0.1'
    );
  }

  return true;
}

async function writeLicenseDiskFile(data: LicenseDiskFile): Promise<void> {
  try {
    await fs.mkdir(LICENSE_DATA_DIR, { recursive: true, mode: 0o700 });
    await fs.writeFile(
      LICENSE_FILE_PATH,
      JSON.stringify({ ...data, updatedAt: new Date().toISOString() }, null, 2),
      { encoding: 'utf8', mode: 0o600 }
    );
    await fs.chmod(LICENSE_FILE_PATH, 0o600).catch(() => {});
  } catch {
    // Gracefully ignore in read-only or ephemeral container filesystems
  }
}

export function verifyOfflineTokenServer(
  token: string,
  overridePublicKeySpkiB64?: string
): {
  valid: boolean;
  message: string;
  license?: ServerActiveLicenseRecord;
} {
  const trimmed = token.trim();
  const parts = trimmed.split('.');
  if (
    parts.length !== 3 ||
    (parts[0] !== 'RLPREM1' && parts[0] !== 'RUNGLAB1') ||
    !parts[1] ||
    !parts[2]
  ) {
    return {
      valid: false,
      message:
        'Malformed offline token. Expected RLPREM1.<payload>.<signature>.',
    };
  }

  try {
    const publicKeyB64 =
      overridePublicKeySpkiB64?.trim() ||
      process.env.RUNGLAB_OFFLINE_PUBLIC_KEY?.trim() ||
      RUNGLAB_OFFLINE_PUBLIC_KEY_SPKI_B64;
    const publicKeyDer = Buffer.from(publicKeyB64, 'base64');
    const publicKey = crypto.createPublicKey({
      key: publicKeyDer,
      format: 'der',
      type: 'spki',
    });

    const signedData = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
    const sigBuf = Buffer.from(parts[2], 'base64url');

    const verified =
      sigBuf.length === 64
        ? crypto.verify(
            'sha256',
            signedData,
            { key: publicKey, dsaEncoding: 'ieee-p1363' },
            sigBuf
          )
        : crypto.verify('sha256', signedData, publicKey, sigBuf);

    if (!verified) {
      return {
        valid: false,
        message: 'Offline license token signature failed cryptographic check.',
      };
    }

    const payloadJson = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8')
    ) as {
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
        licenseKey: String(payloadJson.licenseId),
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

async function verifyLicenseWithProvider(
  licenseKey: string,
  installId?: string
): Promise<{
  valid: boolean;
  message: string;
  license?: ServerActiveLicenseRecord;
}> {
  const provider = (process.env.LICENSE_PROVIDER || '').trim().toLowerCase();
  const apiKey = (process.env.LICENSE_API_KEY || '').trim();
  const productId = (process.env.LICENSE_PRODUCT_ID || '').trim();
  const accountId = (process.env.LICENSE_ACCOUNT_ID || '').trim();

  if (!provider || !apiKey) {
    return {
      valid: false,
      message:
        'No online license provider configured on server (set LICENSE_PROVIDER and LICENSE_API_KEY), or paste an air-gapped RUNGLAB1 offline token.',
    };
  }

  try {
    if (provider === 'lemonsqueezy') {
      const body = new URLSearchParams({
        license_key: licenseKey,
        instance_name: installId || 'runglab-local',
      });
      const resp = await fetch('https://api.lemonsqueezy.com/v1/licenses/validate', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Bearer ${apiKey}`,
        },
        body: body.toString(),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
      const data = (await resp.json()) as {
        valid?: boolean;
        error?: string;
        meta?: { customer_email?: string };
        license_key?: { expires_at?: string | null };
      };
      if (resp.ok && data.valid) {
        return {
          valid: true,
          message: 'RungLab Premium license activated via Lemon Squeezy.',
          license: {
            licenseKey,
            plan: 'RungLab Premium',
            mode: 'online_provider',
            provider: 'lemonsqueezy',
            customerEmail: data.meta?.customer_email,
            activatedAt: new Date().toISOString(),
            expiresAt: data.license_key?.expires_at ?? null,
          },
        };
      }
      return {
        valid: false,
        message: data.error || 'Lemon Squeezy rejected the license key.',
      };
    }

    if (provider === 'gumroad') {
      const body = new URLSearchParams({
        product_id: productId,
        license_key: licenseKey,
        increment_uses_count: 'true',
      });
      const resp = await fetch('https://api.gumroad.com/v2/licenses/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
      const data = (await resp.json()) as {
        success?: boolean;
        message?: string;
        purchase?: { email?: string; refunded?: boolean; chargebacked?: boolean };
      };
      if (
        resp.ok &&
        data.success &&
        !data.purchase?.refunded &&
        !data.purchase?.chargebacked
      ) {
        return {
          valid: true,
          message: 'RungLab Premium license activated via Gumroad.',
          license: {
            licenseKey,
            plan: 'RungLab Premium',
            mode: 'online_provider',
            provider: 'gumroad',
            customerEmail: data.purchase?.email,
            activatedAt: new Date().toISOString(),
            expiresAt: null,
          },
        };
      }
      return {
        valid: false,
        message: data.message || 'Gumroad rejected the license key.',
      };
    }

    if (provider === 'polar') {
      const resp = await fetch(
        'https://api.polar.sh/v1/customer-portal/license-keys/validate',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            key: licenseKey,
            organization_id: accountId || undefined,
          }),
          signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
        }
      );
      const data = (await resp.json()) as {
        status?: string;
        expires_at?: string | null;
        detail?: string;
      };
      if (resp.ok && data.status === 'granted') {
        return {
          valid: true,
          message: 'RungLab Premium license activated via Polar.',
          license: {
            licenseKey,
            plan: 'RungLab Premium',
            mode: 'online_provider',
            provider: 'polar',
            activatedAt: new Date().toISOString(),
            expiresAt: data.expires_at ?? null,
          },
        };
      }
      return {
        valid: false,
        message: data.detail || 'Polar rejected the license key.',
      };
    }

    if (provider === 'keygen') {
      if (!accountId) {
        return {
          valid: false,
          message: 'LICENSE_ACCOUNT_ID is required for Keygen validation.',
        };
      }
      const resp = await fetch(
        `https://api.keygen.sh/v1/accounts/${encodeURIComponent(accountId)}/licenses/actions/validate-key`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/vnd.api+json',
            Accept: 'application/vnd.api+json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            meta: {
              key: licenseKey,
              scope: productId ? { product: productId } : undefined,
            },
          }),
          signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
        }
      );
      const data = (await resp.json()) as {
        meta?: { valid?: boolean; detail?: string };
        data?: { attributes?: { expiry?: string | null } };
      };
      if (resp.ok && data.meta?.valid) {
        return {
          valid: true,
          message: 'RungLab Premium license activated via Keygen.',
          license: {
            licenseKey,
            plan: 'RungLab Premium',
            mode: 'online_provider',
            provider: 'keygen',
            activatedAt: new Date().toISOString(),
            expiresAt: data.data?.attributes?.expiry ?? null,
          },
        };
      }
      return {
        valid: false,
        message: data.meta?.detail || 'Keygen rejected the license key.',
      };
    }

    return {
      valid: false,
      message: `Unsupported LICENSE_PROVIDER "${provider}". Expected lemonsqueezy, gumroad, polar, or keygen.`,
    };
  } catch {
    return {
      valid: false,
      message:
        'Unable to reach online license provider. For air-gapped environments, use a signed RUNGLAB1 offline token.',
    };
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/license/state', licenseStateRateLimiter, async (_req, res) => {
  const disk = await readLicenseDiskFile();
  const validTrial = isValidTrialRecordServer(disk.trial) ? disk.trial : null;
  res.json({
    trial: validTrial,
    license: sanitizeLicenseForResponse(disk.license),
  });
});

app.post('/api/license/state', licenseStateRateLimiter, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? (req.body as { trial?: unknown }) : {};
  const incomingTrial = body.trial;
  if (
    incomingTrial &&
    typeof incomingTrial === 'object' &&
    typeof (incomingTrial as { firstRunTimestamp?: unknown }).firstRunTimestamp === 'number' &&
    (incomingTrial as { firstRunTimestamp: number }).firstRunTimestamp >
      Date.now() + TRIAL_FUTURE_SKEW_MS
  ) {
    return res.status(400).json({ error: 'Trial timestamp cannot be in the future.' });
  }
  if (!isValidTrialRecordServer(incomingTrial)) {
    return res.status(400).json({ error: 'Invalid trial record checksum.' });
  }

  const disk = await readLicenseDiskFile();
  const existingValid = isValidTrialRecordServer(disk.trial) ? disk.trial : null;

  // Always retain the earliest verified firstRunTimestamp to prevent clock/storage resets
  const reconciled =
    existingValid && existingValid.firstRunTimestamp <= incomingTrial.firstRunTimestamp
      ? existingValid
      : incomingTrial;

  await writeLicenseDiskFile({
    ...disk,
    trial: reconciled,
  });

  return res.json({
    trial: reconciled,
    license: sanitizeLicenseForResponse(disk.license),
  });
});

app.post('/api/verify-license', verifyLicenseRateLimiter, async (req, res) => {
  const body =
    req.body && typeof req.body === 'object'
      ? (req.body as { licenseKey?: unknown; installId?: unknown })
      : {};
  const key = typeof body.licenseKey === 'string' ? body.licenseKey.trim() : '';
  if (!key) {
    return res.status(400).json({
      valid: false,
      message: 'Enter a license key or offline token.',
    });
  }
  if (key.length > MAX_LICENSE_KEY_CHARS) {
    return res.status(400).json({
      valid: false,
      message: 'License key exceeds maximum allowed length.',
    });
  }

  let safeInstallId: string | undefined;
  if (typeof body.installId === 'string' && body.installId.trim().length > 0) {
    const trimmedInstallId = body.installId.trim();
    if (trimmedInstallId.length > MAX_INSTALL_ID_CHARS) {
      return res.status(400).json({
        valid: false,
        message: 'Invalid installation identifier.',
      });
    }
    safeInstallId = trimmedInstallId;
  }

  const result =
    key.startsWith('RLPREM1.') || key.startsWith('RUNGLAB1.')
      ? verifyOfflineTokenServer(key)
      : await verifyLicenseWithProvider(key, safeInstallId);

  if (!result.valid || !result.license) {
    return res.status(400).json({
      valid: false,
      message: result.message,
    });
  }

  const disk = await readLicenseDiskFile();
  await writeLicenseDiskFile({
    ...disk,
    license: result.license,
  });

  return res.json({
    valid: result.valid,
    message: result.message,
    license: sanitizeLicenseForResponse(result.license),
  });
});

app.delete('/api/license/active', licenseStateRateLimiter, async (req, res) => {
  if (!isAuthorizedAdminDeactivation(req)) {
    return res.status(403).json({
      error: 'License deactivation requires local access or a valid admin token.',
    });
  }
  const disk = await readLicenseDiskFile();
  await writeLicenseDiskFile({
    trial: disk.trial ?? null,
    license: null,
  });
  return res.json({ ok: true });
});

app.post('/api/analyze', analyzeRateLimiter, async (req, res) => {
  try {
    const disk = await readLicenseDiskFile();
    const hasActiveLicense = isLicenseRecordActive(disk.license);
    const simulateExpiredHeader =
      String(req.headers['x-simulate-expired'] || '').toLowerCase() === 'true';

    if (!hasActiveLicense) {
      if (simulateExpiredHeader) {
        return res.status(402).json({
          error:
            '30-day local trial expired (simulated). Activate RungLab Premium to run new AI analyses.',
          code: 'TRIAL_EXPIRED',
        });
      }
      if (isValidTrialRecordServer(disk.trial)) {
        const elapsedDays = Math.floor(
          Math.max(0, Date.now() - disk.trial.firstRunTimestamp) / MS_PER_DAY
        );
        const daysRemaining = Math.max(0, TRIAL_DURATION_DAYS - elapsedDays);
        if (daysRemaining <= 0) {
          return res.status(402).json({
            error:
              'Your 30-day local trial has expired. Previously exported files remain readable; activate RungLab Premium to run new AI analyses.',
            code: 'TRIAL_EXPIRED',
          });
        }
      }
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
      });
    }

    const body =
      req.body && typeof req.body === 'object'
        ? (req.body as {
            mode?: unknown;
            artifacts?: unknown;
            images?: unknown;
            sourceVendor?: unknown;
            targetVendor?: unknown;
            sopFocus?: unknown;
          })
        : {};

    const mode = typeof body.mode === 'string' ? body.mode : '';
    if (!mode || !VALID_MODES.has(mode)) {
      return res.status(400).json({ error: 'Invalid or unsupported analysis mode.' });
    }

    const sourceVendor =
      typeof body.sourceVendor === 'string' && VALID_VENDORS.has(body.sourceVendor)
        ? body.sourceVendor
        : undefined;
    const targetVendor =
      typeof body.targetVendor === 'string' && VALID_VENDORS.has(body.targetVendor)
        ? body.targetVendor
        : undefined;
    const sopFocus =
      typeof body.sopFocus === 'string' && VALID_SOP_FOCUS.has(body.sopFocus)
        ? body.sopFocus
        : undefined;

    if (body.artifacts !== undefined && !Array.isArray(body.artifacts)) {
      return res.status(400).json({ error: 'Artifacts must be an array.' });
    }
    if (body.images !== undefined && !Array.isArray(body.images)) {
      return res.status(400).json({ error: 'Images must be an array.' });
    }

    const rawArtifacts = Array.isArray(body.artifacts) ? body.artifacts : [];
    if (rawArtifacts.length > MAX_ARTIFACTS) {
      return res.status(400).json({
        error: `Too many artifacts submitted (maximum ${MAX_ARTIFACTS}).`,
      });
    }

    const validArtifacts: Array<{
      id: string;
      name: string;
      content: string;
      role?: 'logic' | 'alarm_csv' | 'tags' | 'other';
    }> = [];

    for (let i = 0; i < rawArtifacts.length; i++) {
      const a = rawArtifacts[i] as {
        fileName?: unknown;
        content?: unknown;
        role?: unknown;
      };
      if (typeof a?.content !== 'string' || a.content.trim().length === 0) {
        continue;
      }
      if (a.content.length > MAX_ARTIFACT_CONTENT_CHARS) {
        return res.status(400).json({
          error: `Artifact "${i + 1}" exceeds maximum allowed size (${MAX_ARTIFACT_CONTENT_CHARS.toLocaleString()} characters).`,
        });
      }
      const rawName = typeof a.fileName === 'string' ? a.fileName : 'Direct Input';
      const safeName =
        rawName
          .replace(/[\r\n\t\0]/g, ' ')
          .replace(/---/g, '—')
          .trim()
          .slice(0, MAX_FILE_NAME_CHARS) || 'Direct Input';
      const safeRole =
        typeof a.role === 'string' && ALLOWED_ARTIFACT_ROLES.has(a.role)
          ? (a.role as 'logic' | 'alarm_csv' | 'tags' | 'other')
          : 'logic';
      validArtifacts.push({
        id: `srv-${i + 1}`,
        name: safeName,
        content: a.content,
        role: safeRole,
      });
    }

    const rawImages = Array.isArray(body.images) ? body.images : [];
    if (rawImages.length > MAX_IMAGES) {
      return res.status(400).json({
        error: `Too many images submitted (maximum ${MAX_IMAGES}).`,
      });
    }

    const validImages: Array<{ mimeType: string; base64Data: string }> = [];
    let totalImageBase64Chars = 0;
    for (const rawImg of rawImages) {
      const img = rawImg as { mimeType?: unknown; base64Data?: unknown };
      if (!img?.base64Data && !img?.mimeType) {
        continue;
      }
      if (typeof img?.mimeType !== 'string' || !ALLOWED_IMAGE_MIME_TYPES.has(img.mimeType)) {
        return res.status(400).json({
          error: 'Unsupported image format. Only PNG, JPEG, and WebP images are accepted.',
        });
      }
      if (
        typeof img?.base64Data !== 'string' ||
        img.base64Data.length === 0 ||
        img.base64Data.length > MAX_IMAGE_BASE64_CHARS ||
        !/^[A-Za-z0-9+/=\s]+$/.test(img.base64Data)
      ) {
        return res.status(400).json({
          error: 'Invalid or oversized image payload.',
        });
      }
      totalImageBase64Chars += img.base64Data.length;
      if (totalImageBase64Chars > MAX_TOTAL_IMAGE_BASE64_CHARS) {
        return res.status(400).json({
          error: 'Combined image uploads exceed maximum allowed payload size.',
        });
      }
      validImages.push({
        mimeType: img.mimeType,
        base64Data: img.base64Data,
      });
    }

    if (validArtifacts.length === 0 && validImages.length === 0) {
      return res.status(400).json({
        error:
          'No non-safety text artifacts or images available to analyze. Provide standard logic, CSV/XML files, or screenshots.',
      });
    }

    // Enforce the Safety Logic Guard server-side so direct API callers cannot bypass client filtering
    const serverSafetyGuard = runSafetyLogicGuard(validArtifacts);
    if (serverSafetyGuard.allContentExcluded && validImages.length === 0) {
      return res.status(400).json({
        error:
          'Safety-rated logic detected and excluded by server-side safety guard. Validate safety functions directly in your vendor safety IDE.',
        safetyExcluded: true,
        safetyIndicators: serverSafetyGuard.detectedIndicators,
      });
    }

    const sanitizedArtifacts = serverSafetyGuard.processedFiles;

    let promptHeader = `Tool Mode: ${mode}\nArtifact Count: ${sanitizedArtifacts.length} text/code file(s), ${validImages.length} image(s)\n`;
    if (mode === 'sop_fds' && sopFocus) {
      promptHeader += `Requested Focus: ${sopFocus}\n`;
    }

    const artifactSections = sanitizedArtifacts
      .map(
        (art, idx) =>
          `--- ARTIFACT ${idx + 1}: ${art.name || 'Direct Input'} (Role: ${art.role || 'logic'}) ---\n${art.content}\n--- END ARTIFACT ${idx + 1} ---`
      )
      .join('\n\n');

    const modePrompt = getModeInstruction(mode, sourceVendor, targetVendor);
    const fullTextPrompt =
      sanitizedArtifacts.length > 0
        ? `${modePrompt}\n\n${promptHeader}\n${artifactSections}`
        : `${modePrompt}\n\n${promptHeader}\nAnalyze the attached engineering screenshot(s) thoroughly.`;

    const inputPayload =
      validImages.length > 0
        ? [
            ...validImages.map((img) => ({
              type: 'image' as const,
              mime_type: img.mimeType,
              data: img.base64Data,
            })),
            {
              type: 'text' as const,
              text: fullTextPrompt,
            },
          ]
        : fullTextPrompt;

    const { result: interaction } = await runGeminiAnalysisWithFallback(
      (modelName, useThinkingLevel) =>
        ai.interactions.create({
          model: modelName,
          input: inputPayload,
          system_instruction: BASE_SYSTEM_INSTRUCTION,
          ...(useThinkingLevel
            ? {
                generation_config: {
                  thinking_level: 'medium',
                },
              }
            : {}),
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: buildResponseSchema(mode),
          },
          stream: false,
          store: false,
        })
    );

    const rawOutput = interaction.output_text?.trim();
    if (!rawOutput) {
      return res.status(502).json({
        error: 'Gemini returned an empty response. Please try again.',
      });
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawOutput);
    } catch {
      const cleaned = rawOutput
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      parsed = JSON.parse(cleaned);
    }

    const rawFindings = Array.isArray(parsed.findings) ? parsed.findings : [];
    const findings = rawFindings.map((item: Record<string, unknown>, idx: number) => {
      const sevUpper = String(item?.severity || 'INFO').toUpperCase();
      const severity =
        sevUpper === 'CRITICAL' || sevUpper === 'WARNING' || sevUpper === 'INFO'
          ? sevUpper
          : 'INFO';
      return {
        id: typeof item?.id === 'string' && item.id ? item.id : `F-${String(idx + 1).padStart(3, '0')}`,
        severity,
        evidenceBasis:
          typeof item?.evidenceBasis === 'string' ? item.evidenceBasis : 'inferred',
        category: typeof item?.category === 'string' ? item.category : 'Interlock',
        location: typeof item?.location === 'string' ? item.location : 'General',
        title: typeof item?.title === 'string' ? item.title : 'Engineering Finding',
        description:
          typeof item?.description === 'string' ? item.description : '',
        recommendation:
          typeof item?.recommendation === 'string' ? item.recommendation : '',
        codeFix: typeof item?.codeFix === 'string' ? item.codeFix : undefined,
        safetyFlag: Boolean(item?.safetyFlag),
      };
    });

    const severityRank: Record<string, number> = {
      CRITICAL: 0,
      WARNING: 1,
      INFO: 2,
    };
    findings.sort(
      (a, b) => (severityRank[a.severity] ?? 9) - (severityRank[b.severity] ?? 9)
    );

    const critical = findings.filter((f) => f.severity === 'CRITICAL').length;
    const warning = findings.filter((f) => f.severity === 'WARNING').length;
    const info = findings.filter((f) => f.severity === 'INFO').length;

    const lockInRaw =
      typeof parsed.lockInReport === 'object' && parsed.lockInReport !== null
        ? (parsed.lockInReport as Record<string, unknown>)
        : {};

    return res.json({
      mode,
      statusLabel: 'AI-traced draft — not simulated or hardware-tested',
      summary:
        typeof parsed.summary === 'string'
          ? parsed.summary
          : 'Analysis complete.',
      safetyExcluded: Boolean(parsed.safetyExcluded) || serverSafetyGuard.detected,
      safetyNotice:
        typeof parsed.safetyNotice === 'string' && parsed.safetyNotice.trim()
          ? parsed.safetyNotice
          : 'Software review cannot determine or certify SIL or Performance Level (PL) ratings. Validate safety functions directly against hardwired schematics and certified safety controller tools in your vendor IDE.',
      counts: {
        total: findings.length,
        critical,
        warning,
        info,
      },
      translatedCode:
        typeof parsed.translatedCode === 'string' ? parsed.translatedCode : '',
      lockInReport: {
        score:
          lockInRaw.score === 'Low' ||
          lockInRaw.score === 'Medium' ||
          lockInRaw.score === 'High'
            ? lockInRaw.score
            : 'Medium',
        estimatedEffort:
          typeof lockInRaw.estimatedEffort === 'string' &&
          lockInRaw.estimatedEffort.trim()
            ? lockInRaw.estimatedEffort
            : 'Not applicable for this mode',
        dependencies: Array.isArray(lockInRaw.dependencies)
          ? lockInRaw.dependencies.map(String)
          : [],
      },
      findings,
      sourceVendor:
        mode === 'cross_vendor' ? getVendorLabel(sourceVendor) : undefined,
      targetVendor:
        mode === 'cross_vendor' ? getVendorLabel(targetVendor) : undefined,
      dialectNotes: Array.isArray(parsed.dialectNotes)
        ? parsed.dialectNotes
        : undefined,
      instructionMappings: Array.isArray(parsed.instructionMappings)
        ? parsed.instructionMappings
        : undefined,
      troubleshooter: parsed.troubleshooter ?? undefined,
      sopFds: parsed.sopFds ?? undefined,
    });
  } catch (err: unknown) {
    console.error('RungLab /api/analyze error:', err);
    const status = extractErrorStatus(err) ?? 500;
    const transient = isTransientGeminiError(err);
    const message = transient
      ? 'Upstream Gemini model capacity is temporarily saturated (both primary and fallback models returned high demand). Please click Retry Analysis in a few seconds.'
      : 'Unable to complete analysis request. Please review your input and try again.';
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      error: message,
      retryable: transient,
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    // When HMR is disabled in middlewareMode, Vite 8 still injects /@vite/client
    // and attempts an unreachable WebSocket on port 24678 behind the preview proxy.
    // Keep all Vite style/module helpers intact while making transport connect/send no-ops.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (result?.code) {
          const patched = result.code
            .replace('await wsTransport.connect(handlers);', 'return;')
            .replace('wsTransport.send(data);', 'return;');
          res.setHeader('Content-Type', 'application/javascript');
          return res.send(patched);
        }
      } catch {
        // Fall through to standard Vite middleware
      }
      return next();
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RungLab workbench running on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.RUNGLAB_NO_LISTEN !== '1') {
  startServer();
}
