import { Type } from 'class-transformer';
import {
  IsDefined,
  IsIn,
  IsInt,
  IsNumber,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

@ValidatorConstraint({ name: 'webOrigins', async: false })
export class WebOriginsConstraint implements ValidatorConstraintInterface {
  validate(value: unknown) {
    if (typeof value !== 'string') {
      return false;
    }
    const parts = value
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    if (parts.length === 0) {
      return false;
    }
    return parts.every((part) => {
      try {
        const url = new URL(part);
        return (
          (url.protocol === 'http:' || url.protocol === 'https:') &&
          url.origin === part
        );
      } catch {
        return false;
      }
    });
  }

  defaultMessage() {
    return 'WEB_ORIGINS must be a comma-separated list of http(s) origins';
  }
}

export class EnvironmentVariables {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV!: 'development' | 'test' | 'production';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT!: number;

  @IsString()
  @Matches(/^postgres(ql)?:\/\/\S+$/, {
    message: 'DATABASE_URL must be a postgres connection string',
  })
  DATABASE_URL!: string;

  @IsDefined()
  @Validate(WebOriginsConstraint)
  WEB_ORIGINS!: string;

  @IsIn(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
  LOG_LEVEL!: string;

  @IsString()
  @Matches(/^rediss?:\/\/\S+$/, {
    message: 'REDIS_URL must be a redis connection string',
  })
  REDIS_URL!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  ASK_TOP_K!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1)
  ASK_SIMILARITY_THRESHOLD!: number;

  @IsString()
  OPENAI_API_KEY!: string;

  @IsString()
  @MinLength(1)
  OPENAI_CHAT_MODEL!: string;

  @IsString()
  @MinLength(16)
  JWT_ACCESS_SECRET!: string;

  @IsString()
  GITHUB_CLIENT_ID!: string;

  @IsString()
  GITHUB_CLIENT_SECRET!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3650)
  ASK_HISTORY_RETENTION_DAYS!: number;

  /** 0 disables the scheduler (tests). The purge can still run on demand. */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(7 * 24 * 60 * 60 * 1000)
  RETENTION_SWEEP_EVERY_MS!: number;
}
