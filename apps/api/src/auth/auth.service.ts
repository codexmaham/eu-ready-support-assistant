import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { logger } from '../logger/logger';
import type { PublicUser } from './access-claims';
import { GITHUB_OAUTH, type GithubOAuth, type GithubProfile } from './github-oauth';
import { hashPassword, verifyPassword } from './password';
import { sha256, TokenService, type SessionUser } from './token.service';

const INVALID_CREDENTIALS = 'Invalid email or password';
const SIGN_UP_REJECTED = 'Could not create an account with those details';
const OAUTH_FAILED = 'GitHub sign-in could not be completed';

@Injectable()
export class AuthService implements OnModuleInit {
  private dummyHash = '';

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    @Inject(GITHUB_OAUTH) private readonly github: GithubOAuth,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyHash = await hashPassword('not-a-real-password');
  }

  oauthEnabled(): boolean {
    return this.github.enabled();
  }

  async signUp(input: { email: string; password: string; displayName: string }): Promise<{
    accessToken: string;
    refreshToken: string;
    user: PublicUser;
  }> {
    const email = normalizeEmail(input.email);
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      await verifyPassword(this.dummyHash, input.password);
      throw new ConflictException(SIGN_UP_REJECTED);
    }
    const passwordHash = await hashPassword(input.password);
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const workspace = await tx.workspace.create({
          data: { name: `${input.displayName.trim()} workspace`.slice(0, 120) },
        });
        const created = await tx.user.create({
          data: {
            email,
            displayName: input.displayName.trim(),
            passwordHash,
            role: UserRole.ADMIN,
            workspaceId: workspace.id,
            identities: {
              create: { provider: 'password', providerUserId: email },
            },
          },
        });
        return created;
      });
      await this.audit.record({
        action: 'auth.sign_up',
        actorType: 'user',
        actorUserId: user.id,
        targetType: 'user',
        targetId: user.id,
        workspaceId: user.workspaceId,
        metadata: { method: 'password' },
      });
      return this.sessionFor(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(SIGN_UP_REJECTED);
      }
      throw error;
    }
  }

  async signIn(input: { email: string; password: string }): Promise<{
    accessToken: string;
    refreshToken: string;
    user: PublicUser;
  }> {
    const email = normalizeEmail(input.email);
    const user = await this.prisma.user.findUnique({ where: { email } });
    const hash = user?.passwordHash ?? this.dummyHash;
    const matches = await verifyPassword(hash, input.password);
    if (!user || !user.passwordHash || !matches || user.status !== 'ACTIVE' || user.erasedAt) {
      // The email is not stored. A known account is recorded by id so its
      // workspace admin can see failed attempts; an unknown one has no target.
      await this.audit.record({
        action: 'auth.sign_in_failed',
        actorType: 'anonymous',
        targetType: user ? 'user' : null,
        targetId: user?.id ?? null,
        workspaceId: user?.workspaceId ?? null,
        metadata: { method: 'password', knownAccount: Boolean(user) },
      });
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    await this.audit.record({
      action: 'auth.sign_in',
      actorType: 'user',
      actorUserId: user.id,
      targetType: 'user',
      targetId: user.id,
      workspaceId: user.workspaceId,
      metadata: { method: 'password' },
    });
    return this.sessionFor(user);
  }

  async refresh(rawToken: string): Promise<{
    accessToken: string;
    refreshToken: string;
    user: PublicUser;
  }> {
    const rotated = await this.tokens.rotateRefresh(rawToken);
    const accessToken = await this.tokens.signAccess(rotated.user);
    return { accessToken, refreshToken: rotated.refreshToken, user: toPublic(rotated.user) };
  }

  async signOut(rawToken: string | null): Promise<void> {
    if (!rawToken) {
      return;
    }
    await this.tokens.revokeRefresh(rawToken);
  }

  async me(userId: string): Promise<PublicUser> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, status: 'ACTIVE', erasedAt: null },
    });
    if (!user) {
      throw new UnauthorizedException('Sign in required');
    }
    return toPublic(user);
  }

  async beginGithub(): Promise<{ url: string; state: string }> {
    if (!this.github.enabled()) {
      throw new NotFoundException('GitHub sign-in is not configured');
    }
    const state = randomBytes(16).toString('base64url');
    const codeVerifier = randomBytes(32).toString('base64url');
    const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
    await this.prisma.oAuthTransaction.create({
      data: {
        stateHash: sha256(state),
        codeVerifier,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });
    return { url: this.github.authorizationUrl({ state, codeChallenge }), state };
  }

  async completeGithub(input: { code: string; state: string }): Promise<{
    accessToken: string;
    refreshToken: string;
    user: PublicUser;
  }> {
    if (!this.github.enabled()) {
      throw new NotFoundException('GitHub sign-in is not configured');
    }
    const transaction = await this.prisma.oAuthTransaction.findUnique({
      where: { stateHash: sha256(input.state) },
    });
    if (!transaction || transaction.expiresAt.getTime() <= Date.now()) {
      if (transaction) {
        await this.prisma.oAuthTransaction.delete({ where: { id: transaction.id } }).catch(() => undefined);
      }
      throw new UnauthorizedException(OAUTH_FAILED);
    }
    await this.prisma.oAuthTransaction.delete({ where: { id: transaction.id } });
    let profile: GithubProfile;
    try {
      profile = await this.github.exchange({
        code: input.code,
        codeVerifier: transaction.codeVerifier,
      });
    } catch (error) {
      logger.warn({ err: error instanceof Error ? error.message : 'oauth' }, 'github sign-in failed');
      throw new UnauthorizedException(OAUTH_FAILED);
    }
    const user = await this.linkGithub(profile);
    await this.audit.record({
      action: 'auth.sign_in',
      actorType: 'user',
      actorUserId: user.id,
      targetType: 'user',
      targetId: user.id,
      workspaceId: user.workspaceId,
      metadata: { method: 'github' },
    });
    return this.sessionFor(user);
  }

  private async linkGithub(profile: GithubProfile) {
    const email = normalizeEmail(profile.email);
    const existingIdentity = await this.prisma.identity.findUnique({
      where: { provider_providerUserId: { provider: 'github', providerUserId: profile.providerUserId } },
      include: { user: true },
    });
    if (existingIdentity) {
      return existingIdentity.user;
    }
    const byEmail = await this.prisma.user.findUnique({ where: { email } });
    if (byEmail) {
      await this.prisma.identity.create({
        data: { userId: byEmail.id, provider: 'github', providerUserId: profile.providerUserId },
      });
      return byEmail;
    }
    return this.prisma.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: { name: `${profile.login} workspace`.slice(0, 120) },
      });
      return tx.user.create({
        data: {
          email,
          displayName: profile.login.slice(0, 80),
          role: UserRole.ADMIN,
          workspaceId: workspace.id,
          identities: {
            create: { provider: 'github', providerUserId: profile.providerUserId },
          },
        },
      });
    });
  }

  private async sessionFor(user: {
    id: string;
    email: string;
    displayName: string;
    role: UserRole;
    workspaceId: string;
    passwordHash?: string | null;
  }) {
    const accessToken = await this.tokens.signAccess(user);
    const refreshToken = await this.tokens.issueRefresh(user.id, randomUUID());
    return { accessToken, refreshToken, user: toPublic(user) };
  }
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function toPublic(user: Pick<SessionUser, 'id' | 'email' | 'displayName' | 'role' | 'workspaceId'>): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    workspaceId: user.workspaceId,
  };
}
