import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import type { AccessClaims } from '../auth/access-claims';
import { CurrentUser } from '../auth/current-user.decorator';
import { AccessAuthGuard } from '../auth/guards/access-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { RateLimitService } from '../auth/rate-limit.service';
import { Roles } from '../auth/roles.decorator';
import { CreateDocumentDto } from './dto/create-document.dto';
import { DocumentsService } from './documents.service';

const INGEST_LIMIT = 10;
const INGEST_WINDOW_MS = 60_000;

@Controller({ path: 'documents', version: '1' })
@UseGuards(AccessAuthGuard, RolesGuard)
export class DocumentsController {
  constructor(
    private readonly documents: DocumentsService,
    private readonly rates: RateLimitService,
  ) {}

  @Post()
  @Roles('ADMIN')
  @Header('Cache-Control', 'no-store')
  async create(
    @CurrentUser() user: AccessClaims,
    @Body() body: CreateDocumentDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.rates.enforce(`ingest:user:${user.sub}`, INGEST_LIMIT, INGEST_WINDOW_MS);
    const result = await this.documents.create(user.workspaceId, body, user.sub);
    response.status(result.idempotent ? 200 : 202);
    return {
      idempotent: result.idempotent,
      redactionCount: result.redactionCount,
      ...result.document,
    };
  }

  @Get()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async list(@CurrentUser() user: AccessClaims) {
    return { documents: await this.documents.list(user.workspaceId) };
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  getOne(
    @CurrentUser() user: AccessClaims,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.documents.get(user.workspaceId, id);
  }

  @Delete(':id')
  @Roles('ADMIN')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async remove(
    @CurrentUser() user: AccessClaims,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    await this.rates.enforce(`ingest:user:${user.sub}`, INGEST_LIMIT, INGEST_WINDOW_MS);
    await this.documents.remove(user.workspaceId, id, user.sub);
  }

  /** Hard erasure. Separate from DELETE, which stays a slice 3 soft delete. */
  @Post(':id/erase')
  @Roles('ADMIN')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async erase(
    @CurrentUser() user: AccessClaims,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    await this.rates.enforce(`ingest:user:${user.sub}`, INGEST_LIMIT, INGEST_WINDOW_MS);
    return this.documents.erase(user.workspaceId, id, user.sub);
  }
}
