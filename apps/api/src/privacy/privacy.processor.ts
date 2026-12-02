import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { ErasureRunner } from './erasure.runner';
import { PRIVACY_QUEUE, type PrivacyJob } from './privacy.constants';
import { RetentionService } from './retention.service';

@Processor(PRIVACY_QUEUE, { concurrency: 1 })
export class PrivacyProcessor extends WorkerHost {
  constructor(
    private readonly erasure: ErasureRunner,
    private readonly retention: RetentionService,
  ) {
    super();
  }

  async process(job: Job<PrivacyJob>): Promise<unknown> {
    if (job.data.kind === 'erasure') {
      return this.erasure.run(job.data.requestId);
    }
    return this.retention.purge();
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<PrivacyJob> | undefined, error: Error): Promise<void> {
    if (!job || job.data.kind !== 'erasure') {
      return;
    }
    if (job.attemptsMade < (job.opts.attempts ?? 1)) {
      return;
    }
    await this.erasure.markFailed(job.data.requestId, error);
  }
}
