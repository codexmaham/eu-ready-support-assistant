import { chunkMarkdown } from './chunk-markdown';

describe('chunkMarkdown', () => {
  it('keeps heading paths and does not cross a heading', () => {
    const source = [
      '# Billing',
      '',
      'Invoices are issued monthly.',
      '',
      '## Refunds',
      '',
      'Refunds take five days.',
      '',
    ].join('\n');

    const chunks = chunkMarkdown(source, { maxChars: 500, overlap: 20 });

    expect(chunks.map((chunk) => chunk.headingPath)).toEqual([
      'Billing',
      'Billing > Refunds',
    ]);
    expect(chunks[0]?.content).toContain('# Billing');
    expect(chunks[0]?.content).toContain('Invoices are issued monthly.');
    expect(chunks[0]?.content).not.toContain('## Refunds');
    expect(chunks[1]?.content.startsWith('## Refunds')).toBe(true);
    for (const chunk of chunks) {
      expect(source.slice(chunk.startOffset, chunk.endOffset)).toBe(chunk.content);
    }
  });

  it('windows a long section with the requested size and overlap', () => {
    const source = 'abcdefghijklmnopqrstuvwxyz';
    const chunks = chunkMarkdown(source, { maxChars: 10, overlap: 4 });

    expect(chunks.map((chunk) => [chunk.startOffset, chunk.endOffset, chunk.content])).toEqual([
      [0, 10, 'abcdefghij'],
      [6, 16, 'ghijklmnop'],
      [12, 22, 'mnopqrstuv'],
      [18, 26, 'stuvwxyz'],
    ]);
    expect(chunks.every((chunk) => chunk.headingPath === '')).toBe(true);
    expect(chunks.map((chunk) => chunk.ordinal)).toEqual([0, 1, 2, 3]);
  });

  it('is deterministic', () => {
    const source = '# One\n\nAlpha beta gamma.\n\n## Two\n\nDelta epsilon.';
    expect(chunkMarkdown(source)).toEqual(chunkMarkdown(source));
  });

  it('returns nothing for empty input', () => {
    expect(chunkMarkdown('')).toEqual([]);
    expect(chunkMarkdown('\n\n  \n')).toEqual([]);
  });

  it('rejects an overlap that is not smaller than the window', () => {
    expect(() => chunkMarkdown('hello', { maxChars: 10, overlap: 10 })).toThrow(/overlap/);
  });
});
