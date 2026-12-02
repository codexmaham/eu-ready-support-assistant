import { randomUUID } from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { logger } from '../../logger/logger';
import { requestContext } from '../../logger/request-context';

const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

export function requestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const header = req.header('x-request-id');
  const requestId =
    header && SAFE_REQUEST_ID.test(header) ? header : randomUUID();
  req.id = requestId;
  res.setHeader('x-request-id', requestId);

  const started = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
    logger.info(
      {
        requestId,
        method: req.method,
        // Query strings are dropped: they can carry codes, emails, or search text.
        path: (req.originalUrl ?? req.url ?? '').split('?')[0],
        status: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
      },
      'request',
    );
  });

  requestContext.run({ requestId }, () => {
    next();
  });
}
