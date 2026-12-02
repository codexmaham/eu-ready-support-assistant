import { existsSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const model = 'Xenova/all-MiniLM-L6-v2';
const transformers = await import('@huggingface/transformers');
transformers.env.cacheDir = embeddingCacheDir();
transformers.env.allowLocalModels = true;
transformers.env.allowRemoteModels = process.env.EMBEDDING_ALLOW_REMOTE === 'true';

// One ONNX Runtime thread. With the default thread pool, repeated runs of the
// same text on an 8-core Linux box sometimes returned a different vector
// (cosine 0.18-0.99 instead of 1.0), which made retrieval flaky. One thread is
// deterministic and fast enough for a demo corpus.
const extractor = await transformers.pipeline('feature-extraction', model, { dtype: 'q8', session_options: { intraOpNumThreads: 1, interOpNumThreads: 1 } });
process.stdout.write(`${JSON.stringify({ ready: true })}\n`);

const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of lines) {
  if (line.trim().length === 0) {
    continue;
  }
  let request;
  try {
    request = JSON.parse(line);
    const output = await extractor(request.texts, { pooling: 'mean', normalize: true });
    process.stdout.write(
      `${JSON.stringify({ id: request.id, vectors: output.tolist() })}\n`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'embed failed';
    process.stdout.write(`${JSON.stringify({ id: request?.id, error: message })}\n`);
  }
}

function embeddingCacheDir() {
  if (existsSync(path.resolve(process.cwd(), 'apps/api/prisma/schema.prisma'))) {
    return path.resolve(process.cwd(), 'apps/api/.cache/transformers');
  }
  return path.resolve(process.cwd(), '.cache/transformers');
}
