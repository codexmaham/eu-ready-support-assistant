import { EMBEDDING_DIMENSIONS } from './embedding.constants';
import { toVectorLiteral } from './vector';

describe('toVectorLiteral', () => {
  it('formats a full vector', () => {
    const values = Array.from({ length: EMBEDDING_DIMENSIONS }, (_, index) => index / 10);
    expect(toVectorLiteral(values)).toBe(`[${values.join(',')}]`);
  });

  it('rejects the wrong length and non-finite numbers', () => {
    expect(() => toVectorLiteral([1, 2, 3])).toThrow(/dimensions/);
    const values = Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0);
    values[1] = Number.NaN;
    expect(() => toVectorLiteral(values)).toThrow(/finite/);
  });
});
