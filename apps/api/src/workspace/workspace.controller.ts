import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  UseGuards,
} from '@nestjs/common';
import type { AccessClaims } from '../auth/access-claims';
import { CurrentUser } from '../auth/current-user.decorator';
import { AccessAuthGuard } from '../auth/guards/access-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ChangeRoleDto } from './dto/change-role.dto';
import { UpdateWorkspaceSettingsDto } from './dto/update-settings.dto';
import { WorkspaceService } from './workspace.service';

@Controller({ path: 'workspace', version: '1' })
@UseGuards(AccessAuthGuard, RolesGuard)
export class WorkspaceController {
  constructor(private readonly workspaces: WorkspaceService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  get(@CurrentUser() user: AccessClaims) {
    return this.workspaces.get(user.workspaceId);
  }

  @Patch('settings')
  @Roles('ADMIN')
  @Header('Cache-Control', 'no-store')
  update(@CurrentUser() user: AccessClaims, @Body() body: UpdateWorkspaceSettingsDto) {
    return this.workspaces.updateSettings(user, body.redactDocumentsOnIngest);
  }

  @Get('members')
  @Roles('ADMIN')
  @Header('Cache-Control', 'no-store')
  async members(@CurrentUser() user: AccessClaims) {
    return { members: await this.workspaces.members(user.workspaceId) };
  }

  @Patch('members/:id/role')
  @Roles('ADMIN')
  @Header('Cache-Control', 'no-store')
  changeRole(
    @CurrentUser() user: AccessClaims,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() body: ChangeRoleDto,
  ) {
    return this.workspaces.changeRole(user, id, body.role);
  }
}
