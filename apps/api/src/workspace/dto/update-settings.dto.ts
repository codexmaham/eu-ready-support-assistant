import { IsBoolean } from 'class-validator';

export class UpdateWorkspaceSettingsDto {
  @IsBoolean()
  redactDocumentsOnIngest!: boolean;
}
