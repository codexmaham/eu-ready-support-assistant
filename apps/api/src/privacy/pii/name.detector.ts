import type { PiiMatch } from './types';

// Names are only redacted after an explicit cue. Free-standing capitalised
// words are not guessed at: that would hit product names and sentence starts.
const CUE =
  /\b(?:my name is|my name's|name is|i am called|i'm called|full name|name\s*:|signed\s*,?|regards\s*,|best\s*,|thanks\s*,|cheers\s*,|sincerely\s*,)[ \t]*\n?[ \t]*/gi;
const NAME = /^\p{Lu}[\p{Ll}'’-]+(?:[ \t]+(?:(?:van|von|de|der|den|da|di|du|le|la)[ \t]+)?\p{Lu}[\p{Ll}'’-]+){0,2}/u;

const NOT_NAMES = new Set([
  'Harborleaf',
  'Support',
  'Team',
  'Admin',
  'Customer',
  'The',
  'This',
  'Hello',
  'Hi',
  'Thanks',
  'Regards',
  'I',
]);

export function detectNames(text: string): PiiMatch[] {
  const found: PiiMatch[] = [];
  for (const cue of text.matchAll(CUE)) {
    const start = cue.index + cue[0].length;
    const rest = text.slice(start, start + 80);
    const name = NAME.exec(rest);
    if (!name) {
      continue;
    }
    const words = name[0].split(/[ \t]+/);
    const first = words[0] ?? '';
    if (NOT_NAMES.has(first)) {
      continue;
    }
    // Trim trailing words that are clearly not part of a name.
    let value = name[0];
    while (words.length > 1 && NOT_NAMES.has(words[words.length - 1] ?? '')) {
      words.pop();
      value = words.join(' ');
    }
    found.push({ type: 'NAME', start, end: start + value.length, value });
  }
  return found;
}
