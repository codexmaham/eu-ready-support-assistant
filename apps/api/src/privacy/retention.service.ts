import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { AuditService } from '../audit/audit.service';
import { logger } from '../logger/logger';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEFAULT_ASK_HISTORY_RETENTION_DAYS,
  DEFAULT_RETENTION_SWEEP_EVERY_MS,
  PRIVACY_QUEUE,
  RETENTION_JOB,
  RETENTION_SCHEDULER_ID,
  type PrivacyJob,
} from './privacy.constants';

const DAY_MS = 24 * 60 * 60 * 1000;

export type RetentionResult = {
  askHistoryDeleted: number;
  expiredRefreshTokensDeleted: number;
  expiredOAuthTransactionsDeleted: number;
  cutoff: string;
};

@Injectable()
export class RetentionService implements OnApplicationBootstrap {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    @InjectQueue(PRIVACY_QUEUE) private readonly queue: Queue<PrivacyJob>,
  ) {}

  retentionDays(): number {
    return this.config.get<number>('ASK_HISTORY_RETENTION_DAYS') ?? DEFAULT_ASK_HISTORY_RETENTION_DAYS;
  }

  sweepEveryMs(): number {
    return this.config.get<number>('RETENTION_SWEEP_EVERY_MS') ?? DEFAULT_RETENTION_SWEEP_EVERY_MS;
  }

  async onApplicationBootstrap(): Promise<void> {
    if (this.sweepEveryMs() > 0) {
      await this.schedule();
    }
  }

  /** One BullMQ job scheduler, shared by every API process through Redis. */
  async schedule(): Promise<void> {
    await this.queue.upsertJobScheduler(
      RETENTION_SCHEDULER_ID,
      { every: this.sweepEveryMs() > 0 ? this.sweepEveryMs() : DEFAULT_RETENTION_SWEEP_EVERY_MS },
      {
        name: RETENTION_JOB,
        data: { kind: 'retention' },
        opts: { removeOnComplete: 20, removeOnFail: 20 },
      },
    );
    logger.info({ everyMs: this.sweepEveryMs() }, 'retention sweep scheduled');
  }

  /** Deletes ask history older than the TTL, plus expired auth leftovers. */
  async purge(now = new Date()): Promise<RetentionResult> {
    const cutoff = new Date(now.getTime() - this.retentionDays() * DAY_MS);
    const [askHistory, refreshTokens, oauth] = await this.prisma.$transaction([
      this.prisma.askHistory.deleteMany({ where: { createdAt: { lt: cutoff } } }),
      this.prisma.refreshToken.deleteMany({
        where: { expiresAt: { lt: new Date(now.getTime() - DAY_MS) } },
      }),
      this.prisma.oAuthTransaction.deleteMany({ where: { expiresAt: { lt: now } } }),
    ]);
    const result: RetentionResult = {
      askHistoryDeleted: askHistory.count,
      expiredRefreshTokensDeleted: refreshTokens.count,
      expiredOAuthTransactionsDeleted: oauth.count,
      cutoff: cutoff.toISOString(),
    };
    if (askHistory.count + refreshTokens.count + oauth.count > 0) {
      await this.audit.record({
        action: 'retention.purged',
        actorType: 'system',
        targetType: 'ask_history',
        metadata: {
          askHistoryDeleted: result.askHistoryDeleted,
          expiredRefreshTokensDeleted: result.expiredRefreshTokensDeleted,
          expiredOAuthTransactionsDeleted: result.expiredOAuthTransactionsDeleted,
          retentionDays: this.retentionDays(),
        },
      });
    }
    logger.info({ ...result }, 'retention sweep');
    return result;
  }
}
