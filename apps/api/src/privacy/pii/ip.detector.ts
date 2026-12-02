import { isIPv4, isIPv6 } from 'node:net';
import type { PiiMatch } from './types';

const IPV4 = /(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?!\.?\d)(?![\w])/g;
const IPV6_CANDIDATE = /(?<![\w:])[0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{0,4}){2,7}(?:(?<=:)\d{1,3}(?:\.\d{1,3}){3})?(?![\w:])/g;

/**
 * IPv4 and IPv6 addresses. Version strings such as "v1.2.3.4" or
 * "1.2.3.4.5" and clock times such as "12:30:45" are not matched.
 */
export function detectIps(text: string): PiiMatch[] {
  const found: PiiMatch[] = [];
  for (const match of text.matchAll(IPV4)) {
    const value = match[0];
    if (!isIPv4(value)) {
      continue;
    }
    found.push({ type: 'IP', start: match.index, end: match.index + value.length, value });
  }
  for (const match of text.matchAll(IPV6_CANDIDATE)) {
    const value = match[0];
    const groups = value.split(':').filter((part) => /[0-9A-Fa-f]/.test(part));
    if (groups.length < 2 || !isIPv6(value)) {
      continue;
    }
    found.push({ type: 'IP', start: match.index, end: match.index + value.length, value });
  }
  return found;
}
