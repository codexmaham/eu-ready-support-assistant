import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateDocumentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200_000)
  @Matches(/\S/, { message: 'body must include non-whitespace text' })
  body!: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  sourceUri?: string;
}
