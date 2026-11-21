import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env.js';
import { AppError } from '../errors/AppError.js';

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

const ipHits = new Map<string, RateLimitRecord>();

/**
 * NFR-06: Rate limiting per IP on authentication endpoints (e.g. 10 requests / min / IP).
 * Returns 429 when rate limit exceeded.
 */
export function authRateLimiter(req: Request, _res: Response, next: NextFunction): void {
  if (env.RATE_LIMIT_DISABLED || env.NODE_ENV === 'test') {
    next();
    return;
  }

  const ip = req.ip || req.socket.remoteAddress || 'unknown-ip';
  const now = Date.now();
  const windowMs = 60 * 1000; // 1 minute
  const maxRequests = env.RATE_LIMIT_AUTH_PER_IP;

  const record = ipHits.get(ip);

  if (!record || now > record.resetAt) {
    ipHits.set(ip, {
      count: 1,
      resetAt: now + windowMs,
    });
    next();
    return;
  }

  if (record.count >= maxRequests) {
    next(
      new AppError(
        429,
        'RATE_LIMIT_EXCEEDED',
        'Quá nhiều yêu cầu, vui lòng thử lại sau 1 phút'
      )
    );
    return;
  }

  record.count += 1;
  next();
}
