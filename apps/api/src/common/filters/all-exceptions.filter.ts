import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { RateLimitException } from '../../auth/rate-limit.exception';
import { logger } from '../../logger/logger';
import { requestContext } from '../../logger/request-context';

type ErrorBody = {
  statusCode: number;
  error: string;
  message: string | string[];
  requestId: string;
  timestamp: string;
  path: string;
};

const STATUS_TEXT: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<Request>();
    const path = (request.originalUrl ?? request.url ?? '').split('?')[0] ?? '';
    const requestId = request.id ?? requestContext.getStore()?.requestId ?? 'unknown';

    if (this.isProbe(path) && exception instanceof HttpException) {
      const raw = exception.getResponse();
      const body =
        typeof raw === 'object' && raw !== null
          ? { ...raw, requestId }
          : { message: raw, requestId };
      this.logException(exception, requestId, path, exception.getStatus());
      response.status(exception.getStatus()).json(body);
      return;
    }

    const body = this.toBody(exception, requestId, path);
    this.logException(exception, requestId, path, body.statusCode);
    if (exception instanceof RateLimitException) {
      response.setHeader('Retry-After', String(exception.retryAfterSeconds));
    }
    response.status(body.statusCode).json(body);
  }

  private isProbe(path: string) {
    return path === '/health' || path === '/ready';
  }

  private toBody(exception: unknown, requestId: string, path: string): ErrorBody {
    const timestamp = new Date().toISOString();

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const raw = exception.getResponse();
      if (typeof raw === 'string') {
        return {
          statusCode,
          error: STATUS_TEXT[statusCode] ?? 'Error',
          message: raw,
          requestId,
          timestamp,
          path,
        };
      }
      if (typeof raw === 'object' && raw !== null) {
        const record = raw as { message?: string | string[]; error?: string };
        return {
          statusCode,
          error:
            typeof record.error === 'string'
              ? record.error
              : (STATUS_TEXT[statusCode] ?? 'Error'),
          message: record.message ?? STATUS_TEXT[statusCode] ?? 'Error',
          requestId,
          timestamp,
          path,
        };
      }
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message:
        process.env.NODE_ENV === 'production'
          ? 'Internal server error'
          : exception instanceof Error
            ? exception.message
            : 'Internal server error',
      requestId,
      timestamp,
      path,
    };
  }

  private logException(
    exception: unknown,
    requestId: string,
    path: string,
    statusCode: number,
  ) {
    const payload = {
      requestId,
      path,
      statusCode,
      err: exception instanceof Error ? exception : undefined,
    };
    if (statusCode >= 500) {
      logger.error(payload, 'request failed');
      return;
    }
    logger.warn(payload, 'request rejected');
  }
}
