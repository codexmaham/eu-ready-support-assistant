import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import type { AccessClaims } from '../auth/access-claims';
import { CurrentUser } from '../auth/current-user.decorator';
import { AccessAuthGuard } from '../auth/guards/access-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { AuditService } from './audit.service';
import { ListAuditDto } from './dto/list-audit.dto';

@Controller({ path: 'audit', version: '1' })
@UseGuards(AccessAuthGuard, RolesGuard)
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @Roles('ADMIN')
  @Header('Cache-Control', 'no-store')
  list(@CurrentUser() user: AccessClaims, @Query() query: ListAuditDto) {
    return this.audit.list(user.workspaceId, { limit: query.limit ?? 25, cursor: query.cursor });
  }
}
