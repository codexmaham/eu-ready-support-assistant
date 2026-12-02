import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AskModule } from './ask/ask.module';
import { validateEnvironment } from './config/validate-environment';
import { DocumentsModule } from './documents/documents.module';
import { EmbeddingModule } from './embeddings/embedding.module';
import { HealthModule } from './health/health.module';
import { MetaModule } from './meta/meta.module';
import { PrismaModule } from './prisma/prisma.module';
import { redisConnection } from './queue/redis-connection';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
      validate: validateEnvironment,
    }),
    BullModule.forRoot({
      connection: redisConnection(process.env.REDIS_URL ?? 'redis://127.0.0.1:63799'),
    }),
    PrismaModule,
    EmbeddingModule,
    HealthModule,
    MetaModule,
    DocumentsModule,
    AskModule,
  ],
})
export class AppModule {}
