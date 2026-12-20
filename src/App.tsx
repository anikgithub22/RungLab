import React, { useEffect, useMemo, useState } from 'react';
import { HistoryDrawer } from './components/HistoryDrawer';
import { InputPane } from './components/InputPane';
import { LicenseModal } from './components/LicenseModal';
import { ResultsPane } from './components/ResultsPane';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { SAMPLE_PROJECTS } from './data/sampleProjects';
import {
  TRIAL_DURATION_DAYS,
  activateLicenseKey,
  clearStoredLicense,
  getApiUrl,
  initializeLicenseState,
  isSimulateExpiredEnabled,
  type LicenseStatus,
} from './lib/license';
import type {
  AnalysisResponse,
  ArtifactFile,
  FindingReviewState,
  ReviewDecisionStatus,
  SampleProject,
  SanitizationResult,
  SanitizerSettings,
  SavedHistoryEntry,
  SopFocus,
  ToolMode,
  UploadedImage,
  VendorPlatform,
} from './types/workbench';
import { parseLineCitation } from './utils/citations';
import { computeInputSha256 } from './utils/hash';
import {
  appendHistoryEntry,
  clearHistory,
  deleteHistoryEntry,
  loadHistory,
  loadPersistedSession,
  parseImportedDecisionsLog,
  savePersistedSession,
} from './utils/historyStorage';
import { runOfflineDeterministicAnalysis } from './utils/offlineAnalyzer';
import { runSafetyLogicGuard } from './utils/safetyGuard';
import { sanitizeEngineeringText } from './utils/sanitizer';

function makeArtifactsForSample(
  project: SampleProject,
  mode: ToolMode
): ArtifactFile[] {
  return project.files[mode].artifacts.map((art, idx) => ({
    id: `${project.id}_${mode}_${idx}`,
    name: art.fileName,
    content: art.content,
    role: art.role ?? 'logic',
  }));
}

