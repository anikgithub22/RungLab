import type {
  AnalysisResponse,
  AnalysisSource,
  Finding,
  FindingReviewState,
  SavedHistoryEntry,
  ToolMode,
} from '../types/workbench';

const SESSION_STORAGE_KEY = 'runglab.session.v1';
const HISTORY_STORAGE_KEY = 'runglab.history.v1';
const MAX_HISTORY_ENTRIES = 25;

export interface PersistedSession {
  resultsByMode: Partial<Record<ToolMode, AnalysisResponse>>;
  reviewsByMode: Partial<Record<ToolMode, Record<string, FindingReviewState>>>;
}

const VALID_MODES = new Set<ToolMode>([
  'logic_review',
  'tag_audit',
  'hmi_alarm',
  'cross_vendor',
  'troubleshooter',
  'sop_fds',
]);

export function loadPersistedSession(): PersistedSession {
  if (typeof localStorage === 'undefined') {
    return { resultsByMode: {}, reviewsByMode: {} };
  }
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return { resultsByMode: {}, reviewsByMode: {} };
    const parsed = JSON.parse(raw) as Partial<PersistedSession>;
    return {
      resultsByMode:
        parsed.resultsByMode && typeof parsed.resultsByMode === 'object'
          ? parsed.resultsByMode
          : {},
      reviewsByMode:
        parsed.reviewsByMode && typeof parsed.reviewsByMode === 'object'
          ? parsed.reviewsByMode
          : {},
    };
  } catch {
    return { resultsByMode: {}, reviewsByMode: {} };
  }
}

export function savePersistedSession(session: PersistedSession): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Gracefully ignore storage quota / privacy-mode errors
  }
}

export function loadHistory(): SavedHistoryEntry[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedHistoryEntry =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.savedAt === 'string' &&
        typeof item.mode === 'string' &&
        VALID_MODES.has(item.mode as ToolMode) &&
        Boolean(item.result)
    );
  } catch {
    return [];
  }
}

export function saveHistory(entries: SavedHistoryEntry[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_HISTORY_ENTRIES))
    );
  } catch {
    // If quota exceeded, try trimming to half
    try {
      localStorage.setItem(
        HISTORY_STORAGE_KEY,
        JSON.stringify(entries.slice(0, 10))
      );
    } catch {
      // Ignore
    }
  }
}

export function appendHistoryEntry(
  existing: SavedHistoryEntry[],
  params: {
    mode: ToolMode;
    sourceName: string;
    inputSha256: string;
    analysisSource: AnalysisSource;
    result: AnalysisResponse;
    reviews: Record<string, FindingReviewState>;
  }
): SavedHistoryEntry[] {
  const entry: SavedHistoryEntry = {
    id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    savedAt: new Date().toISOString(),
    mode: params.mode,
    sourceName: params.sourceName || 'Direct Input',
    inputSha256: params.inputSha256,
    analysisSource: params.analysisSource,
    result: params.result,
    reviews: params.reviews,
  };
  const next = [entry, ...existing].slice(0, MAX_HISTORY_ENTRIES);
  saveHistory(next);
  return next;
}

export function deleteHistoryEntry(
  existing: SavedHistoryEntry[],
  id: string
): SavedHistoryEntry[] {
  const next = existing.filter((e) => e.id !== id);
  saveHistory(next);
  return next;
}

export function clearHistory(): SavedHistoryEntry[] {
  saveHistory([]);
  return [];
}

interface RawDecisionLogDecision {
  findingId?: string;
  severity?: Finding['severity'];
  evidenceBasis?: Finding['evidenceBasis'];
  category?: string;
  location?: string;
  safetyFlag?: boolean;
  title?: string;
  decisionStatus?: FindingReviewState['status'];
  timestamp?: string | null;
  engineerNote?: string;
}

interface RawDecisionLog {
  schema?: string;
  statusLabel?: string;
  exportedAt?: string;
  inputSha256?: string;
  mode?: string;
  sourceArtifact?: string;
  safetyLogicGuard?: {
    detected?: boolean;
    indicators?: string[];
  };
  decisions?: RawDecisionLogDecision[];
}

export interface ImportedDecisionsLogPayload {
  mode: ToolMode;
  sourceName: string;
  inputSha256: string;
  exportedAt: string;
  result: AnalysisResponse;
  reviews: Record<string, FindingReviewState>;
}

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const MAX_IMPORT_DECISIONS = 1000;

function boundString(value: unknown, maxLen: number, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  return value.length > maxLen ? value.slice(0, maxLen) : value;
}

