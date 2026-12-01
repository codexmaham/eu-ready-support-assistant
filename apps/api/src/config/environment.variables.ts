import { Type } from 'class-transformer';
import {
  IsDefined,
  IsIn,
  IsInt,
  IsString,
  Matches,
  Max,
  Min,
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
}
