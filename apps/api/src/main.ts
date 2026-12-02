import './load-env';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { AppLogger } from './logger/app-logger';
import { logger } from './logger/logger';

async function bootstrap() {
  try {
    const app = await NestFactory.create(AppModule, {
      logger: new AppLogger(),
    });
    configureApp(app);
    const config = app.get(ConfigService<Record<string, unknown>, true>);
    const port = config.getOrThrow<number>('PORT');
    await app.listen(port, '0.0.0.0');
    logger.info(
      { port, slice: 4, status: 'in_progress' },
      'API listening. Sign-in is required. Questions are redacted before embedding and logging.',
    );
  } catch (error) {
    logger.fatal({ err: error }, 'API failed to start');
    process.exit(1);
  }
}

void bootstrap();