export function parseImportedDecisionsLog(rawJson: string): {
  ok: true;
  data: ImportedDecisionsLogPayload;
} | {
  ok: false;
  error: string;
} {
  if (typeof rawJson !== 'string' || rawJson.length > MAX_IMPORT_BYTES) {
    return { ok: false, error: 'Audit log file exceeds the 5 MB safety limit.' };
  }

  let parsed: RawDecisionLog;
  try {
    parsed = JSON.parse(rawJson) as RawDecisionLog;
  } catch {
    return { ok: false, error: 'Selected file is not valid JSON.' };
  }

  if (!parsed || parsed.schema !== 'runglab.decisions.log/v1') {
    return {
      ok: false,
      error:
        'Unrecognized audit log schema. Expected "runglab.decisions.log/v1" exported from RungLab.',
    };
  }

  const mode = VALID_MODES.has(parsed.mode as ToolMode)
    ? (parsed.mode as ToolMode)
    : 'logic_review';

  const decisions = Array.isArray(parsed.decisions)
    ? parsed.decisions.slice(0, MAX_IMPORT_DECISIONS)
    : [];

  const findings: Finding[] = decisions.map((d, idx) => {
    const severity: Finding['severity'] =
      d.severity === 'CRITICAL' || d.severity === 'WARNING' || d.severity === 'INFO'
        ? d.severity
        : 'INFO';
    const evidenceBasis: Finding['evidenceBasis'] =
      d.evidenceBasis === 'confirmed' ||
      d.evidenceBasis === 'comment' ||
      d.evidenceBasis === 'io_map' ||
      d.evidenceBasis === 'inferred' ||
      d.evidenceBasis === 'unknown'
        ? d.evidenceBasis
        : 'unknown';

    return {
      id: boundString(d.findingId, 64, `IMP-${idx + 1}`) || `IMP-${idx + 1}`,
      severity,
      evidenceBasis,
      category: boundString(d.category, 80, 'Imported Audit Entry'),
      location: boundString(d.location, 240, 'Unspecified'),
      title: boundString(d.title, 240, `Imported Finding ${idx + 1}`),
      description:
        'Imported from decisions.log audit record (full narrative text is stored in the Markdown/CSV report exports).',
      recommendation:
        'Review recorded decision status and engineer note below. Re-run local or AI analysis with original source files to regenerate full technical narrative.',
      safetyFlag: Boolean(d.safetyFlag),
    };
  });

  const reviews: Record<string, FindingReviewState> = {};
  findings.forEach((f, idx) => {
    const d = decisions[idx];
    const status: FindingReviewState['status'] =
      d?.decisionStatus === 'approved' || d?.decisionStatus === 'rejected'
        ? d.decisionStatus
        : 'open';
    reviews[f.id] = {
      status,
      note: boundString(d?.engineerNote, 4000, ''),
      updatedAt: boundString(d?.timestamp, 64, ''),
    };
  });

  const critical = findings.filter((f) => f.severity === 'CRITICAL').length;
  const warning = findings.filter((f) => f.severity === 'WARNING').length;
  const info = findings.filter((f) => f.severity === 'INFO').length;

  const statusLabel = boundString(
    parsed.statusLabel,
    160,
    'Imported audit log — read-only record'
  ) || 'Imported audit log — read-only record';
  const safeSourceArtifact =
    boundString(parsed.sourceArtifact, 160, 'decisions.log') || 'decisions.log';
  const safeInputSha256 = boundString(parsed.inputSha256, 128, '');
  const safeExportedAt =
    boundString(parsed.exportedAt, 64, '') || new Date().toISOString();

  const result: AnalysisResponse = {
    mode,
    statusLabel,
    analysisSource: statusLabel.toLowerCase().includes('local')
      ? 'local_offline'
      : 'ai_backend',
    summary: `Imported ${findings.length} review decision${findings.length === 1 ? '' : 's'} from ${safeSourceArtifact} (exported ${safeExportedAt}).`,
    safetyExcluded: Boolean(parsed.safetyLogicGuard?.detected),
    safetyNotice:
      'Imported decisions.log record is read-only historical context. Never treat archived review entries as live PLC verification.',
    counts: {
      total: findings.length,
      critical,
      warning,
      info,
    },
    translatedCode: '',
    lockInReport: {
      score: 'Low',
      estimatedEffort: 'N/A (Imported Audit Log)',
      dependencies: [],
    },
    findings,
    analyzedInputSha256: safeInputSha256,
  };

  return {
    ok: true,
    data: {
      mode,
      sourceName: safeSourceArtifact,
      inputSha256: safeInputSha256,
      exportedAt: safeExportedAt,
      result,
      reviews,
    },
  };
}
