import type { PiiMatch } from './types';

// Contiguous 13-19 digits, or groups of 4 joined by one consistent space or
// hyphen (4-4-4-4, 4-4-4-4-3), or the 4-6-5 Amex layout.
const CARD =
  /(?<![\w-])(?:\d{13,19}|\d{4}([ -])\d{4}\1\d{4}\1\d{4}(?:\1\d{3})?|\d{4}([ -])\d{6}\2\d{5})(?![\w-])/g;

export function luhnValid(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = digits.charCodeAt(index) - 48;
    if (digit < 0 || digit > 9) {
      return false;
    }
    if (double) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

/**
 * Payment card numbers. A candidate must pass Luhn and start with a major
 * network prefix (2-6). Order or tracking numbers that start with 0, 1, 7, 8,
 * or 9, or that fail Luhn, are left alone.
 */
export function detectCards(text: string): PiiMatch[] {
  const found: PiiMatch[] = [];
  for (const match of text.matchAll(CARD)) {
    const value = match[0];
    const digits = value.replace(/[ -]/g, '');
    if (digits.length < 13 || digits.length > 19) {
      continue;
    }
    if (!/^[2-6]/.test(digits) || /^(\d)\1+$/.test(digits)) {
      continue;
    }
    if (!luhnValid(digits)) {
      continue;
    }
    found.push({ type: 'CARD', start: match.index, end: match.index + value.length, value });
  }
  return found;
}
