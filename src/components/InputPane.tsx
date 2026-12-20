import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Cpu,
  Eye,
  FileCode2,
  FilePlus2,
  Image as ImageIcon,
  Lock,
  Play,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { createSampleScreenImage } from '../data/sampleProjects';
import type {
  ArtifactFile,
  SafetyGuardResult,
  SopFocus,
  ToolMode,
  UploadedImage,
  VendorPlatform,
} from '../types/workbench';

interface InputPaneProps {
  activeMode: ToolMode;
  files: ArtifactFile[];
  activeFileId: string;
  onSelectFile: (id: string) => void;
  onUpdateFileContent: (id: string, content: string) => void;
  onAddFiles: (newFiles: ArtifactFile[]) => void;
  onRemoveFile: (id: string) => void;
  onClearAll: () => void;
  sanitizedPreviewByFile: Record<string, string>;
  safetyGuard: SafetyGuardResult;
  sanitizerEnabled: boolean;
  redactedCount: number;
  uploadedImages: UploadedImage[];
  onAddImages: (imgs: UploadedImage[]) => void;
  onRemoveImage: (id: string) => void;
  sourceVendor: VendorPlatform;
  targetVendor: VendorPlatform;
  onChangeSourceVendor: (v: VendorPlatform) => void;
  onChangeTargetVendor: (v: VendorPlatform) => void;
  sopFocus: SopFocus;
  onChangeSopFocus: (focus: SopFocus) => void;
  isAnalyzing: boolean;
  onRunAnalysis: () => void;
  onRunOfflineScan: () => void;
  highlightedCitation?: {
    fileId: string;
    lineNumber: number;
    token: number;
  } | null;
  isReadOnlyGrace?: boolean;
  onOpenLicenseModal?: () => void;
}

const MODE_DESCRIPTIONS: Record<ToolMode, string> = {
  logic_review:
    'Drop or paste ST, .L5X, SimaticML .xml, PLCopen XML, TwinCAT .TcPOU, or ladder logic screenshots.',
  tag_audit:
    'Upload CSV/XML tag lists to detect duplicate addresses, orphaned tags, missing descriptions, and naming issues.',
  hmi_alarm:
    'Upload HMI screen images or alarm history CSVs for ISA-101 & ISA-18.2 flood / chattering review.',
  cross_vendor:
    'Convert between Allen-Bradley Logix, Siemens S7-1500 SCL, CODESYS, TwinCAT, and OpenPLC with lock-in scoring.',
  troubleshooter:
    'Upload alarm/historian CSV + PLC logic together to trace probable line-stop causes and field checks.',
  sop_fds:
    'Generate commissioning checklists, FDS summaries, and step-by-step scenario test tables.',
};

const ACTION_LABELS: Record<ToolMode, string> = {
  logic_review: 'Run Logic Review',
  tag_audit: 'Run Tag & I/O Audit',
  hmi_alarm: 'Rationalize HMI & Alarms',
  cross_vendor: 'Translate & Analyze Lock-In',
  troubleshooter: 'Diagnose Line Stop',
  sop_fds: 'Generate SOP, FDS & Tests',
};

const VENDOR_OPTIONS: Array<{ value: VendorPlatform; label: string }> = [
  { value: 'allen_bradley', label: 'Allen-Bradley (Logix ST)' },
  { value: 'siemens_scl', label: 'Siemens (S7-1500 SCL)' },
  { value: 'codesys', label: 'CODESYS (IEC 61131-3 ST)' },
  { value: 'twincat', label: 'Beckhoff TwinCAT 3 (ST)' },
  { value: 'openplc', label: 'OpenPLC (IEC 61131-3 ST)' },
];

type PreviewMode = 'raw' | 'sanitized' | 'safety_stripped';

