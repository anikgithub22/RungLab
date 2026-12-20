import type {
  AlarmMetrics,
  AnalysisResponse,
  ArtifactFile,
  Finding,
  InstructionMapping,
  SafetyGuardResult,
  SopFocus,
  ToolMode,
  VendorPlatform,
} from '../types/workbench';

const OFFLINE_STATUS_LABEL =
  'Local deterministic scan — offline, not simulated or hardware-tested';

const OFFLINE_SAFETY_NOTICE =
  'Local deterministic rules run purely in your browser with zero external API calls. They catch common syntax, addressing, and ISA-18.2 patterns but cannot certify SIL or Performance Level (PL) ratings. Review all findings and validate in your vendor IDE.';

function getVendorLabel(vendor: VendorPlatform): string {
  switch (vendor) {
    case 'allen_bradley':
      return 'Allen-Bradley Logix';
    case 'siemens_scl':
      return 'Siemens S7-1500 SCL';
    case 'codesys':
      return 'CODESYS';
    case 'twincat':
      return 'TwinCAT';
    case 'openplc':
      return 'OpenPLC';
  }
}

function parseCsvRows(csv: string): string[][] {
  const rows: string[][] = [];
  const lines = csv.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    rows.push(cells);
  }
  return rows;
}

function makeFinding(
  idx: number,
  partial: Omit<Finding, 'id'>
): Finding {
  return {
    id: `LOC-${String(idx + 1).padStart(3, '0')}`,
    ...partial,
  };
}

function finalizeResponse(
  mode: ToolMode,
  summary: string,
  findings: Finding[],
  safetyGuard: SafetyGuardResult,
  extras?: Partial<AnalysisResponse>
): AnalysisResponse {
  const rank = { CRITICAL: 0, WARNING: 1, INFO: 2 };
  const sorted = [...findings].sort(
    (a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9)
  );
  const critical = sorted.filter((f) => f.severity === 'CRITICAL').length;
  const warning = sorted.filter((f) => f.severity === 'WARNING').length;
  const info = sorted.filter((f) => f.severity === 'INFO').length;

  return {
    mode,
    statusLabel: OFFLINE_STATUS_LABEL,
    analysisSource: 'local_offline',
    summary,
    safetyExcluded: safetyGuard.detected,
    safetyNotice: safetyGuard.detected
      ? `Safety Logic Guard excluded ${safetyGuard.excludedBlocks.length} safety-rated block(s) (${safetyGuard.detectedIndicators.join(', ')}). ${OFFLINE_SAFETY_NOTICE}`
      : OFFLINE_SAFETY_NOTICE,
    counts: {
      total: sorted.length,
      critical,
      warning,
      info,
    },
    translatedCode: extras?.translatedCode ?? '',
    lockInReport: extras?.lockInReport ?? {
      score: 'Low',
      estimatedEffort: 'Offline deterministic scan only',
      dependencies: [],
    },
    findings: sorted,
    sourceVendor: extras?.sourceVendor,
    targetVendor: extras?.targetVendor,
    dialectNotes: extras?.dialectNotes,
    instructionMappings: extras?.instructionMappings,
    troubleshooter: extras?.troubleshooter,
    sopFds: extras?.sopFds,
    alarmMetrics: extras?.alarmMetrics,
  };
}

function stripLineComment(line: string): string {
  const withoutSlash = line.replace(/\/\/.*$/, '');
  return withoutSlash.replace(/\(\*[\s\S]*?\*\)/g, '');
}

