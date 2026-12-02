export type RetrievedChunk = {
  chunkId: string;
  documentId: string;
  title: string;
  content: string;
  score: number;
};

export type Citation = {
  documentId: string;
  title: string;
  chunkId: string;
  snippet: string;
  score: number;
};

const SNIPPET_MAX = 500;

export function snippetOf(content: string): string {
  const trimmed = content.trim();
  if (trimmed.length <= SNIPPET_MAX) {
    return trimmed;
  }
  return `${trimmed.slice(0, SNIPPET_MAX - 1)}…`;
}

export function toCitation(chunk: RetrievedChunk): Citation {
  return {
    documentId: chunk.documentId,
    title: chunk.title,
    chunkId: chunk.chunkId,
    snippet: snippetOf(chunk.content),
    score: roundScore(chunk.score),
  };
}

/**
 * Keeps citations whose chunk id was actually retrieved. Drops everything else,
 * including duplicates, and preserves the first occurrence order.
 */
export function keepRetrievedCitations(
  citedChunkIds: readonly unknown[],
  retrieved: readonly RetrievedChunk[],
): RetrievedChunk[] {
  const byId = new Map(retrieved.map((chunk) => [chunk.chunkId, chunk]));
  const kept: RetrievedChunk[] = [];
  const seen = new Set<string>();
  for (const id of citedChunkIds) {
    if (typeof id !== 'string' || seen.has(id)) {
      continue;
    }
    const found = byId.get(id);
    if (!found) {
      continue;
    }
    seen.add(id);
    kept.push(found);
  }
  return kept;
}

export function roundScore(score: number): number {
  return Math.round(score * 10_000) / 10_000;
}
