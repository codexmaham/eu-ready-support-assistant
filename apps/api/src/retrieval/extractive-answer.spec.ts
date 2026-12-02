import { buildExtractiveAnswer, EXTRACTIVE_LABEL } from './extractive-answer';
import type { RetrievedChunk } from './citations';

describe('buildExtractiveAnswer', () => {
  it('is only the label plus the retrieved chunk text', () => {
    const chunks: RetrievedChunk[] = [
      {
        chunkId: 'c1',
        documentId: 'd1',
        title: 'Password reset',
        content: '  The reset code expires after 20 minutes.  ',
        score: 0.7,
      },
    ];
    const answer = buildExtractiveAnswer(chunks);
    expect(answer.startsWith(EXTRACTIVE_LABEL)).toBe(true);
    expect(answer).toContain('The reset code expires after 20 minutes.');
    expect(answer).not.toMatch(/I think|probably|tungsten/i);
  });
});
