import { EMBEDDING_DIMENSIONS } from './embedding.constants';

/** pgvector text input. Every component is a finite number, so this is not user SQL. */
export function toVectorLiteral(values: readonly number[]): string {
  if (values.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(
      `Expected ${EMBEDDING_DIMENSIONS} embedding dimensions, received ${values.length}`,
    );
  }
  const parts = values.map((value) => {
    if (!Number.isFinite(value)) {
      throw new Error('Embedding values must be finite numbers');
    }
    return String(value);
  });
  return `[${parts.join(',')}]`;
}
