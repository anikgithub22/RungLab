import type {
  AnalysisResponse,
  Finding,
  FindingReviewState,
  SafetyGuardResult,
} from '../types/workbench';

const MODE_LABELS: Record<AnalysisResponse['mode'], string> = {
  logic_review: 'Logic & Fault Reviewer',
  tag_audit: 'Tag & I/O Auditor',
  hmi_alarm: 'HMI & Alarm Rationalizer',
  cross_vendor: 'Cross-Vendor Translator & Lock-In Analyzer',
  troubleshooter: 'Offline Troubleshooter',
  sop_fds: 'SOP, FDS & Test Plan Generator',
};

const SEVERITY_RANK: Record<Finding['severity'], number> = {
  CRITICAL: 0,
  WARNING: 1,
  INFO: 2,
};

export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort(
    (a, b) => (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9)
  );
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportReportMarkdown(
  result: AnalysisResponse,
  sourceName: string,
  inputSha256: string,
  reviews: Record<string, FindingReviewState>
) {
  const sorted = sortFindings(result.findings);
  const timestamp = new Date().toISOString();
  const lines: string[] = [
    `# RungLab Engineering Report — ${MODE_LABELS[result.mode]}`,
    ``,
    `> **Status:** ${result.statusLabel}`,
    ``,
    `- **Generated:** ${timestamp}`,
    `- **Input SHA-256:** \`${inputSha256}\``,
    `- **Artifact:** ${sourceName || 'Direct Editor Input'}`,
    `- **Total Findings:** ${result.counts.total}`,
    `- **Critical:** ${result.counts.critical}`,
    `- **Warning:** ${result.counts.warning}`,
    `- **Info:** ${result.counts.info}`,
    ``,
    `## Executive Summary`,
    ``,
    result.summary,
    ``,
    `## Safety & SIL / PL Uncertainty Notice`,
    ``,
    `> ${result.safetyNotice}`,
    ``,
  ];

  if (result.mode === 'cross_vendor' || result.translatedCode) {
    lines.push(
      `## Cross-Vendor Translation & Lock-In Report (${result.sourceVendor || 'Source'} → ${result.targetVendor || 'Target'})`,
      ``,
      `- **Lock-In Score:** ${result.lockInReport.score}`,
      `- **Estimated Effort:** ${result.lockInReport.estimatedEffort}`,
      `- **Platform Dependencies:** ${result.lockInReport.dependencies.length > 0 ? result.lockInReport.dependencies.join(', ') : 'None noted'}`,
      ``
    );
    if (result.translatedCode) {
      lines.push('```iecst', result.translatedCode, '```', ``);
    }
    if (result.dialectNotes && result.dialectNotes.length > 0) {
      lines.push(`### Dialect & Porting Notes`, ``);
      result.dialectNotes.forEach((n) => lines.push(`- ${n}`));
      lines.push(``);
    }
    if (result.instructionMappings && result.instructionMappings.length > 0) {
      lines.push(
        `### Instruction Mapping Table`,
        ``,
        `| Source Instruction | Target Equivalent | Engineering Caveat |`,
        `| --- | --- | --- |`
      );
      result.instructionMappings.forEach((m) => {
        lines.push(
          `| ${m.sourceInstruction} | ${m.targetInstruction} | ${m.caveat.replace(/\|/g, '\\|')} |`
        );
      });
      lines.push(``);
    }
  }

  if (result.troubleshooter) {
    lines.push(
      `## Offline Troubleshooter Diagnosis`,
      ``,
      `### Probable Cause`,
      ``,
      result.troubleshooter.probableCause,
      ``,
      `### Cited Locations`,
      ``
    );
    result.troubleshooter.citedLocations.forEach((c) => lines.push(`- \`${c}\``));
    lines.push(``, `### What to Check First`, ``);
    result.troubleshooter.whatToCheckFirst.forEach((c, idx) =>
      lines.push(`${idx + 1}. ${c}`)
    );
    lines.push(``, `### What Was NOT Checked (Offline Blind Spots)`, ``);
    result.troubleshooter.whatWasNotChecked.forEach((c) => lines.push(`- ${c}`));
    lines.push(``);
  }

  if (result.sopFds) {
    lines.push(`## Functional Design, SOP & Test Plan Package`, ``);
    if (result.sopFds.systemOverview) {
      lines.push(result.sopFds.systemOverview, ``);
    }
    if (result.sopFds.commissioningChecklist.length > 0) {
      lines.push(`### Commissioning Checklist`, ``);
      result.sopFds.commissioningChecklist.forEach((c, idx) => {
        lines.push(
          `${idx + 1}. **[ ] ${c.step}**`,
          `   - **Check Criteria:** ${c.verificationCriteria}`,
          `   - **Expected State:** ${c.expectedState}`,
          `   - **Safety Note:** ${c.safetyNote}`
        );
      });
      lines.push(``);
    }
    if (result.sopFds.scenarioTestPlan.length > 0) {
      lines.push(
        `### Step-by-Step Scenario Test Plan (not simulated or hardware-tested)`,
        ``,
        `| ID | Scenario | Inputs to Toggle | Expected Tag States | Pass Criteria |`,
        `| --- | --- | --- | --- | --- |`
      );
      result.sopFds.scenarioTestPlan.forEach((row) => {
        lines.push(
          `| ${row.scenarioId} | ${row.scenarioName.replace(/\|/g, '\\|')} | ${row.inputsToToggle.replace(/\|/g, '\\|')} | ${row.expectedTagStates.replace(/\|/g, '\\|')} | ${row.passCriteria.replace(/\|/g, '\\|')} |`
        );
      });
      lines.push(``);
    }
    if (result.sopFds.troubleshootingGuide.length > 0) {
      lines.push(
        `### Operator Troubleshooting Guide`,
        ``,
        `| Symptom | Probable Cause | PLC Tags to Inspect | Corrective Action |`,
        `| --- | --- | --- | --- |`
      );
      result.sopFds.troubleshootingGuide.forEach((row) => {
        lines.push(
          `| ${row.symptom.replace(/\|/g, '\\|')} | ${row.probableCause.replace(/\|/g, '\\|')} | ${row.plcTagsToVerify.replace(/\|/g, '\\|')} | ${row.correctiveAction.replace(/\|/g, '\\|')} |`
        );
      });
      lines.push(``);
    }
  }

  lines.push(`## Detailed Findings & Engineer Review Decisions`, ``);
  sorted.forEach((f, idx) => {
    const rev = reviews[f.id];
    const decision = rev?.status ?? 'open';
    lines.push(
      `### ${idx + 1}. [${f.severity}] ${f.title}`,
      `- **Evidence Basis:** ${f.evidenceBasis}`,
      `- **Category:** ${f.category}`,
      `- **Citation:** \`${f.location}\``,
      `- **Safety Flag:** ${f.safetyFlag ? 'Yes' : 'No'}`,
      `- **Review Decision:** ${decision.toUpperCase()}${rev?.note ? ` — "${rev.note}"` : ''}`,
      `- **Description:** ${f.description}`,
      `- **Recommendation:** ${f.recommendation}`
    );
    if (f.codeFix) {
      lines.push(`- **Suggested Code Fix:**`, '```iecst', f.codeFix, '```');
    }
    lines.push(``);
  });

  const safeBase = (sourceName || result.mode).replace(/[^a-zA-Z0-9_-]+/g, '_');
  triggerDownload(
    lines.join('\n'),
    `runglab_${safeBase}_report.md`,
    'text/markdown;charset=utf-8'
  );
}

