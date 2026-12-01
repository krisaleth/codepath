import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../../config/env.js';

const accessTokenAlgorithm = 'HS256';
const accessTokenClaims = { issuer: 'codepath', audience: 'codepath-api' };
const accessTokenPayload = z.object({
  userId: z.string().regex(/^[^/]+$/),
  role: z.enum(['LEARNER', 'INSTRUCTOR', 'ADMIN']),
  exp: z.number().int(),
  sessionVersion: z.number().int().nonnegative().default(0),
  sessionId: z.string().regex(/^[a-f0-9]{64}$/).optional(),
});
type TokenPayload = Omit<z.infer<typeof accessTokenPayload>, 'exp'>;

export const refreshTokenTtlMs = 7 * 24 * 60 * 60 * 1000;
const refreshTokenBytes = 40;
const refreshTokenPattern = new RegExp(`^[a-f0-9]{${refreshTokenBytes * 2}}$`);

/**
 * Hash refresh token with SHA-256 for deterministic storage in Firestore.
 * Prevents storing plaintext tokens in database.
 */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * NFR-05: Access token short-lived (~15m).
 * Refresh token long-lived (e.g. 7 days).
 */
export function generateAccessToken(payload: Omit<TokenPayload, 'sessionVersion'> & { sessionVersion?: number }): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    ...accessTokenClaims,
    algorithm: accessTokenAlgorithm,
    jwtid: crypto.randomUUID(),
    expiresIn: env.ACCESS_TOKEN_TTL as jwt.SignOptions['expiresIn'],
  });
}

export function generateRefreshToken(): string {
  return crypto.randomBytes(refreshTokenBytes).toString('hex');
}

export function isRefreshToken(token: unknown): token is string {
  return typeof token === 'string' && refreshTokenPattern.test(token);
}

export function verifyAccessToken(token: string): TokenPayload {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
    ...accessTokenClaims,
    algorithms: [accessTokenAlgorithm],
  });
  return accessTokenPayload.parse(payload);
}
