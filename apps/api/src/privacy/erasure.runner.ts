import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { ErasureStatus, Prisma } from '@prisma/client';
import { Queue } from 'bullmq';
import { AuditService } from '../audit/audit.service';
import { INGEST_QUEUE } from '../embeddings/embedding.constants';
import type { IngestJob } from '../documents/ingest.job';
import { logger } from '../logger/logger';
import { PrismaService } from '../prisma/prisma.service';
import type { ErasureReceipt } from './erasure.types';

/**
 * The erasure job. Everything that removes data, and the status change to
 * COMPLETED, happens in one transaction, so a crash leaves either nothing
 * done or everything done. Running it again after completion is a no-op.
 */
@Injectable()
export class ErasureRunner {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @InjectQueue(INGEST_QUEUE) private readonly ingestQueue: Queue<IngestJob>,
  ) {}

  async run(requestId: string): Promise<ErasureReceipt | null> {
    const request = await this.prisma.erasureRequest.findUnique({ where: { id: requestId } });
    if (!request) {
      logger.warn({ requestId }, 'erasure request missing');
      return null;
    }
    if (request.status === ErasureStatus.COMPLETED) {
      return request.receipt as ErasureReceipt;
    }
    await this.prisma.erasureRequest.update({
      where: { id: requestId },
      data: { status: ErasureStatus.RUNNING, startedAt: new Date(), errorMessage: null },
    });

    const receipt = await this.prisma.$transaction(
      async (tx) => {
        const subjectUserId = request.subjectUserId;
        const subject = await tx.user.findUnique({ where: { id: subjectUserId } });
        const receipt: ErasureReceipt = {
          requestId,
          subjectUserId,
          workspaceId: request.workspaceId,
          completedAt: '',
          subjectAlreadyAbsent: !subject,
          counts: {
            usersDeleted: 0,
            refreshTokensDeleted: 0,
            identitiesDeleted: 0,
            askHistoryDeleted: 0,
            documentsDeleted: 0,
            documentsReassigned: 0,
            chunksDeleted: 0,
            embeddingsDeleted: 0,
          },
          workspace: { deleted: false, renamed: false },
          deletedDocumentIds: [],
          reassignedDocumentIds: [],
          reassignedToUserId: null,
        };

        if (subject) {
          const uploads = await tx.document.findMany({
            where: { uploadedById: subjectUserId },
            select: { id: true },
          });
          const uploadIds = uploads.map((document) => document.id);

          if (request.reassignToUserId) {
            const target = await tx.user.findFirst({
              where: {
                id: request.reassignToUserId,
                workspaceId: subject.workspaceId,
                status: 'ACTIVE',
              },
              select: { id: true },
            });
            if (!target) {
              throw new Error('Reassignment target is no longer an active user in this workspace');
            }
            const moved = await tx.document.updateMany({
              where: { id: { in: uploadIds } },
              data: { uploadedById: target.id },
            });
            receipt.counts.documentsReassigned = moved.count;
            receipt.reassignedDocumentIds = uploadIds;
            receipt.reassignedToUserId = target.id;
          } else if (uploadIds.length > 0) {
            const counted = await this.countChunks(tx, uploadIds);
            const removed = await tx.document.deleteMany({ where: { id: { in: uploadIds } } });
            receipt.counts.documentsDeleted = removed.count;
            receipt.counts.chunksDeleted = counted.chunks;
            receipt.counts.embeddingsDeleted = counted.embeddings;
            receipt.deletedDocumentIds = uploadIds;
          }

          receipt.counts.askHistoryDeleted = (
            await tx.askHistory.deleteMany({ where: { userId: subjectUserId } })
          ).count;
          receipt.counts.refreshTokensDeleted = (
            await tx.refreshToken.deleteMany({ where: { userId: subjectUserId } })
          ).count;
          receipt.counts.identitiesDeleted = (
            await tx.identity.deleteMany({ where: { userId: subjectUserId } })
          ).count;

          const remainingUsers = await tx.user.count({
            where: { workspaceId: subject.workspaceId, id: { not: subjectUserId } },
          });
          await tx.user.delete({ where: { id: subjectUserId } });
          receipt.counts.usersDeleted = 1;

          const workspace = await tx.workspace.findUnique({ where: { id: subject.workspaceId } });
          if (workspace && remainingUsers === 0) {
            // Nobody is left to sign in to it. Its remaining documents go too.
            const leftover = await tx.document.findMany({
              where: { workspaceId: workspace.id },
              select: { id: true },
            });
            const leftoverIds = leftover.map((document) => document.id);
            if (leftoverIds.length > 0) {
              const counted = await this.countChunks(tx, leftoverIds);
              receipt.counts.documentsDeleted += leftoverIds.length;
              receipt.counts.chunksDeleted += counted.chunks;
              receipt.counts.embeddingsDeleted += counted.embeddings;
              receipt.deletedDocumentIds.push(...leftoverIds);
            }
            await tx.workspace.delete({ where: { id: workspace.id } });
            receipt.workspace.deleted = true;
          } else if (workspace && workspace.name === `${subject.displayName} workspace`.slice(0, 120)) {
            // Sign-up names a workspace after the person. Drop the name.
            await tx.workspace.update({
              where: { id: workspace.id },
              data: { name: `Workspace ${workspace.id.slice(0, 8)}` },
            });
            receipt.workspace.renamed = true;
          }
        }

        receipt.completedAt = new Date().toISOString();
        await tx.erasureRequest.update({
          where: { id: requestId },
          data: {
            status: ErasureStatus.COMPLETED,
            completedAt: new Date(receipt.completedAt),
            receipt: receipt as unknown as Prisma.InputJsonValue,
            errorMessage: null,
          },
        });
        await this.audit.record(
          {
            action: 'privacy.erasure_completed',
            actorType: 'system',
            targetType: 'user',
            targetId: subjectUserId,
            workspaceId: request.workspaceId,
            metadata: {
              requestId,
              ...receipt.counts,
              workspaceDeleted: receipt.workspace.deleted,
            },
          },
          tx,
        );
        return receipt;
      },
      { timeout: 30_000 },
    );

    await Promise.all(
      receipt.deletedDocumentIds.map((documentId) => this.dropIngestJobs(documentId)),
    );
    logger.info({ requestId, counts: receipt.counts }, 'erasure completed');
    return receipt;
  }

  async markFailed(requestId: string, error: unknown): Promise<void> {
    const message = (error instanceof Error ? error.message : 'Erasure failed').slice(0, 300);
    const request = await this.prisma.erasureRequest.updateMany({
      where: { id: requestId, status: { not: ErasureStatus.COMPLETED } },
      data: { status: ErasureStatus.FAILED, errorMessage: message },
    });
    if (request.count === 0) {
      return;
    }
    const row = await this.prisma.erasureRequest.findUnique({ where: { id: requestId } });
    await this.audit.record({
      action: 'privacy.erasure_failed',
      actorType: 'system',
      targetType: 'user',
      targetId: row?.subjectUserId ?? null,
      workspaceId: row?.workspaceId ?? null,
      metadata: { requestId },
    });
    logger.error({ requestId, err: message }, 'erasure failed');
  }

  private async countChunks(
    tx: Prisma.TransactionClient,
    documentIds: string[],
  ): Promise<{ chunks: number; embeddings: number }> {
    const rows = await tx.$queryRaw<Array<{ chunks: bigint; embeddings: bigint }>>`
      SELECT COUNT(*) AS chunks, COUNT(embedding) AS embeddings
      FROM "chunks" WHERE document_id = ANY(${documentIds}::uuid[])
    `;
    return { chunks: Number(rows[0]?.chunks ?? 0), embeddings: Number(rows[0]?.embeddings ?? 0) };
  }

  private async dropIngestJobs(documentId: string): Promise<void> {
    const jobs = await this.ingestQueue.getJobs(['waiting', 'delayed', 'prioritized']);
    await Promise.all(
      jobs
        .filter((job) => job?.data?.documentId === documentId)
        .map((job) => job.remove().catch(() => undefined)),
    );
  }
}
