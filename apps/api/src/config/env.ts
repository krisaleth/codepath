import dotenv from 'dotenv';
import { z } from 'zod';

// Load .env if present
dotenv.config();

/**
 * NFR-03: All inputs validated using Zod.
 * NFR-04: Secrets stored in environment variables, defaults provided for dev.
 */
const envSchema = z.object({
  PORT: z.coerce.number().default(3000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),

  FIREBASE_PROJECT_ID: z.string().default('codepath-local'),
  FIRESTORE_EMULATOR_HOST: z.string().optional(),

  JWT_ACCESS_SECRET: z.string().min(16).default('dev-jwt-access-secret-minimum-32-chars-long'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev-jwt-refresh-secret-minimum-32-chars-long'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL: z.string().default('7d'),

  COOKIE_SECURE: z.coerce.boolean().default(false),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),

  RATE_LIMIT_AUTH_PER_IP: z.coerce.number().default(10),
  RATE_LIMIT_DISABLED: z.coerce.boolean().default(false),
});

export const env = envSchema.parse(process.env);
