import { Global, Module } from '@nestjs/common';
import {
  EMBEDDING_DIMENSIONS,
  OPENAI_EMBEDDING_MODEL,
} from './embedding.constants';
import type { EmbeddingProvider } from './embedding-provider';
import { hasOpenAiKey } from './embedding-provider';
import { LocalTransformersEmbeddingProvider } from './local-transformers.provider';
import { OpenAiEmbeddingProvider } from './openai-embedding.provider';

export const EMBEDDING_PROVIDER = Symbol('EMBEDDING_PROVIDER');

@Global()
@Module({
  providers: [
    LocalTransformersEmbeddingProvider,
    {
      provide: EMBEDDING_PROVIDER,
      inject: [LocalTransformersEmbeddingProvider],
      useFactory: (local: LocalTransformersEmbeddingProvider): EmbeddingProvider => {
        const apiKey = process.env.OPENAI_API_KEY;
        if (hasOpenAiKey(apiKey)) {
          return new OpenAiEmbeddingProvider(apiKey.trim());
        }
        return local;
      },
    },
  ],
  exports: [EMBEDDING_PROVIDER],
})
export class EmbeddingModule {}

export function activeEmbeddingName(): string {
  return hasOpenAiKey(process.env.OPENAI_API_KEY)
    ? OPENAI_EMBEDDING_MODEL
    : 'Xenova/all-MiniLM-L6-v2';
}

export { EMBEDDING_DIMENSIONS };
