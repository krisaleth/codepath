import type { Request, Response, NextFunction } from 'express';

export function sendData(
  handler: (request: Request, userId: string) => Promise<unknown>,
  status = 200,
) {
  return sendResponse((request) => handler(request, request.user!.id), status);
}

export function sendResponse(
  handler: (request: Request) => Promise<unknown>,
  status = 200,
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await handler(req);
      if (status === 204) {
        res.status(status).end();
        return;
      }
      res.status(status).json({ data });
    } catch (error) {
      next(error);
    }
  };
}
