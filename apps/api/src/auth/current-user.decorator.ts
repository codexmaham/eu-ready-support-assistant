import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AccessClaims } from './access-claims';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AccessClaims => {
    const request = context.switchToHttp().getRequest<Request & { user?: AccessClaims }>();
    if (!request.user) {
      throw new Error('CurrentUser used without AccessAuthGuard');
    }
    return request.user;
  },
);
