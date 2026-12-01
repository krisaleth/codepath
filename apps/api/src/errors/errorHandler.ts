import { randomUUID } from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from './AppError.js';

/**
 * NFR-15: Unified error format across all endpoints:
 * { "error": { "code": "...", "message": "...", "details": [...] } }
 */
export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((e) => ({
      field: e.path.join('.'),
      message: e.message,
    }));

    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu đầu vào không hợp lệ',
        details,
      },
    });
    return;
  }

  const bodyError = err as Error & { type?: string };
  if (bodyError.type === 'entity.parse.failed' || bodyError.type === 'request.size.invalid' || bodyError.type === 'request.aborted') {
    if (!res.destroyed) res.status(400).json({ error: {
      code: 'INVALID_REQUEST_BODY', message: 'Không đọc được dữ liệu gửi lên.', details: [],
    } });
    return;
  }
  if (bodyError.type === 'entity.too.large' || bodyError.type === 'encoding.unsupported') {
    const tooLarge = bodyError.type === 'entity.too.large';
    res.status(tooLarge ? 413 : 415).json({ error: {
      code: tooLarge ? 'PAYLOAD_TOO_LARGE' : 'UNSUPPORTED_CONTENT_ENCODING',
      message: tooLarge ? 'Dữ liệu tải lên vượt quá giới hạn.' : 'Kiểu nén của dữ liệu tải lên không được hỗ trợ.',
    } });
    return;
  }

  // Driver and parser errors can include credentials, request bodies, or signed URLs.
  const requestId = randomUUID();
  console.error('[UNHANDLED_ERROR]', { requestId });
  res.set('X-Request-Id', requestId);
  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Đã xảy ra lỗi máy chủ nội bộ',
      details: [],
    },
  });
}
