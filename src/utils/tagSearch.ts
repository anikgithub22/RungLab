import type { ArtifactFile } from '../types/workbench';

export type TagRefKind = 'write' | 'read' | 'decl' | 'csv' | 'comment';

export interface TagOccurrence {
  fileId: string;
  fileName: string;
  lineNumber: number;
  lineText: string;
  kind: TagRefKind;
}

export interface TagSearchOptions {
  caseSensitive?: boolean;
  wholeWord?: boolean;
  maxResults?: number;
}

export interface TagSearchSummary {
  query: string;
  totalMatches: number;
  writeCount: number;
  readCount: number;
  declCount: number;
  csvCount: number;
  fileCount: number;
  occurrences: TagOccurrence[];
  truncated: boolean;
}

const IEC_KEYWORDS = new Set([
  'IF', 'THEN', 'ELSIF', 'ELSE', 'END_IF', 'CASE', 'OF', 'END_CASE',
  'FOR', 'TO', 'BY', 'DO', 'END_FOR', 'WHILE', 'END_WHILE', 'REPEAT',
  'UNTIL', 'END_REPEAT', 'EXIT', 'RETURN', 'VAR', 'VAR_INPUT', 'VAR_OUTPUT',
  'VAR_IN_OUT', 'VAR_TEMP', 'VAR_GLOBAL', 'VAR_STAT', 'END_VAR', 'PROGRAM',
  'END_PROGRAM', 'FUNCTION', 'END_FUNCTION', 'FUNCTION_BLOCK',
  'END_FUNCTION_BLOCK', 'CONFIGURATION', 'END_CONFIGURATION', 'TYPE',
  'END_TYPE', 'STRUCT', 'END_STRUCT', 'AND', 'OR', 'XOR', 'NOT', 'MOD',
  'TRUE', 'FALSE', 'BOOL', 'BYTE', 'WORD', 'DWORD', 'LWORD', 'SINT', 'INT',
  'DINT', 'LINT', 'USINT', 'UINT', 'UDINT', 'ULINT', 'REAL', 'LREAL',
  'TIME', 'DATE', 'TOD', 'DT', 'STRING', 'WSTRING', 'ARRAY', 'CONSTANT',
  'RETAIN', 'PERSISTENT', 'AT', 'BEGIN', 'END', 'NULL', 'VOID',
  'TON', 'TOF', 'TP', 'CTU', 'CTD', 'CTUD', 'R_TRIG', 'F_TRIG', 'SR', 'RS',
  'XML', 'VERSION', 'ENCODING', 'UTF', 'NAME', 'VALUE', 'DESCRIPTION',
  'ROUTINE', 'RUNG', 'COMMENT', 'TAG', 'DATATYPE', 'LOCAL', 'MODULE',
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function classifyOccurrence(
  line: string,
  tagPattern: RegExp,
  isCsv: boolean
): TagRefKind {
  const trimmed = line.trim();
  if (isCsv) return 'csv';

  if (
    trimmed.startsWith('//') ||
    trimmed.startsWith('(*') ||
    trimmed.startsWith('<!--')
  ) {
    return 'comment';
  }

  // Strip trailing // comment before checking code writes/reads
  const codePart = trimmed.split('//')[0] ?? trimmed;
  const tagSrc = tagPattern.source;
  const flags = tagPattern.flags.replace('g', '');

  // ST assignment write: Tag := ...  or Tag[i] := ...
  const stWriteRe = new RegExp(`(?:^|[;\\s(])${tagSrc}(?:\\[[^\\]]*\\])?\\s*:=`, flags);
  if (stWriteRe.test(codePart)) return 'write';

  // Ladder coil / latch / move destination writes
  const ladderWriteRe = new RegExp(`\\b(?:OTE|OTL|OTU|RES)\\s*\\(\\s*${tagSrc}\\b`, `${flags.includes('i') ? 'i' : ''}`);
  if (ladderWriteRe.test(codePart)) return 'write';

  // Declaration: Tag : BOOL / INT / REAL / TON ...
  const declRe = new RegExp(`^\\s*${tagSrc}\\s*:\\s*[A-Za-z_]`, flags);
  if (declRe.test(codePart)) return 'decl';

  return 'read';
}

export function searchTagReferences(
  files: ArtifactFile[],
  rawQuery: string,
  options: TagSearchOptions = {}
): TagSearchSummary {
  const query = rawQuery.trim().slice(0, 128);
  if (!query || files.length === 0) {
    return {
      query,
      totalMatches: 0,
      writeCount: 0,
      readCount: 0,
      declCount: 0,
      csvCount: 0,
      fileCount: 0,
      occurrences: [],
      truncated: false,
    };
  }

  const caseSensitive = options.caseSensitive ?? false;
  const wholeWord = options.wholeWord ?? false;
  const maxResults = options.maxResults ?? 200;

  const escaped = escapeRegex(query);
  const patternStr = wholeWord
    ? `(?<![A-Za-z0-9_.])${escaped}(?![A-Za-z0-9_.])`
    : escaped;
  const regex = new RegExp(patternStr, caseSensitive ? '' : 'i');

  const occurrences: TagOccurrence[] = [];
  const matchedFileIds = new Set<string>();
  let totalMatches = 0;
  let writeCount = 0;
  let readCount = 0;
  let declCount = 0;
  let csvCount = 0;
  let truncated = false;

  for (const file of files) {
    if (!file.content) continue;
    const isCsv = file.name.toLowerCase().endsWith('.csv');
    const lines = file.content.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!regex.test(line)) continue;

      totalMatches++;
      matchedFileIds.add(file.id);
      const kind = classifyOccurrence(line, regex, isCsv);
      if (kind === 'write') writeCount++;
      else if (kind === 'read') readCount++;
      else if (kind === 'decl') declCount++;
      else if (kind === 'csv') csvCount++;

      if (occurrences.length < maxResults) {
        occurrences.push({
          fileId: file.id,
          fileName: file.name,
          lineNumber: i + 1,
          lineText: line.trim() || '(blank)',
          kind,
        });
      } else {
        truncated = true;
      }
    }
  }

  return {
    query,
    totalMatches,
    writeCount,
    readCount,
    declCount,
    csvCount,
    fileCount: matchedFileIds.size,
    occurrences,
    truncated,
  };
}

/**
 * Mines likely PLC tag names from loaded logic and CSV artifacts so engineers
 * can pin tags onto their Watchlist with one click.
 */
export function extractCandidateTags(
  files: ArtifactFile[],
  limit: number = 14
): string[] {
  const counts = new Map<string, number>();

  for (const file of files) {
    if (!file.content) continue;
    const matches = file.content.match(/\b[A-Za-z][A-Za-z0-9_]{2,36}\b/g);
    if (!matches) continue;
    for (const token of matches) {
      const upper = token.toUpperCase();
      if (IEC_KEYWORDS.has(upper)) continue;
      // Prefer realistic PLC tags (underscores, digits, or mixed-case CamelCase)
      const looksLikeTag =
        token.includes('_') ||
        /\d/.test(token) ||
        /[a-z][A-Z]/.test(token);
      if (!looksLikeTag) continue;
      if (/^(?:https?|UTF|BOOL|DINT|REAL|T#\d)/i.test(token)) continue;
      counts.set(token, (counts.get(token) ?? 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([tag]) => tag);
}
