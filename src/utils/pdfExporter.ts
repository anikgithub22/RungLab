import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  AnalysisResponse,
  Finding,
  FindingReviewState,
  SafetyGuardResult,
} from '../types/workbench';
import { sortFindings } from './exporters';

const MODE_LABELS: Record<AnalysisResponse['mode'], string> = {
  logic_review: 'Logic & Fault Reviewer',
  tag_audit: 'Tag & I/O Auditor',
  hmi_alarm: 'HMI & Alarm Rationalizer',
  cross_vendor: 'Cross-Vendor Translator & Lock-In Analyzer',
  troubleshooter: 'Offline Troubleshooter',
  sop_fds: 'SOP, FDS & Test Plan Generator',
};

/**
 * Normalizes typographic Unicode glyphs to clean ASCII equivalents so jsPDF's
 * built-in Helvetica & Courier fonts render without garbled characters.
 */
function pdfText(value: unknown): string {
  return String(value ?? '')
    .replace(/\u2014/g, ' -- ')
    .replace(/\u2013/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u2026/g, '...')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00B7/g, '|')
    .replace(/\u2022/g, '-')
    .replace(/\r\n/g, '\n')
    .replace(/[^\x09\x0A\x20-\x7E\xA0-\xFF]/g, '');
}

type Rgb = [number, number, number];

const COLORS = {
  slateDark: [15, 23, 42] as Rgb,
  slateMuted: [71, 85, 105] as Rgb,
  slateLight: [241, 245, 249] as Rgb,
  border: [203, 213, 225] as Rgb,
  amber: [217, 119, 6] as Rgb,
  amberBg: [255, 251, 235] as Rgb,
  amberBorder: [245, 158, 11] as Rgb,
  red: [185, 28, 28] as Rgb,
  redBg: [254, 242, 242] as Rgb,
  sky: [3, 105, 161] as Rgb,
  skyBg: [240, 249, 255] as Rgb,
  emerald: [4, 120, 87] as Rgb,
  emeraldBg: [236, 253, 245] as Rgb,
  codeBg: [15, 23, 42] as Rgb,
  codeText: [226, 232, 240] as Rgb,
  white: [255, 255, 255] as Rgb,
};

function getLastTableY(doc: jsPDF, fallbackY: number): number {
  const withAutoTable = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
  return typeof withAutoTable.lastAutoTable?.finalY === 'number'
    ? withAutoTable.lastAutoTable.finalY
    : fallbackY;
}

function severityColor(sev: Finding['severity']): Rgb {
  if (sev === 'CRITICAL') return COLORS.red;
  if (sev === 'WARNING') return COLORS.amber;
  return COLORS.sky;
}

function decisionColor(status: FindingReviewState['status']): Rgb {
  if (status === 'approved') return COLORS.emerald;
  if (status === 'rejected') return COLORS.slateMuted;
  return COLORS.red;
}

