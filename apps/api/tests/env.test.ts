import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { parseEnv } from '../src/config/env.js';

const production = {
  NODE_ENV: 'production',
  FIREBASE_PROJECT_ID: 'codepath-production',
  JWT_ACCESS_SECRET: randomBytes(32).toString('hex'),
  CORS_ORIGIN: 'https://codepath.example',
};

test('parseEnv interprets boolean environment variables explicitly', () => {
  const config = parseEnv({ COOKIE_SECURE: 'false', RATE_LIMIT_DISABLED: 'false' });
  assert.equal(config.COOKIE_SECURE, false);
  assert.equal(config.RATE_LIMIT_DISABLED, false);
  assert.equal(parseEnv({ RATE_LIMIT_DISABLED: 'true' }).RATE_LIMIT_DISABLED, true);
  assert.throws(() => parseEnv({ RATE_LIMIT_DISABLED: 'no' }));
});

test('production requires a private JWT key and defaults to secure cookies', () => {
  assert.equal(parseEnv(production).COOKIE_SECURE, true);
  assert.throws(() => parseEnv({ ...production, JWT_ACCESS_SECRET: undefined }), /JWT_ACCESS_SECRET/);
  assert.throws(
    () => parseEnv({ ...production, JWT_ACCESS_SECRET: 'dev-jwt-access-secret-minimum-32-chars-long' }),
    /JWT_ACCESS_SECRET/,
  );
  assert.throws(() => parseEnv({ ...production, COOKIE_SECURE: 'false' }), /secure cookies/);
  assert.throws(() => parseEnv({ ...production, RATE_LIMIT_DISABLED: 'true' }), /rate limiting/);
  assert.throws(
    () => parseEnv({ ...production, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }),
    /FIRESTORE_EMULATOR_HOST/,
  );
});

test('development with Cloud Firestore also requires a private signing key', () => {
  const cloud = { FIREBASE_PROJECT_ID: 'codepath-dev' };
  assert.throws(() => parseEnv(cloud), /JWT_ACCESS_SECRET/);
  assert.throws(
    () => parseEnv({ ...cloud, JWT_ACCESS_SECRET: 'dev-jwt-access-secret-minimum-32-chars-long' }),
    /JWT_ACCESS_SECRET/,
  );
  assert.equal(parseEnv({ ...cloud, JWT_ACCESS_SECRET: production.JWT_ACCESS_SECRET }).COOKIE_SECURE, false);
});

test('local browser origins share a port and production accepts only its configured origin', () => {
  assert.deepEqual(parseEnv({}).corsOrigins, ['http://localhost:5173', 'http://127.0.0.1:5173']);
  assert.deepEqual(parseEnv({ CORS_ORIGIN: 'http://127.0.0.1:4000' }).corsOrigins,
    ['http://127.0.0.1:4000', 'http://localhost:4000']);
  assert.deepEqual(parseEnv({ ...production, CORS_ORIGIN: 'https://codepath.example' }).corsOrigins, ['https://codepath.example']);
  assert.throws(() => parseEnv({ ...production, CORS_ORIGIN: 'http://localhost:5173' }), /HTTPS CORS_ORIGIN/);
});

test('Cloudflare R2 is optional and accepts a complete configuration', () => {
  assert.equal(parseEnv({ R2_ENDPOINT: '', R2_BUCKET: '', R2_ACCESS_KEY_ID: '', R2_SECRET_ACCESS_KEY: '' }).r2, undefined);

  const endpoint = `https://${'a'.repeat(32)}.us.r2.cloudflarestorage.com`;
  assert.equal(parseEnv({ R2_ENDPOINT: endpoint, R2_BUCKET: 'codepath-assets' }).r2, undefined);
  const settings = {
    R2_ENDPOINT: `${endpoint}/`, R2_BUCKET: 'codepath-assets',
    R2_ACCESS_KEY_ID: 'test-access-key', R2_SECRET_ACCESS_KEY: 'test-secret-key',
  };
  assert.deepEqual(parseEnv(settings).r2, {
    endpoint,
    bucket: 'codepath-assets',
    credentials: { accessKeyId: 'test-access-key', secretAccessKey: 'test-secret-key' },
  });
});

test('Cloudflare R2 rejects missing credentials and non-R2 endpoints without printing secrets', () => {
  const settings = {
    R2_ENDPOINT: `https://${'b'.repeat(32)}.r2.cloudflarestorage.com`,
    R2_BUCKET: 'codepath-assets',
    R2_ACCESS_KEY_ID: 'test-access-key',
    R2_SECRET_ACCESS_KEY: 'test-secret-key',
  };
  assert.throws(() => parseEnv({ ...settings, R2_ACCESS_KEY_ID: '' }), /R2_ACCESS_KEY_ID/);
  assert.throws(
    () => parseEnv({ ...settings, R2_ENDPOINT: 'https://example.com' }),
    { message: 'Invalid Cloudflare R2 configuration. Check R2_ENDPOINT.' },
  );
});
