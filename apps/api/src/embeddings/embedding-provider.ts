export interface EmbeddingProvider {
  readonly name: string;
  readonly dimensions: number;
  embed(texts: string[]): Promise<number[][]>;
}

export function hasOpenAiKey(value: string | undefined): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}
