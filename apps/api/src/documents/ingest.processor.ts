import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { INGEST_QUEUE } from '../embeddings/embedding.constants';
import type { IngestJob } from './ingest.job';
import { IngestRunner } from './ingest.runner';

@Processor(INGEST_QUEUE, { concurrency: 1 })
export class IngestProcessor extends WorkerHost {
  constructor(private readonly runner: IngestRunner) {
    super();
  }

  async process(job: Job<IngestJob>): Promise<void> {
    await this.runner.run(job.data.documentId);
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<IngestJob> | undefined, error: Error): Promise<void> {
    if (!job) {
      return;
    }
    const attempts = job.opts.attempts ?? 1;
    if (job.attemptsMade < attempts) {
      return;
    }
    await this.runner.markFailed(job.data.documentId, error);
  }
}
