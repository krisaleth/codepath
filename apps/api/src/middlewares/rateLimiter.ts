import { createHmac } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { createClient } from 'redis';
import { env } from '../config/env.js';
import { AppError } from '../errors/AppError.js';

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

const minute = 60_000;
const localHits = new Map<string, RateLimitRecord>();
const redis = env.REDIS_URL ? createClient({
  url: env.REDIS_URL,
  socket: { connectTimeout: 1_500, reconnectStrategy: false },
  disableOfflineQueue: true,
  commandOptions: { timeout: 2_000, rejectInFlight: true },
}) : undefined;
let connecting: Promise<unknown> | undefined;

if (redis) {
  redis.on('error', () => console.error('Authentication rate limit store unavailable'));
} else {
  setInterval(() => {
    const now = Date.now();
    for (const [key, record] of localHits) {
      if (record.resetAt <= now) localHits.delete(key);
    }
  }, minute).unref();
}

// Check the budget and reserve a request atomically without extending the window.
const reserveHit = `
local count = redis.call('GET', KEYS[1])
if not count then
  redis.call('SET', KEYS[1], 1, 'PX', ARGV[2])
elseif tonumber(count) >= tonumber(ARGV[1]) then
  return math.max(redis.call('PTTL', KEYS[1]), 1)
else
  redis.call('INCR', KEYS[1])
end
return 0
`;

function rateLimitKey(scope: string, identifier: string): string {
  const hash = createHmac('sha256', env.JWT_ACCESS_SECRET).update(scope).update('\0').update(identifier).digest('hex');
  return `codepath:auth-limit:${hash}`;
}

async function redisConnection() {
  if (redis && !redis.isReady) {
    connecting ??= redis.connect().finally(() => { connecting = undefined; });
    await connecting;
  }
  return redis;
}

async function reserve(key: string, max: number, windowMs: number): Promise<number> {
  const store = await redisConnection();
  if (store) {
    const ttl = await store.eval(reserveHit, { keys: [key], arguments: [String(max), String(windowMs)] });
    return Number(ttl);
  }

  const now = Date.now();
  const record = localHits.get(key);
  if (record && record.resetAt > now) {
    if (record.count >= max) return record.resetAt - now;
    record.count += 1;
  } else {
    if (!record && localHits.size >= 50_000) throw new Error('Authentication rate limit store full');
    localHits.set(key, { count: 1, resetAt: now + windowMs });
  }
  return 0;
}

function rateLimiter(scope: string, identifier: (req: Request) => string, max: number, windowMs: number, allowDisable = true) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (allowDisable && env.RATE_LIMIT_DISABLED) {
      next();
      return;
    }

    let waitMs: number;
    try {
      waitMs = await reserve(rateLimitKey(scope, identifier(req)), max, windowMs);
    } catch {
      next(new AppError(503, 'AUTH_TEMPORARILY_UNAVAILABLE', 'Xác thực đang tạm gián đoạn. Vui lòng thử lại.'));
      return;
    }
    if (waitMs > 0) {
      res.set('Retry-After', String(Math.max(1, Math.ceil(waitMs / 1000))));
      next(new AppError(429, 'RATE_LIMIT_EXCEEDED', 'Quá nhiều yêu cầu. Vui lòng đợi rồi thử lại.'));
      return;
    }
    next();
  };
}

const requestIp = (req: Request) => req.ip || req.socket.remoteAddress || 'unknown-ip';
const requestEmail = (req: Request) => req.body.email.toLowerCase();
const loginScope = 'login-account';

export const authRateLimiter = rateLimiter('auth-ip', requestIp, env.RATE_LIMIT_AUTH_PER_IP, minute);
export const refreshRateLimiter = rateLimiter('refresh-ip', requestIp, 60, minute);
export const loginAccountRateLimiter = rateLimiter(loginScope, requestEmail, 6, 15 * minute);
export const passwordChangeRateLimiter = rateLimiter('password-change', (req) => req.user!.id, 6, 15 * minute);
export const passwordResetCooldown = rateLimiter('password-reset-cooldown', requestEmail, 1, minute);
export const passwordResetSendLimit = rateLimiter('password-reset-emails', requestEmail, 5, 60 * minute);
export const passwordResetAttemptLimit = rateLimiter('password-reset-attempts',
  (req) => `${requestEmail(req)}\0${req.body.challengeId.toLowerCase()}`, 5, 10 * minute, false);
export const lessonImageRateLimiter = rateLimiter('lesson-images', (req) => req.user!.id, 40, 5 * minute);
export const lessonVideoRateLimiter = rateLimiter('lesson-videos', (req) => req.user!.id, 10, 5 * minute);
export const videoProgressRateLimiter = rateLimiter('video-progress', (req) => req.user!.id, 60, minute, false);
export const courseCatalogRateLimiter = rateLimiter('course-catalog', requestIp, 90, minute, false);
export const quizAttemptRateLimiter = rateLimiter('quiz-attempt', (req) => req.user!.id, 30, minute, false);
export const avatarRateLimiter = rateLimiter('profile-avatar', (req) => req.user!.id, 10, minute);
export const pythonRunRateLimiter = rateLimiter('python-run', (req) => req.user!.id, env.RATE_LIMIT_RUN_PER_USER, minute, false);
export const submissionRateLimiter = rateLimiter('submission', (req) => req.user!.id, env.RATE_LIMIT_SUBMIT_PER_USER, minute, false);
export const referenceCheckRateLimiter = rateLimiter('reference-check', (req) => req.user!.id, 4, minute, false);

export function closeRateLimitStore() {
  if (redis?.isOpen) redis.destroy();
}

export async function clearLoginLimit(normalizedEmail: string): Promise<void> {
  if (env.RATE_LIMIT_DISABLED) return;
  const key = rateLimitKey(loginScope, normalizedEmail);
  try {
    const store = await redisConnection();
    if (store) await store.del(key);
    else localHits.delete(key);
  } catch {
    console.error('Could not clear authentication rate limit');
  }
}
