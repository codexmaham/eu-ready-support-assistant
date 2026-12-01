import { LoggerService } from '@nestjs/common';
import { logger } from './logger';

type Level = 'info' | 'error' | 'warn' | 'debug' | 'trace' | 'fatal';

/**
 * Adapts Nest's logger calls onto the process pino instance so bootstrap
 * logs and request logs share one JSON shape.
 */
export class AppLogger implements LoggerService {
  log(message: unknown, ...optionalParams: unknown[]) {
    this.write('info', message, optionalParams);
  }

  error(message: unknown, ...optionalParams: unknown[]) {
    this.write('error', message, optionalParams);
  }

  warn(message: unknown, ...optionalParams: unknown[]) {
    this.write('warn', message, optionalParams);
  }

  debug(message: unknown, ...optionalParams: unknown[]) {
    this.write('debug', message, optionalParams);
  }

  verbose(message: unknown, ...optionalParams: unknown[]) {
    this.write('trace', message, optionalParams);
  }

  fatal(message: unknown, ...optionalParams: unknown[]) {
    this.write('fatal', message, optionalParams);
  }

  private write(level: Level, message: unknown, optionalParams: unknown[]) {
    const context = [...optionalParams]
      .reverse()
      .find((param) => typeof param === 'string' && !param.includes('\n'));
    const stack = optionalParams.find(
      (param) => typeof param === 'string' && param.includes('\n'),
    );
    logger[level](
      { context, stack },
      typeof message === 'string' ? message : JSON.stringify(message),
    );
  }
}
