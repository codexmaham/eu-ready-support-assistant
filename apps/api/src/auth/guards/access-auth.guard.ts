import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import type { AccessClaims } from '../access-claims';
import { TokenService } from '../token.service';

@Injectable()
export class AccessAuthGuard implements CanActivate {
  constructor(private readonly tokens: TokenService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: AccessClaims }>();
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Sign in required');
    }
    request.user = await this.tokens.verifyAccess(header.slice('Bearer '.length).trim());
    return true;
  }
}
