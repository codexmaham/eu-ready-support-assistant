import type { RetrievedChunk } from './citations';

export const EXTRACTIVE_LABEL =
  'Extractive answer built only from retrieved demo chunks. No language model was called.';

export const DONT_KNOW_ANSWER =
  "I don't know. No retrieved demo chunk was similar enough to answer that from the documents.";

export function buildExtractiveAnswer(chunks: readonly RetrievedChunk[]): string {
  const body = chunks.map((chunk) => chunk.content.trim()).join('\n\n');
  return `${EXTRACTIVE_LABEL}\n\n${body}`;
}
