import type { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';

export function validate(schema: ZodSchema, source: 'body' | 'query' | 'params' = 'body') {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = schema.parse(req[source]);
      // Express 5 exposes req.query as a getter, so it can't be assigned.
      if (source === 'query') {
        Object.defineProperty(req, 'query', { value: data, writable: true, configurable: true, enumerable: true });
      } else {
        req[source] = data;
      }
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid request data',
            details: err.issues,
          },
        });
        return;
      }
      next(err);
    }
  };
}
