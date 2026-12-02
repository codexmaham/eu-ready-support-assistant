import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DocumentStatus, Prisma } from '@prisma/client';
import { Queue } from 'bullmq';
import { INGEST_QUEUE } from '../embeddings/embedding.constants';
import { AuditService } from '../audit/audit.service';
import { logger } from '../logger/logger';
import { redactPii } from '../privacy/pii/redact';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { contentChecksum, toDocumentView, type DocumentView } from './document-view';
import type { IngestJob } from './ingest.job';

export type DocumentErasureReceipt = {
  documentId: string;
  erasedAt: string;
  wasSoftDeleted: boolean;
  chunksDeleted: number;
  embeddingsDeleted: number;
  chunksRemaining: number;
};

const documentInclude = { _count: { select: { chunks: true } } } satisfies Prisma.DocumentInclude;

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(INGEST_QUEUE) private readonly queue: Queue<IngestJob>,
    private readonly audit: AuditService,
  ) {}

  async create(
    workspaceId: string,
    raw: CreateDocumentDto,
    actorUserId: string,
  ): Promise<{ idempotent: boolean; document: DocumentView; redactionCount: number }> {
    const { input, redactionCount, redactOnIngest } = await this.prepareInput(workspaceId, raw);
    const result = await this.store(workspaceId, input, actorUserId);
    if (!result.idempotent || result.reprocessed) {
      await this.audit.record({
        action: 'document.uploaded',
        actorType: 'user',
        actorUserId,
        targetType: 'document',
        targetId: result.document.id,
        workspaceId,
        metadata: { redactOnIngest, redactionCount, byteSize: result.document.byteSize },
      });
    }
    return { idempotent: result.idempotent, document: result.document, redactionCount };
  }

  /** Slice 4: per-workspace opt-in redaction before the text is stored, chunked, or embedded. */
  private async prepareInput(
    workspaceId: string,
    input: CreateDocumentDto,
  ): Promise<{ input: CreateDocumentDto; redactionCount: number; redactOnIngest: boolean }> {
    const workspace = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { redactDocumentsOnIngest: true },
    });
    if (!workspace?.redactDocumentsOnIngest) {
      return { input, redactionCount: 0, redactOnIngest: false };
    }
    const title = redactPii(input.title);
    const body = redactPii(input.body);
    return {
      input: { title: title.text, body: body.text, sourceUri: input.sourceUri },
      redactionCount: title.total + body.total,
      redactOnIngest: true,
    };
  }

  private async store(
    workspaceId: string,
    input: CreateDocumentDto,
    actorUserId: string,
  ): Promise<{ idempotent: boolean; reprocessed: boolean; document: DocumentView }> {
    const checksum = contentChecksum(input.body);
    const sourceUri = input.sourceUri?.trim() || `upload://sha256/${checksum}`;
    const byteSize = Buffer.byteLength(input.body, 'utf8');

    const existing = await this.prisma.document.findUnique({
      where: { workspaceId_sourceUri_checksum: { workspaceId, sourceUri, checksum } },
      include: documentInclude,
    });

    if (existing && !existing.deletedAt && existing.status !== DocumentStatus.FAILED) {
      return { idempotent: true, reprocessed: false, document: toDocumentView(existing) };
    }

    if (existing) {
      const updated = await this.prisma.document.update({
        where: { id: existing.id },
        data: {
          title: input.title,
          body: input.body,
          byteSize,
          status: DocumentStatus.QUEUED,
          errorMessage: null,
          deletedAt: null,
          uploadedById: actorUserId,
        },
        include: documentInclude,
      });
      await this.enqueue(updated.id, checksum);
      return { idempotent: true, reprocessed: true, document: toDocumentView(updated) };
    }

    const sameSource = await this.prisma.document.findFirst({
      where: { workspaceId, sourceUri, deletedAt: null },
    });
    if (sameSource) {
      await this.prisma.$transaction([
        this.prisma.chunk.deleteMany({ where: { documentId: sameSource.id } }),
        this.prisma.document.update({
          where: { id: sameSource.id },
          data: {
            title: input.title,
            body: input.body,
            checksum,
            byteSize,
            status: DocumentStatus.QUEUED,
            errorMessage: null,
            uploadedById: actorUserId,
          },
        }),
      ]);
      await this.enqueue(sameSource.id, checksum);
      const updated = await this.prisma.document.findUniqueOrThrow({
        where: { id: sameSource.id },
        include: documentInclude,
      });
      return { idempotent: false, reprocessed: true, document: toDocumentView(updated) };
    }

    try {
      const created = await this.prisma.document.create({
        data: {
          title: input.title,
          sourceUri,
          checksum,
          byteSize,
          body: input.body,
          workspaceId,
          uploadedById: actorUserId,
          status: DocumentStatus.QUEUED,
        },
        include: documentInclude,
      });
      await this.enqueue(created.id, checksum);
      return { idempotent: false, reprocessed: false, document: toDocumentView(created) };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const raced = await this.prisma.document.findUniqueOrThrow({
          where: { workspaceId_sourceUri_checksum: { workspaceId, sourceUri, checksum } },
          include: documentInclude,
        });
        return { idempotent: true, reprocessed: false, document: toDocumentView(raced) };
      }
      throw error;
    }
  }

  async list(workspaceId: string): Promise<DocumentView[]> {
    const documents = await this.prisma.document.findMany({
      where: { workspaceId, deletedAt: null },
      include: documentInclude,
      orderBy: { updatedAt: 'desc' },
    });
    return documents.map((document) => toDocumentView(document));
  }

  async get(workspaceId: string, id: string): Promise<DocumentView> {
    const document = await this.prisma.document.findFirst({
      where: { id, workspaceId, deletedAt: null },
      include: documentInclude,
    });
    if (!document) {
      throw new NotFoundException('Document not found');
    }
    return toDocumentView(document);
  }

  /**
   * Slice 3 soft delete: sets `deleted_at`. Chunks and vectors stay in the
   * database and are excluded from retrieval. This is not erasure.
   */
  async remove(workspaceId: string, id: string, actorUserId: string): Promise<void> {
    const result = await this.prisma.document.updateMany({
      where: { id, workspaceId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (result.count === 0) {
      throw new NotFoundException('Document not found');
    }
    await this.audit.record({
      action: 'document.deleted',
      actorType: 'user',
      actorUserId,
      targetType: 'document',
      targetId: id,
      workspaceId,
      metadata: { mode: 'soft' },
    });
  }

  /**
   * Slice 4 hard erasure: deletes the document row. Chunks, and the vectors
   * stored on them, go with it through ON DELETE CASCADE. Works on a
   * soft-deleted document too. The receipt has ids and counts only.
   */
  async erase(workspaceId: string, id: string, actorUserId: string): Promise<DocumentErasureReceipt> {
    const document = await this.prisma.document.findFirst({
      where: { id, workspaceId },
      select: { id: true, checksum: true, deletedAt: true },
    });
    if (!document) {
      throw new NotFoundException('Document not found');
    }
    const receipt = await this.prisma.$transaction(async (tx) => {
      const counts = await tx.$queryRaw<Array<{ chunks: bigint; embeddings: bigint }>>`
        SELECT COUNT(*) AS chunks, COUNT(embedding) AS embeddings
        FROM "chunks" WHERE document_id = ${id}::uuid
      `;
      await tx.document.delete({ where: { id } });
      const left = await tx.$queryRaw<Array<{ remaining: bigint }>>`
        SELECT COUNT(*) AS remaining FROM "chunks" WHERE document_id = ${id}::uuid
      `;
      return {
        documentId: id,
        erasedAt: new Date().toISOString(),
        wasSoftDeleted: document.deletedAt !== null,
        chunksDeleted: Number(counts[0]?.chunks ?? 0),
        embeddingsDeleted: Number(counts[0]?.embeddings ?? 0),
        chunksRemaining: Number(left[0]?.remaining ?? 0),
      };
    });
    await this.removeQueuedIngest(id, document.checksum);
    await this.audit.record({
      action: 'document.erased',
      actorType: 'user',
      actorUserId,
      targetType: 'document',
      targetId: id,
      workspaceId,
      metadata: {
        chunksDeleted: receipt.chunksDeleted,
        embeddingsDeleted: receipt.embeddingsDeleted,
      },
    });
    return receipt;
  }

  async removeQueuedIngest(documentId: string, checksum: string): Promise<void> {
    const job = await this.queue.getJob(`ingest-${documentId}-${checksum.slice(0, 12)}`);
    if (!job) {
      return;
    }
    const state = await job.getState();
    if (state !== 'active') {
      await job.remove().catch(() => undefined);
    }
  }

  private async enqueue(documentId: string, checksum: string): Promise<void> {
    const jobId = `ingest-${documentId}-${checksum.slice(0, 12)}`;
    const existing = await this.queue.getJob(jobId);
    if (existing) {
      const state = await existing.getState();
      if (state === 'completed' || state === 'failed') {
        await existing.remove();
      } else {
        return;
      }
    }
    await this.queue.add(
      'ingest',
      { documentId },
      {
        jobId,
        attempts: 2,
        backoff: { type: 'exponential', delay: 500 },
        removeOnComplete: 100,
        removeOnFail: 50,
      },
    );
    logger.info({ documentId }, 'document ingest queued');
  }
}
