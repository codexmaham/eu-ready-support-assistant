import { EMBEDDING_DIMENSIONS, OPENAI_EMBEDDING_MODEL } from './embedding.constants';
import type { EmbeddingProvider } from './embedding-provider';

type EmbeddingResponse = {
  data?: Array<{ embedding?: number[]; index?: number }>;
};

/**
 * Optional. Used only when OPENAI_API_KEY is set. Requests 384 dimensions so
 * the vectors fit the same column as the local model. They are not interchangeable:
 * retrieval filters on the model name, and a provider switch needs a re-ingest.
 */
export class OpenAiEmbeddingProvider implements EmbeddingProvider {
  readonly name = OPENAI_EMBEDDING_MODEL;
  readonly dimensions = EMBEDDING_DIMENSIONS;

  constructor(private readonly apiKey: string) {}

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }
    const response = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: OPENAI_EMBEDDING_MODEL,
        input: texts,
        dimensions: EMBEDDING_DIMENSIONS,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      throw new Error(`OpenAI embeddings failed with HTTP ${response.status}`);
    }
    const payload = (await response.json()) as EmbeddingResponse;
    const rows = [...(payload.data ?? [])].sort(
      (left, right) => (left.index ?? 0) - (right.index ?? 0),
    );
    if (rows.length !== texts.length) {
      throw new Error('OpenAI embeddings returned an unexpected batch');
    }
    return rows.map((row) => {
      const embedding = row.embedding;
      if (!embedding || embedding.length !== EMBEDDING_DIMENSIONS) {
        throw new Error('OpenAI embeddings returned an unexpected dimension');
      }
      return embedding;
    });
  }
}
