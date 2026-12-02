import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DocumentStatus, Prisma } from '@prisma/client';
import { Queue } from 'bullmq';
import { INGEST_QUEUE } from '../embeddings/embedding.constants';
import { logger } from '../logger/logger';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { contentChecksum, toDocumentView, type DocumentView } from './document-view';
import type { IngestJob } from './ingest.job';

const documentInclude = { _count: { select: { chunks: true } } } satisfies Prisma.DocumentInclude;

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(INGEST_QUEUE) private readonly queue: Queue<IngestJob>,
  ) {}

  async create(
    workspaceId: string,
    input: CreateDocumentDto,
  ): Promise<{ idempotent: boolean; document: DocumentView }> {
    const checksum = contentChecksum(input.body);
    const sourceUri = input.sourceUri?.trim() || `upload://sha256/${checksum}`;
    const byteSize = Buffer.byteLength(input.body, 'utf8');

    const existing = await this.prisma.document.findUnique({
      where: { workspaceId_sourceUri_checksum: { workspaceId, sourceUri, checksum } },
      include: documentInclude,
    });

    if (existing && !existing.deletedAt && existing.status !== DocumentStatus.FAILED) {
      return { idempotent: true, document: toDocumentView(existing) };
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
        },
        include: documentInclude,
      });
      await this.enqueue(updated.id, checksum);
      return { idempotent: true, document: toDocumentView(updated) };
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
          },
        }),
      ]);
      await this.enqueue(sameSource.id, checksum);
      const updated = await this.prisma.document.findUniqueOrThrow({
        where: { id: sameSource.id },
        include: documentInclude,
      });
      return { idempotent: false, document: toDocumentView(updated) };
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
          status: DocumentStatus.QUEUED,
        },
        include: documentInclude,
      });
      await this.enqueue(created.id, checksum);
      return { idempotent: false, document: toDocumentView(created) };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const raced = await this.prisma.document.findUniqueOrThrow({
          where: { workspaceId_sourceUri_checksum: { workspaceId, sourceUri, checksum } },
          include: documentInclude,
        });
        return { idempotent: true, document: toDocumentView(raced) };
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

  async remove(workspaceId: string, id: string): Promise<void> {
    const result = await this.prisma.document.updateMany({
      where: { id, workspaceId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (result.count === 0) {
      throw new NotFoundException('Document not found');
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
