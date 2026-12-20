import type { ArtifactFile } from '../types/workbench';

export interface ParsedCitation {
  fileId?: string;
  fileName?: string;
  lineNumber?: number;
}

/**
 * Extracts a target file and 1-based line number from finding citations such as:
 *   "main.st / Line 14 / Tag: Pump1_Start"
 *   "POU: Main / Line 22 / Rung 4"
 *   "alarms.csv / row 7 / Tag: HI_TEMP"
 *   "tag_map.csv:L12"
 */
export function parseLineCitation(
  location: string,
  files: ArtifactFile[]
): ParsedCitation {
  if (!location || files.length === 0) return {};

  const locLower = location.toLowerCase();

  // 1. Try matching an exact loaded file name inside the citation
  let matchedFile = files.find((f) =>
    locLower.includes(f.name.toLowerCase())
  );

  // Also try matching base name without extension (e.g., "POU: Main" -> "main.st")
  if (!matchedFile) {
    matchedFile = files.find((f) => {
      const base = f.name.replace(/\.[^.]+$/, '').toLowerCase();
      return base.length >= 3 && locLower.includes(base);
    });
  }

  // 2. Extract explicit line/row number
  let lineNumber: number | undefined;
  const lineMatch =
    location.match(/\b(?:line|row)\s*[:#]?\s*(\d+)\b/i) ??
    location.match(/:L(\d+)\b/i) ??
    location.match(/\bL(\d+)\b/);
  if (lineMatch) {
    const n = Number.parseInt(lineMatch[1], 10);
    if (Number.isFinite(n) && n >= 1) {
      lineNumber = n;
    }
  }

  // 3. Extract optional tag hint to search inside files if line number missing or file unknown
  const tagMatch = location.match(/\bTag:\s*([A-Za-z0-9_.\-]+)/i);
  const tagHint = tagMatch?.[1];

  if (!matchedFile && tagHint) {
    const foundByTag = files.find((f) => f.content.includes(tagHint));
    if (foundByTag) {
      matchedFile = foundByTag;
    }
  }

  if (matchedFile && lineNumber === undefined && tagHint) {
    const lines = matchedFile.content.split('\n');
    const idx = lines.findIndex((ln) => ln.includes(tagHint));
    if (idx >= 0) {
      lineNumber = idx + 1;
    }
  }

  // Fallback to first loaded file if we have a valid line number
  if (!matchedFile && lineNumber !== undefined && files[0]) {
    const firstLines = files[0].content.split('\n').length;
    if (lineNumber <= firstLines) {
      matchedFile = files[0];
    }
  }

  // Clamp line number within matched file bounds if known
  if (matchedFile && lineNumber !== undefined) {
    const maxLine = Math.max(1, matchedFile.content.split('\n').length);
    if (lineNumber > maxLine) {
      // Try finding tag in matchedFile before falling back to maxLine
      if (tagHint) {
        const idx = matchedFile.content
          .split('\n')
          .findIndex((ln) => ln.includes(tagHint));
        lineNumber = idx >= 0 ? idx + 1 : maxLine;
      } else {
        lineNumber = maxLine;
      }
    }
  }

  return {
    fileId: matchedFile?.id,
    fileName: matchedFile?.name,
    lineNumber,
  };
}

/**
 * Extracts a contextual snippet around a 1-based line number from source code
 * for side-by-side comparison against a suggested finding codeFix.
 */
export function extractSourceSnippet(
  content: string,
  centerLine: number,
  radius: number = 3
): { text: string; startLine: number } {
  const lines = content.split('\n');
  if (lines.length === 0) return { text: '', startLine: 1 };
  const clamped = Math.max(1, Math.min(lines.length, centerLine));
  const startIdx = Math.max(0, clamped - 1 - radius);
  const endIdx = Math.min(lines.length, clamped + radius);
  return {
    text: lines.slice(startIdx, endIdx).join('\n'),
    startLine: startIdx + 1,
  };
}
