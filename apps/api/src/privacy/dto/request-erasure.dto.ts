import { IsOptional, IsUUID } from 'class-validator';

export class RequestErasureDto {
  /** Hand the subject's uploaded documents to this user instead of erasing them. */
  @IsOptional()
  @IsUUID('4')
  reassignUploadsTo?: string;
}
