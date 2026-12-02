export const CHUNK_MAX_CHARS = 600;
export const CHUNK_OVERLAP = 100;

export type ChunkDraft = {
  ordinal: number;
  headingPath: string;
  content: string;
  startOffset: number;
  endOffset: number;
};

export type ChunkOptions = {
  maxChars?: number;
  overlap?: number;
};

const HEADING = /^(#{1,6})[ \t]+(.+?)\s*$/;

type Line = { text: string; start: number; end: number };

/**
 * Heading-aware character windows.
 * Offsets are indexes into `source` (end exclusive) and `content` is exactly
 * `source.slice(startOffset, endOffset)`. Windows do not cross a heading.
 * The same source and options always return the same drafts.
 */
export function chunkMarkdown(source: string, options: ChunkOptions = {}): ChunkDraft[] {
  const maxChars = options.maxChars ?? CHUNK_MAX_CHARS;
  const overlap = options.overlap ?? CHUNK_OVERLAP;
  if (!Number.isInteger(maxChars) || maxChars < 1) {
    throw new Error('maxChars must be a positive integer');
  }
  if (!Number.isInteger(overlap) || overlap < 0 || overlap >= maxChars) {
    throw new Error('overlap must be an integer smaller than maxChars');
  }

  const ranges = sectionRanges(source);
  const drafts: ChunkDraft[] = [];
  for (const range of ranges) {
    for (const [start, end] of windows(range.start, range.end, maxChars, overlap)) {
      const content = source.slice(start, end);
      if (content.trim().length === 0) {
        continue;
      }
      drafts.push({
        ordinal: drafts.length,
        headingPath: range.headingPath,
        content,
        startOffset: start,
        endOffset: end,
      });
    }
  }
  return drafts;
}

function sectionRanges(source: string): Array<{ headingPath: string; start: number; end: number }> {
  const lines = splitLines(source);
  const stack = ['', '', '', '', '', ''];
  const ranges: Array<{ headingPath: string; start: number; end: number }> = [];
  let blockStart = 0;
  let blockPath = '';

  const pushBlock = (end: number) => {
    if (end > blockStart && source.slice(blockStart, end).trim().length > 0) {
      ranges.push({ headingPath: blockPath, start: blockStart, end });
    }
  };

  for (const line of lines) {
    const match = HEADING.exec(line.text);
    if (!match) {
      continue;
    }
    pushBlock(line.start);
    const level = match[1]?.length ?? 1;
    const title = match[2]?.trim() ?? '';
    stack[level - 1] = title;
    for (let index = level; index < stack.length; index += 1) {
      stack[index] = '';
    }
    blockPath = stack.filter((part) => part.length > 0).join(' > ');
    blockStart = line.start;
  }
  pushBlock(source.length);
  return ranges;
}

function splitLines(source: string): Line[] {
  const lines: Line[] = [];
  let start = 0;
  while (start < source.length) {
    const newline = source.indexOf('\n', start);
    if (newline === -1) {
      lines.push({ text: source.slice(start), start, end: source.length });
      break;
    }
    lines.push({ text: source.slice(start, newline), start, end: newline + 1 });
    start = newline + 1;
  }
  return lines;
}

function windows(
  start: number,
  end: number,
  maxChars: number,
  overlap: number,
): Array<[number, number]> {
  if (end - start <= maxChars) {
    return [[start, end]];
  }
  const step = maxChars - overlap;
  const result: Array<[number, number]> = [];
  let cursor = start;
  while (cursor < end) {
    const windowEnd = Math.min(cursor + maxChars, end);
    result.push([cursor, windowEnd]);
    if (windowEnd >= end) {
      break;
    }
    cursor += step;
  }
  return result;
}
