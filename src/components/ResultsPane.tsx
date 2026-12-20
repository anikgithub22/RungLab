import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Columns2,
  Copy,
  Cpu,
  Download,
  Eye,
  EyeOff,
  FileJson,
  FileSpreadsheet,
  FileText,
  Info,
  LocateFixed,
  Lock,
  MessageSquarePlus,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type {
  AnalysisResponse,
  ArtifactFile,
  EvidenceBasis,
  Finding,
  FindingReviewState,
  FindingSeverity,
  RedactedEntry,
  ReviewDecisionStatus,
  SafetyGuardResult,
  ToolMode,
} from '../types/workbench';
import {
  extractSourceSnippet,
  parseLineCitation,
} from '../utils/citations';
import {
  exportAuditLogJson,
  exportFindingsCsv,
  exportReportMarkdown,
  sortFindings,
} from '../utils/exporters';
import { desanitizeEngineeringText } from '../utils/sanitizer';
import { exportReportPdf } from '../utils/pdfExporter';
import { DiffCodeViewer } from './DiffCodeViewer';
import { MetricsCharts } from './MetricsCharts';

interface ResultsPaneProps {
  activeMode: ToolMode;
  result: AnalysisResponse | null;
  isAnalyzing: boolean;
  error: string | null;
  sourceName: string;
  inputSha256: string;
  reviews: Record<string, FindingReviewState>;
  onUpdateReview: (
    findingId: string,
    status: ReviewDecisionStatus,
    note?: string
  ) => void;
  onResetReviews: () => void;
  safetyGuard: SafetyGuardResult;
  files: ArtifactFile[];
  redactedEntries: RedactedEntry[];
  onJumpToCitation: (location: string) => void;
  isReadOnlyGrace?: boolean;
  onOpenLicenseModal?: () => void;
  onRetryAnalysis?: () => void;
}

type SeverityFilter = 'All' | FindingSeverity;
type EvidenceFilter = 'All' | EvidenceBasis;
type DecisionFilter = 'All' | ReviewDecisionStatus;

const EVIDENCE_STYLES: Record<EvidenceBasis, { label: string; cls: string }> = {
  confirmed: {
    label: 'confirmed',
    cls: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
  },
  comment: {
    label: 'comment',
    cls: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
  },
  io_map: {
    label: 'io_map',
    cls: 'border-indigo-500/35 bg-indigo-500/10 text-indigo-300',
  },
  inferred: {
    label: 'inferred',
    cls: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
  },
  unknown: {
    label: 'unknown',
    cls: 'border-slate-600 bg-slate-800/70 text-slate-300',
  },
};

