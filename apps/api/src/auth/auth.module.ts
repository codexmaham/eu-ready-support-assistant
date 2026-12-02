import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { GITHUB_OAUTH, GithubOAuthClient } from './github-oauth';
import { AccessAuthGuard } from './guards/access-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { RateLimitService } from './rate-limit.service';
import { TokenService } from './token.service';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    RateLimitService,
    AccessAuthGuard,
    RolesGuard,
    GithubOAuthClient,
    { provide: GITHUB_OAUTH, useExisting: GithubOAuthClient },
  ],
  exports: [AuthService, TokenService, RateLimitService, AccessAuthGuard, RolesGuard, GITHUB_OAUTH],
})
export class AuthModule {}
