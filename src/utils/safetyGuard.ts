import type {
  ArtifactFile,
  SafetyGuardFinding,
  SafetyGuardResult,
} from '../types/workbench';

interface IndicatorRule {
  label: string;
  regex: RegExp;
}

const SAFETY_INDICATOR_RULES: IndicatorRule[] = [
  { label: 'Class="Safety"', regex: /\bClass\s*=\s*["']Safety["']/i },
  { label: 'GuardLogix', regex: /\bGuardLogix\b/i },
  { label: 'F_ESTOP', regex: /\bF_ESTOP\b/i },
  { label: 'F-blocks', regex: /\bF[-_](?:blocks?|FB|DB|CPU|IO|SYS|ACK|SFDOOR)\b/i },
  { label: 'PLCopen SF_*', regex: /\bSF_[A-Za-z0-9_]+\b/ },
  { label: 'TwinSAFE', regex: /\bTwinSAFE\b/i },
];

const STANDARD_SAFETY_STATUS_BIT_REGEX =
  /\b([A-Za-z0-9_]*(?:EStop_OK|EStop_Safe|Safe_OK|Safety_OK|Safety_Healthy|Safety_Ready|Safe_Status|Safety_Status|Safe_Relay_OK|SafeZone_OK)[A-Za-z0-9_]*)\b/gi;

function findIndicators(text: string): string[] {
  const cleaned = text
    .replace(/<!--\s*\[RUNGLAB SAFETY GUARD:[\s\S]*?-->/g, '')
    .replace(/\(\*\s*\[RUNGLAB SAFETY GUARD:[\s\S]*?\*\)/g, '');
  const hits: string[] = [];
  for (const rule of SAFETY_INDICATOR_RULES) {
    if (rule.regex.test(cleaned)) {
      hits.push(rule.label);
    }
  }
  return hits;
}

function isSafetyHeaderOrBlock(blockText: string): string[] {
  return findIndicators(blockText);
}

function processXmlSafetyBlocks(
  file: ArtifactFile,
  excludedBlocks: SafetyGuardFinding[],
  allIndicators: Set<string>
): string {
  let content = file.content;

  // Match Studio 5000 L5X <Program ...>...</Program>, PLCopen <pou ...>...</pou>,
  // TwinCAT <TcPlcObject>...<POU ...>...</POU>, or <Task Type="SAFETY">...</Task>
  const xmlBlockRegex =
    /<(Program|pou|POU|Task|FB|SW\.Blocks\.FB)\b([^>]*)>([\s\S]*?)<\/\1>/gi;

  content = content.replace(
    xmlBlockRegex,
    (fullMatch, tagName: string, attrs: string, inner: string) => {
      const attrsIndicators = isSafetyHeaderOrBlock(`<${tagName} ${attrs}>`);
      const innerIndicators = isSafetyHeaderOrBlock(inner);
      const combined = Array.from(
        new Set([...attrsIndicators, ...innerIndicators])
      );

      // Check if explicitly marked Standard (e.g. Class="Standard") and only references a status bit
      const isExplicitStandard = /\bClass\s*=\s*["']Standard["']/i.test(attrs);
      const hasHardSafetyConstruct =
        attrsIndicators.length > 0 ||
        /\b(SF_[A-Za-z0-9_]+|F_ESTOP|TwinSAFE|GuardLogix|F[-_](?:blocks?|FB|DB|SYS))\b/i.test(
          inner
        );

      if (combined.length > 0 && (!isExplicitStandard || hasHardSafetyConstruct)) {
        const nameMatch =
          attrs.match(/\bName\s*=\s*["']([^"']+)["']/i) ||
          attrs.match(/\bname\s*=\s*["']([^"']+)["']/i);
        const blockName = nameMatch ? nameMatch[1] : `${tagName} block`;

        combined.forEach((ind) => allIndicators.add(ind));
        excludedBlocks.push({
          fileName: file.name,
          indicator: combined.join(', '),
          blockName,
          action: 'excluded',
          detail: `Excluded <${tagName}> "${blockName}" containing ${combined.join(', ')}.`,
        });

        return `<!-- [RUNGLAB SAFETY GUARD: Excluded safety-rated ${tagName} "${blockName}" — validate directly in vendor safety IDE] -->`;
      }

      return fullMatch;
    }
  );

  // If root controller tag mentions GuardLogix, record it without stripping standard child programs
  if (/\bGuardLogix\b/i.test(content)) {
    allIndicators.add('GuardLogix');
    content = content.replace(
      /\bProcessorType\s*=\s*["']([^"']*GuardLogix[^"']*)["']/gi,
      'ProcessorType="[SAFETY_CONTROLLER_REDACTED]"'
    );
  }

  return content;
}

function processStructuredTextSafetyBlocks(
  file: ArtifactFile,
  excludedBlocks: SafetyGuardFinding[],
  allIndicators: Set<string>
): string {
  const stPouRegex =
    /^(?:[ \t]*)(PROGRAM|FUNCTION_BLOCK|FUNCTION)\s+("?[\w.]+"?)([\s\S]*?)\bEND_\1\b/gim;

  let matchedAnyPou = false;
  let content = file.content.replace(
    stPouRegex,
    (fullMatch, pouType: string, pouName: string) => {
      matchedAnyPou = true;
      const indicators = isSafetyHeaderOrBlock(fullMatch);
      if (indicators.length > 0) {
        indicators.forEach((ind) => allIndicators.add(ind));
        excludedBlocks.push({
          fileName: file.name,
          indicator: indicators.join(', '),
          blockName: `${pouType} ${pouName}`,
          action: 'excluded',
          detail: `Excluded ${pouType} ${pouName} containing ${indicators.join(', ')}.`,
        });
        return `(* [RUNGLAB SAFETY GUARD: Excluded safety-rated ${pouType} ${pouName} — validate directly in vendor safety IDE] *)`;
      }
      return fullMatch;
    }
  );

  // If no formal PROGRAM/FUNCTION_BLOCK wrappers existed (or standalone safety lines remain)
  const remainingIndicators = findIndicators(content);
  if (remainingIndicators.length > 0) {
    const lines = content.split('\n');
    const keptLines: string[] = [];
    let strippedLineCount = 0;

    for (const line of lines) {
      const lineIndicators = findIndicators(line);
      if (lineIndicators.length > 0) {
        lineIndicators.forEach((ind) => allIndicators.add(ind));
        strippedLineCount += 1;
      } else {
        keptLines.push(line);
      }
    }

    if (strippedLineCount > 0) {
      excludedBlocks.push({
        fileName: file.name,
        indicator: remainingIndicators.join(', '),
        blockName: matchedAnyPou ? 'Standalone safety lines' : file.name,
        action: 'excluded',
        detail: `Excluded ${strippedLineCount} safety-rated line(s) matching ${remainingIndicators.join(', ')}.`,
      });
      content = [
        `(* [RUNGLAB SAFETY GUARD: Excluded ${strippedLineCount} safety-rated line(s) — validate directly in vendor safety IDE] *)`,
        ...keptLines,
      ].join('\n');
    }
  }

  return content;
}

function processCsvSafetyRows(
  file: ArtifactFile,
  excludedBlocks: SafetyGuardFinding[],
  allIndicators: Set<string>
): string {
  const lines = file.content.split('\n');
  if (lines.length === 0) return file.content;

  const kept: string[] = [];
  let strippedRows = 0;
  const hitIndicators = new Set<string>();

  lines.forEach((line, idx) => {
    if (idx === 0) {
      kept.push(line);
      return;
    }
    const rowIndicators = findIndicators(line);
    if (rowIndicators.length > 0) {
      strippedRows += 1;
      rowIndicators.forEach((ind) => {
        hitIndicators.add(ind);
        allIndicators.add(ind);
      });
    } else {
      kept.push(line);
    }
  });

  if (strippedRows > 0) {
    const indStr = Array.from(hitIndicators).join(', ');
    excludedBlocks.push({
      fileName: file.name,
      indicator: indStr,
      blockName: `${strippedRows} CSV row(s)`,
      action: 'excluded',
      detail: `Excluded ${strippedRows} safety-rated row(s) (${indStr}) from ${file.name}.`,
    });
  }

  return kept.join('\n');
}

function hasSubstantiveNonCommentCode(text: string): boolean {
  const withoutComments = text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\(\*[\s\S]*?\*\)/g, '')
    .replace(/\/\/.*$/gm, '')
    .trim();
  return withoutComments.length > 0;
}

export function runSafetyLogicGuard(files: ArtifactFile[]): SafetyGuardResult {
  const allIndicators = new Set<string>();
  const excludedBlocks: SafetyGuardFinding[] = [];
  const flaggedStandardRefs: SafetyGuardFinding[] = [];
  const processedFiles: ArtifactFile[] = [];

  for (const file of files) {
    const lower = file.name.toLowerCase();
    const isCsv = lower.endsWith('.csv');
    const isXml =
      lower.endsWith('.l5x') ||
      lower.endsWith('.xml') ||
      lower.endsWith('.tcpou') ||
      /^\s*<\?xml|<RSLogix5000Content|<project\b|<TcPlcObject/i.test(
        file.content
      );

    let sanitizedContent = file.content;

    if (isCsv) {
      sanitizedContent = processCsvSafetyRows(file, excludedBlocks, allIndicators);
    } else if (isXml) {
      sanitizedContent = processXmlSafetyBlocks(
        file,
        excludedBlocks,
        allIndicators
      );
      // Also check for any remaining inline safety indicators outside matched XML containers
      const leftover = findIndicators(sanitizedContent);
      if (leftover.length > 0) {
        sanitizedContent = processStructuredTextSafetyBlocks(
          { ...file, content: sanitizedContent },
          excludedBlocks,
          allIndicators
        );
      }
    } else {
      sanitizedContent = processStructuredTextSafetyBlocks(
        file,
        excludedBlocks,
        allIndicators
      );
    }

    // Check remaining standard logic for safety status bit references (keep & flag for manual review)
    const statusBitMatches = new Set<string>();
    let match: RegExpExecArray | null;
    STANDARD_SAFETY_STATUS_BIT_REGEX.lastIndex = 0;
    while ((match = STANDARD_SAFETY_STATUS_BIT_REGEX.exec(sanitizedContent)) !== null) {
      if (match[1]) {
        statusBitMatches.add(match[1]);
      }
    }

    if (statusBitMatches.size > 0 && excludedBlocks.length > 0) {
      const bitList = Array.from(statusBitMatches).slice(0, 6).join(', ');
      flaggedStandardRefs.push({
        fileName: file.name,
        indicator: 'Safety Status Bit',
        blockName: bitList,
        action: 'flagged_standard',
        detail: `Standard logic reads safety status bit(s) (${bitList}); retained in payload and flagged for manual interface review.`,
      });
    }

    processedFiles.push({
      ...file,
      content: sanitizedContent,
    });
  }

  const anySubstantiveLeft = processedFiles.some((f) =>
    hasSubstantiveNonCommentCode(f.content)
  );

  return {
    detected: excludedBlocks.length > 0 || allIndicators.size > 0,
    allContentExcluded:
      (excludedBlocks.length > 0 || allIndicators.size > 0) &&
      !anySubstantiveLeft,
    detectedIndicators: Array.from(allIndicators),
    excludedBlocks,
    flaggedStandardRefs,
    processedFiles,
  };
}
