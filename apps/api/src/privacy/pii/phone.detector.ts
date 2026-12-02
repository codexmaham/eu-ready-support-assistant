import type { PiiMatch } from './types';

// International: "+" or "00", a country code, then digit groups.
const INTERNATIONAL =
  /(?<![\w+])(?:\+|00)[1-9]\d{0,2}(?:[ .-]?\(?\d{1,4}\)?){2,6}(?![\w])(?!-\d)/g;
// National EU format with a trunk prefix 0, e.g. "030 1234567", "06 12 34 56 78".
const NATIONAL = /(?<![\w+./-])0\d{1,4}(?:[ ./-]?\d{2,8}){1,5}(?![\w])(?![./-]\d)/g;

const REFERENCE_CONTEXT =
  /(?:order|invoice|inv|ref|reference|ticket|tracking|case|account|acct|id|no\.?|nr\.?|#)\s*[:#.]?\s*$/i;
const DATE_PREFIX = /^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}/;

function digitCount(value: string): number {
  return value.replace(/\D/g, '').length;
}

function looksLikeReference(text: string, start: number): boolean {
  const before = text.slice(Math.max(0, start - 24), start);
  return REFERENCE_CONTEXT.test(before);
}

/**
 * Phone numbers in E.164 or international form (+49 30 1234567,
 * 0049 30 1234567) and common EU national forms with a leading 0.
 * National and 00-prefixed numbers right after "order", "invoice", "ref",
 * "ticket", "#" and similar words are treated as references, not phones.
 */
export function detectPhones(text: string): PiiMatch[] {
  const found: PiiMatch[] = [];
  for (const match of text.matchAll(INTERNATIONAL)) {
    const value = match[0].trimEnd();
    const digits = digitCount(value) - (value.startsWith('00') ? 2 : 0);
    if (digits < 8 || digits > 15) {
      continue;
    }
    if (!value.startsWith('+') && looksLikeReference(text, match.index)) {
      continue;
    }
    found.push({ type: 'PHONE', start: match.index, end: match.index + value.length, value });
  }
  for (const match of text.matchAll(NATIONAL)) {
    const value = match[0];
    if (value.startsWith('00')) {
      continue;
    }
    const digits = digitCount(value);
    if (digits < 9 || digits > 12) {
      continue;
    }
    if (DATE_PREFIX.test(value) || looksLikeReference(text, match.index)) {
      continue;
    }
    found.push({ type: 'PHONE', start: match.index, end: match.index + value.length, value });
  }
  return found;
}