export function ResultsPane({
  activeMode,
  result,
  isAnalyzing,
  error,
  sourceName,
  inputSha256,
  reviews,
  onUpdateReview,
  onResetReviews,
  safetyGuard,
  files,
  redactedEntries,
  onJumpToCitation,
  isReadOnlyGrace = false,
  onOpenLicenseModal,
  onRetryAnalysis,
}: ResultsPaneProps) {
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('All');
  const [evidenceFilter, setEvidenceFilter] = useState<EvidenceFilter>('All');
  const [decisionFilter, setDecisionFilter] = useState<DecisionFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedTranslation, setCopiedTranslation] = useState(false);
  const [copiedFixId, setCopiedFixId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});
  const [desanitizeLocal, setDesanitizeLocal] = useState(false);
  const [diffFixIds, setDiffFixIds] = useState<Record<string, boolean>>({});
  const [translationView, setTranslationView] = useState<'code' | 'diff'>('diff');

  React.useEffect(() => {
    setSeverityFilter('All');
    setEvidenceFilter('All');
    setDecisionFilter('All');
    setSearchQuery('');
    setEditingNoteId(null);
    setDiffFixIds({});
  }, [activeMode]);

  React.useEffect(() => {
    setCheckedSteps({});
    setEditingNoteId(null);
    setDiffFixIds({});
  }, [result]);

  // Pure client-side de-sanitization for display & local export only.
  // Never sent back to any API.
  const displayResult = useMemo<AnalysisResponse | null>(() => {
    if (!result) return null;
    if (!desanitizeLocal || redactedEntries.length === 0) return result;
    const restore = (text: string) =>
      desanitizeEngineeringText(text, redactedEntries);
    return {
      ...result,
      summary: restore(result.summary),
      translatedCode: result.translatedCode
        ? restore(result.translatedCode)
        : result.translatedCode,
      dialectNotes: result.dialectNotes?.map(restore),
      findings: result.findings.map((f) => ({
        ...f,
        location: restore(f.location),
        title: restore(f.title),
        description: restore(f.description),
        recommendation: restore(f.recommendation),
        codeFix: f.codeFix ? restore(f.codeFix) : f.codeFix,
      })),
      troubleshooter: result.troubleshooter
        ? {
            ...result.troubleshooter,
            probableCause: restore(result.troubleshooter.probableCause),
            citedLocations: result.troubleshooter.citedLocations.map(restore),
            whatToCheckFirst:
              result.troubleshooter.whatToCheckFirst.map(restore),
            timelineCorrelation:
              result.troubleshooter.timelineCorrelation.map((row) => ({
                ...row,
                alarmOrTag: restore(row.alarmOrTag),
                logicCorrelation: restore(row.logicCorrelation),
              })),
          }
        : result.troubleshooter,
    };
  }, [result, desanitizeLocal, redactedEntries]);

  const sortedFindings = useMemo(() => {
    if (!displayResult) return [];
    return sortFindings(displayResult.findings);
  }, [displayResult]);

  const originalLogicFile = useMemo(() => {
    return (
      files.find((f) => f.role === 'logic' && f.content.trim().length > 0) ??
      files[0] ??
      null
    );
  }, [files]);

  const unresolvedHighRiskCount = useMemo(() => {
    return sortedFindings.filter(
      (f) =>
        f.severity === 'CRITICAL' &&
        (reviews[f.id]?.status ?? 'open') === 'open'
    ).length;
  }, [sortedFindings, reviews]);

  const reviewGateLocked = !result || unresolvedHighRiskCount > 0;
  const exportLocked = reviewGateLocked || isReadOnlyGrace;

  const filteredFindings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedFindings.filter((f) => {
      const revStatus = reviews[f.id]?.status ?? 'open';
      if (severityFilter !== 'All' && f.severity !== severityFilter) {
        return false;
      }
      if (evidenceFilter !== 'All' && f.evidenceBasis !== evidenceFilter) {
        return false;
      }
      if (decisionFilter !== 'All' && revStatus !== decisionFilter) {
        return false;
      }
      if (!q) return true;
      return (
        f.title.toLowerCase().includes(q) ||
        f.location.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.recommendation.toLowerCase().includes(q) ||
        (f.codeFix || '').toLowerCase().includes(q)
      );
    });
  }, [
    sortedFindings,
    reviews,
    severityFilter,
    evidenceFilter,
    decisionFilter,
    searchQuery,
  ]);

  const renderSeverityBadge = (severity: FindingSeverity) => {
    if (severity === 'CRITICAL') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-red-500/40 bg-red-500/12 text-[11px] font-semibold text-red-300">
          <AlertOctagon className="w-3 h-3 shrink-0" />
          <span>CRITICAL</span>
        </span>
      );
    }
    if (severity === 'WARNING') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-amber-500/40 bg-amber-500/12 text-[11px] font-semibold text-amber-300">
          <AlertTriangle className="w-3 h-3 shrink-0" />
          <span>WARNING</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-sky-500/40 bg-sky-500/12 text-[11px] font-semibold text-sky-300">
        <Info className="w-3 h-3 shrink-0" />
        <span>INFO</span>
      </span>
    );
  };

  const renderEvidenceBadge = (basis: EvidenceBasis) => {
    const cfg = EVIDENCE_STYLES[basis] ?? EVIDENCE_STYLES.unknown;
    return (
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded border font-mono text-[11px] ${cfg.cls}`}
        title="Evidence basis observed in artifact"
      >
        evidence: {cfg.label}
      </span>
    );
  };

  const renderFindingCard = (f: Finding) => {
    const review = reviews[f.id] ?? {
      status: 'open' as ReviewDecisionStatus,
      note: '',
      updatedAt: '',
    };
    const isEditing = editingNoteId === f.id;

    return (
      <article
        key={f.id}
        className={`p-4 rounded-lg border space-y-3 transition-colors ${
          review.status === 'approved'
            ? 'border-emerald-500/35 bg-[#0F171A]'
            : review.status === 'rejected'
              ? 'border-slate-800 bg-[#0D1118] opacity-80'
              : 'border-slate-800/90 bg-[#111722]'
        }`}
      >
        {/* Top Row: Severity, Evidence Basis, Safety Flag, Citation, Decision State */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {renderSeverityBadge(f.severity)}
            {renderEvidenceBadge(f.evidenceBasis)}
            {f.safetyFlag && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-red-500/35 bg-red-500/10 text-[11px] font-medium text-red-300">
                <ShieldAlert className="w-3 h-3 shrink-0" />
                <span>Safety Boundary</span>
              </span>
            )}
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={() => onJumpToCitation(f.location)}
              title="Jump to and highlight this location in Source Artifacts"
              className="inline-flex items-center gap-1 font-mono text-amber-300 hover:text-amber-200 underline decoration-amber-500/40 underline-offset-2 transition-colors text-left"
            >
              <LocateFixed className="w-3 h-3 shrink-0 text-amber-400" />
              <span>{f.location}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span
              className={`font-mono text-[11px] font-medium ${
                review.status === 'approved'
                  ? 'text-emerald-400'
                  : review.status === 'rejected'
                    ? 'text-slate-400'
                    : f.severity === 'CRITICAL'
                      ? 'text-red-400'
                      : 'text-amber-400'
              }`}
            >
              {review.status === 'open'
                ? 'OPEN'
                : review.status.toUpperCase()}
            </span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-slate-500">{f.id}</span>
          </div>
        </div>

        {/* Title & Category */}
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100 leading-snug">
            {f.title}
          </h3>
          <span className="text-[11px] text-slate-400">{f.category}</span>
        </div>

        {/* Technical Description */}
        <p className="text-xs text-slate-300 leading-relaxed">
          {f.description}
        </p>

        {/* Recommendation */}
        <div className="text-xs">
          <span className="font-medium text-emerald-400">Recommendation: </span>
          <span className="text-slate-200">{f.recommendation}</span>
        </div>

        {/* Copyable Code Fix + Optional Side-by-Side Diff */}
        {f.codeFix && f.codeFix.trim().length > 0 && (() => {
          const parsedCit = parseLineCitation(f.location, files);
          const citFile = parsedCit.fileId
            ? files.find((fl) => fl.id === parsedCit.fileId)
            : undefined;
          const canCompare = Boolean(citFile && parsedCit.lineNumber);
          const showDiff = canCompare && Boolean(diffFixIds[f.id]);
          const snippet =
            canCompare && citFile && parsedCit.lineNumber
              ? extractSourceSnippet(citFile.content, parsedCit.lineNumber, 3)
              : null;

          return (
            <div className="rounded-md border border-slate-800 bg-[#080B10] overflow-hidden">
              <div className="px-3 py-1.5 border-b border-slate-800/80 bg-[#0E131B] flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-400">
                  Suggested Fix Snippet
                </span>
                <div className="flex items-center gap-1.5">
                  {canCompare && (
                    <button
                      type="button"
                      onClick={() =>
                        setDiffFixIds((prev) => ({
                          ...prev,
                          [f.id]: !prev[f.id],
                        }))
                      }
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] border transition-colors ${
                        showDiff
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                          : 'border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      <Columns2 className="w-3 h-3" />
                      <span>{showDiff ? 'Snippet View' : 'Compare Diff'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(f.codeFix || '');
                      setCopiedFixId(f.id);
                      setTimeout(() => setCopiedFixId(null), 1600);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
                  >
                    {copiedFixId === f.id ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-slate-400" />
                        <span>Copy Fix</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
              {showDiff && snippet && citFile ? (
                <DiffCodeViewer
                  leftLabel={`${citFile.name} (L${snippet.startLine}+)`}
                  rightLabel="Suggested Fix"
                  leftCode={snippet.text}
                  rightCode={f.codeFix}
                  leftStartLine={snippet.startLine}
                  rightStartLine={1}
                />
              ) : (
                <pre className="p-2.5 font-mono text-[11px] leading-5 text-emerald-200/95 overflow-x-auto">
                  <code>{f.codeFix}</code>
                </pre>
              )}
            </div>
          );
        })()}

        {/* Saved Engineer Note */}
        {review.note && !isEditing && (
          <div className="px-3 py-2 rounded border border-slate-800 bg-[#0C1119] text-xs text-slate-300">
            <span className="font-medium text-amber-300">Engineer Note: </span>
            <span>{review.note}</span>
          </div>
        )}

        {/* Inline Edit Note Form */}
        {isEditing && (
          <div className="space-y-2 pt-1">
            <textarea
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              rows={2}
              placeholder="Document bench-test observation, rationale, or ticket reference..."
              className="w-full px-2.5 py-2 rounded-md bg-[#0B0E14] border border-slate-700 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingNoteId(null)}
                className="px-2.5 py-1 rounded text-xs text-slate-400 hover:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateReview(f.id, review.status, noteDraft.trim());
                  setEditingNoteId(null);
                }}
                className="px-3 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs"
              >
                Save Note
              </button>
            </div>
          </div>
        )}

        {/* Interactive Review Gate Actions */}
        <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">
            Review Gate Decision
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onUpdateReview(f.id, 'approved')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                review.status === 'approved'
                  ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                  : 'bg-[#0E131B] border-slate-700 text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Approve</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingNoteId(isEditing ? null : f.id);
                setNoteDraft(review.note || '');
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border border-slate-700 bg-[#0E131B] text-slate-300 hover:border-amber-500/40 hover:text-amber-300 transition-colors"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>Edit Note</span>
            </button>

            <button
              type="button"
              onClick={() => onUpdateReview(f.id, 'rejected')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                review.status === 'rejected'
                  ? 'bg-slate-700/60 border-slate-500 text-slate-100'
                  : 'bg-[#0E131B] border-slate-700 text-slate-300 hover:border-red-500/40 hover:text-red-300'
              }`}
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Reject</span>
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <section
      aria-label="Structured Results Pane"
      className="flex flex-col lg:h-full bg-[#0B0E14] min-h-0"
    >
      {/* Top Results & Export Controls Toolbar */}
      <div className="px-4 py-3 border-b border-slate-800/80 bg-[#0E131B] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Engineering Output & Review Gate
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Review and resolve critical findings before exporting deliverables
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {redactedEntries.length > 0 && displayResult && (
            <button
              type="button"
              onClick={() => setDesanitizeLocal((prev) => !prev)}
              title="Locally restore [REDACTED_*] and SITE1_ placeholders in displayed findings and exports (never sent to any server)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                desanitizeLocal
                  ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/20'
                  : 'border-slate-700 bg-[#141A24] text-slate-300 hover:bg-slate-800'
              }`}
            >
              {desanitizeLocal ? (
                <Eye className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>{desanitizeLocal ? 'De-sanitized (Local)' : 'Restore Placeholders'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={!displayResult || (!isReadOnlyGrace && unresolvedHighRiskCount > 0)}
            onClick={() => {
              if (!displayResult) return;
              if (isReadOnlyGrace) {
                onOpenLicenseModal?.();
                return;
              }
              exportReportPdf(
                displayResult,
                sourceName,
                inputSha256,
                reviews,
                safetyGuard
              );
            }}
            title={
              isReadOnlyGrace && displayResult
                ? '30-day trial expired — upgrade to RungLab Premium to export PDF reports'
                : reviewGateLocked && displayResult
                  ? 'Resolve all CRITICAL findings before exporting PDF report'
                  : 'Export formatted PDF engineering report'
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700 bg-[#141A24] hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none text-xs font-medium text-slate-100 whitespace-nowrap shrink-0 transition-colors"
          >
            {exportLocked && displayResult ? (
              <Lock className="w-3.5 h-3.5 text-red-400" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>Export PDF (.pdf)</span>
          </button>

          <button
            type="button"
            disabled={!displayResult || (!isReadOnlyGrace && unresolvedHighRiskCount > 0)}
            onClick={() => {
              if (!displayResult) return;
              if (isReadOnlyGrace) {
                onOpenLicenseModal?.();
                return;
              }
              exportReportMarkdown(displayResult, sourceName, inputSha256, reviews);
            }}
            title={
              isReadOnlyGrace && displayResult
                ? '30-day trial expired — upgrade to RungLab Premium to export reports'
                : reviewGateLocked && displayResult
                  ? 'Resolve all CRITICAL findings before exporting report'
                  : 'Export Markdown engineering report'
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700 bg-[#141A24] hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none text-xs font-medium text-slate-100 whitespace-nowrap shrink-0 transition-colors"
          >
            {exportLocked && displayResult ? (
              <Lock className="w-3.5 h-3.5 text-red-400" />
            ) : (
              <Download className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>Export Report (.md)</span>
          </button>

          <button
            type="button"
            disabled={!displayResult || (!isReadOnlyGrace && unresolvedHighRiskCount > 0)}
            onClick={() => {
              if (!displayResult) return;
              if (isReadOnlyGrace) {
                onOpenLicenseModal?.();
                return;
              }
              exportFindingsCsv(displayResult, sourceName, reviews);
            }}
            title={
              isReadOnlyGrace && displayResult
                ? '30-day trial expired — upgrade to RungLab Premium to export findings CSV'
                : reviewGateLocked && displayResult
                  ? 'Resolve all CRITICAL findings before exporting findings CSV'
                  : 'Export CSV findings register'
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700 bg-[#141A24] hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none text-xs font-medium text-slate-100 whitespace-nowrap shrink-0 transition-colors"
          >
            {exportLocked && displayResult ? (
              <Lock className="w-3.5 h-3.5 text-red-400" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            )}
            <span>Export Findings (.csv)</span>
          </button>

          <button
            type="button"
            disabled={!displayResult}
            onClick={() =>
              displayResult &&
              exportAuditLogJson(
                displayResult,
                sourceName,
                inputSha256,
                reviews,
                safetyGuard
              )
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700 bg-[#141A24] hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none text-xs font-medium text-slate-100 whitespace-nowrap shrink-0 transition-colors"
          >
            <FileJson className="w-3.5 h-3.5 text-sky-400" />
            <span>Export Audit Log</span>
          </button>

          <button
            type="button"
            disabled={
              !result ||
              !Object.values(reviews).some(
                (r) => r.status !== 'open' || r.note.trim().length > 0
              )
            }
            onClick={() => {
              setEditingNoteId(null);
              onResetReviews();
            }}
            title="Reset all Review Gate decisions and notes back to OPEN"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700 bg-[#141A24] hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none text-xs font-medium text-slate-300 whitespace-nowrap shrink-0 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
            <span>Reset Review</span>
          </button>
        </div>
      </div>

      {/* Main Results Scroll Body */}
      <div className="flex-1 lg:overflow-y-auto p-4 lg:p-5 space-y-4">
        {error && (
          <div
            role="alert"
            className="p-4 rounded-lg border border-red-500/40 bg-red-500/10 text-red-200 text-xs flex flex-wrap items-start justify-between gap-3"
          >
            <div className="space-y-1 min-w-0 flex-1">
              <p className="font-semibold text-red-300">
                Analysis Request Failed
              </p>
              <p className="leading-relaxed">{error}</p>
            </div>
            {onRetryAnalysis && !isReadOnlyGrace && (
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={onRetryAnalysis}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-red-400/45 bg-red-500/20 hover:bg-red-500/30 disabled:opacity-50 text-xs font-semibold text-red-100 whitespace-nowrap shrink-0 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry Analysis</span>
              </button>
            )}
          </div>
        )}

        {isAnalyzing && (
          <div className="space-y-4" aria-busy="true">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-px bg-slate-800/80 rounded-lg overflow-hidden border border-slate-800">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="bg-[#111722] p-3.5 space-y-2">
                  <div className="h-3 w-16 bg-slate-800 rounded animate-pulse" />
                  <div className="h-6 w-10 bg-slate-800 rounded animate-pulse" />
                </div>
              ))}
            </div>
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="p-4 rounded-lg border border-slate-800 bg-[#111722] space-y-2.5"
              >
                <div className="h-3 w-48 bg-slate-800 rounded animate-pulse" />
                <div className="h-4 w-72 bg-slate-800 rounded animate-pulse" />
                <div className="h-10 w-full bg-slate-800/70 rounded animate-pulse" />
              </div>
            ))}
          </div>
        )}

        {!isAnalyzing && !result && !error && (
          <div className="h-full min-h-[320px] flex flex-col items-center justify-center text-center px-6 py-12 border border-dashed border-slate-800/90 rounded-lg bg-[#0E131B]/50">
            <p className="text-sm font-semibold text-slate-200">
              Ready for Offline Controls Review
            </p>
            <p className="text-xs text-slate-400 max-w-md mt-2 leading-relaxed">
              Drop PLC logic, tag exports, alarm CSVs, or HMI/ladder images on the left, or choose an example from{' '}
              <span className="text-slate-200 font-medium">Load Sample</span>{' '}
              and run analysis.
            </p>
          </div>
        )}

        {!isAnalyzing && displayResult && (
          <>
            {/* Mandatory Output Status Badge + Analysis Source */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {displayResult.analysisSource === 'local_offline' ? (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-sky-500/40 bg-sky-500/12 text-xs font-medium text-sky-200">
                    <Cpu className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span>{displayResult.statusLabel}</span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 text-xs font-medium text-amber-200">
                    <ClipboardCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>{displayResult.statusLabel}</span>
                  </div>
                )}

                {displayResult.analysisSource === 'local_offline' &&
                  onRetryAnalysis &&
                  !isReadOnlyGrace && (
                    <button
                      type="button"
                      onClick={onRetryAnalysis}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-[11px] font-medium text-amber-200 transition-colors"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Run AI Deep Review</span>
                    </button>
                  )}
              </div>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                Input SHA-256:{' '}
                {(displayResult.analyzedInputSha256 || inputSha256).slice(0, 12)}…
              </span>
            </div>

            {/* Read-Only Grace Mode Banner when trial expired */}
            {isReadOnlyGrace && (
              <div
                role="status"
                className="p-3.5 rounded-lg border border-amber-500/45 bg-amber-950/35 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs space-y-0.5">
                    <p className="font-semibold text-amber-200">
                      Read-Only Grace Mode — 30-Day Trial Expired
                    </p>
                    <p className="text-amber-100/80 leading-relaxed">
                      Previously generated findings and Audit Log (decisions.log) remain readable. Export Report (.pdf/.md/.csv), new AI reviews, and Cross-Vendor Translations require RungLab Premium.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenLicenseModal?.()}
                  className="px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 transition-colors"
                >
                  Upgrade to Premium
                </button>
              </div>
            )}

            {/* Export Lock Banner when CRITICAL items remain open */}
            {unresolvedHighRiskCount > 0 && (
              <div
                role="status"
                className="p-3.5 rounded-lg border border-red-500/40 bg-red-950/40 flex items-start gap-3"
              >
                <Lock className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="font-semibold text-red-200">
                    Export Locked — {unresolvedHighRiskCount} Unresolved Critical Finding{unresolvedHighRiskCount === 1 ? '' : 's'}
                  </p>
                  <p className="text-red-200/85 leading-relaxed">
                    Export of the final report (.pdf/.md), findings (.csv), and translated code is disabled until every CRITICAL finding is reviewed (Approve or Reject) in the Review Gate below. You may still export the raw Audit Log (decisions.log).
                  </p>
                </div>
              </div>
            )}

            {/* 5-Column Summary Metrics Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-px bg-slate-800/80 rounded-lg overflow-hidden border border-slate-800">
              <div className="bg-[#111722] px-3.5 py-3">
                <p className="text-[11px] text-slate-400">Total Findings</p>
                <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-50">
                  {displayResult.counts.total}
                </p>
              </div>
              <div className="bg-[#111722] px-3.5 py-3">
                <p className="text-[11px] text-slate-400">Critical</p>
                <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-red-400">
                  {displayResult.counts.critical}
                </p>
              </div>
              <div className="bg-[#111722] px-3.5 py-3">
                <p className="text-[11px] text-slate-400">Warning</p>
                <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-amber-400">
                  {displayResult.counts.warning}
                </p>
              </div>
              <div className="bg-[#111722] px-3.5 py-3">
                <p className="text-[11px] text-slate-400">Info</p>
                <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-sky-400">
                  {displayResult.counts.info}
                </p>
              </div>
              <div className="bg-[#111722] px-3.5 py-3 col-span-2 sm:col-span-1">
                <p className="text-[11px] text-slate-400">
                  Unresolved High-Risk
                </p>
                <p
                  className={`mt-1 text-xl font-semibold font-mono tabular-nums ${
                    unresolvedHighRiskCount > 0
                      ? 'text-red-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {unresolvedHighRiskCount}
                </p>
              </div>
            </div>

            {/* Visual Breakdown Charts (Severity, Review Gate, Evidence Basis, ISA-18.2 Alarms) */}
            <MetricsCharts result={displayResult} reviews={reviews} />

            {/* SIL / PL Uncertainty Warning */}
            <div className="p-3.5 rounded-lg border border-amber-500/30 bg-amber-500/8 flex items-start gap-3">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <p className="font-semibold text-amber-300">
                  Safety Integrity & Uncertainty Boundary
                </p>
                <p className="text-slate-200 leading-relaxed">
                  {displayResult.safetyNotice}
                </p>
              </div>
            </div>

            {/* Executive Summary */}
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold text-slate-300">
                Technical Summary
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                {displayResult.summary}
              </p>
            </div>

            {/* Cross-Vendor Translator & Lock-In Analyzer */}
            {(displayResult.mode === 'cross_vendor' || displayResult.translatedCode) && (
              <div className="space-y-3 pt-2 border-t border-slate-800/80">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-lg border border-slate-800 bg-[#111722] space-y-1.5">
                    <p className="text-[11px] text-slate-400">
                      Platform Lock-In Score
                    </p>
                    <p
                      className={`text-lg font-semibold ${
                        displayResult.lockInReport.score === 'High'
                          ? 'text-red-400'
                          : displayResult.lockInReport.score === 'Medium'
                            ? 'text-amber-300'
                            : 'text-emerald-400'
                      }`}
                    >
                      {displayResult.lockInReport.score} Lock-In
                    </p>
                    {displayResult.lockInReport.dependencies.length > 0 && (
                      <ul className="text-xs text-slate-300 list-disc pl-4 space-y-0.5">
                        {displayResult.lockInReport.dependencies.map((dep, idx) => (
                          <li key={idx}>{dep}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="p-3.5 rounded-lg border border-slate-800 bg-[#111722] space-y-1.5">
                    <p className="text-[11px] text-slate-400">
                      Estimated Migration Effort
                    </p>
                    <p className="text-sm font-semibold text-slate-100">
                      {displayResult.lockInReport.estimatedEffort}
                    </p>
                    {displayResult.sourceVendor && displayResult.targetVendor && (
                      <p className="text-xs text-slate-400">
                        {displayResult.sourceVendor} → {displayResult.targetVendor}
                      </p>
                    )}
                  </div>
                </div>

                {displayResult.translatedCode && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-100">
                          Translated Logic Draft
                        </h3>
                        <div className="inline-flex rounded-md bg-[#111722] p-0.5 border border-slate-800 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setTranslationView('diff')}
                            className={`px-2 py-0.5 rounded transition-colors ${
                              translationView === 'diff'
                                ? 'bg-slate-800 text-slate-100'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Side-by-Side Diff
                          </button>
                          <button
                            type="button"
                            onClick={() => setTranslationView('code')}
                            className={`px-2 py-0.5 rounded transition-colors ${
                              translationView === 'code'
                                ? 'bg-slate-800 text-slate-100'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Target Code
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!isReadOnlyGrace && unresolvedHighRiskCount > 0}
                        onClick={async () => {
                          if (isReadOnlyGrace) {
                            onOpenLicenseModal?.();
                            return;
                          }
                          await navigator.clipboard.writeText(
                            displayResult.translatedCode || ''
                          );
                          setCopiedTranslation(true);
                          setTimeout(() => setCopiedTranslation(false), 1800);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700 bg-[#141A24] hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none text-xs font-medium text-slate-200 transition-colors"
                      >
                        {exportLocked ? (
                          <>
                            <Lock className="w-3.5 h-3.5 text-red-400" />
                            <span>
                              {isReadOnlyGrace
                                ? 'Locked (Trial Expired)'
                                : 'Locked (Resolve Criticals)'}
                            </span>
                          </>
                        ) : copiedTranslation ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-slate-400" />
                            <span>Copy Target Code</span>
                          </>
                        )}
                      </button>
                    </div>

                    {translationView === 'diff' && originalLogicFile ? (
                      <DiffCodeViewer
                        leftLabel={`${originalLogicFile.name} (${displayResult.sourceVendor || 'source'})`}
                        rightLabel={`Translated (${displayResult.targetVendor || 'target'})`}
                        leftCode={originalLogicFile.content}
                        rightCode={displayResult.translatedCode}
                      />
                    ) : (
                      <pre className="p-3.5 rounded-lg border border-slate-800 bg-[#080B10] font-mono text-xs leading-6 text-slate-100 overflow-x-auto">
                        <code>{displayResult.translatedCode}</code>
                      </pre>
                    )}
                  </>
                )}

                {displayResult.dialectNotes && displayResult.dialectNotes.length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="text-xs font-semibold text-slate-300">
                      Dialect & Porting Notes
                    </h4>
                    <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
                      {displayResult.dialectNotes.map((note, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {note}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {displayResult.instructionMappings &&
                  displayResult.instructionMappings.length > 0 && (
                    <div className="overflow-x-auto rounded-lg border border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#111722] text-slate-300 border-b border-slate-800">
                          <tr>
                            <th className="px-3 py-2 font-medium">Source</th>
                            <th className="px-3 py-2 font-medium">Target</th>
                            <th className="px-3 py-2 font-medium">Caveat</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80 bg-[#0E131B]">
                          {displayResult.instructionMappings.map((m, i) => (
                            <tr key={i}>
                              <td className="px-3 py-2 font-mono text-slate-200 whitespace-nowrap">
                                {m.sourceInstruction}
                              </td>
                              <td className="px-3 py-2 font-mono text-amber-300 whitespace-nowrap">
                                {m.targetInstruction}
                              </td>
                              <td className="px-3 py-2 text-slate-300">
                                {m.caveat}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
              </div>
            )}

            {/* Offline Troubleshooter Output */}
            {displayResult.troubleshooter && (
              <div className="space-y-4 pt-2 border-t border-slate-800/80">
                <div className="p-4 rounded-lg border border-slate-800 bg-[#111722] space-y-2">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Probable Line-Stop Cause
                  </h3>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    {displayResult.troubleshooter.probableCause}
                  </p>
                  {displayResult.troubleshooter.citedLocations.length > 0 && (
                    <div className="pt-1 flex flex-wrap gap-1.5">
                      {displayResult.troubleshooter.citedLocations.map((loc, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onJumpToCitation(loc)}
                          title="Jump to this citation in Source Artifacts"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-700 hover:border-amber-500/50 bg-[#0B0E14] font-mono text-[11px] text-amber-300 hover:text-amber-200 transition-colors"
                        >
                          <LocateFixed className="w-3 h-3 shrink-0" />
                          <span>{loc}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-lg border border-slate-800 bg-[#111722] space-y-2">
                    <h4 className="text-xs font-semibold text-emerald-300">
                      What to Check First
                    </h4>
                    <ol className="space-y-1.5 text-xs text-slate-200 list-decimal pl-4">
                      {displayResult.troubleshooter.whatToCheckFirst.map((item, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {item}
                        </li>
                      ))}
                    </ol>
                  </div>

                  <div className="p-3.5 rounded-lg border border-slate-800 bg-[#111722] space-y-2">
                    <h4 className="text-xs font-semibold text-amber-300">
                      What Was NOT Checked
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
                      {displayResult.troubleshooter.whatWasNotChecked.map((item, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {displayResult.troubleshooter.timelineCorrelation.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#111722] text-slate-300 border-b border-slate-800">
                        <tr>
                          <th className="px-3 py-2 font-medium">
                            Timestamp / Event
                          </th>
                          <th className="px-3 py-2 font-medium">Alarm / Tag</th>
                          <th className="px-3 py-2 font-medium">
                            Logic Correlation
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80 bg-[#0E131B]">
                        {displayResult.troubleshooter.timelineCorrelation.map(
                          (row, i) => (
                            <tr key={i} className="align-top">
                              <td className="px-3 py-2 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                                {row.timestampOrEvent}
                              </td>
                              <td className="px-3 py-2 font-mono text-amber-300 whitespace-nowrap">
                                {row.alarmOrTag}
                              </td>
                              <td className="px-3 py-2 text-slate-200">
                                {row.logicCorrelation}
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* SOP, FDS & Scenario Test Plan Output */}
            {displayResult.sopFds && (
              <div className="space-y-4 pt-2 border-t border-slate-800/80">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    FDS & Control Narrative Summary
                  </h3>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                    {displayResult.sopFds.systemOverview}
                  </p>
                </div>

                {displayResult.sopFds.scenarioTestPlan.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold text-slate-200">
                        Step-by-Step Scenario Test Table
                      </h4>
                      <span className="text-[11px] text-amber-300">
                        not simulated or hardware-tested
                      </span>
                    </div>
                    <div className="overflow-x-auto rounded-lg border border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#111722] text-slate-300 border-b border-slate-800">
                          <tr>
                            <th className="px-3 py-2 font-medium">ID</th>
                            <th className="px-3 py-2 font-medium">Scenario</th>
                            <th className="px-3 py-2 font-medium">
                              Inputs to Toggle
                            </th>
                            <th className="px-3 py-2 font-medium">
                              Expected Tag States
                            </th>
                            <th className="px-3 py-2 font-medium">
                              Pass Criteria
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80 bg-[#0E131B]">
                          {displayResult.sopFds.scenarioTestPlan.map((row, i) => (
                            <tr key={i} className="align-top">
                              <td className="px-3 py-2.5 font-mono text-amber-300 whitespace-nowrap">
                                {row.scenarioId}
                              </td>
                              <td className="px-3 py-2.5 font-medium text-slate-100">
                                {row.scenarioName}
                              </td>
                              <td className="px-3 py-2.5 font-mono text-sky-300">
                                {row.inputsToToggle}
                              </td>
                              <td className="px-3 py-2.5 font-mono text-emerald-300">
                                {row.expectedTagStates}
                              </td>
                              <td className="px-3 py-2.5 text-slate-300">
                                {row.passCriteria}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {displayResult.sopFds.commissioningChecklist.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-slate-200">
                      Commissioning Checklist
                    </h4>
                    <div className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#101620]">
                      {displayResult.sopFds.commissioningChecklist.map((item, idx) => {
                        const checked = Boolean(checkedSteps[idx]);
                        return (
                          <label
                            key={idx}
                            className="flex items-start gap-3 p-3 cursor-pointer hover:bg-slate-800/30 transition-colors"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setCheckedSteps((prev) => ({
                                  ...prev,
                                  [idx]: !prev[idx],
                                }))
                              }
                              className="mt-0.5 h-4 w-4 accent-amber-500 rounded shrink-0"
                            />
                            <div className="text-xs space-y-1 min-w-0">
                              <p
                                className={`font-medium ${
                                  checked
                                    ? 'line-through text-slate-500'
                                    : 'text-slate-100'
                                }`}
                              >
                                <span className="font-mono tabular-nums text-slate-400 mr-1.5">
                                  {idx + 1}.
                                </span>
                                {item.step}
                              </p>
                              <p className="text-slate-300">
                                <span className="text-slate-400">Criteria: </span>
                                {item.verificationCriteria}{' '}
                                <span className="text-slate-600">·</span>{' '}
                                <span className="text-slate-400">Expected: </span>
                                <span className="font-mono text-emerald-300">
                                  {item.expectedState}
                                </span>
                              </p>
                              <p className="text-amber-300/90">
                                Safety Note: {item.safetyNote}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {displayResult.sopFds.troubleshootingGuide.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-slate-200">
                      Operator Troubleshooting Guide
                    </h4>
                    <div className="overflow-x-auto rounded-lg border border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#111722] text-slate-300 border-b border-slate-800">
                          <tr>
                            <th className="px-3 py-2 font-medium">Symptom</th>
                            <th className="px-3 py-2 font-medium">
                              Probable Cause
                            </th>
                            <th className="px-3 py-2 font-medium">
                              PLC Tags to Inspect
                            </th>
                            <th className="px-3 py-2 font-medium">
                              Corrective Action
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80 bg-[#0E131B]">
                          {displayResult.sopFds.troubleshootingGuide.map((row, i) => (
                            <tr key={i} className="align-top">
                              <td className="px-3 py-2.5 font-medium text-slate-100">
                                {row.symptom}
                              </td>
                              <td className="px-3 py-2.5 text-slate-300">
                                {row.probableCause}
                              </td>
                              <td className="px-3 py-2.5 font-mono text-amber-300">
                                {row.plcTagsToVerify}
                              </td>
                              <td className="px-3 py-2.5 text-slate-200">
                                {row.correctiveAction}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Findings Filters + Review Gate Cards */}
            <div className="space-y-3 pt-2 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg bg-[#111722] p-1 border border-slate-800">
                  {(
                    ['All', 'CRITICAL', 'WARNING', 'INFO'] as SeverityFilter[]
                  ).map((sev) => (
                    <button
                      key={sev}
                      type="button"
                      onClick={() => setSeverityFilter(sev)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        severityFilter === sev
                          ? 'bg-slate-800 text-slate-50'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {sev}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter by evidence basis"
                    value={evidenceFilter}
                    onChange={(e) =>
                      setEvidenceFilter(e.target.value as EvidenceFilter)
                    }
                    className="px-2.5 py-1.5 rounded-md bg-[#111722] border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                  >
                    <option value="All">All Evidence</option>
                    <option value="confirmed">confirmed</option>
                    <option value="comment">comment</option>
                    <option value="io_map">io_map</option>
                    <option value="inferred">inferred</option>
                    <option value="unknown">unknown</option>
                  </select>

                  <select
                    aria-label="Filter by review decision"
                    value={decisionFilter}
                    onChange={(e) =>
                      setDecisionFilter(e.target.value as DecisionFilter)
                    }
                    className="px-2.5 py-1.5 rounded-md bg-[#111722] border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                  >
                    <option value="All">All Decisions</option>
                    <option value="open">Open</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                  </select>

                  <div className="relative w-full sm:w-auto">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter tag, rung..."
                      aria-label="Filter findings"
                      className="pl-8 pr-2.5 py-1.5 w-full sm:w-40 rounded-md bg-[#111722] border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {filteredFindings.length === 0 ? (
                <div className="p-6 text-center rounded-lg border border-slate-800 bg-[#10151E] text-xs text-slate-400">
                  No findings match the current filter criteria.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredFindings.map(renderFindingCard)}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
