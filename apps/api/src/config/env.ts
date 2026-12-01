import { isIP } from 'node:net';
import dotenv from 'dotenv';
import { z } from 'zod';

// Load .env if present
dotenv.config();

/**
 * NFR-03: All inputs validated using Zod.
 * NFR-04: Secrets stored in environment variables, defaults provided for dev.
 */
const developmentAccessSecret = 'dev-jwt-access-secret-minimum-32-chars-long';
const booleanSetting = z.enum(['true', 'false']).transform((value) => value === 'true');

const r2Schema = z.object({
  R2_ENDPOINT: z.string().regex(/^https:\/\/[a-f0-9]{32}(?:\.(?:eu|fedramp|us))?\.r2\.cloudflarestorage\.com\/?$/i),
  R2_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
});

function parseR2Config(input: NodeJS.ProcessEnv) {
  const values = {
    R2_ENDPOINT: input.R2_ENDPOINT?.trim() ?? '',
    R2_BUCKET: input.R2_BUCKET?.trim() ?? '',
    R2_ACCESS_KEY_ID: input.R2_ACCESS_KEY_ID?.trim() ?? '',
    R2_SECRET_ACCESS_KEY: input.R2_SECRET_ACCESS_KEY?.trim() ?? '',
  };
  if (!values.R2_ACCESS_KEY_ID && !values.R2_SECRET_ACCESS_KEY) return undefined;

  const parsed = r2Schema.safeParse(values);
  if (!parsed.success) {
    const fields = parsed.error.issues.map(({ path }) => path.join('.')).join(', ');
    throw new Error(`Invalid Cloudflare R2 configuration. Check ${fields}.`);
  }
  const { R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = parsed.data;
  return {
    endpoint: R2_ENDPOINT.replace(/\/$/, ''),
    bucket: R2_BUCKET,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
  };
}

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  API_BIND_HOST: z.string().refine((value) => isIP(value) !== 0, 'Expected an IP address').default('127.0.0.1'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),

  FIREBASE_PROJECT_ID: z.string().default('codepath-local'),
  FIRESTORE_EMULATOR_HOST: z.string().optional(),

  JWT_ACCESS_SECRET: z.string().min(16).optional(),
  ACCESS_TOKEN_TTL: z.string().default('15m'),

  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: booleanSetting.optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),

  COOKIE_SECURE: booleanSetting.optional(),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  TRUSTED_PROXY: z.string().refine((value) => isIP(value) !== 0, 'Expected one proxy IP address').optional(),

  RATE_LIMIT_AUTH_PER_IP: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_RUN_PER_USER: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_SUBMIT_PER_USER: z.coerce.number().int().positive().default(5),
  GRADING_RUNNING_TIMEOUT_SECONDS: z.coerce.number().int().positive().default(120),
  GRADING_QUEUED_TIMEOUT_SECONDS: z.coerce.number().int().positive().default(300),
  GRADING_MAX_REQUEUE: z.coerce.number().int().nonnegative().default(3),
  GRADING_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(2),
  JUDGE0_ENABLED: booleanSetting.default(false),
  ASSESSMENT_GRACE_SECONDS: z.coerce.number().int().min(0).max(10).default(10),
  SCHEDULER_INTERVAL_SECONDS: z.coerce.number().int().positive().default(30),
  RATE_LIMIT_DISABLED: booleanSetting.default(false),
  REDIS_URL: z.preprocess((value) => value === '' ? undefined : value, z.url({ protocol: /^rediss?$/ }).optional()),
});

export function parseEnv(input: NodeJS.ProcessEnv) {
  const config = envSchema.parse(input);
  const production = config.NODE_ENV === 'production';
  const accessSecret = config.JWT_ACCESS_SECRET ?? developmentAccessSecret;
  const secureCookie = config.COOKIE_SECURE ?? production;

  const liveFirestore = !config.FIRESTORE_EMULATOR_HOST &&
    config.FIREBASE_PROJECT_ID !== 'codepath-local' && !config.FIREBASE_PROJECT_ID.startsWith('demo-');

  if (production || liveFirestore) {
    if (accessSecret.trim().length < 32 ||
        accessSecret === developmentAccessSecret ||
        accessSecret === 'local-dev-jwt-secret-min-32-chars-long-codepath!') {
      throw new Error('Production and Cloud Firestore require a private JWT_ACCESS_SECRET of at least 32 characters');
    }
  }

  if (production) {
    if (!liveFirestore) {
      throw new Error('Production requires a live FIREBASE_PROJECT_ID with no FIRESTORE_EMULATOR_HOST');
    }
    if (!secureCookie || config.RATE_LIMIT_DISABLED) {
      throw new Error('Production requires secure cookies and authentication rate limiting');
    }
  }

  if (config.COOKIE_SAME_SITE === 'none' && !secureCookie) {
    throw new Error('COOKIE_SAME_SITE=none requires COOKIE_SECURE=true');
  }

  const corsOrigins = new Set([config.CORS_ORIGIN]);
  const webOrigin = URL.parse(config.CORS_ORIGIN);
  if (production && (webOrigin?.protocol !== 'https:' || webOrigin.origin !== config.CORS_ORIGIN)) {
    throw new Error('Production requires an HTTPS CORS_ORIGIN with no path or credentials');
  }
  const loopbackHosts = ['localhost', '127.0.0.1'];
  if (!production && webOrigin?.origin === config.CORS_ORIGIN &&
      webOrigin.protocol === 'http:' && loopbackHosts.includes(webOrigin.hostname)) {
    for (const host of loopbackHosts) {
      webOrigin.hostname = host;
      corsOrigins.add(webOrigin.origin);
    }
  }

  const sandboxUrl = input.SANDBOX_URL?.trim();
  const sandboxToken = input.SANDBOX_TOKEN?.trim();
  let sandbox: { origin: string; token: string } | undefined;
  if (sandboxUrl || sandboxToken) {
    const url = URL.parse(sandboxUrl ?? '');
    if (!url || (url.protocol !== 'https:' && (production || url.protocol !== 'http:')) ||
        url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
        !sandboxToken || sandboxToken.length < 32 || !/^[A-Za-z0-9_.~-]+$/.test(sandboxToken)) {
      throw new Error('Invalid SANDBOX_URL or SANDBOX_TOKEN. Production requires HTTPS.');
    }
    sandbox = { origin: url.origin, token: sandboxToken };
  }

  return { ...config, corsOrigins: [...corsOrigins], JWT_ACCESS_SECRET: accessSecret,
    COOKIE_SECURE: secureCookie, r2: parseR2Config(input), sandbox };
}

export const env = parseEnv(process.env);
