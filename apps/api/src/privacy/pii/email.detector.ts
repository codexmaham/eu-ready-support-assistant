import type { PiiMatch } from './types';

// Practical address shape, not full RFC 5322. The domain needs a dot and a
// 2+ letter TLD, so "user@localhost" and "@mentions" are not matched.
const EMAIL =
  /(?<![\w.+-])[A-Za-z0-9](?:[A-Za-z0-9._%+-]{0,62}[A-Za-z0-9])?@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}(?![\w-])/g;

export function detectEmails(text: string): PiiMatch[] {
  const found: PiiMatch[] = [];
  for (const match of text.matchAll(EMAIL)) {
    const value = match[0];
    if (value.includes('..')) {
      continue;
    }
    found.push({ type: 'EMAIL', start: match.index, end: match.index + value.length, value });
  }
  return found;
}
