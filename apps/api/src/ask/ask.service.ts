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
import { PrismaService } from '../prisma/prisma.service';
import { redactPii, type RedactionCounts } from '../privacy/pii/redact';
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
  /** What left the request boundary. `question` is the redacted text. */
  redaction: {
    applied: boolean;
    counts: RedactionCounts;
    question: string;
  };
};

type AnswerOnly = Omit<AskResponse, 'redaction'>;

@Injectable()
export class AskService {
  constructor(
    private readonly config: ConfigService,
    private readonly retrieval: RetrievalService,
    private readonly prisma: PrismaService,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddings: EmbeddingProvider,
  ) {}

  /**
   * Slice 4: the raw question is redacted first. Only the redacted text is
   * embedded, sent to a language model, stored in ask history, or returned.
   * The raw text is never logged.
   */
  async ask(
    rawQuestion: string,
    actor: { userId: string; workspaceId: string },
  ): Promise<AskResponse> {
    const redaction = redactPii(rawQuestion);
    const question = redaction.text;
    logger.info({ redacted: redaction.redacted, redactions: redaction.counts }, 'ask received');
    const answer = await this.answer(question, actor.workspaceId);
    await this.prisma.askHistory.create({
      data: {
        userId: actor.userId,
        workspaceId: actor.workspaceId,
        redactedQuestion: question,
        redactionCount: redaction.total,
        known: answer.known,
        citedDocumentIds: [...new Set(answer.citations.map((citation) => citation.documentId))],
      },
    });
    return {
      ...answer,
      redaction: { applied: redaction.redacted, counts: redaction.counts, question },
    };
  }

  private async answer(question: string, workspaceId: string): Promise<AnswerOnly> {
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