function runLogicStaticAudit(files: ArtifactFile[]): Finding[] {
  const findings: Finding[] = [];
  const logicFiles = files.filter((f) => {
    const lower = f.name.toLowerCase();
    return !lower.endsWith('.csv') || f.role === 'logic';
  });

  for (const file of logicFiles) {
    const lines = file.content.replace(/\r\n/g, '\n').split('\n');
    let ifDepth = 0;
    let inBlockComment = false;
    let enclosingCondition = '';

    const assignments = new Map<string, Array<{ line: number; value: string; depth: number; cond: string }>>();
    const firstWriteLine = new Map<string, number>();
    const readsBeforeWrite = new Map<string, { line: number; text: string }>();

    // Track lines that contain zero-guards
    const guardedDivisors = new Set<string>();
    lines.forEach((raw) => {
      const guardMatch = raw.match(/([A-Za-z_#][A-Za-z0-9_.]*)\s*(?:<>|!=|>)\s*0(?:\.0+)?/);
      if (guardMatch) {
        guardedDivisors.add(guardMatch[1].replace(/^#/, ''));
      }
    });

    lines.forEach((rawLine, idx) => {
      const lineNum = idx + 1;
      const trimmed = rawLine.trim();

      if (trimmed.includes('(*') && !trimmed.includes('*)')) {
        inBlockComment = true;
        return;
      }
      if (inBlockComment) {
        if (trimmed.includes('*)')) inBlockComment = false;
        return;
      }
      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('<!--')) {
        return;
      }

      const code = stripLineComment(rawLine);
      if (!code.trim()) return;

      // Track IF / CASE nesting for conditional timer & unguarded command checks
      const isIfStart = /\b(?:IF|ELSIF)\b/i.test(code) && !/\bEND_IF\b/i.test(code);
      if (isIfStart) {
        enclosingCondition = code.trim();
        if (/\bIF\b/i.test(code) && !/\bELSIF\b/i.test(code)) {
          ifDepth += 1;
        }
      }

      // 1. Divide-by-zero check
      const divMatch = code.match(/\/\s*(?:INT_TO_REAL|DINT_TO_REAL|REAL\s*\()?\s*\(?\s*([A-Za-z_#][A-Za-z0-9_.]*)\s*\)?/);
      if (divMatch) {
        const divisor = divMatch[1].replace(/^#/, '');
        const isNumericConst = /^\d+(\.\d+)?$/.test(divisor);
        if (!isNumericConst && !guardedDivisors.has(divisor)) {
          const prevLine = idx > 0 ? lines[idx - 1] : '';
          const nextToGuard = new RegExp(`\\b${divisor}\\s*(?:<>|!=|>)\\s*0`, 'i').test(
            `${prevLine}\n${enclosingCondition}`
          );
          if (!nextToGuard) {
            findings.push(
              makeFinding(findings.length, {
                severity: 'CRITICAL',
                evidenceBasis: 'confirmed',
                category: 'Interlock',
                location: `${file.name} / Line ${lineNum} / Tag: ${divisor}`,
                title: `Unguarded division by "${divisor}" (divide-by-zero trap)`,
                description: `Line ${lineNum} divides by "${divisor}" without an explicit non-zero guard (${divisor} <> 0 or > 0) in the enclosing logic. A zero value can trigger a PLC minor/major fault or NaN propagation.`,
                recommendation: `Wrap the division in a non-zero check and assign a safe fallback value (e.g., 0.0) when ${divisor} is zero.`,
                codeFix: `IF ${divisor} <> 0 THEN\n    ${code.trim()}\nELSE\n    (* Assign safe fallback 0.0 *)\nEND_IF;`,
                safetyFlag: false,
              })
            );
          }
        }
      }

      // 2. Scan-order read-before-write check inside IF conditions
      if (/\bIF\b/i.test(code)) {
        const condBody = code.replace(/^.*\b(?:IF|ELSIF)\b/i, '').replace(/\bTHEN\b.*$/i, '');
        const condTokens = condBody.match(/#?[A-Za-z_][A-Za-z0-9_]*/g) || [];
        for (const rawTok of condTokens) {
          const tok = rawTok.replace(/^#/, '');
          if (
            /^(AND|OR|NOT|XOR|TRUE|FALSE|MOD|IF|THEN|ELSE|ELSIF|END_IF|INT_TO_REAL|REAL_TO_INT|DINT_TO_REAL)$/i.test(
              tok
            )
          ) {
            continue;
          }
          if (!firstWriteLine.has(tok) && !readsBeforeWrite.has(tok)) {
            readsBeforeWrite.set(tok, { line: lineNum, text: code.trim() });
          }
        }
      }

      // 3. Track assignments (:=)
      const assignMatch = code.match(/^\s*(#?[A-Za-z_][A-Za-z0-9_.]*)\s*:=\s*(.+?);/);
      if (assignMatch) {
        const lhs = assignMatch[1].replace(/^#/, '');
        const rhs = assignMatch[2].trim();

        if (!firstWriteLine.has(lhs)) {
          firstWriteLine.set(lhs, lineNum);
        }

        const list = assignments.get(lhs) ?? [];
        list.push({ line: lineNum, value: rhs, depth: ifDepth, cond: enclosingCondition });
        assignments.set(lhs, list);

        // Missing edge trigger on counter increment: X := X + 1
        const incRegex = new RegExp(`^#?${lhs.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\+\\s*1\\b`, 'i');
        if (incRegex.test(rhs)) {
          const nearby = lines.slice(Math.max(0, idx - 4), idx + 1).join('\n');
          if (!/\b(R_TRIG|F_TRIG|ONS|OSR|OSF|\.Q)\b/i.test(nearby)) {
            findings.push(
              makeFinding(findings.length, {
                severity: 'WARNING',
                evidenceBasis: 'confirmed',
                category: 'Scan Order',
                location: `${file.name} / Line ${lineNum} / Tag: ${lhs}`,
                title: `Counter increment on "${lhs}" lacks visible edge trigger`,
                description: `Line ${lineNum} increments "${lhs}" every scan while the enclosing condition remains TRUE without a visible R_TRIG / ONS / F_TRIG rising-edge instruction nearby.`,
                recommendation: `Gate the increment with a one-shot (R_TRIG in IEC ST/SCL or ONS in Logix) so each transition increments once.`,
                codeFix: `rTrig_${lhs}(CLK := <trigger_condition>);\nIF rTrig_${lhs}.Q THEN\n    ${lhs} := ${lhs} + 1;\nEND_IF;`,
                safetyFlag: false,
              })
            );
          }
        }

        // Unguarded command output (pump/motor/valve CMD/RUN := TRUE/1)
        if (
          /(?:_CMD|_RUN|_START)$/i.test(lhs) &&
          /^(TRUE|1)$/i.test(rhs) &&
          ifDepth > 0 &&
          enclosingCondition &&
          !/(ESTOP|E_STOP|SAFE|READY|PERMISSIVE|INTERLOCK|OK\b)/i.test(enclosingCondition)
        ) {
          findings.push(
            makeFinding(findings.length, {
              severity: 'WARNING',
              evidenceBasis: 'confirmed',
              category: 'Interlock',
              location: `${file.name} / Line ${lineNum} / Tag: ${lhs}`,
              title: `Command "${lhs}" set TRUE without permissive/ready check`,
              description: `Line ${lineNum} energizes "${lhs}" under condition "${enclosingCondition}" without referencing an E-Stop status bit, System Ready, or interlock permissive in the enclosing statement.`,
              recommendation: `Include system ready, healthy status, and required downstream permissives directly in the command branch.`,
              codeFix: `IF <System_Ready> AND (<your_condition>) THEN\n    ${lhs} := TRUE;\nEND_IF;`,
              safetyFlag: false,
            })
          );
        }

        // Momentary pushbutton missing seal-in
        if (
          /(?:_PB_|START_PB|PB_START)/i.test(enclosingCondition) &&
          /(?:_CMD|_RUN)$/i.test(lhs) &&
          /^(TRUE|1)$/i.test(rhs) &&
          !enclosingCondition.includes(lhs)
        ) {
          const blockSlice = lines.slice(idx, Math.min(lines.length, idx + 4)).join('\n');
          if (/\bELSE\b/i.test(blockSlice) && new RegExp(`${lhs}\\s*:=\\s*(FALSE|0)`, 'i').test(blockSlice)) {
            findings.push(
              makeFinding(findings.length, {
                severity: 'CRITICAL',
                evidenceBasis: 'confirmed',
                category: 'Interlock',
                location: `${file.name} / Line ${lineNum} / Tag: ${lhs}`,
                title: `Missing seal-in latch for momentary start on "${lhs}"`,
                description: `Line ${lineNum} drives "${lhs}" from a pushbutton condition with an ELSE branch turning it OFF, without sealing in "${lhs}". Releasing the button drops the output on the next scan.`,
                recommendation: `Add a seal-in OR term using "${lhs}" (and a Stop/Ready cutout) or use a dedicated Start/Stop latch pattern.`,
                codeFix: `${lhs} := ((<Start_PB> OR ${lhs}) AND <Stop_OK> AND <System_Ready>);`,
                safetyFlag: false,
              })
            );
          }
        }
      }

      // 4. Conditional timer calls
      if (/\b(?:TONR?|TOF|TP)(?:_[A-Za-z0-9_]+)?\s*\(/i.test(code) && ifDepth > 0) {
        findings.push(
          makeFinding(findings.length, {
            severity: 'WARNING',
            evidenceBasis: 'confirmed',
            category: 'Scan Order',
            location: `${file.name} / Line ${lineNum}`,
            title: 'Timer instance called inside conditional branch',
            description: `Line ${lineNum} executes a timer instruction inside an IF/ELSIF block. Conditional timer execution can freeze elapsed time or miss reset edges when the branch is skipped.`,
            recommendation: `Call the timer unconditionally every scan and pass the logical condition to its IN / TimerEnable parameter.`,
            safetyFlag: false,
          })
        );
      }

      if (/\bEND_IF\b/i.test(code)) {
        ifDepth = Math.max(0, ifDepth - 1);
        if (ifDepth === 0) enclosingCondition = '';
      }
    });

    // 5. Scan-order read-before-write report
    for (const [tag, readInfo] of readsBeforeWrite.entries()) {
      const writeLine = firstWriteLine.get(tag);
      if (writeLine !== undefined && writeLine > readInfo.line) {
        if (/(PULSE|RESET|TRIG|FLAG|TEMP|CMD|ALM|ALARM)/i.test(tag)) {
          findings.push(
            makeFinding(findings.length, {
              severity: 'CRITICAL',
              evidenceBasis: 'confirmed',
              category: 'Scan Order',
              location: `${file.name} / Line ${readInfo.line} / Tag: ${tag}`,
              title: `Scan-order trap: "${tag}" read on Line ${readInfo.line} before write on Line ${writeLine}`,
              description: `"${tag}" is evaluated at Line ${readInfo.line} before it is assigned at Line ${writeLine}. A single-scan pulse assigned later in the routine may be missed or delayed by one PLC scan.`,
              recommendation: `Evaluate or assign "${tag}" earlier in the scan cycle before reading it in downstream interlocks.`,
              safetyFlag: false,
            })
          );
        }
      }
    }

    // 6. Double-coil / multiple writes & latches never cleared
    for (const [tag, writes] of assignments.entries()) {
      const setTrueWrites = writes.filter((w) => /^(TRUE|1)$/i.test(w.value));
      const resetFalseWrites = writes.filter((w) => /^(FALSE|0)$/i.test(w.value));

      if (writes.length >= 2 && setTrueWrites.length >= 2) {
        const lineList = writes.map((w) => `L${w.line}`).join(', ');
        findings.push(
          makeFinding(findings.length, {
            severity: 'WARNING',
            evidenceBasis: 'confirmed',
            category: 'Scan Order',
            location: `${file.name} / Line ${writes[1].line} / Tag: ${tag}`,
            title: `Multiple writes (double-coil pattern) to "${tag}"`,
            description: `"${tag}" is assigned across ${writes.length} locations (${lineList}). Last-write-wins behavior in cyclic scan execution can silently override earlier interlock branches.`,
            recommendation: `Consolidate all conditions into a single assignment for "${tag}" at the end of the routine.`,
            safetyFlag: false,
          })
        );
      }

      if (
        setTrueWrites.length > 0 &&
        resetFalseWrites.length === 0 &&
        /(LATCH|FAULT|FAIL|ALARM|ALM|TRIP|JAM)/i.test(tag)
      ) {
        const firstSet = setTrueWrites[0];
        findings.push(
          makeFinding(findings.length, {
            severity: 'WARNING',
            evidenceBasis: 'confirmed',
            category: 'Interlock',
            location: `${file.name} / Line ${firstSet.line} / Tag: ${tag}`,
            title: `Latched fault/alarm "${tag}" is never cleared in this file`,
            description: `Line ${firstSet.line} latches "${tag}" to TRUE/1, but no matching FALSE/0 reset assignment appears anywhere in ${file.name}.`,
            recommendation: `Verify a manual Fault Reset path clears "${tag}" once the underlying condition returns healthy (avoid auto-resetting critical faults).`,
            codeFix: `IF <Fault_Reset_PB> AND NOT <Fault_Condition> THEN\n    ${tag} := FALSE;\nEND_IF;`,
            safetyFlag: false,
          })
        );
      }
    }
  }

  return findings;
}

function runTagAuditOffline(files: ArtifactFile[]): Finding[] {
  const findings: Finding[] = [];
  const csvFiles = files.filter((f) => f.name.toLowerCase().endsWith('.csv') || f.role === 'tags');
  const companionLogic = files
    .filter((f) => !csvFiles.includes(f))
    .map((f) => f.content)
    .join('\n');

  for (const file of csvFiles) {
    const rows = parseCsvRows(file.content);
    if (rows.length < 2) continue;

    const header = rows[0].map((h) => h.toLowerCase());
    const idxTag = header.findIndex((h) => h.includes('tag'));
    const idxAddr = header.findIndex((h) => h.includes('addr') || h.includes('alias') || h.includes('io'));
    const idxDesc = header.findIndex((h) => h.includes('desc') || h.includes('comment'));
    const idxUsed = header.findIndex((h) => h.includes('used'));

    if (idxTag === -1) continue;

    const addrMap = new Map<string, Array<{ tag: string; line: number }>>();
    const prefixCounts = new Map<string, number>();

    rows.slice(1).forEach((row, rIdx) => {
      const lineNum = rIdx + 2;
      const tag = row[idxTag] || '';
      if (!tag) return;

      const prefixMatch = tag.match(/^([A-Za-z0-9]+_)/);
      if (prefixMatch) {
        prefixCounts.set(prefixMatch[1], (prefixCounts.get(prefixMatch[1]) ?? 0) + 1);
      }

      if (idxAddr !== -1 && row[idxAddr]) {
        const addr = row[idxAddr];
        const list = addrMap.get(addr) ?? [];
        list.push({ tag, line: lineNum });
        addrMap.set(addr, list);
      }

      if (idxDesc !== -1 && !(row[idxDesc] || '').trim()) {
        findings.push(
          makeFinding(findings.length, {
            severity: 'INFO',
            evidenceBasis: 'confirmed',
            category: 'Tag Audit',
            location: `${file.name} / Line ${lineNum} / Tag: ${tag}`,
            title: `Missing description on tag "${tag}"`,
            description: `Tag "${tag}" (row ${lineNum}) has an empty Description/Comment field, slowing offline troubleshooting and FAT/SAT review.`,
            recommendation: `Add a concise functional description including engineering units (e.g., ft, GPM, bar, °C) or active-state polarity.`,
            safetyFlag: false,
          })
        );
      }

      const usedCell = idxUsed !== -1 ? (row[idxUsed] || '').toLowerCase() : '';
      const explicitlyUnused = usedCell === 'no' || usedCell === 'false' || usedCell === '0';
      const unusedInCompanion =
        usedCell === '' &&
        companionLogic.trim().length > 0 &&
        !new RegExp(`\\b${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(companionLogic);

      if (explicitlyUnused || unusedInCompanion) {
        findings.push(
          makeFinding(findings.length, {
            severity: 'WARNING',
            evidenceBasis: 'confirmed',
            category: 'Tag Audit',
            location: `${file.name} / Line ${lineNum} / Tag: ${tag}`,
            title: `Orphaned / unused tag "${tag}"`,
            description: explicitlyUnused
              ? `Row ${lineNum} marks "${tag}" as UsedInLogic = ${row[idxUsed]}. Unused tags clutter controller databases and may indicate leftover commissioning flags.`
              : `Tag "${tag}" was not referenced in the loaded companion logic file.`,
            recommendation: /TEMP|DEBUG|BYPASS/i.test(tag)
              ? `Remove leftover temporary/debug tag "${tag}" after verifying it is not bound to an HMI faceplate or external historian.`
              : `Confirm whether "${tag}" is spare/reserved for future I/O or remove it during tag cleanup.`,
            safetyFlag: false,
          })
        );
      }
    });

    // Duplicate physical I/O addresses
    for (const [addr, list] of addrMap.entries()) {
      if (list.length > 1) {
        const names = list.map((i) => `${i.tag} (L${i.line})`).join(', ');
        findings.push(
          makeFinding(findings.length, {
            severity: 'CRITICAL',
            evidenceBasis: 'io_map',
            category: 'Tag Audit',
            location: `${file.name} / Line ${list[1].line} / Address: ${addr}`,
            title: `Duplicate I/O address "${addr}" bound to ${list.length} tags`,
            description: `Physical address "${addr}" is mapped multiple times: ${names}. Conflicting aliases can cause unintended logic coupling and maintenance confusion.`,
            recommendation: `Retain one canonical tag mapped to "${addr}" and convert secondary tags into comments or explicit cross-references.`,
            safetyFlag: false,
          })
        );
      }
    }

    // Naming convention audit (dominant prefix + casing)
    const dominantPrefix = Array.from(prefixCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    rows.slice(1).forEach((row, rIdx) => {
      const lineNum = rIdx + 2;
      const tag = row[idxTag] || '';
      if (!tag) return;
      const hasLower = /[a-z]/.test(tag);
      const hasUpper = /[A-Z]/.test(tag);
      const hasVague = /(?:_dup|_tmp|temp_debug)/i.test(tag);

      if (hasVague || (hasLower && !hasUpper && dominantPrefix && dominantPrefix === dominantPrefix.toUpperCase())) {
        const suggested = `${dominantPrefix}${tag.replace(/[^A-Za-z0-9_]/g, '').toUpperCase().replace(/_DUP$/i, '')}`;
        findings.push(
          makeFinding(findings.length, {
            severity: 'WARNING',
            evidenceBasis: 'inferred',
            category: 'Tag Audit',
            location: `${file.name} / Line ${lineNum} / Tag: ${tag}`,
            title: `Naming convention mismatch on "${tag}"`,
            description: `Tag "${tag}" deviates from the dominant "${dominantPrefix || 'UPPER_SNAKE'}" naming pattern or contains a vague/duplicate suffix.`,
            recommendation: `Standardize to "${suggested}" to keep controller exports consistent across PLC and HMI tag databases.`,
            safetyFlag: false,
          })
        );
      }
    });
  }

  return findings;
}

function runAlarmRationalizerOffline(files: ArtifactFile[]): {
  findings: Finding[];
  alarmMetrics?: AlarmMetrics;
} {
  const findings: Finding[] = [];
  const csvFiles = files.filter((f) => f.name.toLowerCase().endsWith('.csv') || f.role === 'alarm_csv');
  if (csvFiles.length === 0) return { findings };

  const metrics: AlarmMetrics = {
    totalAlarms: 0,
    priorityCounts: { critical: 0, high: 0, medium: 0, low: 0, other: 0 },
    zeroDelayCount: 0,
    zeroDeadbandCount: 0,
    autoAckCount: 0,
    chatteringTags: [],
    floodDetected: false,
    maxAlarmsIn10Min: 0,
  };

  const eventTimestamps: Array<{ ts: number; tag: string }> = [];

  for (const file of csvFiles) {
    const rows = parseCsvRows(file.content);
    if (rows.length < 2) continue;

    const header = rows[0].map((h) => h.toLowerCase());
    const idxTag = header.findIndex((h) => h.includes('tag'));
    const idxPri = header.findIndex((h) => h.includes('priority'));
    const idxDelay = header.findIndex((h) => h.includes('delay'));
    const idxDeadband = header.findIndex((h) => h.includes('deadband'));
    const idxMsg = header.findIndex((h) => h.includes('message') || h.includes('text'));
    const idxAutoAck = header.findIndex((h) => h.includes('autoack'));
    const idxTs = header.findIndex((h) => h.includes('time'));
    const idxEvent = header.findIndex((h) => h.includes('event'));

    rows.slice(1).forEach((row, rIdx) => {
      const lineNum = rIdx + 2;
      const tag = idxTag !== -1 ? row[idxTag] || `Row_${lineNum}` : `Row_${lineNum}`;
      const evType = idxEvent !== -1 ? (row[idxEvent] || '').toLowerCase() : '';
      const isAlarmEvent = idxEvent === -1 || evType.includes('alarm') || evType.includes('fault');
      if (!isAlarmEvent) return;

      metrics.totalAlarms += 1;

      if (idxPri !== -1) {
        const pri = (row[idxPri] || '').toLowerCase();
        if (pri.includes('crit')) metrics.priorityCounts.critical += 1;
        else if (pri.includes('high')) metrics.priorityCounts.high += 1;
        else if (pri.includes('med')) metrics.priorityCounts.medium += 1;
        else if (pri.includes('low')) metrics.priorityCounts.low += 1;
        else metrics.priorityCounts.other += 1;
      } else {
        metrics.priorityCounts.other += 1;
      }

      if (idxDelay !== -1) {
        const delay = Number(row[idxDelay]);
        if (!Number.isNaN(delay) && delay <= 0) {
          metrics.zeroDelayCount += 1;
          findings.push(
            makeFinding(findings.length, {
              severity: 'WARNING',
              evidenceBasis: 'confirmed',
              category: 'ISA-101',
              location: `${file.name} / Line ${lineNum} / Tag: ${tag}`,
              title: `Zero on-delay configured for "${tag}"`,
              description: `Alarm "${tag}" (row ${lineNum}) has Delay_Sec = ${row[idxDelay]}, exposing operators to nuisance/chattering transients.`,
              recommendation: `Apply an ISA-18.2 on-delay (typically 2–10 s for discrete/process alarms) unless instantaneous annunciation is required.`,
              safetyFlag: false,
            })
          );
        }
      }

      if (idxDeadband !== -1) {
        const db = Number(row[idxDeadband]);
        if (!Number.isNaN(db) && db <= 0) {
          metrics.zeroDeadbandCount += 1;
          if (/LEVEL|FLOW|PRESS|TEMP|SPEED|AI_/i.test(tag)) {
            findings.push(
              makeFinding(findings.length, {
                severity: 'WARNING',
                evidenceBasis: 'confirmed',
                category: 'ISA-101',
                location: `${file.name} / Line ${lineNum} / Tag: ${tag}`,
                title: `Missing analog deadband on "${tag}"`,
                description: `Analog process alarm "${tag}" has Deadband = ${row[idxDeadband]}, causing repeated clear/re-trigger chatter near setpoint.`,
                recommendation: `Add a hysteresis deadband (typically 1–3% of span) before commissioning.`,
                safetyFlag: false,
              })
            );
          }
        }
      }

      if (idxAutoAck !== -1 && /^yes|true|1$/i.test(row[idxAutoAck] || '')) {
        metrics.autoAckCount += 1;
        findings.push(
          makeFinding(findings.length, {
            severity: 'INFO',
            evidenceBasis: 'confirmed',
            category: 'ISA-101',
            location: `${file.name} / Line ${lineNum} / Tag: ${tag}`,
            title: `Status/Auto-Ack alarm configured on "${tag}"`,
            description: `Row ${lineNum} enables AutoAck for "${tag}". Per ISA-18.2, events that require no operator action should be logged as status events rather than alarms.`,
            recommendation: `Reclassify normal status transitions (e.g., Pump Started, Heartbeat) as journaled events to prevent alarm fatigue.`,
            safetyFlag: false,
          })
        );
      }

      if (idxMsg !== -1 && row[idxMsg]) {
        const msg = row[idxMsg];
        const lacksAction = !/(CHECK|VERIFY|INSPECT|RESET|CALL|REDUCE|OPEN|CLOSE|NOTIFY)/i.test(msg);
        if (lacksAction) {
          findings.push(
            makeFinding(findings.length, {
              severity: 'INFO',
              evidenceBasis: 'inferred',
              category: 'ISA-101',
              location: `${file.name} / Line ${lineNum} / Tag: ${tag}`,
              title: `Alarm message lacks actionable operator guidance`,
              description: `Message "${msg}" states a condition without instructing the operator what to verify or do next.`,
              recommendation: `Rewrite in mixed case with consequence + immediate action (e.g., "Pump 1 fail to start — verify VFD fault & MCC breaker").`,
              safetyFlag: false,
            })
          );
        }
      }

      if (idxTs !== -1 && row[idxTs]) {
        const ts = Date.parse(row[idxTs]);
        if (!Number.isNaN(ts)) {
          eventTimestamps.push({ ts, tag });
        }
      }
    });
  }

  // Compute chattering & 10-min alarm flood windows
  if (eventTimestamps.length > 0) {
    eventTimestamps.sort((a, b) => a.ts - b.ts);
    const windowMs = 10 * 60 * 1000;
    const tagCounts = new Map<string, number>();
    let left = 0;
    for (let right = 0; right < eventTimestamps.length; right++) {
      while (eventTimestamps[right].ts - eventTimestamps[left].ts > windowMs) {
        left++;
      }
      const winCount = right - left + 1;
      if (winCount > metrics.maxAlarmsIn10Min) {
        metrics.maxAlarmsIn10Min = winCount;
      }
      const tag = eventTimestamps[right].tag;
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }

    metrics.floodDetected = metrics.maxAlarmsIn10Min >= 10;
    metrics.chatteringTags = Array.from(tagCounts.entries())
      .filter(([, count]) => count >= 3)
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count);

    if (metrics.floodDetected) {
      findings.push(
        makeFinding(findings.length, {
          severity: 'CRITICAL',
          evidenceBasis: 'confirmed',
          category: 'ISA-101',
          location: 'Alarm History / 10-Min Window',
          title: `ISA-18.2 alarm flood detected (${metrics.maxAlarmsIn10Min} alarms / 10 min)`,
          description: `Peak alarm rate reached ${metrics.maxAlarmsIn10Min} alarms inside a 10-minute window (ISA-18.2 flood threshold is >= 10 alarms/10 min).`,
          recommendation: `Investigate consequential/first-out suppression and review alarm shelving rules.`,
          safetyFlag: false,
        })
      );
    }

    for (const chat of metrics.chatteringTags) {
      findings.push(
        makeFinding(findings.length, {
          severity: 'WARNING',
          evidenceBasis: 'confirmed',
          category: 'ISA-101',
          location: `Alarm History / Tag: ${chat.tag}`,
          title: `Chattering alarm detected on "${chat.tag}" (${chat.count} events)`,
          description: `Tag "${chat.tag}" fired ${chat.count} times in the loaded history log.`,
          recommendation: `Add on/off delay filtering or widen deadband for "${chat.tag}".`,
          safetyFlag: false,
        })
      );
    }
  }

  // Priority inflation check (ISA-18.2 target: Critical <= 5%, High <= 15%)
  if (metrics.totalAlarms > 0 && metrics.priorityCounts.critical + metrics.priorityCounts.high > 0) {
    const critPct = Math.round((metrics.priorityCounts.critical / metrics.totalAlarms) * 100);
    const highPct = Math.round((metrics.priorityCounts.high / metrics.totalAlarms) * 100);
    if (critPct > 15 || critPct + highPct > 40) {
      findings.push(
        makeFinding(findings.length, {
          severity: 'CRITICAL',
          evidenceBasis: 'confirmed',
          category: 'ISA-101',
          location: 'Alarm Priority Distribution',
          title: `Priority inflation: ${critPct}% Critical / ${highPct}% High`,
          description: `${metrics.priorityCounts.critical} of ${metrics.totalAlarms} alarms are marked Critical (${critPct}%) and ${metrics.priorityCounts.high} High (${highPct}%). ISA-18.2 recommends <= 5% Critical and <= 15% High so urgent operator actions remain distinguishable.`,
          recommendation: `Re-score alarms by severity of consequences and available operator response time.`,
          safetyFlag: false,
        })
      );
    }
  }

  return {
    findings,
    alarmMetrics: metrics.totalAlarms > 0 ? metrics : undefined,
  };
}

function runCrossVendorOffline(
  files: ArtifactFile[],
  sourceVendor: VendorPlatform,
  targetVendor: VendorPlatform
): {
  translatedCode: string;
  score: 'Low' | 'Medium' | 'High';
  estimatedEffort: string;
  dependencies: string[];
  dialectNotes: string[];
  instructionMappings: InstructionMapping[];
  findings: Finding[];
} {
  const combined = files.map((f) => f.content).join('\n');
  const dependencies: string[] = [];
  const instructionMappings: InstructionMapping[] = [];
  const dialectNotes: string[] = [
    'Deterministic offline syntax draft only — verify data types, timer bases, and scan behavior inside the target vendor IDE.',
  ];
  const findings: Finding[] = [];

  if (/\bTONR\b/i.test(combined)) {
    dependencies.push('Rockwell retentive timer (TONR) struct (.PRE/.DN/.TimerEnable/.Reset)');
    instructionMappings.push({
      sourceInstruction: 'TONR / .PRE (ms) / .DN',
      targetInstruction: targetVendor === 'siemens_scl' ? 'TONR_TIME / PT := T#...ms / .Q' : 'TON / PT := T#...ms / .Q',
      caveat: 'Verify retentive vs. non-retentive behavior and preset time base (ms vs TIME literal).',
    });
  }
  if (/\bMSG\b/i.test(combined)) {
    dependencies.push('Vendor messaging instruction (MSG)');
    instructionMappings.push({
      sourceInstruction: 'MSG',
      targetInstruction: targetVendor === 'siemens_scl' ? 'TCON/TSEND or MB_CLIENT' : 'Platform comm FB',
      caveat: 'Requires full manual reconfiguration of IP paths, connection IDs, and timeout handling.',
    });
  }
  if (/1756-|4000\.0|16000\.0/.test(combined)) {
    dependencies.push('1756-IF8 / 4–20mA raw count scaling (4000..20000)');
    instructionMappings.push({
      sourceInstruction: '4000..20000 raw counts',
      targetInstruction: targetVendor === 'siemens_scl' ? 'NORM_X / SCALE_X (0..27648)' : 'SCALE block matching module range',
      caveat: 'Confirm target analog input card raw integer span before scaling.',
    });
  }
  if (/\b(INT_TO_REAL|DINT_TO_REAL|REAL_TO_INT)\b/i.test(combined)) {
    instructionMappings.push({
      sourceInstruction: 'INT_TO_REAL(...)',
      targetInstruction: targetVendor === 'siemens_scl' ? 'INT_TO_REAL(...)' : 'TO_REAL(...)',
      caveat: 'Check implicit overflow clamping and rounding differences between platforms.',
    });
  }

  let translated = combined;
  if (targetVendor === 'siemens_scl') {
    translated = translated
      .replace(/\.PRE\s*:=\s*(\d+);/gi, '.PT := T#$1ms;')
      .replace(/\.DN\b/gi, '.Q')
      .replace(/\.TimerEnable\s*:=/gi, '.IN :=')
      .replace(/:=\s*1\s*;/g, ':= TRUE;')
      .replace(/:=\s*0\s*;/g, ':= FALSE;');
  } else if (targetVendor === 'allen_bradley') {
    translated = translated
      .replace(/#([A-Za-z_][A-Za-z0-9_]*)/g, '$1')
      .replace(/\.PT\s*:=\s*T#(\d+)S;/gi, (_m, s) => `.PRE := ${Number(s) * 1000};`)
      .replace(/\.Q\b/gi, '.DN');
  }

  const score: 'Low' | 'Medium' | 'High' =
    dependencies.length >= 2 ? 'High' : dependencies.length === 1 ? 'Medium' : 'Low';
  const estimatedEffort =
    score === 'High'
      ? '4–8 hours manual rework & bench simulation'
      : score === 'Medium'
        ? '2–4 hours manual review & bench test'
        : '1–2 hours syntax verification & bench test';

  dependencies.forEach((dep) => {
    findings.push(
      makeFinding(findings.length, {
        severity: 'WARNING',
        evidenceBasis: 'confirmed',
        category: 'Lock-In',
        location: `${getVendorLabel(sourceVendor)} → ${getVendorLabel(targetVendor)}`,
        title: `Platform dependency: ${dep}`,
        description: `Detected vendor-specific construct "${dep}" requiring manual mapping during migration to ${getVendorLabel(targetVendor)}.`,
        recommendation: `Replace with target platform standard block and verify scan/retentive timing in simulation.`,
        safetyFlag: false,
      })
    );
  });

  // Also include static logic findings on source
  findings.push(...runLogicStaticAudit(files));

  return {
    translatedCode: `(* OFFLINE DETERMINISTIC DRAFT: ${getVendorLabel(sourceVendor)} -> ${getVendorLabel(targetVendor)} *)\n(* Review every timer base, data type, and I/O mapping in vendor IDE. *)\n\n${translated}`,
    score,
    estimatedEffort,
    dependencies,
    dialectNotes,
    instructionMappings,
    findings,
  };
}

function runTroubleshooterOffline(files: ArtifactFile[]) {
  const csvFiles = files.filter((f) => f.name.toLowerCase().endsWith('.csv') || f.role === 'alarm_csv');
  const logicFiles = files.filter((f) => !csvFiles.includes(f));
  const timelineCorrelation: Array<{
    timestampOrEvent: string;
    alarmOrTag: string;
    logicCorrelation: string;
  }> = [];
  const citedLocations: string[] = [];

  const logicLines = logicFiles.flatMap((f) =>
    f.content.split('\n').map((line, idx) => ({ file: f.name, lineNum: idx + 1, text: line }))
  );

  for (const csv of csvFiles) {
    const rows = parseCsvRows(csv.content);
    if (rows.length < 2) continue;
    const header = rows[0].map((h) => h.toLowerCase());
    const idxTs = header.findIndex((h) => h.includes('time'));
    const idxTag = header.findIndex((h) => h.includes('tag'));
    const idxMsg = header.findIndex((h) => h.includes('message'));

    rows.slice(1).forEach((row) => {
      const ts = idxTs !== -1 ? row[idxTs] : 'Event';
      const tag = idxTag !== -1 ? row[idxTag] : '';
      const msg = idxMsg !== -1 ? row[idxMsg] : '';
      const match = tag
        ? logicLines.find((l) => l.text.includes(tag))
        : undefined;
      if (match) {
        const loc = `${match.file} / Line ${match.lineNum}`;
        if (!citedLocations.includes(loc)) citedLocations.push(loc);
      }
      timelineCorrelation.push({
        timestampOrEvent: ts,
        alarmOrTag: tag || msg,
        logicCorrelation: match
          ? `Matched ${match.file} Line ${match.lineNum}: ${match.text.trim()}`
          : msg || 'No matching line in uploaded logic files.',
      });
    });
  }

  const staticFindings = runLogicStaticAudit(logicFiles);
  const topFault = staticFindings.find((f) => f.severity === 'CRITICAL') || staticFindings[0];

  return {
    findings: staticFindings,
    troubleshooter: {
      probableCause: topFault
        ? `${topFault.title} (${topFault.location}). ${topFault.description}`
        : timelineCorrelation.length > 0
          ? `Correlated ${timelineCorrelation.length} historian event(s) against uploaded logic. Inspect the earliest fault/alarm timestamp below.`
          : 'Upload an alarm/historian CSV alongside PLC logic for timestamped correlation.',
      citedLocations,
      whatToCheckFirst: [
        'Inspect the first Fault/Alarm row in the timeline below and verify physical field sensor/feedback state.',
        'Check controller minor/major fault logs and verify zero-guards or permissive interlocks listed in findings.',
        'Confirm VFD/starter auxiliary contact timing against debounce timer presets.',
      ],
      whatWasNotChecked: [
        'Live PLC tag values, forces, or online I/O states (offline read-only tool).',
        'External hardwired safety relays, E-stop circuits, or excluded safety POUs.',
        'Unuploaded indirect-addressed routines, AOIs, or know-how-protected blocks.',
      ],
      timelineCorrelation,
    },
  };
}

function runSopFdsOffline(files: ArtifactFile[], sopFocus: SopFocus) {
  const staticFindings = runLogicStaticAudit(files);
  const text = files.map((f) => f.content).join('\n');
  const boolTags = Array.from(
    new Set(text.match(/\b[A-Za-z_][A-Za-z0-9_]*(?:OK|READY|CMD|RUN|START|STOP|TRIP|FAULT|LATCH)\b/g) || [])
  ).slice(0, 10);

  const commissioningChecklist = boolTags.slice(0, 5).map((tag) => ({
    step: `Verify offline logic & field state for ${tag}`,
    verificationCriteria: `Confirm wiring, polarity, and interlock behavior for ${tag} in vendor IDE (${sopFocus}).`,
    expectedState: /TRIP|FAULT|LATCH/i.test(tag) ? 'FALSE during healthy idle' : 'Matches schematic/control narrative',
    safetyNote: 'Validate any hardwired safety interlocks independently per IEC 61508 / ISO 13849.',
  }));

  const scenarioTestPlan = staticFindings.slice(0, 4).map((f, idx) => ({
    scenarioId: `TST-${String(idx + 1).padStart(2, '0')}`,
    scenarioName: `${f.title} (not simulated or hardware-tested)`,
    inputsToToggle: f.location,
    expectedTagStates: 'Verify safe de-energized/alarm state per control narrative',
    passCriteria: f.recommendation,
  }));

  if (scenarioTestPlan.length === 0) {
    scenarioTestPlan.push({
      scenarioId: 'TST-01',
      scenarioName: 'Normal Startup / Stop Sequence (not simulated or hardware-tested)',
      inputsToToggle: boolTags.slice(0, 3).join(', ') || 'Start PB / Ready Permissive',
      expectedTagStates: 'Run command energizes only when all permissives are TRUE',
      passCriteria: 'Output drops immediately upon Stop or Ready loss.',
    });
  }

  return {
    findings: staticFindings,
    sopFds: {
      systemOverview: `Offline deterministic ${sopFocus} draft generated from ${files.length} file(s) and ${boolTags.length} key control tag(s). Not simulated or hardware-tested.`,
      commissioningChecklist,
      scenarioTestPlan,
      troubleshootingGuide: staticFindings.slice(0, 4).map((f) => ({
        symptom: f.title,
        probableCause: f.description,
        plcTagsToVerify: f.location,
        correctiveAction: f.recommendation,
      })),
    },
  };
}

export function runOfflineDeterministicAnalysis(params: {
  mode: ToolMode;
  files: ArtifactFile[];
  safetyGuard: SafetyGuardResult;
  sourceVendor: VendorPlatform;
  targetVendor: VendorPlatform;
  sopFocus: SopFocus;
}): AnalysisResponse {
  const { mode, files, safetyGuard, sourceVendor, targetVendor, sopFocus } = params;
  const safeFiles = safetyGuard.processedFiles.filter((f) => f.content.trim().length > 0);

  if (mode === 'tag_audit') {
    const findings = runTagAuditOffline(safeFiles);
    return finalizeResponse(
      mode,
      `Local Tag & I/O Audit inspected ${safeFiles.length} file(s) completely offline and detected ${findings.length} finding(s) (duplicates, orphans, missing descriptions, and naming checks).`,
      findings,
      safetyGuard
    );
  }

  if (mode === 'hmi_alarm') {
    const { findings, alarmMetrics } = runAlarmRationalizerOffline(safeFiles);
    return finalizeResponse(
      mode,
      alarmMetrics
        ? `Local ISA-18.2 Alarm Rationalizer scanned ${alarmMetrics.totalAlarms} alarm record(s) offline (${alarmMetrics.priorityCounts.critical} Critical, ${alarmMetrics.priorityCounts.high} High, ${alarmMetrics.zeroDelayCount} zero-delay, ${alarmMetrics.zeroDeadbandCount} zero-deadband).`
        : `Local Alarm Rationalizer completed offline with ${findings.length} finding(s). Upload an alarm CSV for full ISA-18.2 priority & flood metrics.`,
      findings,
      safetyGuard,
      { alarmMetrics }
    );
  }

  if (mode === 'cross_vendor') {
    const cv = runCrossVendorOffline(safeFiles, sourceVendor, targetVendor);
    return finalizeResponse(
      mode,
      `Offline Cross-Vendor scan mapped ${getVendorLabel(sourceVendor)} → ${getVendorLabel(targetVendor)} (${cv.score} lock-in, ${cv.dependencies.length} platform dependenc${cv.dependencies.length === 1 ? 'y' : 'ies'}).`,
      cv.findings,
      safetyGuard,
      {
        translatedCode: cv.translatedCode,
        lockInReport: {
          score: cv.score,
          estimatedEffort: cv.estimatedEffort,
          dependencies: cv.dependencies,
        },
        sourceVendor: getVendorLabel(sourceVendor),
        targetVendor: getVendorLabel(targetVendor),
        dialectNotes: cv.dialectNotes,
        instructionMappings: cv.instructionMappings,
      }
    );
  }

  if (mode === 'troubleshooter') {
    const ts = runTroubleshooterOffline(safeFiles);
    return finalizeResponse(
      mode,
      `Offline Troubleshooter correlated ${ts.troubleshooter.timelineCorrelation.length} historian event(s) with ${ts.findings.length} deterministic logic finding(s).`,
      ts.findings,
      safetyGuard,
      { troubleshooter: ts.troubleshooter }
    );
  }

  if (mode === 'sop_fds') {
    const sop = runSopFdsOffline(safeFiles, sopFocus);
    return finalizeResponse(
      mode,
      `Offline SOP/FDS generator created ${sop.sopFds.commissioningChecklist.length} checklist step(s) and ${sop.sopFds.scenarioTestPlan.length} draft test scenario(s).`,
      sop.findings,
      safetyGuard,
      { sopFds: sop.sopFds }
    );
  }

  // Default: logic_review
  const findings = runLogicStaticAudit(safeFiles);
  return finalizeResponse(
    mode,
    findings.length > 0
      ? `Local static logic review scanned ${safeFiles.length} file(s) offline and flagged ${findings.length} deterministic issue(s). Run AI Deep Review when online for full semantic & interlock reasoning.`
      : `Local static logic review found no deterministic syntax traps across ${safeFiles.length} file(s). This does not mean the logic is verified—run AI Deep Review or simulate in your vendor IDE.`,
    findings,
    safetyGuard
  );
}
