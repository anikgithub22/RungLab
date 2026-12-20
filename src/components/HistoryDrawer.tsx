import React, { useRef, useState } from 'react';
import {
  Cpu,
  History,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { SavedHistoryEntry, ToolMode } from '../types/workbench';

interface HistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  entries: SavedHistoryEntry[];
  onLoadEntry: (entry: SavedHistoryEntry) => void;
  onDeleteEntry: (id: string) => void;
  onClearAll: () => void;
  onImportDecisionsLog: (rawJson: string) => { ok: boolean; error?: string };
}

const MODE_NAMES: Record<ToolMode, string> = {
  logic_review: 'Logic Review',
  tag_audit: 'Tag & I/O Audit',
  hmi_alarm: 'HMI & Alarm',
  cross_vendor: 'Cross-Vendor',
  troubleshooter: 'Troubleshooter',
  sop_fds: 'SOP / FDS',
};

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function HistoryDrawer({
  isOpen,
  onClose,
  entries,
  onLoadEntry,
  onDeleteEntry,
  onClearAll,
  onImportDecisionsLog,
}: HistoryDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    setImportSuccess(null);

    try {
      const text = await file.text();
      const res = onImportDecisionsLog(text);
      if (res.ok) {
        setImportSuccess(`Imported "${file.name}" into active workspace.`);
      } else {
        setImportError(res.error || 'Could not import decisions.log file.');
      }
    } catch {
      setImportError('Failed to read selected file.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Saved Review History"
    >
      <div
        className="flex-1"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="w-full max-w-md h-full bg-[#0E131B] border-l border-slate-800 shadow-2xl flex flex-col">
        <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Saved Review History
            </h2>
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              ({entries.length})
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review history"
            className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Import Past decisions.log Control */}
        <div className="p-4 border-b border-slate-800/80 bg-[#111722] space-y-2">
          <p className="text-xs text-slate-300 leading-relaxed">
            Sessions are saved locally in browser storage. Reload any prior run or import an archived{' '}
            <span className="font-mono text-slate-100">decisions.log</span> JSON file.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-700 bg-[#17202E] hover:bg-slate-800 text-xs font-medium text-slate-100 transition-colors"
            >
              <Upload className="w-3.5 h-3.5 text-amber-400" />
              <span>Import decisions.log</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".log,.json,application/json"
              className="hidden"
              onChange={handleFileChange}
            />

            {entries.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setImportError(null);
                  setImportSuccess(null);
                  onClearAll();
                }}
                className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs text-slate-400 hover:text-red-300 hover:bg-red-950/30 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All</span>
              </button>
            )}
          </div>

          {importError && (
            <p className="text-xs text-red-400" role="alert">
              {importError}
            </p>
          )}
          {importSuccess && (
            <p className="text-xs text-emerald-400" role="status">
              {importSuccess}
            </p>
          )}
        </div>

        {/* History List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {entries.length === 0 ? (
            <div className="h-48 flex flex-col items-center justify-center text-center px-4 text-xs text-slate-500">
              <p>No saved runs yet.</p>
              <p className="mt-1">
                Run an Offline Scan or AI Deep Review to record history locally.
              </p>
            </div>
          ) : (
            entries.map((entry) => {
              const isOffline = entry.analysisSource === 'local_offline';
              const reviewedCount = Object.values(entry.reviews).filter(
                (r) => r.status !== 'open'
              ).length;

              return (
                <div
                  key={entry.id}
                  className="p-3 rounded-lg border border-slate-800 bg-[#121822] hover:border-slate-700 transition-colors space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-100">
                          {MODE_NAMES[entry.mode]}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium ${
                            isOffline
                              ? 'border-sky-500/35 bg-sky-500/10 text-sky-300'
                              : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                          }`}
                        >
                          {isOffline ? (
                            <Cpu className="w-2.5 h-2.5" />
                          ) : (
                            <Sparkles className="w-2.5 h-2.5" />
                          )}
                          <span>{isOffline ? 'Local Offline' : 'AI Deep'}</span>
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                        {entry.sourceName}
                      </p>
                    </div>
                    <span className="text-[10px] font-mono tabular-nums text-slate-500 shrink-0">
                      {formatTimestamp(entry.savedAt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                    <div className="flex items-center gap-2 text-slate-400">
                      <span className="text-red-400">
                        {entry.result.counts.critical}C
                      </span>
                      <span className="text-amber-400">
                        {entry.result.counts.warning}W
                      </span>
                      <span className="text-sky-400">
                        {entry.result.counts.info}I
                      </span>
                      <span className="text-slate-600">·</span>
                      <span>
                        {reviewedCount}/{entry.result.counts.total} reviewed
                      </span>
                    </div>
                    {entry.inputSha256 && (
                      <span className="text-slate-500">
                        #{entry.inputSha256.slice(0, 7)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onLoadEntry(entry);
                        onClose();
                      }}
                      className="flex-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 transition-colors"
                    >
                      Open Snapshot
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteEntry(entry.id)}
                      aria-label={`Delete history entry for ${entry.sourceName}`}
                      className="p-1.5 rounded border border-slate-800 text-slate-400 hover:text-red-300 hover:border-red-500/40 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
