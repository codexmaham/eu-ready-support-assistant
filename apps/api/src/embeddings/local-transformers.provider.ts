import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { EMBEDDING_DIMENSIONS, LOCAL_EMBEDDING_MODEL } from './embedding.constants';
import type { EmbeddingProvider } from './embedding-provider';
import { embeddingRemoteAllowed } from './embedding-cache';

type Pending = {
  resolve: (vectors: number[][]) => void;
  reject: (error: Error) => void;
};

/**
 * Default embedder. The ONNX runtime lives in a child process so the API and
 * Jest do not load Transformers.js into their own heaps. Tests set
 * EMBEDDING_ALLOW_REMOTE=false; `pnpm embeddings:prefetch` fills the cache.
 */
@Injectable()
export class LocalTransformersEmbeddingProvider
  implements EmbeddingProvider, OnModuleDestroy
{
  readonly name = LOCAL_EMBEDDING_MODEL;
  readonly dimensions = EMBEDDING_DIMENSIONS;
  private child: ChildProcessWithoutNullStreams | null = null;
  private ready: Promise<void> | null = null;
  private modelReady = false;
  private stdout = '';
  private stderr = '';
  private readonly pending = new Map<string, Pending>();

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }
    await this.ensureStarted();
    const child = this.child;
    if (!child) {
      throw new Error('Local embedding process is not running');
    }
    const id = randomUUID();
    const vectors = await new Promise<number[][]>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      child.stdin.write(`${JSON.stringify({ id, texts })}\n`, (error) => {
        if (error) {
          this.pending.delete(id);
          reject(error);
        }
      });
    });
    if (vectors.length !== texts.length) {
      throw new Error('Local embedding model returned an unexpected batch');
    }
    for (const row of vectors) {
      if (!Array.isArray(row) || row.length !== EMBEDDING_DIMENSIONS) {
        throw new Error(
          `Local embedding model returned ${Array.isArray(row) ? row.length : 0} dimensions, expected ${EMBEDDING_DIMENSIONS}`,
        );
      }
    }
    return vectors;
  }

  async onModuleDestroy(): Promise<void> {
    const child = this.child;
    this.child = null;
    this.ready = null;
    this.modelReady = false;
    for (const pending of this.pending.values()) {
      pending.reject(new Error('Local embedding process stopped'));
    }
    this.pending.clear();
    if (!child || child.killed) {
      return;
    }
    child.kill('SIGTERM');
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        if (!child.killed) {
          child.kill('SIGKILL');
        }
        resolve();
      }, 2_000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  private ensureStarted(): Promise<void> {
    if (!this.ready) {
      this.ready = this.start().catch((error: unknown) => {
        this.ready = null;
        throw error;
      });
    }
    return this.ready;
  }

  private async start(): Promise<void> {
    const script = embedScriptPath();
    const child = spawn(process.execPath, [script], {
      env: {
        ...process.env,
        EMBEDDING_ALLOW_REMOTE: embeddingRemoteAllowed() ? 'true' : 'false',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child = child;
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      this.stderr = `${this.stderr}${chunk}`.slice(-4_000);
    });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      this.stdout += chunk;
      this.drain();
    });
    child.once('exit', (code) => {
      const error = new Error(
        `Local embedding process exited (${code ?? 'signal'}). ${this.stderr}`.trim(),
      );
      for (const pending of this.pending.values()) {
        pending.reject(error);
      }
      this.pending.clear();
      this.child = null;
      this.ready = null;
      this.modelReady = false;
    });

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(
          new Error(
            `Timed out loading ${LOCAL_EMBEDDING_MODEL}. ${this.stderr} Run \`pnpm embeddings:prefetch\` once. Tests do not download the model.`.trim(),
          ),
        );
      }, 60_000);
      const onReady = () => {
        cleanup();
        resolve();
      };
      const onExit = () => {
        cleanup();
        reject(
          new Error(
            `Local embedding process exited before it was ready. ${this.stderr}`.trim(),
          ),
        );
      };
      const cleanup = () => {
        clearTimeout(timer);
        child.off('ready-line', onReady);
        child.off('exit', onExit);
      };
      if (this.modelReady) {
        cleanup();
        resolve();
        return;
      }
      child.once('ready-line', onReady);
      child.once('exit', onExit);
    });
  }

  private drain(): void {
    let newline = this.stdout.indexOf('\n');
    while (newline !== -1) {
      const line = this.stdout.slice(0, newline);
      this.stdout = this.stdout.slice(newline + 1);
      if (line.trim().length > 0) {
        this.onLine(line);
      }
      newline = this.stdout.indexOf('\n');
    }
  }

  private onLine(line: string): void {
    let message: { ready?: boolean; id?: string; vectors?: number[][]; error?: string };
    try {
      message = JSON.parse(line) as typeof message;
    } catch {
      return;
    }
    if (message.ready) {
      this.modelReady = true;
      this.child?.emit('ready-line');
      return;
    }
    if (!message.id) {
      return;
    }
    const pending = this.pending.get(message.id);
    if (!pending) {
      return;
    }
    this.pending.delete(message.id);
    if (message.error) {
      pending.reject(new Error(message.error));
      return;
    }
    pending.resolve(message.vectors ?? []);
  }
}

function embedScriptPath(): string {
  const candidates = [
    path.resolve(process.cwd(), 'scripts/embed-service.mjs'),
    path.resolve(process.cwd(), 'apps/api/scripts/embed-service.mjs'),
  ];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error('Could not find apps/api/scripts/embed-service.mjs');
  }
  return found;
}
