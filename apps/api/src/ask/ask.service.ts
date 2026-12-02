import { BadGatewayException, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DEFAULT_SIMILARITY_THRESHOLD,
  DEFAULT_TOP_K,
} from '../embeddings/embedding.constants';
import { EMBEDDING_PROVIDER } from '../embeddings/embedding.module';
import type { EmbeddingProvider } from '../embeddings/embedding-provider';
import { hasOpenAiKey } from '../embeddings/embedding-provider';
import { logger } from '../logger/logger';
import { toCitation, type Citation } from '../retrieval/citations';
import {
  buildExtractiveAnswer,
  DONT_KNOW_ANSWER,
} from '../retrieval/extractive-answer';
import { answerWithOpenAi } from '../retrieval/llm-answer';
import { RetrievalService } from './retrieval.service';

export type AskResponse = {
  known: boolean;
  mode: 'extractive' | 'llm';
  answer: string;
  citations: Citation[];
  bestScore: number | null;
};

@Injectable()
export class AskService {
  constructor(
    private readonly config: ConfigService,
    private readonly retrieval: RetrievalService,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddings: EmbeddingProvider,
  ) {}

  async ask(question: string, workspaceId: string): Promise<AskResponse> {
    const topK = this.config.get<number>('ASK_TOP_K') ?? DEFAULT_TOP_K;
    const threshold =
      this.config.get<number>('ASK_SIMILARITY_THRESHOLD') ?? DEFAULT_SIMILARITY_THRESHOLD;
    let vector: number[];
    try {
      const vectors = await this.embeddings.embed([question]);
      const first = vectors[0];
      if (!first) {
        throw new Error('Embedding model returned no vector');
      }
      vector = first;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Embedding failed';
      throw new BadGatewayException(message);
    }

    const retrieved = await this.retrieval.search(vector, this.embeddings.name, topK, workspaceId);
    const bestScore = retrieved[0]?.score ?? null;
    const matched = retrieved.filter((chunk) => chunk.score >= threshold);
    logger.info(
      { matched: matched.length, bestScore, model: this.embeddings.name },
      'ask retrieval',
    );

    if (matched.length === 0) {
      return {
        known: false,
        mode: this.mode(),
        answer: DONT_KNOW_ANSWER,
        citations: [],
        bestScore,
      };
    }

    const apiKey = this.config.get<string>('OPENAI_API_KEY');
    if (!hasOpenAiKey(apiKey)) {
      return {
        known: true,
        mode: 'extractive',
        answer: buildExtractiveAnswer(matched),
        citations: matched.map((chunk) => toCitation(chunk)),
        bestScore,
      };
    }

    try {
      const generated = await answerWithOpenAi({
        apiKey: apiKey.trim(),
        model: this.config.get<string>('OPENAI_CHAT_MODEL'),
        question,
        retrieved: matched,
      });
      if (!generated.known) {
        return {
          known: false,
          mode: 'llm',
          answer: DONT_KNOW_ANSWER,
          citations: [],
          bestScore,
        };
      }
      return {
        known: true,
        mode: 'llm',
        answer: generated.answer,
        citations: generated.chunks.map((chunk) => toCitation(chunk)),
        bestScore,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Language model call failed';
      throw new BadGatewayException(message);
    }
  }

  private mode(): 'extractive' | 'llm' {
    return hasOpenAiKey(this.config.get<string>('OPENAI_API_KEY')) ? 'llm' : 'extractive';
  }
}
