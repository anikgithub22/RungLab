import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  ChevronDown,
  ChevronRight,
  Plus,
  Radar,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ArtifactFile } from '../types/workbench';
import {
  extractCandidateTags,
  searchTagReferences,
  type TagRefKind,
} from '../utils/tagSearch';

interface TagWatchlistSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  files: ArtifactFile[];
  watchlist: string[];
  onAddTag: (tag: string) => void;
  onRemoveTag: (tag: string) => void;
  onClearWatchlist: () => void;
  onJumpToLine: (fileId: string, lineNumber: number) => void;
}

const KIND_BADGES: Record<TagRefKind, { label: string; cls: string }> = {
  write: {
    label: 'W',
    cls: 'border-amber-500/45 bg-amber-500/15 text-amber-300',
  },
  read: {
    label: 'R',
    cls: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
  },
  decl: {
    label: 'DECL',
    cls: 'border-indigo-500/35 bg-indigo-500/10 text-indigo-300',
  },
  csv: {
    label: 'CSV',
    cls: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
  },
  comment: {
    label: 'CMT',
    cls: 'border-slate-700 bg-slate-800/70 text-slate-400',
  },
};

export function TagWatchlistSidebar({
  isOpen,
  onClose,
  files,
  watchlist,
  onAddTag,
  onRemoveTag,
  onClearWatchlist,
  onJumpToLine,
}: TagWatchlistSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [newTagInput, setNewTagInput] = useState('');
  const [wholeWord, setWholeWord] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [expandedTags, setExpandedTags] = useState<Record<string, boolean>>({});

  const liveSearch = useMemo(
    () =>
      searchTagReferences(files, searchQuery, {
        wholeWord,
        caseSensitive,
        maxResults: 120,
      }),
    [files, searchQuery, wholeWord, caseSensitive]
  );

  const watchlistSummaries = useMemo(
    () =>
      watchlist.map((tag) => ({
        tag,
        summary: searchTagReferences(files, tag, {
          wholeWord: true,
          caseSensitive: false,
          maxResults: 60,
        }),
      })),
    [files, watchlist]
  );

  const suggestedTags = useMemo(() => {
    const watchedLower = new Set(watchlist.map((t) => t.toLowerCase()));
    return extractCandidateTags(files, 16).filter(
      (t) => !watchedLower.has(t.toLowerCase())
    );
  }, [files, watchlist]);

  if (!isOpen) return null;

  const handleSubmitNewTag = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTagInput.trim();
    if (!cleaned) return;
    onAddTag(cleaned);
    setExpandedTags((prev) => ({ ...prev, [cleaned]: true }));
    setNewTagInput('');
  };

  return (
    <aside
      aria-label="Tag Watchlist and Cross-File Search"
      className="fixed top-14 right-0 bottom-0 z-40 w-full max-w-md bg-[#0E131B] border-l border-slate-700/85 shadow-2xl flex flex-col"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 bg-[#121822] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Radar className="w-4 h-4 text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-100 truncate">
              Tag Watchlist &amp; Search
            </h2>
            <p className="text-[11px] text-slate-400 truncate tabular-nums">
              Monitoring across {files.length} loaded file
              {files.length === 1 ? '' : 's'} — click any hit to jump
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close tag watchlist"
          className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Live Cross-File Search */}
      <div className="p-3.5 border-b border-slate-800/80 bg-[#101620] space-y-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tag, address, instruction..."
              aria-label="Search tags across loaded files"
              className="w-full pl-8 pr-2.5 py-1.5 rounded-md bg-[#0B0E14] border border-slate-700 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          <button
            type="button"
            onClick={() => setWholeWord((prev) => !prev)}
            title="Match whole identifier only"
            className={`px-2 py-1.5 rounded-md border text-[11px] font-mono transition-colors shrink-0 ${
              wholeWord
                ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                : 'border-slate-700 bg-[#0B0E14] text-slate-400 hover:text-slate-200'
            }`}
          >
            \b
          </button>

          <button
            type="button"
            onClick={() => setCaseSensitive((prev) => !prev)}
            title="Case-sensitive match"
            className={`px-2 py-1.5 rounded-md border text-[11px] font-mono transition-colors shrink-0 ${
              caseSensitive
                ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                : 'border-slate-700 bg-[#0B0E14] text-slate-400 hover:text-slate-200'
            }`}
          >
            Aa
          </button>

          {searchQuery.trim().length > 0 && (
            <button
              type="button"
              onClick={() => {
                onAddTag(searchQuery.trim());
                setExpandedTags((prev) => ({
                  ...prev,
                  [searchQuery.trim()]: true,
                }));
              }}
              title="Pin current search to Watchlist"
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/12 hover:bg-emerald-500/20 text-[11px] font-medium text-emerald-200 shrink-0 transition-colors"
            >
              <Bookmark className="w-3 h-3" />
              <span>Pin</span>
            </button>
          )}
        </div>

        {searchQuery.trim().length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
            <span>
              {liveSearch.totalMatches} hit
              {liveSearch.totalMatches === 1 ? '' : 's'} in{' '}
              {liveSearch.fileCount} file{liveSearch.fileCount === 1 ? '' : 's'}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-amber-300">{liveSearch.writeCount}W</span>
              <span className="text-sky-300">{liveSearch.readCount}R</span>
              {liveSearch.declCount > 0 && (
                <span className="text-indigo-300">
                  {liveSearch.declCount}D
                </span>
              )}
              {liveSearch.csvCount > 0 && (
                <span className="text-emerald-300">
                  {liveSearch.csvCount} CSV
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* Live Search Hits when querying */}
        {searchQuery.trim().length > 0 && (
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Search Results
            </h3>
            {liveSearch.occurrences.length === 0 ? (
              <div className="p-3 rounded-lg border border-slate-800 bg-[#0B0E14] text-xs text-slate-500">
                No matches found for &ldquo;{searchQuery.trim()}&rdquo; across
                loaded files.
              </div>
            ) : (
              <div className="divide-y divide-slate-800/70 rounded-lg border border-slate-800 bg-[#0B0E14] overflow-hidden">
                {liveSearch.occurrences.map((occ, idx) => {
                  const badge = KIND_BADGES[occ.kind];
                  return (
                    <button
                      key={`${occ.fileId}-${occ.lineNumber}-${idx}`}
                      type="button"
                      onClick={() => onJumpToLine(occ.fileId, occ.lineNumber)}
                      className="w-full text-left px-3 py-2 hover:bg-slate-800/60 transition-colors space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono text-amber-300 truncate">
                          {occ.fileName}:{occ.lineNumber}
                        </span>
                        <span
                          className={`px-1.5 py-0 rounded border font-mono text-[10px] shrink-0 ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-slate-300 truncate">
                        {occ.lineText}
                      </p>
                    </button>
                  );
                })}
                {liveSearch.truncated && (
                  <p className="px-3 py-2 text-[11px] text-slate-500">
                    Showing first {liveSearch.occurrences.length} of{' '}
                    {liveSearch.totalMatches} matches. Narrow your query or
                    enable whole-word matching.
                  </p>
                )}
              </div>
            )}
          </section>
        )}

        {/* Watchlist Section */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Pinned Watchlist ({watchlist.length})
            </h3>
            {watchlist.length > 0 && (
              <button
                type="button"
                onClick={onClearWatchlist}
                className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-red-300 transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear</span>
              </button>
            )}
          </div>

          {/* Add Tag Form */}
          <form onSubmit={handleSubmitNewTag} className="flex items-center gap-1.5">
            <input
              type="text"
              value={newTagInput}
              onChange={(e) => setNewTagInput(e.target.value)}
              placeholder="Add tag to monitor (e.g. Pump1_Run)"
              aria-label="Add tag to watchlist"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md bg-[#0B0E14] border border-slate-700 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={!newTagInput.trim()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold shrink-0 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Watch</span>
            </button>
          </form>

          {/* Suggested Tags extracted from loaded files */}
          {suggestedTags.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[10px] text-slate-500">
                Detected in loaded files (click to watch):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {suggestedTags.slice(0, 10).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      onAddTag(tag);
                      setExpandedTags((prev) => ({ ...prev, [tag]: true }));
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-700/80 bg-[#121822] hover:border-emerald-500/45 hover:text-emerald-200 font-mono text-[10px] text-slate-300 transition-colors"
                  >
                    <Plus className="w-2.5 h-2.5 text-emerald-400" />
                    <span>{tag}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Watched Tag Cards */}
          {watchlistSummaries.length === 0 ? (
            <div className="p-4 rounded-lg border border-dashed border-slate-800 bg-[#0B0E14]/60 text-center text-xs text-slate-500">
              No tags watched yet. Pin a tag above to track writes, reads, and
              missing references across every loaded file.
            </div>
          ) : (
            <div className="space-y-2">
              {watchlistSummaries.map(({ tag, summary }) => {
                const isExpanded = Boolean(expandedTags[tag]);
                const isMissing = summary.totalMatches === 0;
                const isMultiWrite = summary.writeCount > 1;

                return (
                  <div
                    key={tag}
                    className={`rounded-lg border overflow-hidden ${
                      isMissing
                        ? 'border-red-500/35 bg-red-950/15'
                        : isMultiWrite
                          ? 'border-amber-500/35 bg-[#121822]'
                          : 'border-slate-800 bg-[#121822]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 px-2.5 py-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTags((prev) => ({
                            ...prev,
                            [tag]: !prev[tag],
                          }))
                        }
                        className="flex-1 min-w-0 flex items-center gap-1.5 text-left"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                        <span className="font-mono text-xs font-semibold text-slate-100 truncate">
                          {tag}
                        </span>
                      </button>

                      <div className="flex items-center gap-1.5 font-mono text-[10px] tabular-nums shrink-0">
                        {isMissing ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-red-500/40 bg-red-500/12 text-red-300">
                            <AlertTriangle className="w-2.5 h-2.5" />
                            <span>0 hits</span>
                          </span>
                        ) : (
                          <>
                            {summary.writeCount > 0 && (
                              <span
                                title={
                                  isMultiWrite
                                    ? 'Multiple writes detected (check for double-coil or race conditions)'
                                    : 'Write assignments'
                                }
                                className="px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/12 text-amber-300"
                              >
                                {summary.writeCount}W
                              </span>
                            )}
                            <span className="px-1.5 py-0.5 rounded border border-sky-500/30 bg-sky-500/10 text-sky-300">
                              {summary.readCount}R
                            </span>
                            <span className="text-slate-400">
                              ({summary.totalMatches})
                            </span>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveTag(tag)}
                          aria-label={`Remove ${tag} from watchlist`}
                          className="p-0.5 text-slate-500 hover:text-red-300 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isExpanded && summary.occurrences.length > 0 && (
                      <div className="border-t border-slate-800/80 divide-y divide-slate-800/60 bg-[#0B0E14] max-h-52 overflow-y-auto">
                        {summary.occurrences.map((occ, idx) => {
                          const badge = KIND_BADGES[occ.kind];
                          return (
                            <button
                              key={`${occ.fileId}-${occ.lineNumber}-${idx}`}
                              type="button"
                              onClick={() =>
                                onJumpToLine(occ.fileId, occ.lineNumber)
                              }
                              className="w-full text-left px-3 py-1.5 hover:bg-slate-800/60 transition-colors space-y-0.5"
                            >
                              <div className="flex items-center justify-between gap-2 text-[10px]">
                                <span className="font-mono text-amber-300 truncate">
                                  {occ.fileName}:{occ.lineNumber}
                                </span>
                                <span
                                  className={`px-1 rounded border font-mono shrink-0 ${badge.cls}`}
                                >
                                  {badge.label}
                                </span>
                              </div>
                              <p className="font-mono text-[11px] text-slate-300 truncate">
                                {occ.lineText}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
