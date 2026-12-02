import { Module } from '@nestjs/common';
import { AskController } from './ask.controller';
import { AskService } from './ask.service';
import { RetrievalService } from './retrieval.service';

@Module({
  controllers: [AskController],
  providers: [AskService, RetrievalService],
})
export class AskModule {}
