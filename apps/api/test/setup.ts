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
delete process.env.OPENAI_API_KEY;
