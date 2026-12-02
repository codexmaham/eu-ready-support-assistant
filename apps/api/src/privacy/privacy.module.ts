import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { INGEST_QUEUE } from '../embeddings/embedding.constants';
import { ErasureRunner } from './erasure.runner';
import { ErasureService } from './erasure.service';
import { ExportService } from './export.service';
import { PRIVACY_QUEUE } from './privacy.constants';
import { PrivacyController } from './privacy.controller';
import { PrivacyProcessor } from './privacy.processor';
import { RetentionService } from './retention.service';

@Module({
  imports: [
    AuthModule,
    BullModule.registerQueue({ name: PRIVACY_QUEUE }),
    BullModule.registerQueue({ name: INGEST_QUEUE }),
  ],
  controllers: [PrivacyController],
  providers: [ErasureService, ErasureRunner, ExportService, RetentionService, PrivacyProcessor],
  exports: [RetentionService, ErasureRunner],
})
export class PrivacyModule {}
