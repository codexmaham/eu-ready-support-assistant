import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { logger } from '../logger/logger';
import { requestContext } from '../logger/request-context';
import { PrismaService } from '../prisma/prisma.service';
import type { AuditEntry } from './audit-actions';

export type AuditEventView = {
  id: string;
  occurredAt: string;
  actorType: string;
  actorUserId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  workspaceId: string | null;
  requestId: string | null;
  metadata: Prisma.JsonValue;
};

type Client = Prisma.TransactionClient | PrismaService;

/**
 * Append-only by construction: this service has `record` and `list` and no
 * update or delete. The database trigger from the slice 4 migration also
 * rejects UPDATE, DELETE, and TRUNCATE on `audit_events`.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, client: Client = this.prisma): Promise<void> {
    const requestId = requestContext.getStore()?.requestId ?? null;
    await client.auditEvent.create({
      data: {
        action: entry.action,
        actorType: entry.actorType,
        actorUserId: entry.actorUserId ?? null,
        targetType: entry.targetType ?? null,
        targetId: entry.targetId ?? null,
        workspaceId: entry.workspaceId ?? null,
        requestId,
        metadata: (entry.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
    logger.info(
      { audit: entry.action, targetType: entry.targetType ?? null, targetId: entry.targetId ?? null },
      'audit event',
    );
  }

  async list(
    workspaceId: string,
    options: { limit: number; cursor?: string },
  ): Promise<{ events: AuditEventView[]; nextCursor: string | null }> {
    const take = Math.min(Math.max(options.limit, 1), 100);
    const where: Prisma.AuditEventWhereInput = { workspaceId };
    if (options.cursor) {
      where.id = { lt: BigInt(options.cursor) };
    }
    const rows = await this.prisma.auditEvent.findMany({
      where,
      orderBy: { id: 'desc' },
      take: take + 1,
    });
    const page = rows.slice(0, take);
    const last = page[page.length - 1];
    return {
      events: page.map((row) => ({
        id: row.id.toString(),
        occurredAt: row.occurredAt.toISOString(),
        actorType: row.actorType,
        actorUserId: row.actorUserId,
        action: row.action,
        targetType: row.targetType,
        targetId: row.targetId,
        workspaceId: row.workspaceId,
        requestId: row.requestId,
        metadata: row.metadata,
      })),
      nextCursor: rows.length > take && last ? last.id.toString() : null,
    };
  }
}
