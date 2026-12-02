import { interpretModelAnswer } from './llm-answer';
import type { RetrievedChunk } from './citations';

const retrieved: RetrievedChunk[] = [
  {
    chunkId: 'chunk-a',
    documentId: 'doc-1',
    title: 'Password reset',
    content: 'The reset code expires after 20 minutes.',
    score: 0.8,
  },
];

describe('interpretModelAnswer', () => {
  it('drops a cited id that was not retrieved and then refuses the answer', () => {
    const result = interpretModelAnswer(
      { answer: 'The code lasts a day.', citationChunkIds: ['not-retrieved'] },
      retrieved,
    );
    expect(result).toEqual({ known: false, answer: '', chunks: [] });
  });

  it('keeps an answer only when a retrieved id is cited', () => {
    const result = interpretModelAnswer(
      {
        answer: 'The reset code expires after 20 minutes.',
        citationChunkIds: ['chunk-a', 'invented'],
      },
      retrieved,
    );
    expect(result.known).toBe(true);
    expect(result.chunks.map((chunk) => chunk.chunkId)).toEqual(['chunk-a']);
  });
});
