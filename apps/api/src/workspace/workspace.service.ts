import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AccessClaims } from '../auth/access-claims';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { RetentionService } from '../privacy/retention.service';

@Injectable()
export class WorkspaceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly retention: RetentionService,
  ) {}

  async get(workspaceId: string) {
    const workspace = await this.prisma.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
      select: { id: true, name: true, redactDocumentsOnIngest: true },
    });
    return {
      ...workspace,
      askHistoryRetentionDays: this.retention.retentionDays(),
      questionRedaction: 'always' as const,
    };
  }

  async updateSettings(actor: AccessClaims, redactDocumentsOnIngest: boolean) {
    const before = await this.prisma.workspace.findUniqueOrThrow({
      where: { id: actor.workspaceId },
      select: { redactDocumentsOnIngest: true },
    });
    await this.prisma.workspace.update({
      where: { id: actor.workspaceId },
      data: { redactDocumentsOnIngest },
    });
    if (before.redactDocumentsOnIngest !== redactDocumentsOnIngest) {
      await this.audit.record({
        action: 'workspace.settings_changed',
        actorType: 'user',
        actorUserId: actor.sub,
        targetType: 'workspace',
        targetId: actor.workspaceId,
        workspaceId: actor.workspaceId,
        metadata: { setting: 'redactDocumentsOnIngest', value: redactDocumentsOnIngest },
      });
    }
    return this.get(actor.workspaceId);
  }

  async members(workspaceId: string) {
    const users = await this.prisma.user.findMany({
      where: { workspaceId },
      select: { id: true, displayName: true, email: true, role: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
    return users.map((user) => ({ ...user, createdAt: user.createdAt.toISOString() }));
  }

  async changeRole(actor: AccessClaims, userId: string, role: 'ADMIN' | 'MEMBER') {
    const target = await this.prisma.user.findFirst({
      where: { id: userId, workspaceId: actor.workspaceId },
      select: { id: true, role: true },
    });
    if (!target) {
      throw new NotFoundException('User not found');
    }
    if (target.role === role) {
      return { id: target.id, role };
    }
    if (target.role === 'ADMIN' && role === 'MEMBER') {
      const admins = await this.prisma.user.count({
        where: { workspaceId: actor.workspaceId, role: 'ADMIN' },
      });
      if (admins <= 1) {
        throw new ConflictException('A workspace needs at least one admin');
      }
    }
    await this.prisma.user.update({ where: { id: target.id }, data: { role } });
    await this.audit.record({
      action: 'member.role_changed',
      actorType: 'user',
      actorUserId: actor.sub,
      targetType: 'user',
      targetId: target.id,
      workspaceId: actor.workspaceId,
      metadata: { from: target.role, to: role },
    });
    return { id: target.id, role };
  }
}
