import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodTypeAny } from 'zod';
import { AppError } from '../utils/AppError.ts';

interface ValidationTargets {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

export const validateRequest = (targets: ValidationTargets): RequestHandler => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (targets.params) {
        const result = targets.params.safeParse(req.params);
        if (!result.success) {
          next(
            new AppError(
              400,
              'VALIDATION_ERROR',
              'Invalid route parameters.',
              result.error.issues.map((i) => ({
                field: i.path.join('.'),
                message: i.message,
              })),
            ),
          );
          return;
        }
        req.params = result.data as Request['params'];
      }

      if (targets.query) {
        const result = targets.query.safeParse(req.query);
        if (!result.success) {
          next(
            new AppError(
              400,
              'VALIDATION_ERROR',
              'Invalid query parameters.',
              result.error.issues.map((i) => ({
                field: i.path.join('.'),
                message: i.message,
              })),
            ),
          );
          return;
        }
        req.query = result.data as Request['query'];
      }

      if (targets.body) {
        const result = targets.body.safeParse(req.body);
        if (!result.success) {
          next(
            new AppError(
              400,
              'VALIDATION_ERROR',
              'Invalid request payload.',
              result.error.issues.map((i) => ({
                field: i.path.join('.'),
                message: i.message,
              })),
            ),
          );
          return;
        }
        req.body = result.data;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
};
