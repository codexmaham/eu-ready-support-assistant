import { detectCards } from './card.detector';
import { detectEmails } from './email.detector';
import { detectIbans } from './iban.detector';
import { detectIps } from './ip.detector';
import { detectNames } from './name.detector';
import { detectPhones } from './phone.detector';
import type { Detector, PiiMatch, PiiType } from './types';

const DETECTORS: ReadonlyArray<{ type: PiiType; detect: Detector; priority: number }> = [
  { type: 'EMAIL', detect: detectEmails, priority: 0 },
  { type: 'IBAN', detect: detectIbans, priority: 1 },
  { type: 'CARD', detect: detectCards, priority: 2 },
  { type: 'IP', detect: detectIps, priority: 3 },
  { type: 'PHONE', detect: detectPhones, priority: 4 },
  { type: 'NAME', detect: detectNames, priority: 5 },
];

export type RedactionCounts = Partial<Record<PiiType, number>>;

export type RedactionResult = {
  text: string;
  redacted: boolean;
  /** Distinct values per type. Never the values themselves. */
  counts: RedactionCounts;
  total: number;
};

export type RedactOptions = {
  types?: readonly PiiType[];
};

/** All matches, overlaps resolved: earlier start wins, then higher priority, then longer. */
export function findPii(text: string, options: RedactOptions = {}): PiiMatch[] {
  const wanted = new Set(options.types ?? DETECTORS.map((detector) => detector.type));
  const candidates: Array<PiiMatch & { priority: number }> = [];
  for (const detector of DETECTORS) {
    if (!wanted.has(detector.type)) {
      continue;
    }
    for (const match of detector.detect(text)) {
      candidates.push({ ...match, priority: detector.priority });
    }
  }
  candidates.sort(
    (a, b) => a.priority - b.priority || a.start - b.start || b.end - b.start - (a.end - a.start),
  );
  const accepted: PiiMatch[] = [];
  for (const candidate of candidates) {
    const overlaps = accepted.some(
      (existing) => candidate.start < existing.end && existing.start < candidate.end,
    );
    if (!overlaps) {
      accepted.push({
        type: candidate.type,
        start: candidate.start,
        end: candidate.end,
        value: candidate.value,
      });
    }
  }
  return accepted.sort((a, b) => a.start - b.start);
}

function normalizeValue(type: PiiType, value: string): string {
  if (type === 'EMAIL' || type === 'NAME') {
    return value.toLowerCase();
  }
  if (type === 'IP') {
    return value.toLowerCase();
  }
  return value.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
}

/**
 * Replaces personal data with typed placeholders such as `[EMAIL_1]`.
 * The same value gets the same placeholder within one text. The mapping is
 * not returned or stored, so a redacted question cannot be reversed by this app.
 */
export function redactPii(text: string, options: RedactOptions = {}): RedactionResult {
  const matches = findPii(text, options);
  if (matches.length === 0) {
    return { text, redacted: false, counts: {}, total: 0 };
  }
  const seen = new Map<string, string>();
  const perType = new Map<PiiType, number>();
  let output = '';
  let cursor = 0;
  for (const match of matches) {
    const key = `${match.type}:${normalizeValue(match.type, match.value)}`;
    let placeholder = seen.get(key);
    if (!placeholder) {
      const next = (perType.get(match.type) ?? 0) + 1;
      perType.set(match.type, next);
      placeholder = `[${match.type}_${next}]`;
      seen.set(key, placeholder);
    }
    output += text.slice(cursor, match.start) + placeholder;
    cursor = match.end;
  }
  output += text.slice(cursor);
  const counts: RedactionCounts = {};
  let total = 0;
  for (const [type, count] of perType) {
    counts[type] = count;
    total += count;
  }
  return { text: output, redacted: true, counts, total };
}

/**
 * High-precision subset used as the last line of defence on every log line.
 * Names and national phone formats are left out because they would mangle
 * ids and timestamps.
 */
export function scrubLogText(line: string): string {
  return redactPii(line, { types: ['EMAIL', 'IBAN', 'CARD'] }).text;
}
