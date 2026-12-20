import React, { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface DiffCodeViewerProps {
  leftLabel: string;
  rightLabel: string;
  leftCode: string;
  rightCode: string;
  leftStartLine?: number;
  rightStartLine?: number;
  onCopyRight?: () => Promise<void> | void;
  copyDisabled?: boolean;
  copyDisabledLabel?: string;
}

type LineKind = 'same' | 'removed' | 'added' | 'changed';

interface DiffRow {
  leftNum: number | null;
  rightNum: number | null;
  leftText: string;
  rightText: string;
  kind: LineKind;
}

/**
 * Compact LCS-based side-by-side line aligner suitable for PLC POUs & snippets.
 */
function buildSideBySideDiff(
  leftCode: string,
  rightCode: string,
  leftStartLine: number,
  rightStartLine: number
): DiffRow[] {
  const a = leftCode.split('\n');
  const b = rightCode.split('\n');

  // Guard against extremely large inputs to keep UI instant
  if (a.length * b.length > 250_000) {
    const maxLen = Math.max(a.length, b.length);
    const rows: DiffRow[] = [];
    for (let i = 0; i < maxLen; i++) {
      const l = a[i];
      const r = b[i];
      let kind: LineKind = 'same';
      if (l === undefined) kind = 'added';
      else if (r === undefined) kind = 'removed';
      else if (l !== r) kind = 'changed';
      rows.push({
        leftNum: l !== undefined ? leftStartLine + i : null,
        rightNum: r !== undefined ? rightStartLine + i : null,
        leftText: l ?? '',
        rightText: r ?? '',
        kind,
      });
    }
    return rows;
  }

  const m = a.length;
  const n = b.length;
  const dp: Uint16Array[] = Array.from(
    { length: m + 1 },
    () => new Uint16Array(n + 1)
  );

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) {
      rows.push({
        leftNum: leftStartLine + i,
        rightNum: rightStartLine + j,
        leftText: a[i],
        rightText: b[j],
        kind: 'same',
      });
      i++;
      j++;
    } else if (i < m && j < n && dp[i + 1][j] === dp[i][j + 1]) {
      rows.push({
        leftNum: leftStartLine + i,
        rightNum: rightStartLine + j,
        leftText: a[i],
        rightText: b[j],
        kind: 'changed',
      });
      i++;
      j++;
    } else if (i < m && (j === n || dp[i + 1][j] >= dp[i][j + 1])) {
      rows.push({
        leftNum: leftStartLine + i,
        rightNum: null,
        leftText: a[i],
        rightText: '',
        kind: 'removed',
      });
      i++;
    } else {
      rows.push({
        leftNum: null,
        rightNum: rightStartLine + j,
        leftText: '',
        rightText: b[j],
        kind: 'added',
      });
      j++;
    }
  }

  return rows;
}

export function DiffCodeViewer({
  leftLabel,
  rightLabel,
  leftCode,
  rightCode,
  leftStartLine = 1,
  rightStartLine = 1,
  onCopyRight,
  copyDisabled = false,
  copyDisabledLabel,
}: DiffCodeViewerProps) {
  const [copied, setCopied] = useState(false);

  const rows = useMemo(
    () => buildSideBySideDiff(leftCode, rightCode, leftStartLine, rightStartLine),
    [leftCode, rightCode, leftStartLine, rightStartLine]
  );

  const stats = useMemo(() => {
    let added = 0;
    let removed = 0;
    let changed = 0;
    for (const r of rows) {
      if (r.kind === 'added') added++;
      else if (r.kind === 'removed') removed++;
      else if (r.kind === 'changed') changed++;
    }
    return { added, removed, changed };
  }, [rows]);

  return (
    <div className="rounded-lg border border-slate-800 bg-[#080B10] overflow-hidden">
      <div className="px-3 py-2 border-b border-slate-800/80 bg-[#0E131B] flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="font-mono text-slate-300 truncate">{leftLabel}</span>
          <span className="text-slate-600">→</span>
          <span className="font-mono text-amber-300 truncate">{rightLabel}</span>
          <span className="text-slate-600">·</span>
          <span className="font-mono tabular-nums text-emerald-400">
            +{stats.added}
          </span>
          <span className="font-mono tabular-nums text-red-400">
            -{stats.removed}
          </span>
          {stats.changed > 0 && (
            <span className="font-mono tabular-nums text-amber-400">
              ~{stats.changed}
            </span>
          )}
        </div>

        {onCopyRight && (
          <button
            type="button"
            disabled={copyDisabled}
            onClick={async () => {
              await onCopyRight();
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-700 bg-[#141A24] hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none text-slate-200 transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3 text-slate-400" />
                <span>{copyDisabled && copyDisabledLabel ? copyDisabledLabel : 'Copy Right'}</span>
              </>
            )}
          </button>
        )}
      </div>

      <div className="overflow-x-auto max-h-96 overflow-y-auto">
        <div className="min-w-[640px] divide-y divide-slate-800/35 font-mono text-[11px] leading-5">
          {rows.map((row, idx) => {
            const leftBg =
              row.kind === 'removed'
                ? 'bg-red-950/40 text-red-200'
                : row.kind === 'changed'
                  ? 'bg-amber-950/30 text-amber-100'
                  : row.kind === 'added'
                    ? 'bg-[#090D13] text-slate-600'
                    : 'text-slate-300';
            const rightBg =
              row.kind === 'added'
                ? 'bg-emerald-950/40 text-emerald-200'
                : row.kind === 'changed'
                  ? 'bg-amber-950/30 text-amber-100'
                  : row.kind === 'removed'
                    ? 'bg-[#090D13] text-slate-600'
                    : 'text-slate-200';

            return (
              <div key={idx} className="grid grid-cols-2">
                <div className={`flex border-r border-slate-800/70 ${leftBg}`}>
                  <span className="w-9 shrink-0 px-1.5 text-right select-none text-slate-600 tabular-nums border-r border-slate-800/40">
                    {row.leftNum ?? ''}
                  </span>
                  <span className="px-2 whitespace-pre overflow-hidden text-ellipsis">
                    {row.kind === 'removed' ? `- ${row.leftText}` : row.leftText || ' '}
                  </span>
                </div>
                <div className={`flex ${rightBg}`}>
                  <span className="w-9 shrink-0 px-1.5 text-right select-none text-slate-600 tabular-nums border-r border-slate-800/40">
                    {row.rightNum ?? ''}
                  </span>
                  <span className="px-2 whitespace-pre overflow-hidden text-ellipsis">
                    {row.kind === 'added' ? `+ ${row.rightText}` : row.rightText || ' '}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
