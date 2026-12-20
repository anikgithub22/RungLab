import React, { useMemo } from 'react';
import { Activity, AlertTriangle, BellRing, CheckCircle2 } from 'lucide-react';
import type {
  AnalysisResponse,
  EvidenceBasis,
  FindingReviewState,
} from '../types/workbench';

interface MetricsChartsProps {
  result: AnalysisResponse;
  reviews: Record<string, FindingReviewState>;
}

const EVIDENCE_ORDER: Array<{
  key: EvidenceBasis;
  label: string;
  barClass: string;
}> = [
  { key: 'confirmed', label: 'confirmed', barClass: 'bg-emerald-500' },
  { key: 'io_map', label: 'io_map', barClass: 'bg-indigo-400' },
  { key: 'comment', label: 'comment', barClass: 'bg-sky-400' },
  { key: 'inferred', label: 'inferred', barClass: 'bg-amber-400' },
  { key: 'unknown', label: 'unknown', barClass: 'bg-slate-500' },
];

export function MetricsCharts({ result, reviews }: MetricsChartsProps) {
  const breakdown = useMemo(() => {
    const total = Math.max(1, result.findings.length);
    let approved = 0;
    let rejected = 0;
    let open = 0;
    const evidence: Record<EvidenceBasis, number> = {
      confirmed: 0,
      io_map: 0,
      comment: 0,
      inferred: 0,
      unknown: 0,
    };

    for (const f of result.findings) {
      evidence[f.evidenceBasis] = (evidence[f.evidenceBasis] ?? 0) + 1;
      const st = reviews[f.id]?.status ?? 'open';
      if (st === 'approved') approved++;
      else if (st === 'rejected') rejected++;
      else open++;
    }

    return {
      hasFindings: result.findings.length > 0,
      total,
      approved,
      rejected,
      open,
      critPct: (result.counts.critical / total) * 100,
      warnPct: (result.counts.warning / total) * 100,
      infoPct: (result.counts.info / total) * 100,
      approvedPct: (approved / total) * 100,
      rejectedPct: (rejected / total) * 100,
      openPct: (open / total) * 100,
      evidence,
    };
  }, [result, reviews]);

  const alarmMetrics = result.alarmMetrics;

  return (
    <div className="space-y-3">
      {breakdown.hasFindings && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Severity & Review Gate Progress Bars */}
          <div className="p-3.5 rounded-lg border border-slate-800 bg-[#111722] space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-300">
                  Severity Distribution
                </span>
                <span className="font-mono tabular-nums text-slate-400">
                  {result.counts.critical}C · {result.counts.warning}W ·{' '}
                  {result.counts.info}I
                </span>
              </div>
              <div className="h-2.5 w-full rounded bg-[#090D13] overflow-hidden flex">
                {breakdown.critPct > 0 && (
                  <div
                    className="h-full bg-red-500 transition-all"
                    style={{ width: `${breakdown.critPct}%` }}
                    title={`Critical: ${result.counts.critical}`}
                  />
                )}
                {breakdown.warnPct > 0 && (
                  <div
                    className="h-full bg-amber-400 transition-all"
                    style={{ width: `${breakdown.warnPct}%` }}
                    title={`Warning: ${result.counts.warning}`}
                  />
                )}
                {breakdown.infoPct > 0 && (
                  <div
                    className="h-full bg-sky-400 transition-all"
                    style={{ width: `${breakdown.infoPct}%` }}
                    title={`Info: ${result.counts.info}`}
                  />
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-300">
                  Review Gate Progress
                </span>
                <span className="font-mono tabular-nums text-slate-400">
                  {breakdown.approved} approved · {breakdown.rejected} rejected ·{' '}
                  {breakdown.open} open
                </span>
              </div>
              <div className="h-2.5 w-full rounded bg-[#090D13] overflow-hidden flex">
                {breakdown.approvedPct > 0 && (
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${breakdown.approvedPct}%` }}
                    title={`Approved: ${breakdown.approved}`}
                  />
                )}
                {breakdown.rejectedPct > 0 && (
                  <div
                    className="h-full bg-slate-500 transition-all"
                    style={{ width: `${breakdown.rejectedPct}%` }}
                    title={`Rejected: ${breakdown.rejected}`}
                  />
                )}
                {breakdown.openPct > 0 && (
                  <div
                    className="h-full bg-slate-800 transition-all"
                    style={{ width: `${breakdown.openPct}%` }}
                    title={`Open: ${breakdown.open}`}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Evidence Basis Horizontal Bars */}
          <div className="p-3.5 rounded-lg border border-slate-800 bg-[#111722] space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-slate-300">
                Evidence Basis Breakdown
              </span>
              <span className="font-mono text-slate-500">source confidence</span>
            </div>
            <div className="space-y-1.5">
              {EVIDENCE_ORDER.map(({ key, label, barClass }) => {
                const count = breakdown.evidence[key] ?? 0;
                const pct = (count / breakdown.total) * 100;
                return (
                  <div
                    key={key}
                    className="grid grid-cols-[72px_1fr_28px] items-center gap-2 text-[11px]"
                  >
                    <span className="font-mono text-slate-400 truncate">
                      {label}
                    </span>
                    <div className="h-2 rounded bg-[#090D13] overflow-hidden">
                      <div
                        className={`h-full ${barClass} transition-all`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono tabular-nums text-right text-slate-300">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ISA-18.2 Alarm Rationalization Metrics Panel */}
      {alarmMetrics && alarmMetrics.totalAlarms > 0 && (
        <div className="p-3.5 rounded-lg border border-slate-800 bg-[#111722] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-amber-400 shrink-0" />
              <h3 className="text-xs font-semibold text-slate-100">
                ISA-18.2 Alarm Rationalization Metrics
              </h3>
            </div>
            {alarmMetrics.floodDetected ? (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-red-500/45 bg-red-500/12 text-[11px] font-semibold text-red-300">
                <AlertTriangle className="w-3 h-3" />
                <span>
                  Flood Detected ({alarmMetrics.maxAlarmsIn10Min} / 10 min)
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-emerald-500/35 bg-emerald-500/10 text-[11px] font-medium text-emerald-300">
                <CheckCircle2 className="w-3 h-3" />
                <span>
                  Peak Rate: {alarmMetrics.maxAlarmsIn10Min} / 10 min
                </span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[1.4fr_1fr] gap-3">
            {/* Priority Distribution vs ISA-18.2 Guidelines */}
            <div className="space-y-1.5">
              {(
                [
                  {
                    label: 'Critical',
                    count: alarmMetrics.priorityCounts.critical,
                    target: '≤ 5%',
                    targetMax: 5,
                    cls: 'bg-red-500',
                  },
                  {
                    label: 'High',
                    count: alarmMetrics.priorityCounts.high,
                    target: '≤ 15%',
                    targetMax: 15,
                    cls: 'bg-amber-400',
                  },
                  {
                    label: 'Medium',
                    count: alarmMetrics.priorityCounts.medium,
                    target: '~30%',
                    targetMax: 100,
                    cls: 'bg-sky-400',
                  },
                  {
                    label: 'Low',
                    count: alarmMetrics.priorityCounts.low,
                    target: '~50%',
                    targetMax: 100,
                    cls: 'bg-slate-400',
                  },
                ] as const
              ).map((row) => {
                const pct =
                  alarmMetrics.totalAlarms > 0
                    ? Math.round((row.count / alarmMetrics.totalAlarms) * 100)
                    : 0;
                const over = pct > row.targetMax;
                return (
                  <div
                    key={row.label}
                    className="grid grid-cols-[64px_1fr_76px] items-center gap-2 text-[11px]"
                  >
                    <span className="text-slate-300">{row.label}</span>
                    <div className="h-2 rounded bg-[#090D13] overflow-hidden">
                      <div
                        className={`h-full ${row.cls} transition-all`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span
                      className={`font-mono tabular-nums text-right ${
                        over ? 'text-red-300 font-semibold' : 'text-slate-400'
                      }`}
                    >
                      {pct}% ({row.target})
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Hygiene Counters */}
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="p-2 rounded border border-slate-800 bg-[#0C1119]">
                <p className="text-slate-400">Zero On-Delay</p>
                <p
                  className={`mt-0.5 text-base font-mono font-semibold tabular-nums ${
                    alarmMetrics.zeroDelayCount > 0
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {alarmMetrics.zeroDelayCount}
                </p>
              </div>
              <div className="p-2 rounded border border-slate-800 bg-[#0C1119]">
                <p className="text-slate-400">Zero Deadband</p>
                <p
                  className={`mt-0.5 text-base font-mono font-semibold tabular-nums ${
                    alarmMetrics.zeroDeadbandCount > 0
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {alarmMetrics.zeroDeadbandCount}
                </p>
              </div>
              <div className="p-2 rounded border border-slate-800 bg-[#0C1119]">
                <p className="text-slate-400">Auto-Ack Alarms</p>
                <p
                  className={`mt-0.5 text-base font-mono font-semibold tabular-nums ${
                    alarmMetrics.autoAckCount > 0
                      ? 'text-red-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {alarmMetrics.autoAckCount}
                </p>
              </div>
              <div className="p-2 rounded border border-slate-800 bg-[#0C1119]">
                <p className="text-slate-400">Chattering Tags</p>
                <p
                  className={`mt-0.5 text-base font-mono font-semibold tabular-nums ${
                    alarmMetrics.chatteringTags.length > 0
                      ? 'text-red-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {alarmMetrics.chatteringTags.length}
                </p>
              </div>
            </div>
          </div>

          {alarmMetrics.chatteringTags.length > 0 && (
            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5 text-[11px]">
              <Activity className="w-3.5 h-3.5 text-red-400 shrink-0" />
              <span className="text-slate-400 mr-1">Chattering:</span>
              {alarmMetrics.chatteringTags.map((c) => (
                <span
                  key={c.tag}
                  className="px-2 py-0.5 rounded border border-red-500/35 bg-red-500/10 font-mono text-red-200"
                >
                  {c.tag} ({c.count}x)
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
