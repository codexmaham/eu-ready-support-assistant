import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import type { AccessClaims } from '../access-claims';
import { TokenService } from '../token.service';

/**
 * Verifies the JWT, then reloads the user. Slice 4: an erased or deleted user
 * is rejected at once instead of when the 15 minute token expires, and a role
 * change takes effect on the next request.
 */
@Injectable()
export class AccessAuthGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: AccessClaims }>();
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Sign in required');
    }
    const claims = await this.tokens.verifyAccess(header.slice('Bearer '.length).trim());
    const user = await this.prisma.user.findUnique({
      where: { id: claims.sub },
      select: { id: true, email: true, role: true, workspaceId: true, status: true, erasedAt: true },
    });
    if (!user || user.status !== 'ACTIVE' || user.erasedAt) {
      throw new UnauthorizedException('Sign in required');
    }
    request.user = {
      sub: user.id,
      email: user.email,
      role: user.role,
      workspaceId: user.workspaceId,
    };
    return true;
  }
}