export function InputPane({
  activeMode,
  files,
  activeFileId,
  onSelectFile,
  onUpdateFileContent,
  onAddFiles,
  onRemoveFile,
  onClearAll,
  sanitizedPreviewByFile,
  safetyGuard,
  sanitizerEnabled,
  redactedCount,
  uploadedImages,
  onAddImages,
  onRemoveImage,
  sourceVendor,
  targetVendor,
  onChangeSourceVendor,
  onChangeTargetVendor,
  sopFocus,
  onChangeSopFocus,
  isAnalyzing,
  onRunAnalysis,
  onRunOfflineScan,
  highlightedCitation = null,
  isReadOnlyGrace = false,
  onOpenLicenseModal,
}: InputPaneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [previewMode, setPreviewMode] = useState<PreviewMode>('raw');
  const [fileError, setFileError] = useState<string | null>(null);
  const [editorScrollTop, setEditorScrollTop] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const activeFile =
    files.find((f) => f.id === activeFileId) ?? files[0] ?? null;

  const activeHighlightedLine =
    previewMode === 'raw' &&
    highlightedCitation &&
    activeFile &&
    highlightedCitation.fileId === activeFile.id
      ? highlightedCitation.lineNumber
      : null;

  useEffect(() => {
    if (!highlightedCitation || !activeFile) return;
    if (highlightedCitation.fileId !== activeFile.id) return;

    setPreviewMode('raw');

    const rafId = requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      const lineHeight = 24;
      const paddingTop = 12;
      const targetTop =
        paddingTop +
        Math.max(0, highlightedCitation.lineNumber - 1) * lineHeight -
        ta.clientHeight / 2 +
        lineHeight / 2;
      const nextScroll = Math.max(0, targetTop);
      ta.scrollTop = nextScroll;
      if (gutterRef.current) {
        gutterRef.current.scrollTop = nextScroll;
      }
      setEditorScrollTop(nextScroll);
    });

    return () => cancelAnimationFrame(rafId);
  }, [highlightedCitation, activeFile]);

  const getDisplayedText = (): string => {
    if (!activeFile) return '';
    if (previewMode === 'safety_stripped') {
      const strippedFile = safetyGuard.processedFiles.find(
        (f) => f.id === activeFile.id
      );
      return strippedFile ? strippedFile.content : activeFile.content;
    }
    if (previewMode === 'sanitized' && sanitizerEnabled) {
      return sanitizedPreviewByFile[activeFile.id] ?? activeFile.content;
    }
    return activeFile.content;
  };

  const displayedText = getDisplayedText();
  const lineCount = Math.max(1, displayedText.split('\n').length);

  const inferRole = (name: string): ArtifactFile['role'] => {
    const lower = name.toLowerCase();
    if (lower.includes('alarm') || lower.includes('historian') || lower.includes('stop_log')) {
      return 'alarm_csv';
    }
    if (lower.includes('tag') || lower.includes('io_map')) {
      return 'tags';
    }
    if (lower.endsWith('.csv')) {
      return activeMode === 'tag_audit' ? 'tags' : 'alarm_csv';
    }
    return 'logic';
  };

  const handleFilesList = async (fileList: FileList | File[]) => {
    setFileError(null);
    const incomingTextFiles: ArtifactFile[] = [];
    const incomingImages: UploadedImage[] = [];

    for (const file of Array.from(fileList)) {
      const lower = file.name.toLowerCase();
      const isImage =
        file.type.startsWith('image/') ||
        /\.(png|jpg|jpeg|webp)$/i.test(lower);

      if (isImage) {
        if (file.size > 10 * 1024 * 1024) {
          setFileError(`"${file.name}" exceeds 10 MB image limit.`);
          continue;
        }
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(file);
        });
        const base64Data = dataUrl.split(',')[1] || '';
        incomingImages.push({
          id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          mimeType: file.type || 'image/png',
          base64Data,
          previewUrl: dataUrl,
        });
        continue;
      }

      const isText =
        file.type.startsWith('text/') ||
        /\.(st|scl|l5x|xml|tcpou|csv|txt|awl|exp|iec)$/i.test(lower);

      if (!isText) {
        setFileError(
          `Unsupported file "${file.name}". Drop .L5X, .xml, .TcPOU, .st, .scl, .csv, .txt, or PNG/JPG images.`
        );
        continue;
      }

      if (file.size > 2 * 1024 * 1024) {
        setFileError(`"${file.name}" exceeds 2 MB text limit.`);
        continue;
      }

      const content = await file.text();
      incomingTextFiles.push({
        id: `file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        content,
        role: inferRole(file.name),
      });
    }

    if (incomingTextFiles.length > 0) {
      onAddFiles(incomingTextFiles);
      setPreviewMode('raw');
    }
    if (incomingImages.length > 0) {
      onAddImages(incomingImages);
    }
  };

  const hasTextContent = files.some((f) => f.content.trim().length > 0);
  const canRun =
    !isAnalyzing &&
    ((hasTextContent && !safetyGuard.allContentExcluded) ||
      uploadedImages.length > 0);

  return (
    <section
      aria-label="Engineering Input Pane"
      className="flex flex-col min-h-[480px] lg:h-full bg-[#0F141D] border-b lg:border-b-0 lg:border-r border-slate-800/80 lg:min-h-0"
    >
      {/* Safety Logic Guard Banner (Hard Client-Side Check) */}
      {safetyGuard.detected && (
        <div
          role="alert"
          className="px-4 py-3 bg-red-950/75 border-b border-red-500/50 text-red-100 shrink-0 space-y-2"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1 min-w-0">
              <p className="font-semibold text-red-200 leading-snug">
                Safety-rated logic detected and excluded from AI analysis/translation. Review and validate safety functions directly in your vendor IDE (IEC 61508 / IEC 62061 / ISO 13849).
              </p>
              <div className="text-[11px] text-red-200/90 space-y-0.5">
                {safetyGuard.excludedBlocks.map((b, i) => (
                  <p key={i} className="font-mono truncate">
                    Excluded: {b.fileName} · {b.blockName} ({b.indicator})
                  </p>
                ))}
                {safetyGuard.flaggedStandardRefs.map((s, i) => (
                  <p key={i} className="text-amber-200">
                    Manual Review Flag: {s.detail}
                  </p>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mode Header + Multi-File Dropzone */}
      <div className="p-4 border-b border-slate-800/80 space-y-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Source Artifacts
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {MODE_DESCRIPTIONS[activeMode]}
            </p>
          </div>
        </div>

        {/* Cross-Vendor Dialect Selectors */}
        {activeMode === 'cross_vendor' && (
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2 pt-1">
            <div>
              <label
                htmlFor="source-vendor"
                className="block text-[11px] font-medium text-slate-400 mb-1"
              >
                Source Dialect
              </label>
              <select
                id="source-vendor"
                value={sourceVendor}
                onChange={(e) =>
                  onChangeSourceVendor(e.target.value as VendorPlatform)
                }
                className="w-full px-2.5 py-1.5 rounded-md bg-[#0B0E14] border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
              >
                {VENDOR_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                const prevSource = sourceVendor;
                onChangeSourceVendor(targetVendor);
                onChangeTargetVendor(prevSource);
              }}
              className="mt-4 p-1.5 rounded-md border border-slate-700 bg-[#141A24] hover:bg-slate-800 text-slate-300 transition-colors self-center justify-self-center"
              aria-label="Swap source and target vendors"
              title="Swap source and target vendors"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
            </button>

            <div>
              <label
                htmlFor="target-vendor"
                className="block text-[11px] font-medium text-slate-400 mb-1"
              >
                Target Dialect
              </label>
              <select
                id="target-vendor"
                value={targetVendor}
                onChange={(e) =>
                  onChangeTargetVendor(e.target.value as VendorPlatform)
                }
                className="w-full px-2.5 py-1.5 rounded-md bg-[#0B0E14] border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
              >
                {VENDOR_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* SOP/FDS Focus Selector */}
        {activeMode === 'sop_fds' && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs text-slate-400 mr-1">Document Focus:</span>
            <div className="inline-flex rounded-lg bg-[#0B0E14] p-1 border border-slate-800">
              {(
                [
                  { id: 'both', label: 'Full Package' },
                  { id: 'commissioning', label: 'Commissioning' },
                  { id: 'troubleshooting', label: 'Troubleshooting' },
                ] as Array<{ id: SopFocus; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeSopFocus(opt.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    sopFocus === opt.id
                      ? 'bg-slate-800 text-slate-50'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Multi-file Drag and Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files?.length) {
              void handleFilesList(e.dataTransfer.files);
            }
          }}
          className={`flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-dashed transition-colors ${
            isDragging
              ? 'border-amber-400 bg-amber-500/10'
              : 'border-slate-700/90 bg-[#0B0E14]/70 hover:border-slate-600'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Upload className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="text-xs text-slate-300 truncate">
              Drop multi-file <span className="font-mono text-slate-200">.L5X, .xml, .TcPOU, .st, .scl, .csv</span> or screenshots
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(activeMode === 'logic_review' || activeMode === 'hmi_alarm') && (
              <button
                type="button"
                onClick={() =>
                  onAddImages([
                    createSampleScreenImage(
                      activeMode === 'hmi_alarm' ? 'hmi' : 'ladder'
                    ),
                  ])
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-700 bg-[#141A24] hover:bg-slate-800 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 transition-colors"
              >
                <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  {activeMode === 'hmi_alarm'
                    ? 'Sample HMI'
                    : 'Sample Ladder'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 whitespace-nowrap shrink-0 transition-colors"
            >
              Add Files
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".st,.scl,.l5x,.xml,.tcpou,.csv,.txt,.png,.jpg,.jpeg,.webp,image/*,text/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleFilesList(e.target.files);
                }
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {fileError && (
          <p className="text-xs text-red-400" role="alert">
            {fileError}
          </p>
        )}
      </div>

      {/* Attached Images Preview */}
      {uploadedImages.length > 0 && (
        <div className="px-4 py-3 border-b border-slate-800/80 bg-[#0C1018] shrink-0 space-y-2.5">
          <div className="grid grid-cols-1 gap-2.5">
            {uploadedImages.map((img) => (
              <div
                key={img.id}
                className="rounded-md border border-slate-800 bg-[#080B10] overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-800/80 bg-[#10151F]">
                  <div className="flex items-center gap-2 text-xs text-slate-300 min-w-0">
                    <ImageIcon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="font-mono truncate">{img.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveImage(img.id)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs text-slate-400 hover:text-red-400 hover:bg-slate-800/60 transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remove</span>
                  </button>
                </div>
                <div className="max-h-48 flex items-center justify-center p-2">
                  <img
                    src={img.previewUrl}
                    alt={`Uploaded PLC or HMI artifact: ${img.name}`}
                    referrerPolicy="no-referrer"
                    className="max-h-44 w-auto object-contain"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Multi-file Tabs Bar */}
      <div className="px-3 py-1.5 border-b border-slate-800/80 bg-[#0D121A] flex items-center gap-1.5 overflow-x-auto shrink-0">
        {files.map((f) => {
          const isActive = activeFile?.id === f.id;
          return (
            <div
              key={f.id}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono shrink-0 border transition-colors ${
                isActive
                  ? 'bg-[#171F2C] border-amber-500/40 text-slate-100'
                  : 'bg-[#0B0E14] border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectFile(f.id)}
                className="truncate max-w-[180px] text-left"
              >
                {f.name}
              </button>
              {files.length > 1 && (
                <button
                  type="button"
                  onClick={() => onRemoveFile(f.id)}
                  aria-label={`Remove ${f.name}`}
                  className="text-slate-500 hover:text-red-400 transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={() =>
            onAddFiles([
              {
                id: `file_${Date.now()}`,
                name:
                  activeMode === 'troubleshooter' && files.length === 1
                    ? 'alarm_historian.csv'
                    : `untitled_${files.length + 1}.st`,
                content: '',
                role:
                  activeMode === 'troubleshooter' && files.length === 1
                    ? 'alarm_csv'
                    : 'logic',
              },
            ])
          }
          className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 shrink-0 transition-colors"
          title="Add blank file tab"
        >
          <FilePlus2 className="w-3.5 h-3.5" />
          <span>New Tab</span>
        </button>
      </div>

      {/* Editor Toolbar */}
      <div className="px-4 py-2 border-b border-slate-800/80 bg-[#121822] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 text-xs min-w-0">
          <FileCode2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="font-mono text-slate-200 truncate">
            {activeFile?.name || 'untitled.st'}
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums text-slate-400 whitespace-nowrap">
            {lineCount} lines
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {sanitizerEnabled && (
            <button
              type="button"
              onClick={() =>
                setPreviewMode((prev) =>
                  prev === 'sanitized' ? 'raw' : 'sanitized'
                )
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                previewMode === 'sanitized'
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'text-slate-300 hover:text-slate-100 hover:bg-slate-800/70 border border-transparent'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>
                {previewMode === 'sanitized'
                  ? `Sanitized (${redactedCount})`
                  : 'Preview Sanitized'}
              </span>
            </button>
          )}

          {safetyGuard.detected && (
            <button
              type="button"
              onClick={() =>
                setPreviewMode((prev) =>
                  prev === 'safety_stripped' ? 'raw' : 'safety_stripped'
                )
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                previewMode === 'safety_stripped'
                  ? 'bg-red-500/15 text-red-300 border border-red-500/30'
                  : 'text-red-300/90 hover:text-red-200 hover:bg-red-950/50 border border-transparent'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>
                {previewMode === 'safety_stripped'
                  ? 'Safety-Stripped View'
                  : 'Preview Safety Guard'}
              </span>
            </button>
          )}

          {(hasTextContent || uploadedImages.length > 0) && (
            <button
              type="button"
              onClick={() => {
                onClearAll();
                setPreviewMode('raw');
              }}
              className="px-2 py-1 rounded text-xs text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition-colors"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Line-Numbered Code / CSV Editor */}
      <div className="flex-1 min-h-[220px] flex overflow-hidden bg-[#0A0D12] relative">
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="py-3 px-2.5 select-none text-right font-mono text-xs leading-6 text-slate-600 bg-[#0D1118] border-r border-slate-800/80 overflow-hidden shrink-0 tabular-nums relative z-10"
        >
          {Array.from({ length: lineCount }, (_, i) => {
            const lineNum = i + 1;
            const isHighlighted = activeHighlightedLine === lineNum;
            return (
              <div
                key={lineNum}
                className={
                  isHighlighted
                    ? 'bg-amber-500/25 text-amber-200 font-semibold -mx-2.5 px-2.5 border-r-2 border-amber-400'
                    : ''
                }
              >
                {lineNum}
              </div>
            );
          })}
        </div>

        <div className="flex-1 relative overflow-hidden">
          {activeHighlightedLine !== null && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 right-0 h-6 bg-amber-500/12 border-y border-amber-400/35 z-0"
              style={{
                top: `${12 + (activeHighlightedLine - 1) * 24 - editorScrollTop}px`,
              }}
            />
          )}
          <textarea
            ref={textareaRef}
            onScroll={(e) => {
              const top = e.currentTarget.scrollTop;
              setEditorScrollTop(top);
              if (gutterRef.current) {
                gutterRef.current.scrollTop = top;
              }
            }}
            value={displayedText}
            onChange={(e) => {
              if (previewMode === 'raw' && activeFile) {
                onUpdateFileContent(activeFile.id, e.target.value);
              }
            }}
            readOnly={previewMode !== 'raw'}
            spellCheck={false}
            placeholder="Paste Structured Text, Ladder .L5X/.xml/.TcPOU, Tag/Alarm CSV, or drop multiple files above..."
            aria-label="PLC code or CSV editor"
            className={`relative z-10 w-full h-full p-3 bg-transparent font-mono text-xs leading-6 resize-none focus:outline-none overflow-auto ${
              previewMode === 'sanitized'
                ? 'text-emerald-200/90 cursor-default'
                : previewMode === 'safety_stripped'
                  ? 'text-red-200/90 cursor-default'
                  : 'text-slate-100 placeholder:text-slate-600'
            }`}
          />
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="p-3.5 border-t border-slate-800/80 bg-[#0E131B] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="text-xs text-slate-400 truncate tabular-nums min-w-0 flex-1">
          {isReadOnlyGrace
            ? 'Read-only grace mode — Local Offline Scan still works free; upgrade for AI deep reviews'
            : safetyGuard.allContentExcluded && uploadedImages.length === 0
              ? 'All pasted text is safety-rated and excluded — add standard logic or an image to run AI review'
              : sanitizerEnabled
                ? `${redactedCount} sensitive item${redactedCount === 1 ? '' : 's'} masked locally before AI send`
                : 'Privacy Sanitizer is OFF — raw text will be sent to AI'}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isAnalyzing || !hasTextContent}
            onClick={onRunOfflineScan}
            title="Run deterministic local analyzer in your browser (zero API calls, works offline)"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-sky-500/40 bg-sky-500/12 hover:bg-sky-500/20 disabled:opacity-40 disabled:pointer-events-none text-sky-200 font-semibold text-xs whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Run Offline Scan</span>
          </button>

          {isReadOnlyGrace ? (
            <button
              type="button"
              onClick={() => onOpenLicenseModal?.()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-amber-500/50 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-semibold text-xs whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Upgrade for AI</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!canRun}
              onClick={onRunAnalysis}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{isAnalyzing ? 'Analyzing...' : ACTION_LABELS[activeMode]}</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
