export type ToolMode =
  | 'logic_review'
  | 'tag_audit'
  | 'hmi_alarm'
  | 'cross_vendor'
  | 'troubleshooter'
  | 'sop_fds';

export type VendorPlatform =
  | 'allen_bradley'
  | 'siemens_scl'
  | 'codesys'
  | 'twincat'
  | 'openplc';

export type SopFocus = 'both' | 'commissioning' | 'troubleshooting';

export type FindingSeverity = 'CRITICAL' | 'WARNING' | 'INFO';

export type EvidenceBasis =
  | 'confirmed'
  | 'comment'
  | 'io_map'
  | 'inferred'
  | 'unknown';

export type ReviewDecisionStatus = 'open' | 'approved' | 'rejected';

export interface FindingReviewState {
  status: ReviewDecisionStatus;
  note: string;
  updatedAt: string;
}

export interface Finding {
  id: string;
  severity: FindingSeverity;
  evidenceBasis: EvidenceBasis;
  category: string;
  location: string;
  title: string;
  description: string;
  recommendation: string;
  codeFix?: string;
  safetyFlag: boolean;
}

export interface ResultCounts {
  total: number;
  critical: number;
  warning: number;
  info: number;
}

export interface LockInReport {
  score: 'Low' | 'Medium' | 'High';
  estimatedEffort: string;
  dependencies: string[];
}

export interface InstructionMapping {
  sourceInstruction: string;
  targetInstruction: string;
  caveat: string;
}

export interface TroubleshooterOutput {
  probableCause: string;
  citedLocations: string[];
  whatToCheckFirst: string[];
  whatWasNotChecked: string[];
  timelineCorrelation: Array<{
    timestampOrEvent: string;
    alarmOrTag: string;
    logicCorrelation: string;
  }>;
}

export interface CommissioningStep {
  step: string;
  verificationCriteria: string;
  expectedState: string;
  safetyNote: string;
}

export interface ScenarioTestRow {
  scenarioId: string;
  scenarioName: string;
  inputsToToggle: string;
  expectedTagStates: string;
  passCriteria: string;
}

export interface TroubleshootingRow {
  symptom: string;
  probableCause: string;
  plcTagsToVerify: string;
  correctiveAction: string;
}

export interface SopFdsOutput {
  systemOverview: string;
  commissioningChecklist: CommissioningStep[];
  scenarioTestPlan: ScenarioTestRow[];
  troubleshootingGuide: TroubleshootingRow[];
}

export type AnalysisSource = 'ai_backend' | 'local_offline';

export interface AlarmMetrics {
  totalAlarms: number;
  priorityCounts: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    other: number;
  };
  zeroDelayCount: number;
  zeroDeadbandCount: number;
  autoAckCount: number;
  chatteringTags: Array<{ tag: string; count: number }>;
  floodDetected: boolean;
  maxAlarmsIn10Min: number;
}

export interface AnalysisResponse {
  mode: ToolMode;
  statusLabel: string;
  analysisSource?: AnalysisSource;
  summary: string;
  safetyExcluded: boolean;
  safetyNotice: string;
  counts: ResultCounts;
  translatedCode: string;
  lockInReport: LockInReport;
  findings: Finding[];
  analyzedInputSha256?: string;
  sourceVendor?: string;
  targetVendor?: string;
  dialectNotes?: string[];
  instructionMappings?: InstructionMapping[];
  troubleshooter?: TroubleshooterOutput;
  sopFds?: SopFdsOutput;
  alarmMetrics?: AlarmMetrics;
}

export interface SavedHistoryEntry {
  id: string;
  savedAt: string;
  mode: ToolMode;
  sourceName: string;
  inputSha256: string;
  analysisSource: AnalysisSource;
  result: AnalysisResponse;
  reviews: Record<string, FindingReviewState>;
}

export interface SanitizerSettings {
  enabled: boolean;
  maskIps: boolean;
  maskEmails: boolean;
  maskPlantNames: boolean;
  customPlantNames: string;
  customTagPrefixes: string;
}

export interface RedactedEntry {
  type: 'IP' | 'Email' | 'Plant' | 'TagPrefix';
  original: string;
  placeholder: string;
  count: number;
}

export interface SanitizationResult {
  sanitizedText: string;
  totalRedacted: number;
  ipCount: number;
  emailCount: number;
  plantCount: number;
  prefixCount: number;
  redactedEntries: RedactedEntry[];
}

export interface ArtifactFile {
  id: string;
  name: string;
  content: string;
  role?: 'logic' | 'alarm_csv' | 'tags' | 'other';
}

export interface UploadedImage {
  id: string;
  name: string;
  mimeType: string;
  base64Data: string;
  previewUrl: string;
  width?: number;
  height?: number;
}

export interface SafetyGuardFinding {
  fileName: string;
  indicator: string;
  blockName: string;
  action: 'excluded' | 'flagged_standard';
  detail: string;
}

export interface SafetyGuardResult {
  detected: boolean;
  allContentExcluded: boolean;
  detectedIndicators: string[];
  excludedBlocks: SafetyGuardFinding[];
  flaggedStandardRefs: SafetyGuardFinding[];
  processedFiles: ArtifactFile[];
}

export interface SampleProject {
  id: 'pump_station' | 'conveyor_jam' | 'safety_estop';
  name: string;
  subtitle: string;
  defaultPlantNames: string;
  defaultTagPrefixes: string;
  sourceVendor: VendorPlatform;
  targetVendor: VendorPlatform;
  files: Record<
    ToolMode,
    {
      notes: string;
      artifacts: Array<{
        fileName: string;
        content: string;
        role?: ArtifactFile['role'];
      }>;
    }
  >;
}
