import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { SignJWT, jwtVerify } from 'jose';
import { PrismaService } from '../prisma/prisma.service';
import type { AccessClaims, AccessRole, PublicUser } from './access-claims';
import { refreshDecision } from './refresh-decision';

const ACCESS_TTL = '15m';
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type SessionUser = PublicUser & { passwordHash: string | null };

@Injectable()
export class TokenService {
  constructor(private readonly prisma: PrismaService) {}

  async signAccess(user: { id: string; email: string; role: UserRole; workspaceId: string }): Promise<string> {
    const secret = accessSecret();
    return new SignJWT({
      email: user.email,
      role: user.role,
      workspaceId: user.workspaceId,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(ACCESS_TTL)
      .sign(secret);
  }

  async verifyAccess(token: string): Promise<AccessClaims> {
    try {
      const { payload } = await jwtVerify(token, accessSecret());
      const sub = payload.sub;
      const email = payload.email;
      const role = payload.role;
      const workspaceId = payload.workspaceId;
      if (
        typeof sub !== 'string' ||
        typeof email !== 'string' ||
        (role !== 'ADMIN' && role !== 'MEMBER') ||
        typeof workspaceId !== 'string'
      ) {
        throw new Error('incomplete access token');
      }
      return { sub, email, role: role as AccessRole, workspaceId };
    } catch {
      throw new UnauthorizedException('Sign in required');
    }
  }

  async issueRefresh(userId: string, familyId = randomUUID()): Promise<string> {
    const raw = randomBytes(32).toString('base64url');
    await this.prisma.refreshToken.create({
      data: {
        userId,
        familyId,
        tokenHash: sha256(raw),
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      },
    });
    return raw;
  }

  async rotateRefresh(rawToken: string): Promise<{ refreshToken: string; user: SessionUser }> {
    const hash = sha256(rawToken);
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{
          id: string;
          user_id: string;
          family_id: string;
          revoked_at: Date | null;
          replaced_by_id: string | null;
          expires_at: Date;
        }>
      >`SELECT id, user_id, family_id, revoked_at, replaced_by_id, expires_at
        FROM refresh_tokens WHERE token_hash = ${hash} FOR UPDATE`;
      const row = rows[0];
      const decision = refreshDecision(
        row
          ? {
              revokedAt: row.revoked_at,
              replacedById: row.replaced_by_id,
              expiresAt: row.expires_at,
            }
          : null,
        new Date(),
      );
      if (decision === 'reuse' && row) {
        await tx.refreshToken.updateMany({
          where: { familyId: row.family_id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        return { kind: 'reject' as const };
      }
      if (decision !== 'ok' || !row) {
        return { kind: 'reject' as const };
      }
      const user = await tx.user.findFirst({
        where: { id: row.user_id, status: 'ACTIVE', erasedAt: null },
      });
      if (!user) {
        throw new UnauthorizedException('Sign in required');
      }
      const nextId = randomUUID();
      const nextRaw = randomBytes(32).toString('base64url');
      await tx.refreshToken.update({
        where: { id: row.id },
        data: { revokedAt: new Date(), replacedById: nextId },
      });
      await tx.refreshToken.create({
        data: {
          id: nextId,
          userId: user.id,
          familyId: row.family_id,
          tokenHash: sha256(nextRaw),
          expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
        },
      });
      return {
        kind: 'ok' as const,
        refreshToken: nextRaw,
        user: {
          id: user.id,
          email: user.email,
          displayName: user.displayName,
          role: user.role,
          workspaceId: user.workspaceId,
          passwordHash: user.passwordHash,
        },
      };
    }).then((outcome) => {
      if (outcome.kind !== 'ok') {
        throw new UnauthorizedException('Sign in required');
      }
      return { refreshToken: outcome.refreshToken, user: outcome.user };
    });
  }

  async revokeRefresh(rawToken: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}

function accessSecret(): Uint8Array {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('JWT_ACCESS_SECRET must be at least 16 characters');
  }
  return new TextEncoder().encode(secret);
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
