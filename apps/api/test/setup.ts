import 'reflect-metadata';
import { config as loadEnv } from 'dotenv';
import { resolve } from 'node:path';

loadEnv({ path: resolve(__dirname, '../.env') });
loadEnv({ path: resolve(__dirname, '../../../.env') });

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.PORT ??= '43110';
process.env.WEB_ORIGINS ??= 'http://127.0.0.1:43123,http://localhost:43123';
process.env.DATABASE_URL ??=
  'postgresql://esa:esa_local_dev@127.0.0.1:54329/esa';
process.env.REDIS_URL ??= 'redis://127.0.0.1:63799';
process.env.EMBEDDING_ALLOW_REMOTE ??= 'false';
process.env.JWT_ACCESS_SECRET ??= 'test-only-access-secret';
process.env.SIGNIN_IP_LIMIT ??= '1000';
// The retention scheduler is exercised directly in privacy.e2e-spec.ts.
process.env.RETENTION_SWEEP_EVERY_MS = '0';
delete process.env.OPENAI_API_KEY;
delete process.env.GITHUB_CLIENT_ID;
delete process.env.GITHUB_CLIENT_SECRET;