export function buildReportPdfDocument(
  result: AnalysisResponse,
  sourceName: string,
  inputSha256: string,
  reviews: Record<string, FindingReviewState>,
  safetyGuard?: SafetyGuardResult
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'letter',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 40;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 48;

  const sorted = sortFindings(result.findings);
  const generatedAt = new Date().toISOString();
  const originalSha = result.analyzedInputSha256 || inputSha256 || 'unavailable';
  const engineLabel =
    result.analysisSource === 'local_offline'
      ? 'Local Deterministic Offline Engine'
      : 'AI Backend Deep Review';

  let approvedCount = 0;
  let rejectedCount = 0;
  let openCount = 0;
  let unresolvedHighRisk = 0;

  for (const f of sorted) {
    const st = reviews[f.id]?.status ?? 'open';
    if (st === 'approved') approvedCount++;
    else if (st === 'rejected') rejectedCount++;
    else {
      openCount++;
      if (f.severity === 'CRITICAL') unresolvedHighRisk++;
    }
  }

  let y = 0;

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      doc.addPage();
      y = 44;
    }
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(34);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(...COLORS.slateDark);
    doc.text(pdfText(title), marginX, y);
    y += 5;
    doc.setDrawColor(...COLORS.amberBorder);
    doc.setLineWidth(1.25);
    doc.line(marginX, y, marginX + 42, y);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.5);
    doc.line(marginX + 42, y, pageWidth - marginX, y);
    y += 14;
  };

  const drawCallout = (
    title: string,
    body: string,
    bg: Rgb,
    border: Rgb,
    titleColor: Rgb
  ) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const wrapped = doc.splitTextToSize(pdfText(body), contentWidth - 20);
    const boxHeight = 24 + wrapped.length * 11.2;
    ensureSpace(boxHeight + 8);
    doc.setFillColor(...bg);
    doc.setDrawColor(...border);
    doc.setLineWidth(0.8);
    doc.roundedRect(marginX, y, contentWidth, boxHeight, 4, 4, 'FD');

    doc.setFillColor(...border);
    doc.rect(marginX, y, 4, boxHeight, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...titleColor);
    doc.text(pdfText(title), marginX + 12, y + 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.slateDark);
    doc.text(wrapped, marginX + 12, y + 25);
    y += boxHeight + 12;
  };

  const drawCodeBlock = (label: string, code: string) => {
    const lines = pdfText(code || '').split('\n');
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    const wrappedLines: string[] = [];
    for (const ln of lines) {
      const parts = doc.splitTextToSize(ln.length > 0 ? ln : ' ', contentWidth - 18);
      for (const p of parts) {
        wrappedLines.push(String(p));
      }
    }

    let cursor = 0;
    let chunkIndex = 0;
    while (cursor < wrappedLines.length) {
      const avail = bottomLimit - y - 28;
      if (avail < 40) {
        doc.addPage();
        y = 44;
      }
      const lineHeight = 9.5;
      const usableAvail = bottomLimit - y - 28;
      const maxLines = Math.max(1, Math.floor(usableAvail / lineHeight));
      const slice = wrappedLines.slice(cursor, cursor + maxLines);
      const boxH = 20 + slice.length * lineHeight + 6;

      doc.setFillColor(...COLORS.codeBg);
      doc.roundedRect(marginX, y, contentWidth, boxH, 3, 3, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184);
      doc.text(
        pdfText(chunkIndex === 0 ? label : `${label} (cont.)`),
        marginX + 9,
        y + 12
      );

      doc.setFont('courier', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...COLORS.codeText);
      doc.text(slice, marginX + 9, y + 24, { lineHeightFactor: 1.26 });

      y += boxH + 10;
      cursor += slice.length;
      chunkIndex++;
    }
  };

  // --- Header Banner ---
  doc.setFillColor(...COLORS.slateDark);
  doc.rect(0, 0, pageWidth, 84, 'F');
  doc.setFillColor(...COLORS.amberBorder);
  doc.rect(0, 84, pageWidth, 3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...COLORS.white);
  doc.text('RungLab Engineering Report', marginX, 34);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(226, 232, 240);
  doc.text(pdfText(MODE_LABELS[result.mode]), marginX, 52);

  doc.setFont('courier', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(pdfText(`Generated: ${generatedAt}  |  ${engineLabel}`), marginX, 70);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(251, 191, 36);
  doc.text('READ-ONLY OFFLINE DRAFT', pageWidth - marginX, 34, { align: 'right' });

  doc.setFont('courier', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    pdfText(`SHA-256: ${originalSha.slice(0, 16)}...`),
    pageWidth - marginX,
    70,
    { align: 'right' }
  );

  y = 104;

  // --- Artifact Metadata Table ---
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 5,
      textColor: COLORS.slateDark,
      lineColor: COLORS.border,
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: COLORS.slateLight,
      textColor: COLORS.slateMuted,
      fontStyle: 'bold',
    },
    body: [
      [
        { content: 'Source Artifact', styles: { fontStyle: 'bold', fillColor: COLORS.slateLight, cellWidth: 96 } },
        pdfText(sourceName || 'Direct Editor Input'),
        { content: 'Analysis Mode', styles: { fontStyle: 'bold', fillColor: COLORS.slateLight, cellWidth: 86 } },
        pdfText(MODE_LABELS[result.mode]),
      ],
      [
        { content: 'Input SHA-256', styles: { fontStyle: 'bold', fillColor: COLORS.slateLight } },
        { content: pdfText(originalSha), styles: { font: 'courier', fontSize: 7 } },
        { content: 'Engine Source', styles: { fontStyle: 'bold', fillColor: COLORS.slateLight } },
        pdfText(engineLabel),
      ],
      [
        { content: 'Report Status', styles: { fontStyle: 'bold', fillColor: COLORS.slateLight } },
        { content: pdfText(result.statusLabel), colSpan: 3 },
      ],
    ],
  });
  y = getLastTableY(doc, y) + 14;

  // --- KPI Summary Strip ---
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    head: [[
      'Total',
      'Critical',
      'Warning',
      'Info',
      'Approved',
      'Rejected',
      'Open',
      'Open High-Risk',
    ]],
    body: [[
      String(result.counts.total),
      String(result.counts.critical),
      String(result.counts.warning),
      String(result.counts.info),
      String(approvedCount),
      String(rejectedCount),
      String(openCount),
      String(unresolvedHighRisk),
    ]],
    headStyles: {
      fillColor: COLORS.slateDark,
      textColor: COLORS.white,
      fontSize: 7.2,
      halign: 'center',
      cellPadding: 4.5,
    },
    bodyStyles: {
      font: 'courier',
      fontStyle: 'bold',
      fontSize: 10,
      halign: 'center',
      cellPadding: 6,
      lineColor: COLORS.border,
      lineWidth: 0.5,
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        if (data.column.index === 1 && result.counts.critical > 0) {
          data.cell.styles.textColor = COLORS.red;
        } else if (data.column.index === 2 && result.counts.warning > 0) {
          data.cell.styles.textColor = COLORS.amber;
        } else if (data.column.index === 3 && result.counts.info > 0) {
          data.cell.styles.textColor = COLORS.sky;
        } else if (data.column.index === 4 && approvedCount > 0) {
          data.cell.styles.textColor = COLORS.emerald;
        } else if (data.column.index === 7) {
          data.cell.styles.textColor =
            unresolvedHighRisk > 0 ? COLORS.red : COLORS.emerald;
        }
      }
    },
  });
  y = getLastTableY(doc, y) + 14;

  // --- Executive Summary ---
  drawSectionHeading('Executive Summary');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.slateDark);
  const summaryLines = doc.splitTextToSize(pdfText(result.summary), contentWidth);
  ensureSpace(summaryLines.length * 12 + 8);
  doc.text(summaryLines, marginX, y);
  y += summaryLines.length * 12 + 10;

  // --- Safety Boundary Callout ---
  drawCallout(
    'Safety Integrity & Uncertainty Boundary',
    result.safetyNotice,
    COLORS.amberBg,
    COLORS.amberBorder,
    COLORS.amber
  );

  // --- Safety Logic Guard Exclusions ---
  if (safetyGuard?.detected || result.safetyExcluded) {
    drawSectionHeading('Safety Logic Guard Audit');
    const excludedRows = safetyGuard?.excludedBlocks ?? [];
    if (excludedRows.length > 0) {
      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        head: [['File', 'Excluded Block', 'Indicator']],
        body: excludedRows.map((b) => [
          pdfText(b.fileName),
          pdfText(b.blockName),
          pdfText(b.indicator),
        ]),
        headStyles: { fillColor: COLORS.red, textColor: COLORS.white, fontSize: 8 },
        styles: { fontSize: 7.8, cellPadding: 4.5, lineColor: COLORS.border },
      });
      y = getLastTableY(doc, y) + 14;
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...COLORS.red);
      doc.text(
        'Safety-rated indicators were detected and excluded prior to analysis.',
        marginX,
        y
      );
      y += 14;
    }
  }

  // --- ISA-18.2 Alarm Rationalization Metrics ---
  if (result.alarmMetrics && result.alarmMetrics.totalAlarms > 0) {
    const m = result.alarmMetrics;
    const pct = (n: number) => `${Math.round((n / m.totalAlarms) * 100)}%`;
    drawSectionHeading('ISA-18.2 Alarm Rationalization Metrics');
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      head: [['Metric', 'Value', 'ISA-18.2 Guidance / Status']],
      body: [
        ['Total Alarm Records', String(m.totalAlarms), 'Parsed from loaded alarm CSV/artifacts'],
        ['Critical Priority', `${m.priorityCounts.critical} (${pct(m.priorityCounts.critical)})`, 'Target <= 5%'],
        ['High Priority', `${m.priorityCounts.high} (${pct(m.priorityCounts.high)})`, 'Target <= 15%'],
        ['Medium / Low / Other', `${m.priorityCounts.medium} / ${m.priorityCounts.low} / ${m.priorityCounts.other}`, 'Target ~30% Med, ~50% Low'],
        ['Peak 10-Minute Rate', `${m.maxAlarmsIn10Min} alarms / 10 min`, m.floodDetected ? 'FLOOD DETECTED (>10 / 10 min)' : 'Within target rate'],
        ['Zero On-Delay / Zero Deadband', `${m.zeroDelayCount} / ${m.zeroDeadbandCount}`, 'Review filtering to prevent nuisance chatter'],
        ['Auto-Ack Alarms', String(m.autoAckCount), 'Verify operator acknowledgement policy'],
        [
          'Chattering Tags',
          m.chatteringTags.length > 0
            ? m.chatteringTags.map((c) => `${c.tag} (${c.count}x)`).join(', ')
            : 'None detected',
          m.chatteringTags.length > 0 ? 'Requires deadband or delay tuning' : 'No chattering observed',
        ],
      ],
      headStyles: { fillColor: COLORS.slateDark, textColor: COLORS.white, fontSize: 8 },
      styles: { fontSize: 7.8, cellPadding: 4.5, lineColor: COLORS.border },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 150 },
        1: { font: 'courier', cellWidth: 165 },
      },
    });
    y = getLastTableY(doc, y) + 14;
  }

  // --- Cross-Vendor Translation & Lock-In ---
  if (result.mode === 'cross_vendor' || result.translatedCode) {
    drawSectionHeading(
      `Cross-Vendor Translation (${result.sourceVendor || 'Source'} -> ${result.targetVendor || 'Target'})`
    );
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      head: [['Lock-In Score', 'Estimated Migration Effort', 'Platform Dependencies']],
      body: [[
        pdfText(result.lockInReport.score),
        pdfText(result.lockInReport.estimatedEffort),
        pdfText(
          result.lockInReport.dependencies.length > 0
            ? result.lockInReport.dependencies.join('; ')
            : 'None noted'
        ),
      ]],
      headStyles: { fillColor: COLORS.slateDark, textColor: COLORS.white, fontSize: 8 },
      styles: { fontSize: 8, cellPadding: 5, lineColor: COLORS.border },
    });
    y = getLastTableY(doc, y) + 10;

    if (result.dialectNotes && result.dialectNotes.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...COLORS.slateDark);
      ensureSpace(16);
      doc.text('Dialect & Porting Notes:', marginX, y);
      y += 12;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      for (const note of result.dialectNotes) {
        const lines = doc.splitTextToSize(pdfText(`- ${note}`), contentWidth - 10);
        ensureSpace(lines.length * 10.5 + 3);
        doc.text(lines, marginX + 6, y);
        y += lines.length * 10.5 + 2;
      }
      y += 6;
    }

    if (result.instructionMappings && result.instructionMappings.length > 0) {
      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        head: [['Source Instruction', 'Target Equivalent', 'Engineering Caveat']],
        body: result.instructionMappings.map((m) => [
          pdfText(m.sourceInstruction),
          pdfText(m.targetInstruction),
          pdfText(m.caveat),
        ]),
        headStyles: { fillColor: COLORS.slateDark, textColor: COLORS.white, fontSize: 8 },
        styles: { fontSize: 7.6, cellPadding: 4, lineColor: COLORS.border },
        columnStyles: {
          0: { font: 'courier' },
          1: { font: 'courier' },
        },
      });
      y = getLastTableY(doc, y) + 10;
    }

    if (result.translatedCode) {
      drawCodeBlock('Translated Logic Draft', result.translatedCode);
    }
  }

  // --- Offline Troubleshooter ---
  if (result.troubleshooter) {
    const ts = result.troubleshooter;
    drawSectionHeading('Offline Troubleshooter Diagnosis');
    drawCallout('Probable Cause', ts.probableCause, COLORS.skyBg, COLORS.sky, COLORS.sky);

    if (ts.whatToCheckFirst.length > 0 || ts.whatWasNotChecked.length > 0) {
      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        head: [['What to Check First', 'What Was NOT Checked (Offline Blind Spots)']],
        body: [[
          pdfText(ts.whatToCheckFirst.map((s, i) => `${i + 1}. ${s}`).join('\n')),
          pdfText(ts.whatWasNotChecked.map((s) => `- ${s}`).join('\n')),
        ]],
        headStyles: { fillColor: COLORS.slateDark, textColor: COLORS.white, fontSize: 8 },
        styles: { fontSize: 7.8, cellPadding: 5, lineColor: COLORS.border, valign: 'top' },
      });
      y = getLastTableY(doc, y) + 10;
    }

    if (ts.timelineCorrelation.length > 0) {
      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        head: [['Timestamp / Event', 'Alarm / Tag', 'Logic Correlation']],
        body: ts.timelineCorrelation.map((row) => [
          pdfText(row.timestampOrEvent),
          pdfText(row.alarmOrTag),
          pdfText(row.logicCorrelation),
        ]),
        headStyles: { fillColor: COLORS.slateDark, textColor: COLORS.white, fontSize: 8 },
        styles: { fontSize: 7.6, cellPadding: 4, lineColor: COLORS.border },
        columnStyles: {
          0: { font: 'courier', cellWidth: 105 },
          1: { font: 'courier', cellWidth: 110 },
        },
      });
      y = getLastTableY(doc, y) + 12;
    }
  }

  // --- SOP / FDS / Test Plan ---
  if (result.sopFds) {
    const sf = result.sopFds;
    drawSectionHeading('Functional Design, SOP & Scenario Test Plan');
    if (sf.systemOverview) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...COLORS.slateDark);
      const ov = doc.splitTextToSize(pdfText(sf.systemOverview), contentWidth);
      ensureSpace(ov.length * 11 + 8);
      doc.text(ov, marginX, y);
      y += ov.length * 11 + 10;
    }

    if (sf.scenarioTestPlan.length > 0) {
      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        head: [['ID', 'Scenario', 'Inputs to Toggle', 'Expected Tag States', 'Pass Criteria']],
        body: sf.scenarioTestPlan.map((row) => [
          pdfText(row.scenarioId),
          pdfText(row.scenarioName),
          pdfText(row.inputsToToggle),
          pdfText(row.expectedTagStates),
          pdfText(row.passCriteria),
        ]),
        headStyles: { fillColor: COLORS.slateDark, textColor: COLORS.white, fontSize: 7.5 },
        styles: { fontSize: 7.2, cellPadding: 3.8, lineColor: COLORS.border },
      });
      y = getLastTableY(doc, y) + 10;
    }

    if (sf.commissioningChecklist.length > 0) {
      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        head: [['#', 'Step', 'Verification Criteria', 'Expected State', 'Safety Note']],
        body: sf.commissioningChecklist.map((c, idx) => [
          String(idx + 1),
          pdfText(c.step),
          pdfText(c.verificationCriteria),
          pdfText(c.expectedState),
          pdfText(c.safetyNote),
        ]),
        headStyles: { fillColor: COLORS.slateDark, textColor: COLORS.white, fontSize: 7.5 },
        styles: { fontSize: 7.2, cellPadding: 3.8, lineColor: COLORS.border },
      });
      y = getLastTableY(doc, y) + 10;
    }

    if (sf.troubleshootingGuide.length > 0) {
      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        head: [['Symptom', 'Probable Cause', 'PLC Tags to Verify', 'Corrective Action']],
        body: sf.troubleshootingGuide.map((row) => [
          pdfText(row.symptom),
          pdfText(row.probableCause),
          pdfText(row.plcTagsToVerify),
          pdfText(row.correctiveAction),
        ]),
        headStyles: { fillColor: COLORS.slateDark, textColor: COLORS.white, fontSize: 7.5 },
        styles: { fontSize: 7.2, cellPadding: 3.8, lineColor: COLORS.border },
      });
      y = getLastTableY(doc, y) + 12;
    }
  }

  // --- Findings Overview Table ---
  drawSectionHeading(`Findings Register & Review Decisions (${sorted.length})`);

  if (sorted.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...COLORS.slateMuted);
    ensureSpace(20);
    doc.text('No findings were recorded in this analysis.', marginX, y);
    y += 18;
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      theme: 'striped',
      head: [['ID', 'Severity', 'Evidence', 'Citation', 'Title', 'Decision']],
      body: sorted.map((f) => {
        const st = reviews[f.id]?.status ?? 'open';
        return [
          pdfText(f.id),
          f.severity,
          pdfText(f.evidenceBasis),
          pdfText(f.location),
          pdfText(f.title),
          st.toUpperCase(),
        ];
      }),
      headStyles: {
        fillColor: COLORS.slateDark,
        textColor: COLORS.white,
        fontSize: 7.5,
      },
      styles: {
        fontSize: 7.2,
        cellPadding: 4,
        lineColor: COLORS.border,
        lineWidth: 0.3,
        valign: 'top',
      },
      columnStyles: {
        0: { font: 'courier', cellWidth: 46 },
        1: { fontStyle: 'bold', cellWidth: 50 },
        2: { font: 'courier', cellWidth: 52 },
        3: { font: 'courier', cellWidth: 112 },
        5: { fontStyle: 'bold', cellWidth: 56 },
      },
      didParseCell: (data) => {
        if (data.section === 'body') {
          const finding = sorted[data.row.index];
          if (!finding) return;
          if (data.column.index === 1) {
            data.cell.styles.textColor = severityColor(finding.severity);
          } else if (data.column.index === 5) {
            const st = reviews[finding.id]?.status ?? 'open';
            data.cell.styles.textColor = decisionColor(st);
          }
        }
      },
    });
    y = getLastTableY(doc, y) + 16;

    // --- Detailed Finding Cards ---
    drawSectionHeading('Detailed Findings & Engineer Review Notes');

    sorted.forEach((f, idx) => {
      const rev = reviews[f.id];
      const status = rev?.status ?? 'open';
      const sevCol = severityColor(f.severity);
      const decCol = decisionColor(status);

      ensureSpace(96);

      // Card header strip
      doc.setFillColor(...COLORS.slateLight);
      doc.setDrawColor(...COLORS.border);
      doc.setLineWidth(0.5);
      doc.roundedRect(marginX, y, contentWidth, 24, 3, 3, 'FD');
      doc.setFillColor(...sevCol);
      doc.rect(marginX, y, 4, 24, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...sevCol);
      doc.text(`[${f.severity}]`, marginX + 10, y + 15);

      doc.setTextColor(...COLORS.slateDark);
      const titleMaxW = contentWidth - 150;
      const truncatedTitle = pdfText(`${idx + 1}. ${f.title}`);
      doc.text(
        doc.splitTextToSize(truncatedTitle, titleMaxW)[0] || truncatedTitle,
        marginX + 62,
        y + 15
      );

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...decCol);
      doc.text(status.toUpperCase(), pageWidth - marginX - 8, y + 15, {
        align: 'right',
      });

      y += 34;

      // Metadata line
      doc.setFont('courier', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...COLORS.slateMuted);
      const metaLine = pdfText(
        `ID: ${f.id}  |  Category: ${f.category}  |  Evidence: ${f.evidenceBasis}  |  Safety Flag: ${f.safetyFlag ? 'YES' : 'No'}`
      );
      doc.text(metaLine, marginX + 6, y);
      y += 11;

      const locLines = doc.splitTextToSize(pdfText(`Citation: ${f.location}`), contentWidth - 12);
      ensureSpace(locLines.length * 10 + 12);
      doc.setTextColor(...COLORS.amber);
      doc.text(locLines, marginX + 6, y);
      y += locLines.length * 10 + 5;

      // Description
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...COLORS.slateDark);
      doc.text('Description:', marginX + 6, y);
      doc.setFont('helvetica', 'normal');
      const descLines = doc.splitTextToSize(pdfText(f.description), contentWidth - 12);
      y += 10.5;
      ensureSpace(descLines.length * 10.5 + 8);
      doc.text(descLines, marginX + 6, y);
      y += descLines.length * 10.5 + 5;

      // Recommendation
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...COLORS.emerald);
      doc.text('Recommendation:', marginX + 6, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...COLORS.slateDark);
      const recLines = doc.splitTextToSize(pdfText(f.recommendation), contentWidth - 12);
      y += 10.5;
      ensureSpace(recLines.length * 10.5 + 8);
      doc.text(recLines, marginX + 6, y);
      y += recLines.length * 10.5 + 6;

      // Optional codeFix block
      if (f.codeFix && f.codeFix.trim().length > 0) {
        drawCodeBlock('Suggested Fix Snippet', f.codeFix);
      }

      // Engineer review note block
      const noteText = rev?.note?.trim();
      const stampText = rev?.updatedAt ? ` (${rev.updatedAt})` : '';
      if (noteText || status !== 'open') {
        const reviewLine = noteText
          ? `Review Decision: ${status.toUpperCase()}${stampText} -- ${noteText}`
          : `Review Decision: ${status.toUpperCase()}${stampText}`;
        const noteLines = doc.splitTextToSize(pdfText(reviewLine), contentWidth - 20);
        const boxH = noteLines.length * 10 + 10;
        ensureSpace(boxH + 8);
        doc.setFillColor(...(status === 'approved' ? COLORS.emeraldBg : COLORS.slateLight));
        doc.setDrawColor(...COLORS.border);
        doc.roundedRect(marginX + 4, y, contentWidth - 8, boxH, 3, 3, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        doc.setTextColor(...COLORS.slateDark);
        doc.text(noteLines, marginX + 12, y + 12.5);
        y += boxH + 10;
      } else {
        y += 6;
      }

      // Subtle divider between cards
      doc.setDrawColor(...COLORS.border);
      doc.setLineWidth(0.4);
      doc.line(marginX, y, pageWidth - marginX, y);
      y += 12;
    });
  }

  // --- Running Footer (Page X of Y) ---
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageHeight - 34, pageWidth - marginX, pageHeight - 34);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.slateMuted);
    doc.text(
      'RungLab Read-Only Engineering Report -- Not simulated or hardware-tested. Validate in vendor IDE.',
      marginX,
      pageHeight - 21
    );
    doc.setFont('courier', 'normal');
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 21, {
      align: 'right',
    });
  }

  return doc;
}

export function exportReportPdf(
  result: AnalysisResponse,
  sourceName: string,
  inputSha256: string,
  reviews: Record<string, FindingReviewState>,
  safetyGuard?: SafetyGuardResult
): void {
  const doc = buildReportPdfDocument(
    result,
    sourceName,
    inputSha256,
    reviews,
    safetyGuard
  );
  const safeBase = (sourceName || result.mode).replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`runglab_${safeBase}_report.pdf`);
}
