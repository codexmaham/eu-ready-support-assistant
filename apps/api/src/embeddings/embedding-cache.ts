import { existsSync } from 'node:fs';
import path from 'node:path';

/**
 * Cache directory for the local ONNX model.
 * `apps/api/scripts/prefetch-embedding-model.mjs` uses the same rule.
 */
export function embeddingCacheDir(): string {
  if (existsSync(path.resolve(process.cwd(), 'apps/api/prisma/schema.prisma'))) {
    return path.resolve(process.cwd(), 'apps/api/.cache/transformers');
  }
  return path.resolve(process.cwd(), '.cache/transformers');
}

export function embeddingRemoteAllowed(): boolean {
  const flag = process.env.EMBEDDING_ALLOW_REMOTE;
  if (flag === 'true') {
    return true;
  }
  if (flag === 'false') {
    return false;
  }
  return process.env.NODE_ENV !== 'test';
}
