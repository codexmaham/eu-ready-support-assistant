import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { EnvironmentVariables } from './environment.variables';

export function validateEnvironment(config: Record<string, unknown>) {
  const openAiKey =
    typeof config.OPENAI_API_KEY === 'string' ? config.OPENAI_API_KEY.trim() : '';
  const candidate = {
    NODE_ENV: config.NODE_ENV ?? 'development',
    PORT: config.PORT ?? 43110,
    LOG_LEVEL: config.LOG_LEVEL ?? 'info',
    DATABASE_URL: config.DATABASE_URL,
    WEB_ORIGINS: config.WEB_ORIGINS,
    REDIS_URL: config.REDIS_URL ?? 'redis://127.0.0.1:63799',
    ASK_TOP_K: config.ASK_TOP_K ?? 5,
    ASK_SIMILARITY_THRESHOLD: config.ASK_SIMILARITY_THRESHOLD ?? 0.55,
    OPENAI_API_KEY: openAiKey,
    OPENAI_CHAT_MODEL: config.OPENAI_CHAT_MODEL ?? 'gpt-4o-mini',
    JWT_ACCESS_SECRET: config.JWT_ACCESS_SECRET,
    GITHUB_CLIENT_ID:
      typeof config.GITHUB_CLIENT_ID === 'string' ? config.GITHUB_CLIENT_ID.trim() : '',
    GITHUB_CLIENT_SECRET:
      typeof config.GITHUB_CLIENT_SECRET === 'string' ? config.GITHUB_CLIENT_SECRET.trim() : '',
    ASK_HISTORY_RETENTION_DAYS: config.ASK_HISTORY_RETENTION_DAYS ?? 30,
    RETENTION_SWEEP_EVERY_MS: config.RETENTION_SWEEP_EVERY_MS ?? 3_600_000,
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
    REDIS_URL: validated.REDIS_URL,
    ASK_TOP_K: validated.ASK_TOP_K,
    ASK_SIMILARITY_THRESHOLD: validated.ASK_SIMILARITY_THRESHOLD,
    OPENAI_API_KEY: validated.OPENAI_API_KEY,
    OPENAI_CHAT_MODEL: validated.OPENAI_CHAT_MODEL,
    JWT_ACCESS_SECRET: validated.JWT_ACCESS_SECRET,
    GITHUB_CLIENT_ID: validated.GITHUB_CLIENT_ID,
    GITHUB_CLIENT_SECRET: validated.GITHUB_CLIENT_SECRET,
    ASK_HISTORY_RETENTION_DAYS: validated.ASK_HISTORY_RETENTION_DAYS,
    RETENTION_SWEEP_EVERY_MS: validated.RETENTION_SWEEP_EVERY_MS,
  };
}
