import { Body, Controller, Get, Header, HttpCode, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { clearRefreshCookieHeader, readCookie, REFRESH_COOKIE, refreshCookieHeader } from './cookies';
import { CurrentUser } from './current-user.decorator';
import { SignInDto } from './dto/sign-in.dto';
import { SignUpDto } from './dto/sign-up.dto';
import { AccessAuthGuard } from './guards/access-auth.guard';
import { UseGuards } from '@nestjs/common';
import type { AccessClaims } from './access-claims';
import { RateLimitService } from './rate-limit.service';

const SIGN_IN_LIMIT = 5;
const SIGN_IN_WINDOW_MS = 60_000;

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly rates: RateLimitService,
  ) {}

  @Post('sign-up')
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  async signUp(
    @Body() body: SignUpDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const session = await this.auth.signUp(body);
    response.setHeader('Set-Cookie', refreshCookieHeader(session.refreshToken));
    return { accessToken: session.accessToken, expiresIn: 900, user: session.user };
  }

  @Post('sign-in')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async signIn(
    @Body() body: SignInDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const ip = request.ip || request.socket.remoteAddress || 'unknown';
    const email = body.email.trim().toLowerCase();
    const ipLimit = positiveInt(process.env.SIGNIN_IP_LIMIT, SIGN_IN_LIMIT);
    const emailLimit = positiveInt(process.env.SIGNIN_EMAIL_LIMIT, SIGN_IN_LIMIT);
    await this.rates.enforce(`signin:ip:${ip}`, ipLimit, SIGN_IN_WINDOW_MS);
    await this.rates.enforce(`signin:email:${email}`, emailLimit, SIGN_IN_WINDOW_MS);
    const session = await this.auth.signIn(body);
    response.setHeader('Set-Cookie', refreshCookieHeader(session.refreshToken));
    return { accessToken: session.accessToken, expiresIn: 900, user: session.user };
  }

  @Post('refresh')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const raw = readCookie(request.headers.cookie, REFRESH_COOKIE);
    if (!raw) {
      response.setHeader('Set-Cookie', clearRefreshCookieHeader());
      return this.auth.refresh('');
    }
    try {
      const session = await this.auth.refresh(raw);
      response.setHeader('Set-Cookie', refreshCookieHeader(session.refreshToken));
      return { accessToken: session.accessToken, expiresIn: 900, user: session.user };
    } catch (error) {
      response.setHeader('Set-Cookie', clearRefreshCookieHeader());
      throw error;
    }
  }

  @Post('sign-out')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async signOut(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const raw = readCookie(request.headers.cookie, REFRESH_COOKIE);
    await this.auth.signOut(raw);
    response.setHeader('Set-Cookie', clearRefreshCookieHeader());
  }

  @Get('me')
  @UseGuards(AccessAuthGuard)
  @Header('Cache-Control', 'no-store')
  me(@CurrentUser() user: AccessClaims) {
    return this.auth.me(user.sub);
  }

  @Get('oauth/github')
  @Header('Cache-Control', 'no-store')
  async githubStart(@Res() response: Response) {
    const started = await this.auth.beginGithub();
    response.redirect(started.url);
  }

  @Get('oauth/github/callback')
  @Header('Cache-Control', 'no-store')
  async githubCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const session = await this.auth.completeGithub({ code: code ?? '', state: state ?? '' });
    response.setHeader('Set-Cookie', refreshCookieHeader(session.refreshToken));
    return { accessToken: session.accessToken, expiresIn: 900, user: session.user };
  }
}
