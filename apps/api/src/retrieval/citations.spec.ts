import { keepRetrievedCitations, type RetrievedChunk } from './citations';

const retrieved: RetrievedChunk[] = [
  {
    chunkId: 'chunk-a',
    documentId: 'doc-1',
    title: 'Password reset',
    content: 'The reset code expires after 20 minutes.',
    score: 0.81,
  },
  {
    chunkId: 'chunk-b',
    documentId: 'doc-2',
    title: 'Billing',
    content: 'Invoices are issued monthly.',
    score: 0.52,
  },
];

describe('keepRetrievedCitations', () => {
  it('drops ids that were not retrieved and keeps the rest in order', () => {
    const kept = keepRetrievedCitations(
      ['missing', 'chunk-b', 12, 'chunk-a', 'chunk-b'],
      retrieved,
    );
    expect(kept.map((chunk) => chunk.chunkId)).toEqual(['chunk-b', 'chunk-a']);
  });

  it('returns nothing when the model cites no retrieved id', () => {
    expect(keepRetrievedCitations(['made-up'], retrieved)).toEqual([]);
    expect(keepRetrievedCitations([], retrieved)).toEqual([]);
  });
});
