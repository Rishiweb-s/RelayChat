import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { logger } from '../config/logger.ts';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
    }
  }
}

export const requestIdMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const id = `req_${crypto.randomUUID()}`;
  req.requestId = id;
  res.setHeader('X-Request-Id', id);

  const startedAt = process.hrtime.bigint();
  res.on('finish', () => {
    if (req.path.startsWith('/api') || req.path === '/health' || req.path === '/ready') {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      logger.info('http_request', {
        requestId: id,
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
      });
    }
  });

  next();
};
