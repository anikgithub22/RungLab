import React from 'react';
import {
  Activity,
  ArrowLeftRight,
  Cpu,
  FileCheck2,
  Stethoscope,
  Tags,
  X,
} from 'lucide-react';
import type { ToolMode } from '../types/workbench';

export interface ModeDefinition {
  id: ToolMode;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const TOOL_MODES: ModeDefinition[] = [
  {
    id: 'logic_review',
    label: 'Logic & Fault Reviewer',
    shortDesc: 'ST, .L5X, SimaticML, PLCopen, TcPOU & ladder images',
    icon: Cpu,
  },
  {
    id: 'tag_audit',
    label: 'Tag & I/O Auditor',
    shortDesc: 'Duplicate addresses, orphaned tags & naming',
    icon: Tags,
  },
  {
    id: 'hmi_alarm',
    label: 'HMI & Alarm Rationalizer',
    shortDesc: 'ISA-101 screen & ISA-18.2 alarm-flood audit',
    icon: Activity,
  },
  {
    id: 'cross_vendor',
    label: 'Cross-Vendor Translator & Lock-In',
    shortDesc: 'AB, Siemens SCL, CODESYS, TwinCAT & OpenPLC',
    icon: ArrowLeftRight,
  },
  {
    id: 'troubleshooter',
    label: 'Offline Troubleshooter',
    shortDesc: 'Alarm/historian CSV + PLC logic line-stop diagnosis',
    icon: Stethoscope,
  },
  {
    id: 'sop_fds',
    label: 'SOP, FDS & Test Plan Generator',
    shortDesc: 'Checklists, FDS summaries & scenario test tables',
    icon: FileCheck2,
  },
];

interface SidebarProps {
  activeMode: ToolMode;
  onSelectMode: (mode: ToolMode) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeMode,
  onSelectMode,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col justify-between bg-[#0E131B] border-r border-slate-800/80 overflow-y-auto">
      <div>
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800/80 lg:hidden">
          <span className="text-sm font-semibold text-slate-100">
            Workbench Modes
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition-colors"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-3 pt-4 pb-3">
          <p className="px-2 pb-2 text-xs font-medium text-slate-400">
            Engineering Modes
          </p>
          <nav className="space-y-1" aria-label="RungLab engineering modes">
            {TOOL_MODES.map((mode) => {
              const Icon = mode.icon;
              const isActive = activeMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    onSelectMode(mode.id);
                    onCloseMobile();
                  }}
                  className={`w-full flex items-start gap-3 px-3 py-2.5 rounded-lg text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 ${
                    isActive
                      ? 'bg-amber-500/12 text-slate-50 border border-amber-500/30'
                      : 'text-slate-300 hover:bg-slate-800/50 hover:text-slate-100 border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      isActive ? 'text-amber-400' : 'text-slate-400'
                    }`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium leading-tight">
                      {mode.label}
                    </span>
                    <span className="block mt-1 text-xs text-slate-400 leading-snug">
                      {mode.shortDesc}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      <div className="p-4 border-t border-slate-800/80">
        <div className="text-xs text-slate-400 space-y-1.5">
          <p className="font-medium text-slate-300">Safety Logic Boundary</p>
          <p className="leading-relaxed">
            Safety-rated POUs (GuardLogix, TwinSAFE, F-blocks, SF_*) are stripped locally before AI calls and must be validated in your vendor safety IDE.
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-68 shrink-0 h-full">{navContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
