import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { EnvironmentVariables } from './environment.variables';

export function validateEnvironment(config: Record<string, unknown>) {
  const candidate = {
    NODE_ENV: config.NODE_ENV ?? 'development',
    PORT: config.PORT ?? 43110,
    LOG_LEVEL: config.LOG_LEVEL ?? 'info',
    DATABASE_URL: config.DATABASE_URL,
    WEB_ORIGINS: config.WEB_ORIGINS,
  };

  const validated = plainToInstance(EnvironmentVariables, candidate, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, {
    skipMissingProperties: false,
    whitelist: true,
    forbidUnknownValues: false,
  });

  if (errors.length > 0) {
    const message = errors
      .map((error) => {
        const constraints = Object.values(error.constraints ?? {});
        return `${error.property}: ${constraints.join(', ') || 'invalid'}`;
      })
      .join('; ');
    throw new Error(`Invalid environment: ${message}`);
  }

  return {
    NODE_ENV: validated.NODE_ENV,
    PORT: validated.PORT,
    LOG_LEVEL: validated.LOG_LEVEL,
    DATABASE_URL: validated.DATABASE_URL,
    WEB_ORIGINS: validated.WEB_ORIGINS,
  };
}
