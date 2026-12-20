import type {
  RedactedEntry,
  SanitizationResult,
  SanitizerSettings,
} from '../types/workbench';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const BUILTIN_PLANT_PATTERNS: RegExp[] = [
  /\b(?:[A-Z][a-zA-Z0-9-]*\s+){1,3}(?:Lift\s+Station|Pump\s+Station|Waterworks|Refinery|Substation|Plant|Facility|Mill|Terminal|Packaging\s+Line)(?:\s+#?\d+)?\b/g,
  /\b(?:Bldg|Building|Plant|Station|Site|Facility|Line|Zone)\s+#?[A-Z0-9-]+\b/g,
];

const IPV4_REGEX =
  /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\/\d{1,2}|:\d{1,5})?\b/g;

const MAC_REGEX = /\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b/g;

const EMAIL_REGEX =
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

export function sanitizeEngineeringText(
  rawText: string,
  settings: SanitizerSettings
): SanitizationResult {
  if (!settings.enabled || !rawText) {
    return {
      sanitizedText: rawText,
      totalRedacted: 0,
      ipCount: 0,
      emailCount: 0,
      plantCount: 0,
      prefixCount: 0,
      redactedEntries: [],
    };
  }

  let output = rawText;
  const entryMap = new Map<string, RedactedEntry>();

  let ipIndex = 0;
  let emailIndex = 0;
  let plantIndex = 0;
  let prefixIndex = 0;

  let ipCount = 0;
  let emailCount = 0;
  let plantCount = 0;
  let prefixCount = 0;

  const ipPlaceholderMap = new Map<string, string>();
  const emailPlaceholderMap = new Map<string, string>();
  const plantPlaceholderMap = new Map<string, string>();
  const prefixPlaceholderMap = new Map<string, string>();

  const recordMatch = (
    type: RedactedEntry['type'],
    original: string,
    placeholder: string
  ) => {
    const key = `${type}:${original}`;
    const existing = entryMap.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      entryMap.set(key, { type, original, placeholder, count: 1 });
    }
  };

  // 1. Mask Email addresses
  if (settings.maskEmails) {
    output = output.replace(EMAIL_REGEX, (match) => {
      const normalized = match.toLowerCase();
      let placeholder = emailPlaceholderMap.get(normalized);
      if (!placeholder) {
        emailIndex += 1;
        placeholder = `[REDACTED_EMAIL_${emailIndex}]`;
        emailPlaceholderMap.set(normalized, placeholder);
      }
      emailCount += 1;
      recordMatch('Email', match, placeholder);
      return placeholder;
    });
  }

  // 2. Mask IPv4 addresses (and MAC addresses) deterministically
  if (settings.maskIps) {
    output = output.replace(IPV4_REGEX, (match) => {
      let placeholder = ipPlaceholderMap.get(match);
      if (!placeholder) {
        ipIndex += 1;
        placeholder = `[REDACTED_IP_${ipIndex}]`;
        ipPlaceholderMap.set(match, placeholder);
      }
      ipCount += 1;
      recordMatch('IP', match, placeholder);
      return placeholder;
    });

    output = output.replace(MAC_REGEX, (match) => {
      let placeholder = ipPlaceholderMap.get(match);
      if (!placeholder) {
        ipIndex += 1;
        placeholder = `[REDACTED_MAC_${ipIndex}]`;
        ipPlaceholderMap.set(match, placeholder);
      }
      ipCount += 1;
      recordMatch('IP', match, placeholder);
      return placeholder;
    });
  }

  // 3. Mask user-defined plant names & heuristic facility names
  if (settings.maskPlantNames) {
    const customNames = settings.customPlantNames
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)
      .sort((a, b) => b.length - a.length);

    for (const plantName of customNames) {
      const regex = new RegExp(escapeRegex(plantName), 'gi');
      output = output.replace(regex, (match) => {
        const normalized = match.toLowerCase();
        let placeholder = plantPlaceholderMap.get(normalized);
        if (!placeholder) {
          plantIndex += 1;
          placeholder = `[REDACTED_PLANT_${plantIndex}]`;
          plantPlaceholderMap.set(normalized, placeholder);
        }
        plantCount += 1;
        recordMatch('Plant', match, placeholder);
        return placeholder;
      });
    }

    for (const pattern of BUILTIN_PLANT_PATTERNS) {
      output = output.replace(pattern, (match) => {
        if (match.startsWith('[REDACTED_')) return match;
        const normalized = match.toLowerCase();
        let placeholder = plantPlaceholderMap.get(normalized);
        if (!placeholder) {
          plantIndex += 1;
          placeholder = `[REDACTED_PLANT_${plantIndex}]`;
          plantPlaceholderMap.set(normalized, placeholder);
        }
        plantCount += 1;
        recordMatch('Plant', match, placeholder);
        return placeholder;
      });
    }
  }

  // 4. Mask user-defined tag prefixes while preserving the trailing signal name
  const prefixes = settings.customTagPrefixes
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length >= 2)
    .sort((a, b) => b.length - a.length);

  for (const prefix of prefixes) {
    const prefixRegex = new RegExp(
      `\\b${escapeRegex(prefix)}(?=[A-Za-z0-9_])`,
      'g'
    );
    output = output.replace(prefixRegex, (match) => {
      let placeholder = prefixPlaceholderMap.get(match);
      if (!placeholder) {
        prefixIndex += 1;
        placeholder = `SITE${prefixIndex}_`;
        prefixPlaceholderMap.set(match, placeholder);
      }
      prefixCount += 1;
      recordMatch('TagPrefix', match, placeholder);
      return placeholder;
    });
  }

  return {
    sanitizedText: output,
    totalRedacted: ipCount + emailCount + plantCount + prefixCount,
    ipCount,
    emailCount,
    plantCount,
    prefixCount,
    redactedEntries: Array.from(entryMap.values()),
  };
}

/**
 * Restores redacted placeholders back to their original local strings
 * purely in the browser for viewing or exporting usable vendor IDE fixes.
 * Never call this before sending payloads to backend APIs.
 */
export function desanitizeEngineeringText(
  text: string,
  entries: RedactedEntry[]
): string {
  if (!text || entries.length === 0) return text;
  let output = text;
  // Restore longest placeholders first to avoid partial overlap
  const sorted = [...entries].sort(
    (a, b) => b.placeholder.length - a.placeholder.length
  );
  for (const entry of sorted) {
    if (!entry.placeholder || !entry.original) continue;
    output = output.split(entry.placeholder).join(entry.original);
  }
  return output;
}

