import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AskModule } from './ask/ask.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { validateEnvironment } from './config/validate-environment';
import { DocumentsModule } from './documents/documents.module';
import { EmbeddingModule } from './embeddings/embedding.module';
import { HealthModule } from './health/health.module';
import { MetaModule } from './meta/meta.module';
import { PrismaModule } from './prisma/prisma.module';
import { PrivacyModule } from './privacy/privacy.module';
import { redisConnection } from './queue/redis-connection';
import { RedisModule } from './redis/redis.module';
import { WorkspaceModule } from './workspace/workspace.module';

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
    RedisModule,
    AuditModule,
    AuthModule,
    EmbeddingModule,
    HealthModule,
    MetaModule,
    DocumentsModule,
    AskModule,
    PrivacyModule,
    WorkspaceModule,
  ],
})
export class AppModule {}
