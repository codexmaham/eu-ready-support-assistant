import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ErasureStatus, type ErasureRequest } from '@prisma/client';
import { Queue } from 'bullmq';
import type { AccessClaims } from '../auth/access-claims';
import { AuditService } from '../audit/audit.service';
import { logger } from '../logger/logger';
import { PrismaService } from '../prisma/prisma.service';
import type { ErasureReceipt, ErasureRequestView, ErasureStatusLabel } from './erasure.types';
import { ERASURE_JOB, PRIVACY_QUEUE, type PrivacyJob } from './privacy.constants';

const LABELS: Record<ErasureStatus, ErasureStatusLabel> = {
  REQUESTED: 'requested',
  RUNNING: 'running',
  COMPLETED: 'completed',
  FAILED: 'failed',
};

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function toErasureView(row: ErasureRequest): ErasureRequestView {
  return {
    id: row.id,
    status: LABELS[row.status],
    subjectUserId: row.subjectUserId,
    createdAt: row.createdAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    errorMessage: row.errorMessage,
    receipt: (row.receipt as ErasureReceipt | null) ?? null,
  };
}

@Injectable()
export class ErasureService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @InjectQueue(PRIVACY_QUEUE) private readonly queue: Queue<PrivacyJob>,
  ) {}

  /**
   * Creates (or returns) the erasure request for `subjectUserId` and queues the
   * job. Idempotent per subject: an open or completed request is returned as is;
   * a failed one is re-queued under the same id.
   */
  async request(
    actor: AccessClaims,
    subjectUserId: string,
    reassignUploadsTo?: string,
  ): Promise<{ idempotent: boolean; request: ErasureRequestView; receiptToken: string | null }> {
    const self = actor.sub === subjectUserId;
    const subject = await this.prisma.user.findFirst({
      where: { id: subjectUserId, workspaceId: actor.workspaceId },
      select: { id: true, role: true, workspaceId: true },
    });
    if (!subject) {
      throw new NotFoundException('User not found');
    }
    if (!self && actor.role !== 'ADMIN') {
      throw new NotFoundException('User not found');
    }

    const existing = await this.prisma.erasureRequest.findFirst({
      where: { subjectUserId },
      orderBy: { createdAt: 'desc' },
    });
    if (existing && existing.status !== ErasureStatus.FAILED) {
      return { idempotent: true, request: toErasureView(existing), receiptToken: null };
    }

    if (reassignUploadsTo) {
      if (reassignUploadsTo === subjectUserId) {
        throw new BadRequestException('Uploads cannot be reassigned to the person being erased');
      }
      const target = await this.prisma.user.findFirst({
        where: { id: reassignUploadsTo, workspaceId: subject.workspaceId, status: 'ACTIVE' },
        select: { id: true },
      });
      if (!target) {
        throw new BadRequestException('Reassignment target must be an active user in this workspace');
      }
    }

    if (subject.role === 'ADMIN') {
      const [admins, others] = await Promise.all([
        this.prisma.user.count({
          where: { workspaceId: subject.workspaceId, role: 'ADMIN', id: { not: subjectUserId } },
        }),
        this.prisma.user.count({
          where: { workspaceId: subject.workspaceId, id: { not: subjectUserId } },
        }),
      ]);
      if (others > 0 && admins === 0) {
        throw new ConflictException('Promote another admin before erasing the last admin');
      }
    }

    const receiptToken = randomBytes(24).toString('base64url');
    const row = existing
      ? await this.prisma.erasureRequest.update({
          where: { id: existing.id },
          data: {
            status: ErasureStatus.REQUESTED,
            errorMessage: null,
            startedAt: null,
            completedAt: null,
            reassignToUserId: reassignUploadsTo ?? null,
            receiptTokenHash: hashToken(receiptToken),
            requestedById: actor.sub,
          },
        })
      : await this.prisma.erasureRequest.create({
          data: {
            subjectUserId,
            requestedById: actor.sub,
            workspaceId: subject.workspaceId,
            reassignToUserId: reassignUploadsTo ?? null,
            receiptTokenHash: hashToken(receiptToken),
          },
        });

    await this.audit.record({
      action: 'privacy.erasure_requested',
      actorType: 'user',
      actorUserId: actor.sub,
      targetType: 'user',
      targetId: subjectUserId,
      workspaceId: subject.workspaceId,
      metadata: {
        requestId: row.id,
        self,
        reassignUploads: Boolean(reassignUploadsTo),
        retry: Boolean(existing),
      },
    });
    await this.enqueue(row.id);
    return { idempotent: false, request: toErasureView(row), receiptToken };
  }

  async enqueue(requestId: string): Promise<void> {
    const jobId = `erasure-${requestId}`;
    const job = await this.queue.getJob(jobId);
    if (job) {
      const state = await job.getState();
      if (state === 'completed' || state === 'failed') {
        await job.remove();
      } else {
        return;
      }
    }
    await this.queue.add(
      ERASURE_JOB,
      { kind: 'erasure', requestId },
      {
        jobId,
        attempts: 3,
        backoff: { type: 'exponential', delay: 500 },
        removeOnComplete: 100,
        removeOnFail: 100,
      },
    );
    logger.info({ requestId }, 'erasure queued');
  }

  /** Reads a request with its receipt token. Works after the account is gone. */
  async status(requestId: string, token: string | undefined): Promise<ErasureRequestView> {
    const row = await this.prisma.erasureRequest.findUnique({ where: { id: requestId } });
    if (!row || !token) {
      throw new NotFoundException('Erasure request not found');
    }
    const expected = Buffer.from(row.receiptTokenHash, 'hex');
    const actual = Buffer.from(hashToken(token), 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      throw new NotFoundException('Erasure request not found');
    }
    return toErasureView(row);
  }
}
