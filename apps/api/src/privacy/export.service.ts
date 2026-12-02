import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

/**
 * The signed-in person's own data. Secrets are left out on purpose: no
 * password hash, no refresh token hashes, no OAuth verifiers. Other people's
 * rows in the same workspace are not included.
 */
@Injectable()
export class ExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async exportFor(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        workspace: { select: { id: true, name: true, redactDocumentsOnIngest: true } },
        identities: { select: { provider: true, providerUserId: true, createdAt: true } },
        refreshTokens: {
          select: { createdAt: true, expiresAt: true, revokedAt: true, familyId: true },
          orderBy: { createdAt: 'asc' },
        },
        askHistory: {
          select: {
            id: true,
            createdAt: true,
            redactedQuestion: true,
            redactionCount: true,
            known: true,
            citedDocumentIds: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        documents: {
          select: {
            id: true,
            title: true,
            sourceUri: true,
            byteSize: true,
            status: true,
            createdAt: true,
            deletedAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!user) {
      throw new UnauthorizedException('Sign in required');
    }
    const [auditEvents, erasureRequests] = await Promise.all([
      this.prisma.auditEvent.findMany({
        where: { OR: [{ actorUserId: userId }, { targetType: 'user', targetId: userId }] },
        orderBy: { id: 'asc' },
        take: 1_000,
      }),
      this.prisma.erasureRequest.findMany({
        where: { subjectUserId: userId },
        select: { id: true, status: true, createdAt: true, completedAt: true },
      }),
    ]);

    await this.audit.record({
      action: 'privacy.export',
      actorType: 'user',
      actorUserId: userId,
      targetType: 'user',
      targetId: userId,
      workspaceId: user.workspaceId,
      metadata: {
        askHistory: user.askHistory.length,
        documents: user.documents.length,
        auditEvents: auditEvents.length,
      },
    });

    return {
      format: 'eu-ready-support-assistant/export@1',
      exportedAt: new Date().toISOString(),
      note: 'Portfolio practice export. Ask history holds redacted questions only; the raw text was never stored.',
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        status: user.status,
        createdAt: user.createdAt.toISOString(),
        hasPassword: Boolean(user.passwordHash),
      },
      workspace: user.workspace,
      identities: user.identities,
      sessions: user.refreshTokens,
      askHistory: user.askHistory,
      uploadedDocuments: user.documents,
      erasureRequests,
      auditEvents: auditEvents.map((event) => ({
        id: event.id.toString(),
        occurredAt: event.occurredAt.toISOString(),
        action: event.action,
        actorType: event.actorType,
        targetType: event.targetType,
        targetId: event.targetId,
        requestId: event.requestId,
        metadata: event.metadata,
      })),
    };
  }
}