export default function App() {
  const [activeMode, setActiveMode] = useState<ToolMode>('logic_review');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [activeSampleId, setActiveSampleId] = useState<string | null>(
    'pump_station'
  );
  const [files, setFiles] = useState<ArtifactFile[]>(() =>
    makeArtifactsForSample(SAMPLE_PROJECTS[0], 'logic_review')
  );
  const [activeFileId, setActiveFileId] = useState<string>(
    () => makeArtifactsForSample(SAMPLE_PROJECTS[0], 'logic_review')[0].id
  );
  const [uploadedImages, setUploadedImages] = useState<UploadedImage[]>([]);

  const [sourceVendor, setSourceVendor] =
    useState<VendorPlatform>('allen_bradley');
  const [targetVendor, setTargetVendor] =
    useState<VendorPlatform>('siemens_scl');
  const [sopFocus, setSopFocus] = useState<SopFocus>('both');

  const [sanitizerSettings, setSanitizerSettings] = useState<SanitizerSettings>({
    enabled: true,
    maskIps: true,
    maskEmails: true,
    maskPlantNames: true,
    customPlantNames: SAMPLE_PROJECTS[0].defaultPlantNames,
    customTagPrefixes: SAMPLE_PROJECTS[0].defaultTagPrefixes,
  });

  const [inputSha256, setInputSha256] = useState<string>('');
  const [resultsByMode, setResultsByMode] = useState<
    Partial<Record<ToolMode, AnalysisResponse>>
  >(() => loadPersistedSession().resultsByMode);
  const [reviewsByMode, setReviewsByMode] = useState<
    Partial<Record<ToolMode, Record<string, FindingReviewState>>>
  >(() => loadPersistedSession().reviewsByMode);
  const [history, setHistory] = useState<SavedHistoryEntry[]>(() =>
    loadHistory()
  );
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [highlightedCitation, setHighlightedCitation] = useState<{
    fileId: string;
    lineNumber: number;
    token: number;
  } | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [licenseModalOpen, setLicenseModalOpen] = useState(false);
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus>(() => ({
    loading: true,
    isLicensed: false,
    isTrialExpired: false,
    isReadOnlyGrace: false,
    simulateExpired: isSimulateExpiredEnabled(),
    daysRemaining: TRIAL_DURATION_DAYS,
    firstRunTimestamp: Date.now(),
    installId: '',
    tamperedDetected: false,
    activeLicense: null,
  }));

  useEffect(() => {
    let cancelled = false;
    void initializeLicenseState().then((status) => {
      if (cancelled) return;
      setLicenseStatus(status);
      if (status.isTrialExpired && !status.isLicensed) {
        setLicenseModalOpen(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    savePersistedSession({ resultsByMode, reviewsByMode });
  }, [resultsByMode, reviewsByMode]);

  useEffect(() => {
    let cancelled = false;
    void computeInputSha256(files, uploadedImages).then((hash) => {
      if (!cancelled) {
        setInputSha256(hash);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [files, uploadedImages]);

  // Hard client-side Safety Logic Guard runs on all loaded files
  const safetyGuard = useMemo(() => runSafetyLogicGuard(files), [files]);

  // Client-side Privacy Sanitizer runs across all files (post-guard or raw preview)
  const { sanitizationSummary, sanitizedPreviewByFile } = useMemo(() => {
    const previewMap: Record<string, string> = {};
    const combinedEntries = new Map<string, SanitizationResult['redactedEntries'][number]>();
    let totalRedacted = 0;
    let ipCount = 0;
    let emailCount = 0;
    let plantCount = 0;
    let prefixCount = 0;

    for (const file of files) {
      const res = sanitizeEngineeringText(file.content, sanitizerSettings);
      previewMap[file.id] = res.sanitizedText;
      totalRedacted += res.totalRedacted;
      ipCount += res.ipCount;
      emailCount += res.emailCount;
      plantCount += res.plantCount;
      prefixCount += res.prefixCount;
      for (const entry of res.redactedEntries) {
        const key = `${entry.type}:${entry.original}`;
        const existing = combinedEntries.get(key);
        if (existing) {
          existing.count += entry.count;
        } else {
          combinedEntries.set(key, { ...entry });
        }
      }
    }

    const activePreview = previewMap[activeFileId] ?? '';
    return {
      sanitizedPreviewByFile: previewMap,
      sanitizationSummary: {
        sanitizedText: activePreview,
        totalRedacted,
        ipCount,
        emailCount,
        plantCount,
        prefixCount,
        redactedEntries: Array.from(combinedEntries.values()),
      } satisfies SanitizationResult,
    };
  }, [files, activeFileId, sanitizerSettings]);

  const handleSelectMode = (nextMode: ToolMode) => {
    setActiveMode(nextMode);
    setError(null);

    if (activeSampleId) {
      const sample = SAMPLE_PROJECTS.find((p) => p.id === activeSampleId);
      if (sample) {
        const nextFiles = makeArtifactsForSample(sample, nextMode);
        setFiles(nextFiles);
        setActiveFileId(nextFiles[0]?.id ?? '');
        setUploadedImages([]);
      }
    }
  };

  const handleLoadSample = (project: SampleProject) => {
    setActiveSampleId(project.id);
    const nextFiles = makeArtifactsForSample(project, activeMode);
    setFiles(nextFiles);
    setActiveFileId(nextFiles[0]?.id ?? '');
    setUploadedImages([]);
    setSourceVendor(project.sourceVendor);
    setTargetVendor(project.targetVendor);
    setSanitizerSettings((prev) => ({
      ...prev,
      customPlantNames: project.defaultPlantNames,
      customTagPrefixes: project.defaultTagPrefixes,
    }));
    setError(null);
  };

  const handleUpdateFileContent = (id: string, content: string) => {
    setFiles((prev) =>
      prev.map((f) => (f.id === id ? { ...f, content } : f))
    );
    if (activeSampleId) setActiveSampleId(null);
  };

  const handleAddFiles = (newFiles: ArtifactFile[]) => {
    setFiles((prev) => {
      const isSingleEmpty =
        prev.length === 1 && prev[0].content.trim().length === 0;
      return isSingleEmpty ? newFiles : [...prev, ...newFiles];
    });
    if (newFiles[0]) {
      setActiveFileId(newFiles[0].id);
    }
    if (activeSampleId) setActiveSampleId(null);
  };

  const handleRemoveFile = (id: string) => {
    setFiles((prev) => {
      const remaining = prev.filter((f) => f.id !== id);
      if (remaining.length === 0) {
        const blank: ArtifactFile = {
          id: `file_${Date.now()}`,
          name: 'untitled.st',
          content: '',
          role: 'logic',
        };
        setActiveFileId(blank.id);
        return [blank];
      }
      if (activeFileId === id) {
        setActiveFileId(remaining[0].id);
      }
      return remaining;
    });
    if (activeSampleId) setActiveSampleId(null);
  };

  const handleClearAll = () => {
    const blank: ArtifactFile = {
      id: `file_${Date.now()}`,
      name: 'untitled.st',
      content: '',
      role: 'logic',
    };
    setFiles([blank]);
    setActiveFileId(blank.id);
    setUploadedImages([]);
    if (activeSampleId) setActiveSampleId(null);
  };

  const handleUpdateReview = (
    findingId: string,
    status: ReviewDecisionStatus,
    note?: string
  ) => {
    setReviewsByMode((prev) => {
      const modeMap = prev[activeMode] ?? {};
      const existing = modeMap[findingId];
      return {
        ...prev,
        [activeMode]: {
          ...modeMap,
          [findingId]: {
            status,
            note: note !== undefined ? note : existing?.note ?? '',
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });
  };

  const handleResetReviews = () => {
    const activeResult = resultsByMode[activeMode];
    if (!activeResult) return;
    const resetMap: Record<string, FindingReviewState> = {};
    for (const finding of activeResult.findings) {
      resetMap[finding.id] = {
        status: 'open',
        note: '',
        updatedAt: '',
      };
    }
    setReviewsByMode((prev) => ({
      ...prev,
      [activeMode]: resetMap,
    }));
  };

  const handleActivateLicense = async (licenseKey: string) => {
    const res = await activateLicenseKey(licenseKey, licenseStatus.installId);
    if (res.valid && res.license) {
      const refreshed = await initializeLicenseState();
      setLicenseStatus(refreshed);
    }
    return res;
  };

  const handleClearLicense = async () => {
    clearStoredLicense();
    try {
      await fetch(getApiUrl('/api/license/active'), { method: 'DELETE' });
    } catch {
      // ignore offline
    }
    const refreshed = await initializeLicenseState();
    setLicenseStatus(refreshed);
  };

  const handleJumpToCitation = (location: string) => {
    const parsed = parseLineCitation(location, files);
    if (!parsed.fileId || !parsed.lineNumber) return;
    setActiveFileId(parsed.fileId);
    setHighlightedCitation({
      fileId: parsed.fileId,
      lineNumber: parsed.lineNumber,
      token: Date.now(),
    });
  };

  const handleLoadHistoryEntry = (entry: SavedHistoryEntry) => {
    setActiveMode(entry.mode);
    setError(null);
    setResultsByMode((prev) => ({
      ...prev,
      [entry.mode]: entry.result,
    }));
    setReviewsByMode((prev) => ({
      ...prev,
      [entry.mode]: entry.reviews,
    }));
  };

  const handleImportDecisionsLog = (
    rawJson: string
  ): { ok: boolean; error?: string } => {
    const parsed = parseImportedDecisionsLog(rawJson);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }
    const { mode, sourceName: importedSource, inputSha256: sha, result, reviews } =
      parsed.data;
    setActiveMode(mode);
    setError(null);
    setResultsByMode((prev) => ({
      ...prev,
      [mode]: result,
    }));
    setReviewsByMode((prev) => ({
      ...prev,
      [mode]: reviews,
    }));
    setHistory((prev) =>
      appendHistoryEntry(prev, {
        mode,
        sourceName: importedSource,
        inputSha256: sha,
        analysisSource: result.analysisSource ?? 'ai_backend',
        result,
        reviews,
      })
    );
    return { ok: true };
  };

  const handleRunOfflineScan = async () => {
    setError(null);
    try {
      const originalSha256 = await computeInputSha256(files, uploadedImages);
      const guardResult = runSafetyLogicGuard(files);
      const scanFiles = guardResult.processedFiles.filter(
        (f) => f.content.trim().length > 0
      );

      if (scanFiles.length === 0) {
        throw new Error(
          'No non-safety text artifacts remain to scan locally. Add standard ST/XML/CSV content.'
        );
      }

      const offlineResult: AnalysisResponse = {
        ...runOfflineDeterministicAnalysis({
          mode: activeMode,
          files,
          safetyGuard: guardResult,
          sourceVendor,
          targetVendor,
          sopFocus,
        }),
        analyzedInputSha256: originalSha256,
      };

      const initialReviews: Record<string, FindingReviewState> = {};
      for (const finding of offlineResult.findings) {
        initialReviews[finding.id] = {
          status: 'open',
          note: '',
          updatedAt: '',
        };
      }

      setResultsByMode((prev) => ({
        ...prev,
        [activeMode]: offlineResult,
      }));
      setReviewsByMode((prev) => ({
        ...prev,
        [activeMode]: initialReviews,
      }));
      const sourceLabel =
        files.map((f) => f.name).filter(Boolean).join(' + ') || 'input';
      setHistory((prev) =>
        appendHistoryEntry(prev, {
          mode: activeMode,
          sourceName: sourceLabel,
          inputSha256: originalSha256,
          analysisSource: 'local_offline',
          result: offlineResult,
          reviews: initialReviews,
        })
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to complete offline scan.'
      );
    }
  };

  const handleRunAnalysis = async () => {
    if (licenseStatus.isReadOnlyGrace) {
      setLicenseModalOpen(true);
      return;
    }

    setIsAnalyzing(true);
    setError(null);

    try {
      const originalSha256 = await computeInputSha256(files, uploadedImages);

      // Step 1: Hard Client-Side Safety Logic Guard strips safety POUs
      const guardResult = runSafetyLogicGuard(files);

      // Step 2: Client-side Privacy Sanitizer masks sensitive items before sending
      const payloadArtifacts = guardResult.processedFiles
        .map((f) => ({
          fileName: f.name,
          role: f.role || 'logic',
          content: sanitizerSettings.enabled
            ? sanitizeEngineeringText(f.content, sanitizerSettings).sanitizedText
            : f.content,
        }))
        .filter((a) => a.content.trim().length > 0);

      if (
        payloadArtifacts.length === 0 &&
        uploadedImages.length === 0
      ) {
        throw new Error(
          'All provided text was safety-rated and excluded by the Safety Logic Guard. Add standard logic or an image to analyze.'
        );
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (licenseStatus.simulateExpired && !licenseStatus.isLicensed) {
        headers['x-simulate-expired'] = 'true';
      }

      const response = await fetch(getApiUrl('/api/analyze'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mode: activeMode,
          artifacts: payloadArtifacts,
          images: uploadedImages.map((img) => ({
            name: img.name,
            mimeType: img.mimeType,
            base64Data: img.base64Data,
          })),
          sourceVendor,
          targetVendor,
          sopFocus,
        }),
      });

      let data: Record<string, unknown> | null = null;
      try {
        data = (await response.json()) as Record<string, unknown>;
      } catch {
        data = null;
      }
      if (response.status === 402 || data?.code === 'TRIAL_EXPIRED') {
        const refreshed = await initializeLicenseState();
        setLicenseStatus(refreshed);
        setLicenseModalOpen(true);
        throw new Error(
          typeof data?.error === 'string'
            ? data.error
            : '30-day local trial has expired. Activate RungLab Premium to continue.'
        );
      }
      if (!response.ok || !data) {
        throw new Error(
          typeof data?.error === 'string'
            ? data.error
            : `Upstream service temporarily unavailable (${response.status}). Please click Retry Analysis.`
        );
      }

      const parsed: AnalysisResponse = {
        ...(data as unknown as AnalysisResponse),
        analysisSource: 'ai_backend',
        analyzedInputSha256: originalSha256,
      };
      setResultsByMode((prev) => ({
        ...prev,
        [activeMode]: parsed,
      }));
      // Initialize all findings to 'open' in the Review Gate
      const initialReviews: Record<string, FindingReviewState> = {};
      for (const finding of parsed.findings) {
        initialReviews[finding.id] = {
          status: 'open',
          note: '',
          updatedAt: '',
        };
      }
      setReviewsByMode((prev) => ({
        ...prev,
        [activeMode]: initialReviews,
      }));
      const sourceLabel =
        files.map((f) => f.name).filter(Boolean).join(' + ') ||
        uploadedImages[0]?.name ||
        'input';
      setHistory((prev) =>
        appendHistoryEntry(prev, {
          mode: activeMode,
          sourceName: sourceLabel,
          inputSha256: originalSha256,
          analysisSource: 'ai_backend',
          result: parsed,
          reviews: initialReviews,
        })
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to complete analysis.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const sourceSummaryName =
    files.map((f) => f.name).filter(Boolean).join(' + ') ||
    uploadedImages[0]?.name ||
    'input';

  return (
    <div className="min-h-screen lg:h-screen w-full overflow-x-hidden lg:overflow-hidden flex flex-col bg-[#0B0E14] text-slate-100">
      <TopBar
        onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
        sanitizerSettings={sanitizerSettings}
        onUpdateSanitizer={setSanitizerSettings}
        sanitization={sanitizationSummary}
        onLoadSample={handleLoadSample}
        activeSampleId={activeSampleId}
        inputSha256={inputSha256}
        licenseStatus={licenseStatus}
        onOpenLicenseModal={() => setLicenseModalOpen(true)}
        historyCount={history.length}
        onOpenHistory={() => setHistoryDrawerOpen(true)}
      />

      <div className="flex-1 flex min-h-0 lg:overflow-hidden">
        <Sidebar
          activeMode={activeMode}
          onSelectMode={handleSelectMode}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />

        <main className="flex-1 grid grid-cols-1 lg:grid-cols-2 min-h-0 lg:overflow-hidden">
          <InputPane
            activeMode={activeMode}
            files={files}
            activeFileId={activeFileId}
            onSelectFile={setActiveFileId}
            onUpdateFileContent={handleUpdateFileContent}
            onAddFiles={handleAddFiles}
            onRemoveFile={handleRemoveFile}
            onClearAll={handleClearAll}
            sanitizedPreviewByFile={sanitizedPreviewByFile}
            safetyGuard={safetyGuard}
            sanitizerEnabled={sanitizerSettings.enabled}
            redactedCount={sanitizationSummary.totalRedacted}
            uploadedImages={uploadedImages}
            onAddImages={(imgs) =>
              setUploadedImages((prev) => [...prev, ...imgs])
            }
            onRemoveImage={(id) =>
              setUploadedImages((prev) => prev.filter((img) => img.id !== id))
            }
            sourceVendor={sourceVendor}
            targetVendor={targetVendor}
            onChangeSourceVendor={setSourceVendor}
            onChangeTargetVendor={setTargetVendor}
            sopFocus={sopFocus}
            onChangeSopFocus={setSopFocus}
            isAnalyzing={isAnalyzing}
            onRunAnalysis={handleRunAnalysis}
            onRunOfflineScan={handleRunOfflineScan}
            highlightedCitation={highlightedCitation}
            isReadOnlyGrace={licenseStatus.isReadOnlyGrace}
            onOpenLicenseModal={() => setLicenseModalOpen(true)}
          />

          <ResultsPane
            activeMode={activeMode}
            result={resultsByMode[activeMode] ?? null}
            isAnalyzing={isAnalyzing}
            error={error}
            sourceName={sourceSummaryName}
            inputSha256={inputSha256}
            reviews={reviewsByMode[activeMode] ?? {}}
            onUpdateReview={handleUpdateReview}
            onResetReviews={handleResetReviews}
            safetyGuard={safetyGuard}
            files={files}
            redactedEntries={sanitizationSummary.redactedEntries}
            onJumpToCitation={handleJumpToCitation}
            isReadOnlyGrace={licenseStatus.isReadOnlyGrace}
            onOpenLicenseModal={() => setLicenseModalOpen(true)}
            onRetryAnalysis={handleRunAnalysis}
          />
        </main>
      </div>

      <footer className="shrink-0 px-4 lg:px-5 py-2 border-t border-slate-800/80 bg-[#0D1118] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span>
          Read-only engineering aid. Never connects to live PLCs or devices. Source-Available Commercial Evaluation License (LICENSE-COMMERCIAL.md) · Attributions in NOTICE.md.
        </span>
      </footer>

      <HistoryDrawer
        isOpen={historyDrawerOpen}
        onClose={() => setHistoryDrawerOpen(false)}
        entries={history}
        onLoadEntry={handleLoadHistoryEntry}
        onDeleteEntry={(id) => setHistory((prev) => deleteHistoryEntry(prev, id))}
        onClearAll={() => setHistory(clearHistory())}
        onImportDecisionsLog={handleImportDecisionsLog}
      />

      <LicenseModal
        isOpen={licenseModalOpen}
        onClose={() => setLicenseModalOpen(false)}
        licenseStatus={licenseStatus}
        onActivateKey={handleActivateLicense}
        onClearLicense={handleClearLicense}
      />
    </div>
  );
}
