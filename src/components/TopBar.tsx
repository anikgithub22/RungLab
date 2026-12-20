import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Clock,
  Copy,
  Fingerprint,
  FolderOpen,
  HelpCircle,
  History,
  Lock,
  Menu,
  Radar,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { SAMPLE_PROJECTS } from '../data/sampleProjects';
import type { LicenseStatus } from '../lib/license';
import runglabLogo from '../assets/images/runglab_logo_icon_1797760073997.jpg';
import type {
  SampleProject,
  SanitizationResult,
  SanitizerSettings,
} from '../types/workbench';

interface TopBarProps {
  onOpenMobileSidebar: () => void;
  sanitizerSettings: SanitizerSettings;
  onUpdateSanitizer: (next: SanitizerSettings) => void;
  sanitization: SanitizationResult;
  onLoadSample: (project: SampleProject) => void;
  activeSampleId: string | null;
  inputSha256: string;
  licenseStatus: LicenseStatus;
  onOpenLicenseModal: () => void;
  historyCount: number;
  onOpenHistory: () => void;
  onOpenGuide: () => void;
  watchlistCount: number;
  watchlistOpen: boolean;
  onToggleWatchlist: () => void;
}

export function TopBar({
  onOpenMobileSidebar,
  sanitizerSettings,
  onUpdateSanitizer,
  sanitization,
  onLoadSample,
  activeSampleId,
  inputSha256,
  licenseStatus,
  onOpenLicenseModal,
  historyCount,
  onOpenHistory,
  onOpenGuide,
  watchlistCount,
  watchlistOpen,
  onToggleWatchlist,
}: TopBarProps) {
  const [sampleMenuOpen, setSampleMenuOpen] = useState(false);
  const [sanitizerPanelOpen, setSanitizerPanelOpen] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);

  const sampleRef = useRef<HTMLDivElement>(null);
  const sanitizerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (sampleRef.current && !sampleRef.current.contains(e.target as Node)) {
        setSampleMenuOpen(false);
      }
      if (
        sanitizerRef.current &&
        !sanitizerRef.current.contains(e.target as Node)
      ) {
        setSanitizerPanelOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const shortHash = inputSha256
    ? `${inputSha256.slice(0, 8)}…${inputSha256.slice(-6)}`
    : 'computing…';

  return (
    <header className="h-14 shrink-0 bg-[#0E131B] border-b border-slate-800/80 px-4 lg:px-5 flex items-center justify-between gap-4 z-30">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="lg:hidden p-2 -ml-1 rounded-md text-slate-300 hover:text-white hover:bg-slate-800/70 transition-colors"
          aria-label="Open tool modes menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <img
            src={runglabLogo}
            alt="RungLab logo"
            className="w-7 h-7 rounded-md border border-slate-700/80 object-cover shrink-0"
          />
          <span className="text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0">
            RungLab
          </span>
        </div>

        {/* SHA-256 fingerprint badge of loaded input text/files */}
        <button
          type="button"
          onClick={async () => {
            if (!inputSha256) return;
            await navigator.clipboard.writeText(inputSha256);
            setCopiedHash(true);
            setTimeout(() => setCopiedHash(false), 1600);
          }}
          title={`Input SHA-256 Fingerprint (click to copy): ${inputSha256}`}
          className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-800 bg-[#121822] hover:border-slate-700 text-[11px] font-mono tabular-nums text-slate-300 whitespace-nowrap shrink-0 transition-colors"
        >
          <Fingerprint className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-slate-400">SHA-256</span>
          <span className="text-slate-200">{shortHash}</span>
          {copiedHash ? (
            <Check className="w-3 h-3 text-emerald-400 shrink-0" />
          ) : (
            <Copy className="w-3 h-3 text-slate-500 shrink-0" />
          )}
        </button>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* Trial / Premium Status Badge */}
        {!licenseStatus.loading && (
          <button
            type="button"
            onClick={onOpenLicenseModal}
            title={
              licenseStatus.isLicensed
                ? 'RungLab Premium active — view license details'
                : 'View 30-day local trial status or enter license key'
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 ${
              licenseStatus.isLicensed
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15'
                : licenseStatus.isTrialExpired
                  ? 'border-red-500/45 bg-red-500/12 text-red-300 hover:bg-red-500/20'
                  : licenseStatus.daysRemaining <= 7
                    ? 'border-amber-500/45 bg-amber-500/12 text-amber-300 hover:bg-amber-500/20'
                    : 'border-slate-700 bg-[#131923] text-slate-300 hover:bg-slate-800/70'
            }`}
          >
            {licenseStatus.isLicensed ? (
              <>
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Premium</span>
              </>
            ) : licenseStatus.isTrialExpired ? (
              <>
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Trial Expired</span>
              </>
            ) : (
              <>
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span className="tabular-nums">
                  Trial: {licenseStatus.daysRemaining}{' '}
                  {licenseStatus.daysRemaining === 1 ? 'day' : 'days'} left
                </span>
              </>
            )}
          </button>
        )}

        {/* Privacy Sanitizer Control */}
        <div className="relative" ref={sanitizerRef}>
          <div className="flex items-center rounded-lg border border-slate-800 bg-[#131923]">
            <button
              type="button"
              onClick={() =>
                onUpdateSanitizer({
                  ...sanitizerSettings,
                  enabled: !sanitizerSettings.enabled,
                })
              }
              className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 rounded-l-lg hover:bg-slate-800/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
              aria-pressed={sanitizerSettings.enabled}
            >
              {sanitizerSettings.enabled ? (
                <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              )}
              <span className="hidden sm:inline text-slate-200">
                Privacy Sanitizer
              </span>
              <span className="sm:hidden text-slate-200">Sanitizer</span>
              <span
                className={`font-mono tabular-nums ${
                  sanitizerSettings.enabled
                    ? 'text-emerald-400'
                    : 'text-amber-400'
                }`}
              >
                {sanitizerSettings.enabled ? (
                  <>
                    <span className="hidden sm:inline">
                      ON · {sanitization.totalRedacted} redacted
                    </span>
                    <span className="sm:hidden">
                      ON · {sanitization.totalRedacted}
                    </span>
                  </>
                ) : (
                  'OFF'
                )}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSanitizerPanelOpen((prev) => !prev)}
              className="px-2 py-1.5 border-l border-slate-800 text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 rounded-r-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
              aria-label="Configure Privacy Sanitizer rules"
              title="Configure Privacy Sanitizer rules"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>

          {sanitizerPanelOpen && (
            <div className="absolute right-0 mt-2 w-[min(24rem,calc(100vw-1.5rem))] rounded-lg border border-slate-700/80 bg-[#121822] shadow-2xl p-4 z-50">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Client-Side Privacy Sanitizer
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Pure client-side regex masking before any API call.
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-emerald-400">
                  {sanitization.totalRedacted} masked
                </span>
              </div>

              <div className="space-y-3 pt-3 text-xs">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-slate-200">
                    Mask IPv4, CIDR & MAC addresses
                  </span>
                  <input
                    type="checkbox"
                    checked={sanitizerSettings.maskIps}
                    onChange={(e) =>
                      onUpdateSanitizer({
                        ...sanitizerSettings,
                        maskIps: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-amber-500 rounded"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-slate-200">
                    Mask email addresses
                  </span>
                  <input
                    type="checkbox"
                    checked={sanitizerSettings.maskEmails}
                    onChange={(e) =>
                      onUpdateSanitizer({
                        ...sanitizerSettings,
                        maskEmails: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-amber-500 rounded"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-slate-200">
                    Mask plant & facility names
                  </span>
                  <input
                    type="checkbox"
                    checked={sanitizerSettings.maskPlantNames}
                    onChange={(e) =>
                      onUpdateSanitizer({
                        ...sanitizerSettings,
                        maskPlantNames: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-amber-500 rounded"
                  />
                </label>

                <div>
                  <label
                    htmlFor="custom-plants"
                    className="block text-slate-300 font-medium mb-1"
                  >
                    Custom Plant / Site Names (comma-separated)
                  </label>
                  <input
                    id="custom-plants"
                    type="text"
                    value={sanitizerSettings.customPlantNames}
                    onChange={(e) =>
                      onUpdateSanitizer({
                        ...sanitizerSettings,
                        customPlantNames: e.target.value,
                      })
                    }
                    placeholder="e.g. North Refinery, Lift Station 4"
                    className="w-full px-2.5 py-1.5 rounded-md bg-[#0B0E14] border border-slate-700 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="custom-prefixes"
                    className="block text-slate-300 font-medium mb-1"
                  >
                    User-Defined Tag Prefixes (comma-separated)
                  </label>
                  <input
                    id="custom-prefixes"
                    type="text"
                    value={sanitizerSettings.customTagPrefixes}
                    onChange={(e) =>
                      onUpdateSanitizer({
                        ...sanitizerSettings,
                        customTagPrefixes: e.target.value,
                      })
                    }
                    placeholder="e.g. RLS4_, PKG3_, CELL4_"
                    className="w-full px-2.5 py-1.5 rounded-md bg-[#0B0E14] border border-slate-700 font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                {sanitization.redactedEntries.length > 0 && (
                  <div className="pt-2 border-t border-slate-800">
                    <p className="text-slate-400 mb-1.5 tabular-nums">
                      Redactions ({sanitization.ipCount} IP ·{' '}
                      {sanitization.emailCount} Email ·{' '}
                      {sanitization.plantCount} Plant ·{' '}
                      {sanitization.prefixCount} Prefix)
                    </p>
                    <div className="max-h-32 overflow-y-auto space-y-1 font-mono text-[11px]">
                      {sanitization.redactedEntries.map((entry) => (
                        <div
                          key={`${entry.type}-${entry.original}`}
                          className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#0B0E14] border border-slate-800/90"
                        >
                          <span className="text-slate-400 truncate">
                            {entry.original}
                          </span>
                          <span className="text-emerald-400 shrink-0">
                            → {entry.placeholder} ({entry.count}x)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* About & How to Use Guide Button */}
        <button
          type="button"
          onClick={onOpenGuide}
          title="What is RungLab and how to use it"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-800 bg-[#131923] hover:bg-slate-800/70 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
        >
          <HelpCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="hidden sm:inline">Guide</span>
        </button>

        {/* Tag Watchlist & Cross-File Search Button */}
        <button
          type="button"
          onClick={onToggleWatchlist}
          aria-pressed={watchlistOpen}
          title="Open Tag Watchlist & Cross-File Search sidebar"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 ${
            watchlistOpen
              ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
              : 'border-slate-800 bg-[#131923] hover:bg-slate-800/70 text-slate-200'
          }`}
        >
          <Radar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="hidden sm:inline">Tags</span>
          {watchlistCount > 0 && (
            <span className="font-mono tabular-nums text-[11px] text-emerald-300">
              {watchlistCount}
            </span>
          )}
        </button>

        {/* Saved Review History Button */}
        <button
          type="button"
          onClick={onOpenHistory}
          title="Open Saved Review History & import decisions.log"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-800 bg-[#131923] hover:bg-slate-800/70 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
        >
          <History className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="hidden sm:inline">History</span>
          {historyCount > 0 && (
            <span className="font-mono tabular-nums text-[11px] text-amber-300">
              {historyCount}
            </span>
          )}
        </button>

        {/* Load Sample Dropdown */}
        <div className="relative" ref={sampleRef}>
          <button
            type="button"
            onClick={() => setSampleMenuOpen((prev) => !prev)}
            className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-700 bg-[#151C28] hover:bg-[#1B2433] text-xs font-medium text-slate-100 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="hidden sm:inline">Load Sample</span>
            <span className="sm:hidden">Sample</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>

          {sampleMenuOpen && (
            <div className="absolute right-0 mt-2 w-[min(21rem,calc(100vw-1.5rem))] rounded-lg border border-slate-700/80 bg-[#121822] shadow-2xl p-1.5 z-50">
              <div className="px-2.5 py-1.5 text-xs text-slate-400 border-b border-slate-800/80 mb-1">
                Load built-in dummy example into active mode
              </div>
              {SAMPLE_PROJECTS.map((project) => {
                const isSelected = activeSampleId === project.id;
                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => {
                      onLoadSample(project);
                      setSampleMenuOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2.5 rounded-md transition-colors ${
                      isSelected
                        ? 'bg-amber-500/12 text-slate-50'
                        : 'hover:bg-slate-800/70 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{project.name}</span>
                      {isSelected && (
                        <span className="text-[11px] font-medium text-amber-400">
                          Loaded
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {project.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
