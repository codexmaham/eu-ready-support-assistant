import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DocumentStatus } from '@prisma/client';
import { chunkMarkdown } from '../chunking/chunk-markdown';
import { EMBEDDING_PROVIDER } from '../embeddings/embedding.module';
import type { EmbeddingProvider } from '../embeddings/embedding-provider';
import { toVectorLiteral } from '../embeddings/vector';
import { logger } from '../logger/logger';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class IngestRunner {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddings: EmbeddingProvider,
  ) {}

  async run(documentId: string): Promise<void> {
    const document = await this.prisma.document.findUnique({ where: { id: documentId } });
    if (!document || document.deletedAt) {
      return;
    }
    if (document.status === DocumentStatus.READY) {
      return;
    }

    await this.prisma.document.update({
      where: { id: documentId },
      data: { status: DocumentStatus.PROCESSING, errorMessage: null },
    });

    const drafts = chunkMarkdown(document.body);
    if (drafts.length === 0) {
      throw new Error('Document produced no chunks');
    }

    await this.prisma.chunk.deleteMany({ where: { documentId } });

    const vectors = await this.embeddings.embed(
      drafts.map((draft) =>
        draft.headingPath.length > 0 ? `${draft.headingPath}\n${draft.content}` : draft.content,
      ),
    );

    for (let index = 0; index < drafts.length; index += 1) {
      const draft = drafts[index];
      const vector = vectors[index];
      if (!draft || !vector) {
        throw new Error('Embedding batch did not match the chunks');
      }
      const id = randomUUID();
      const literal = toVectorLiteral(vector);
      const tokenCount = draft.content.split(/\s+/).filter((part) => part.length > 0).length;
      await this.prisma.$executeRaw`
        INSERT INTO "chunks" (
          "id",
          "document_id",
          "chunk_index",
          "heading_path",
          "start_offset",
          "end_offset",
          "content",
          "token_count",
          "embedding_model",
          "embedding_dim",
          "embedding",
          "created_at"
        ) VALUES (
          ${id}::uuid,
          ${documentId}::uuid,
          ${draft.ordinal},
          ${draft.headingPath},
          ${draft.startOffset},
          ${draft.endOffset},
          ${draft.content},
          ${tokenCount},
          ${this.embeddings.name},
          ${this.embeddings.dimensions},
          ${literal}::vector,
          NOW()
        )
      `;
    }

    await this.prisma.document.update({
      where: { id: documentId },
      data: { status: DocumentStatus.READY, errorMessage: null },
    });
    logger.info(
      { documentId, chunks: drafts.length, model: this.embeddings.name },
      'document ingest ready',
    );
  }

  async markFailed(documentId: string, error: unknown): Promise<void> {
    const message = error instanceof Error ? error.message : 'Ingest failed';
    await this.prisma.document.updateMany({
      where: { id: documentId, deletedAt: null, status: { not: DocumentStatus.READY } },
      data: { status: DocumentStatus.FAILED, errorMessage: message.slice(0, 500) },
    });
    logger.error({ documentId, err: message }, 'document ingest failed');
  }
}
