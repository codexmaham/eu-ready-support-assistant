import type { PiiMatch } from './types';

/** Expected compact IBAN length per country (SEPA members plus a few others). */
export const IBAN_LENGTHS: Readonly<Record<string, number>> = {
  AD: 24, AT: 20, BE: 16, BG: 22, CH: 21, CY: 28, CZ: 24, DE: 22, DK: 18, EE: 20,
  ES: 24, FI: 18, FO: 18, FR: 27, GB: 22, GI: 23, GL: 18, GR: 27, HR: 21, HU: 28,
  IE: 22, IS: 26, IT: 27, LI: 21, LT: 20, LU: 20, LV: 21, MC: 27, MT: 31, NL: 18,
  NO: 15, PL: 28, PT: 25, RO: 24, SE: 24, SI: 19, SK: 24, SM: 27, VA: 22,
  AE: 23, IL: 23, PK: 24, SA: 24, TR: 26, UA: 29,
};

const START = /(?<![A-Za-z0-9])([A-Za-z]{2})(\d{2})/g;

export function ibanChecksumValid(compact: string): boolean {
  const upper = compact.toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(upper)) {
    return false;
  }
  const rearranged = upper.slice(4) + upper.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const code = char.charCodeAt(0);
    const chunk = code >= 65 ? String(code - 55) : char;
    for (const digit of chunk) {
      remainder = (remainder * 10 + (digit.charCodeAt(0) - 48)) % 97;
    }
  }
  return remainder === 1;
}

/**
 * IBANs in compact or space-grouped form. The country code must be known,
 * the length must match that country, and the ISO 13616 mod-97 check must be 1.
 * The scan stops at the country length, so trailing words are not swallowed.
 */
export function detectIbans(text: string): PiiMatch[] {
  const found: PiiMatch[] = [];
  for (const match of text.matchAll(START)) {
    const country = (match[1] ?? '').toUpperCase();
    const expected = IBAN_LENGTHS[country];
    if (!expected) {
      continue;
    }
    const start = match.index;
    let compact = '';
    let cursor = start;
    let lastEnd = start;
    while (cursor < text.length && compact.length < expected) {
      const char = text[cursor] ?? '';
      if (/[A-Za-z0-9]/.test(char)) {
        compact += char;
        cursor += 1;
        lastEnd = cursor;
        continue;
      }
      if (char === ' ' && /[A-Za-z0-9]/.test(text[cursor + 1] ?? '') && compact.length > 0) {
        cursor += 1;
        continue;
      }
      break;
    }
    if (compact.length !== expected) {
      continue;
    }
    if (/[A-Za-z0-9]/.test(text[lastEnd] ?? '')) {
      continue;
    }
    if (!ibanChecksumValid(compact)) {
      continue;
    }
    found.push({ type: 'IBAN', start, end: lastEnd, value: text.slice(start, lastEnd) });
  }
  return found;
}
