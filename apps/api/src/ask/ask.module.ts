import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AskController } from './ask.controller';
import { AskService } from './ask.service';
import { RetrievalService } from './retrieval.service';

@Module({
  imports: [AuthModule],
  controllers: [AskController],
  providers: [AskService, RetrievalService],
})
export class AskModule {}
