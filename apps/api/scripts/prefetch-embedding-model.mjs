import { existsSync } from 'node:fs';
import path from 'node:path';

const cacheDir = embeddingCacheDir();
const model = 'Xenova/all-MiniLM-L6-v2';

const transformers = await import('@huggingface/transformers');
transformers.env.cacheDir = cacheDir;
transformers.env.allowLocalModels = true;
transformers.env.allowRemoteModels = process.env.EMBEDDING_ALLOW_REMOTE !== 'false';

const extractor = await transformers.pipeline('feature-extraction', model, { dtype: 'q8' });
const output = await extractor(['Harborleaf password reset'], {
  pooling: 'mean',
  normalize: true,
});
const vector = output.tolist()[0];
if (!Array.isArray(vector) || vector.length !== 384) {
  throw new Error(`Expected 384 dimensions, received ${vector?.length}`);
}
await extractor.dispose?.();
console.log(`Cached ${model} in ${cacheDir} (${vector.length} dimensions).`);

function embeddingCacheDir() {
  if (existsSync(path.resolve(process.cwd(), 'apps/api/prisma/schema.prisma'))) {
    return path.resolve(process.cwd(), 'apps/api/.cache/transformers');
  }
  return path.resolve(process.cwd(), '.cache/transformers');
}
