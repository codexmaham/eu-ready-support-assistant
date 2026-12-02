import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AccessClaims } from '../auth/access-claims';
import { CurrentUser } from '../auth/current-user.decorator';
import { AccessAuthGuard } from '../auth/guards/access-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { RateLimitService } from '../auth/rate-limit.service';
import { Roles } from '../auth/roles.decorator';
import { RequestErasureDto } from './dto/request-erasure.dto';
import { ErasureService } from './erasure.service';
import { ExportService } from './export.service';

const PRIVACY_LIMIT = 10;
const PRIVACY_WINDOW_MS = 60_000;

@Controller({ path: 'privacy', version: '1' })
export class PrivacyController {
  constructor(
    private readonly erasure: ErasureService,
    private readonly exporter: ExportService,
    private readonly rates: RateLimitService,
  ) {}

  /** The signed-in person's own data as JSON. */
  @Get('export')
  @UseGuards(AccessAuthGuard)
  @Header('Cache-Control', 'no-store')
  async export(@CurrentUser() user: AccessClaims, @Res({ passthrough: true }) response: Response) {
    await this.rates.enforce(`privacy:user:${user.sub}`, PRIVACY_LIMIT, PRIVACY_WINDOW_MS);
    response.setHeader('Content-Disposition', 'attachment; filename="my-data.json"');
    return this.exporter.exportFor(user.sub);
  }

  /** Erase my own account. Returns 202 and a one-time receipt token. */
  @Post('erasure')
  @UseGuards(AccessAuthGuard)
  @Header('Cache-Control', 'no-store')
  async requestOwn(
    @CurrentUser() user: AccessClaims,
    @Body() body: RequestErasureDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.rates.enforce(`privacy:user:${user.sub}`, PRIVACY_LIMIT, PRIVACY_WINDOW_MS);
    const result = await this.erasure.request(user, user.sub, body.reassignUploadsTo);
    response.status(result.idempotent ? 200 : 202);
    return { idempotent: result.idempotent, receiptToken: result.receiptToken, ...result.request };
  }

  /** An admin erases a person in their own workspace. */
  @Post('erasure/users/:id')
  @UseGuards(AccessAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Header('Cache-Control', 'no-store')
  async requestFor(
    @CurrentUser() user: AccessClaims,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() body: RequestErasureDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.rates.enforce(`privacy:user:${user.sub}`, PRIVACY_LIMIT, PRIVACY_WINDOW_MS);
    const result = await this.erasure.request(user, id, body.reassignUploadsTo);
    response.status(result.idempotent ? 200 : 202);
    return { idempotent: result.idempotent, receiptToken: result.receiptToken, ...result.request };
  }

  /**
   * Status and receipt. Needs the receipt token from the 202 response in
   * `x-erasure-receipt-token`, not a session: the account may already be gone.
   */
  @Get('erasure/:id')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async status(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Headers('x-erasure-receipt-token') token: string | undefined,
    @Req() request: Request,
  ) {
    const ip = request.ip || request.socket.remoteAddress || 'unknown';
    await this.rates.enforce(`privacy:receipt:${ip}`, 60, PRIVACY_WINDOW_MS);
    return this.erasure.status(id, token);
  }
}
