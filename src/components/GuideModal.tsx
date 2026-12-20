import React from 'react';
import {
  BookOpen,
  CheckCircle2,
  Cpu,
  FileText,
  FolderOpen,
  LocateFixed,
  Shield,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';

interface GuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onShowIntroBanner?: () => void;
  introBannerHidden?: boolean;
}

const STEPS = [
  {
    num: '1',
    icon: FolderOpen,
    title: 'Choose a Mode & Load Artifacts',
    body: 'Select one of the 6 modes in the left sidebar. Drag and drop .ST, .SCL, .L5X, SimaticML .XML, PLCopen XML, .TcPOU, .CSV tag/alarm exports, or ladder/HMI screenshots — or click Load Sample in the top bar to try a built-in example immediately.',
  },
  {
    num: '2',
    icon: Shield,
    title: 'Check Safety Guard & Privacy Sanitizer',
    body: 'Before any AI call, the Safety Logic Guard automatically excludes safety-rated POUs (GuardLogix, F-blocks, TwinSAFE, SF_*). The Privacy Sanitizer masks IPs, emails, plant names, and tag prefixes locally in your browser.',
  },
  {
    num: '3',
    icon: Cpu,
    title: 'Run Offline Scan or AI Deep Review',
    body: 'Click Run Offline Scan for instant, zero-API deterministic checks (works offline and after trial expiry). Click Run Logic Review (or mode action) for deeper AI analysis through your backend.',
  },
  {
    num: '4',
    icon: LocateFixed,
    title: 'Inspect Findings, Citations & Diffs',
    body: 'Click any finding citation to jump to and highlight the exact source line. Use Compare Diff for side-by-side suggested fixes and translated code, or toggle Restore Placeholders to de-sanitize locally for viewing and exports.',
  },
  {
    num: '5',
    icon: FileText,
    title: 'Review Gate Decisions & Export',
    body: 'Approve, add an engineer note, or Reject each finding. Once all CRITICAL findings are resolved, export a formatted PDF report, Markdown report, or CSV register. Your decisions.log audit trail and Saved History stay available anytime.',
  },
];

const MODES_OVERVIEW = [
  {
    name: 'Logic Review',
    desc: 'Finds divide-by-zero traps, latches never cleared, double-coil writes, conditional timers, and scan-order flaws.',
  },
  {
    name: 'Tag & I/O Audit',
    desc: 'Flags duplicate physical addresses, orphaned tags, missing descriptions, and naming inconsistencies.',
  },
  {
    name: 'HMI & Alarm Rationalizer',
    desc: 'Checks alarm CSVs and HMI screens against ISA-101/ISA-18.2 (priority ratios, floods, chattering, zero delay/deadband).',
  },
  {
    name: 'Cross-Vendor Translator',
    desc: 'Converts between Allen-Bradley Logix, Siemens S7-1500 SCL, CODESYS, TwinCAT, and OpenPLC with lock-in scoring.',
  },
  {
    name: 'Offline Troubleshooter',
    desc: 'Correlates alarm/historian CSVs with PLC logic to trace probable line stops and first field checks.',
  },
  {
    name: 'SOP, FDS & Test Plan',
    desc: 'Generates commissioning checklists, scenario test tables, and operator troubleshooting guides.',
  },
];

export function GuideModal({
  isOpen,
  onClose,
  onShowIntroBanner,
  introBannerHidden = false,
}: GuideModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="About RungLab and How to Use"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-xl border border-slate-700/90 bg-[#0E131B] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-[#121822] flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg border border-amber-500/35 bg-amber-500/12 text-amber-400 shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-50">
                About RungLab &amp; Quick-Start Guide
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Offline-first, read-only engineering workbench for PLC, HMI/SCADA, and controls engineers.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* What is RungLab */}
          <div className="p-4 rounded-lg border border-slate-800 bg-[#111722] space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">
              What is RungLab?
            </h3>
            <p className="text-slate-300 leading-relaxed">
              RungLab helps controls engineers audit exported PLC logic, clean up tag/I&amp;O maps, rationalize ISA-18.2 alarms, draft cross-vendor code translations, diagnose line stops from alarm logs, and produce commissioning SOP/FDS documentation — all inside a single workspace with built-in review tracking and formatted PDF/Markdown/CSV exports.
            </p>
            <div className="pt-1 flex items-start gap-2 text-amber-200/95">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                <span className="font-semibold">Read-Only Safety Boundary:</span>{' '}
                RungLab never connects to, polls, or writes to live PLCs or plant hardware. All outputs are engineering drafts that must be validated and commissioned directly in your vendor IDE.
              </p>
            </div>
          </div>

          {/* How to Use */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-100">
              How to Use RungLab (5 Steps)
            </h3>
            <div className="grid grid-cols-1 gap-2.5">
              {STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.num}
                    className="p-3 rounded-lg border border-slate-800/90 bg-[#101620] flex items-start gap-3"
                  >
                    <div className="w-7 h-7 rounded-md border border-slate-700 bg-[#0B0E14] flex items-center justify-center font-mono font-bold text-amber-400 shrink-0">
                      {step.num}
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-1.5 text-slate-100 font-semibold">
                        <Icon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <span>{step.title}</span>
                      </div>
                      <p className="text-slate-300 leading-relaxed">
                        {step.body}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Local Offline vs AI Deep Review */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-lg border border-sky-500/30 bg-sky-950/20 space-y-1.5">
              <div className="flex items-center gap-1.5 text-sky-300 font-semibold">
                <Cpu className="w-4 h-4 shrink-0" />
                <span>Run Offline Scan (Zero API Calls)</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                Runs deterministically inside your browser with no internet needed. Ideal for air-gapped plant laptops, quick tag/alarm checks, and available even after the 30-day AI trial expires.
              </p>
            </div>
            <div className="p-3.5 rounded-lg border border-amber-500/30 bg-amber-950/20 space-y-1.5">
              <div className="flex items-center gap-1.5 text-amber-300 font-semibold">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>AI Deep Review (Backend API)</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                Sends safety-stripped, sanitized artifacts (or ladder/HMI screenshots) to the server for deeper reasoning, nuanced cross-vendor translations, and rich SOP/FDS drafts.
              </p>
            </div>
          </div>

          {/* 6 Engineering Modes */}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">
              Engineering Modes Overview
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {MODES_OVERVIEW.map((m) => (
                <div
                  key={m.name}
                  className="p-2.5 rounded-md border border-slate-800 bg-[#0B0E14]/80 space-y-0.5"
                >
                  <p className="font-semibold text-slate-200 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                    <span>{m.name}</span>
                  </p>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {m.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-[#121822] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div>
            {introBannerHidden && onShowIntroBanner && (
              <button
                type="button"
                onClick={() => {
                  onShowIntroBanner();
                  onClose();
                }}
                className="text-xs text-sky-400 hover:text-sky-300 underline underline-offset-2 transition-colors"
              >
                Show quick-start banner above workspace
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition-colors"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
