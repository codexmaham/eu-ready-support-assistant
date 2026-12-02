import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { RolesGuard } from './roles.guard';

function contextWith(user: { role?: string } | undefined, roles: string[] | undefined): ExecutionContext {
  const reflector = {
    getAllAndOverride: () => roles,
  };
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
    reflector,
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  function guardFor(roles: string[] | undefined, role?: string) {
    const local = new RolesGuard({
      getAllAndOverride: () => roles,
    } as unknown as Reflector);
    return local.canActivate(contextWith(role ? { role } : undefined, roles));
  }

  it('allows a route with no role requirement', () => {
    expect(guardFor(undefined, undefined)).toBe(true);
  });

  it('allows an admin on an admin route and rejects a member', () => {
    expect(guardFor(['ADMIN'], 'ADMIN')).toBe(true);
    expect(() => guardFor(['ADMIN'], 'MEMBER')).toThrow(ForbiddenException);
  });

  it('rejects a request with no user when a role is required', () => {
    expect(() => guardFor(['ADMIN'])).toThrow(ForbiddenException);
  });
});
