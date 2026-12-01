import { Request, Response, NextFunction } from 'express';
import { ZodObject } from 'zod';

/**
 * NFR-03: All API input data validated with Zod before processing.
 */
export function validate(schema: ZodObject) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      req.body = await schema.parseAsync(req.body);
      next();
    } catch (error) {
      next(error);
    }
  };
}