function escapeCsvCell(value: string): string {
  let str = String(value ?? '');
  // Neutralize spreadsheet formula injection in untrusted PLC comments/tags/notes
  if (/^[=+\-@\t\r]/.test(str) && !/^-?\d+(?:\.\d+)?$/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportFindingsCsv(
  result: AnalysisResponse,
  sourceName: string,
  reviews: Record<string, FindingReviewState>
) {
  const sorted = sortFindings(result.findings);
  const headers = [
    'ID',
    'Severity',
    'EvidenceBasis',
    'Category',
    'Citation',
    'SafetyFlag',
    'Title',
    'DecisionStatus',
    'EngineerNote',
    'Description',
    'Recommendation',
    'CodeFix',
  ];

  const rows = sorted.map((f) => {
    const rev = reviews[f.id];
    return [
      f.id,
      f.severity,
      f.evidenceBasis,
      f.category,
      f.location,
      f.safetyFlag ? 'true' : 'false',
      f.title,
      rev?.status ?? 'open',
      rev?.note ?? '',
      f.description,
      f.recommendation,
      f.codeFix || '',
    ];
  });

  const csvContent = [headers, ...rows]
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\r\n');

  const safeBase = (sourceName || result.mode).replace(/[^a-zA-Z0-9_-]+/g, '_');
  triggerDownload(
    csvContent,
    `runglab_${safeBase}_findings.csv`,
    'text/csv;charset=utf-8'
  );
}

export function exportAuditLogJson(
  result: AnalysisResponse,
  sourceName: string,
  inputSha256: string,
  reviews: Record<string, FindingReviewState>,
  safetyGuard: SafetyGuardResult
) {
  const sorted = sortFindings(result.findings);
  const exportedAt = new Date().toISOString();

  const unresolvedHighRiskCount = sorted.filter(
    (f) => f.severity === 'CRITICAL' && (reviews[f.id]?.status ?? 'open') === 'open'
  ).length;

  const originalInputSha256 = result.analyzedInputSha256 || inputSha256;

  const auditPayload = {
    schema: 'runglab.decisions.log/v1',
    statusLabel: result.statusLabel,
    exportedAt,
    inputSha256: originalInputSha256,
    ...(originalInputSha256 !== inputSha256
      ? { currentEditorSha256: inputSha256 }
      : {}),
    mode: result.mode,
    sourceArtifact: sourceName || 'Direct Input',
    safetyLogicGuard: {
      detected: safetyGuard.detected || result.safetyExcluded,
      indicators: safetyGuard.detectedIndicators,
      excludedCount: safetyGuard.excludedBlocks.length,
      excludedBlocks: safetyGuard.excludedBlocks.map((b) => ({
        fileName: b.fileName,
        blockName: b.blockName,
        indicator: b.indicator,
      })),
    },
    unresolvedHighRiskCount,
    decisions: sorted.map((f) => {
      const rev = reviews[f.id];
      return {
        findingId: f.id,
        severity: f.severity,
        evidenceBasis: f.evidenceBasis,
        category: f.category,
        location: f.location,
        safetyFlag: f.safetyFlag,
        title: f.title,
        decisionStatus: rev?.status ?? 'open',
        timestamp: rev?.updatedAt ? rev.updatedAt : null,
        engineerNote: rev?.note ?? '',
      };
    }),
  };

  triggerDownload(
    JSON.stringify(auditPayload, null, 2),
    'decisions.log',
    'application/json;charset=utf-8'
  );
}
