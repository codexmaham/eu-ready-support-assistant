import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { INGEST_QUEUE } from '../embeddings/embedding.constants';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { IngestProcessor } from './ingest.processor';
import { IngestRunner } from './ingest.runner';

@Module({
  imports: [BullModule.registerQueue({ name: INGEST_QUEUE })],
  controllers: [DocumentsController],
  providers: [DocumentsService, IngestRunner, IngestProcessor],
})
export class DocumentsModule {}
