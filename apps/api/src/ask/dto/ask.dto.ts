import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class AskDto {
  @IsString()
  @MinLength(3)
  @MaxLength(2_000)
  @Matches(/\S/, { message: 'question must include non-whitespace text' })
  question!: string;
}
