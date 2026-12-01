import { describe, it, beforeEach, afterEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { app, db, passwordResetMailer, registrationMailer, clearFirestore } from './setup.js';
import { AppError } from '../src/errors/AppError.js';

const { preparePasswordReset } = await import('../src/modules/auth/password-reset.js');

it('rejects unreadable JSON without logging its body', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const reply = await request(app).post('/api/v1/auth/login').set('Content-Type', 'application/json')
    .send('{"fixture":').expect(400);
  assert.equal(reply.body.error.code, 'INVALID_REQUEST_BODY');
  assert.equal(log.mock.callCount(), 0);
});

interface RegistrationDetails {
  email: string;
  password: string;
  displayName: string;
  role: 'LEARNER' | 'INSTRUCTOR';
}

const deliveredOtps = new Map<string, string>();
const deliveredResetOtps = new Map<string, string>();
let failDelivery = false;

async function requestOtp(details: RegistrationDetails) {
  const response = await request(app).post('/api/v1/auth/register').send(details).expect(202);
  const otp = deliveredOtps.get(details.email);
  assert.match(otp ?? '', /^\d{6}$/);
  const { id: challengeId } = response.body.data;
  return { payload: { ...details, challengeId, otp }, response };
}

async function registerVerified(details: RegistrationDetails) {
  const { payload } = await requestOtp(details);
  return request(app).post('/api/v1/auth/register/verify').send(payload).expect(201);
}

async function requestResetOtp(email: string) {
  const response = await request(app).post('/api/v1/auth/password/reset/request').send({ email }).expect(202);
  const recipient = email.trim().toLowerCase();
  for (let check = 0; check < 200 && !deliveredResetOtps.has(recipient); check += 1) {
    await delay(25);
  }
  const otp = deliveredResetOtps.get(recipient);
  assert.ok(otp);
  assert.match(otp, /^\d{6}$/);
  return { email, challengeId: response.body.data.id as string, otp, newPassword: 'NewPassword123!' };
}

describe('UC-01 & UC-02: Authentication Integration Tests', () => {
  beforeEach(async () => {
    await clearFirestore();
    deliveredOtps.clear();
    deliveredResetOtps.clear();
    failDelivery = false;
    mock.method(registrationMailer, 'sendOtp', async (email: string, otp: string) => {
      if (failDelivery) {
        throw new AppError(503, 'EMAIL_DELIVERY_FAILED', 'Không gửi được mã xác nhận.');
      }
      deliveredOtps.set(email, otp);
    });
    mock.method(passwordResetMailer, 'sendOtp', async (email: string, otp: string) => {
      deliveredResetOtps.set(email.toLowerCase(), otp);
    });
  });
  afterEach(() => mock.restoreAll());

  after(async () => {
    await clearFirestore();
  });

  describe('Password reset', () => {
    it('allows both local browser origins and rejects an unrelated origin', async () => {
      const path = '/api/v1/auth/password/reset/request';
      for (const origin of ['http://localhost:5173', 'http://127.0.0.1:5173']) {
        const response = await request(app).post(path).set('Origin', origin).send({})
          .expect(400).expect('Access-Control-Allow-Origin', origin);
        assert.equal(response.body.error.code, 'VALIDATION_ERROR');
      }
      for (const origin of ['https://example.com', 'http://127.0.0.1:5174']) {
        const response = await request(app).post(path).set('Origin', origin).send({})
          .expect(403);
        assert.equal(response.body.error.code, 'ORIGIN_NOT_ALLOWED');
        assert.equal(response.headers['access-control-allow-origin'], undefined);
      }
    });

    it('consumes the code once and revokes access and refresh tokens from separate sessions', async () => {
      const email = 'RecoverUser@example.com';
      const oldPassword = 'OriginalPassword123!';
      const registered = await registerVerified({ email, password: oldPassword, displayName: 'Recover User', role: 'LEARNER' });
      const secondLogin = await request(app).post('/api/v1/auth/login').send({ email, password: oldPassword }).expect(200);
      const resetInput = await requestResetOtp(`  ${email.toUpperCase()} `);
      const stored = (await db.collection('password_reset_otps').get()).docs[0];
      assert.notEqual(stored.get('otpHash'), resetInput.otp);
      assert.equal(stored.get('otp'), undefined);

      const responses = await Promise.all([1, 2].map(() =>
        request(app).post('/api/v1/auth/password/reset').send(resetInput)));
      assert.deepEqual(responses.map(({ status }) => status).sort(), [204, 400]);
      assert.equal((await stored.ref.get()).exists, false);

      for (const session of [registered, secondLogin]) {
        const cookies = session.headers['set-cookie'];
        const cookie = Array.isArray(cookies) ? cookies[0] : cookies;
        assert.ok(cookie);
        await request(app).get('/api/v1/auth/me')
          .set('Authorization', `Bearer ${session.body.data.accessToken}`).expect(401);
        await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie.split(';')[0]).expect(401);
      }
      await request(app).post('/api/v1/auth/login').send({ email, password: oldPassword }).expect(401);
      await request(app).post('/api/v1/auth/login').send({ email, password: resetInput.newPassword }).expect(200);
    });

    it('keeps requests and resend limits consistent for disabled and unknown accounts', async () => {
      const disabled = 'reset-disabled@example.com';
      const unknown = 'reset-unknown@example.com';
      const registration = await registerVerified({ email: disabled, password: 'OriginalPassword123!', displayName: 'Disabled User', role: 'LEARNER' });
      await db.collection('users').doc(registration.body.data.user.id).update({ isActive: false });

      for (const email of [disabled, unknown]) {
        const response = await request(app).post('/api/v1/auth/password/reset/request').send({ email }).expect(202);
        assert.equal(response.headers['cache-control'], 'no-store');
        const { id, ...timing } = response.body.data;
        assert.match(id, /^[a-f0-9-]{36}$/);
        assert.deepEqual(timing, { expiresInSeconds: 600, resendAfterSeconds: 60 });
        const limited = await request(app).post('/api/v1/auth/password/reset/request').send({ email: email.toUpperCase() }).expect(429);
        assert.ok(Number(limited.headers['retry-after']) > 0);
        await preparePasswordReset(email).deliver();
        assert.equal(deliveredResetOtps.has(email), false);
      }
      assert.equal((await db.collection('password_reset_otps').get()).empty, true);
    });

    it('rejects expired, superseded and repeatedly guessed codes', async () => {
      const email = 'reset-attempts@example.com';
      await registerVerified({ email, password: 'OriginalPassword123!', displayName: 'Reset User', role: 'INSTRUCTOR' });
      const original = await requestResetOtp(email);
      const ref = (await db.collection('password_reset_otps').get()).docs[0].ref;
      await ref.update({ expiresAt: Date.now() - 1 });
      await request(app).post('/api/v1/auth/password/reset').send(original).expect(400);

      // Issue a new code without waiting for the HTTP resend cooldown.
      const resend = preparePasswordReset(email);
      await resend.deliver();
      const current = { ...original, challengeId: resend.challenge.id, otp: deliveredResetOtps.get(email) };
      await request(app).post('/api/v1/auth/password/reset').send(original).expect(400);
      const wrong = current.otp === '000000' ? '000001' : '000000';
      for (let index = 0; index < 5; index += 1) {
        await request(app).post('/api/v1/auth/password/reset').send({ ...current, otp: wrong }).expect(400);
      }
      await request(app).post('/api/v1/auth/password/reset').send(current).expect(429);
      await request(app).post('/api/v1/auth/login').send({ email, password: 'OriginalPassword123!' }).expect(200);
    });

    it('rejects an outstanding reset code after an authenticated password change', async () => {
      const email = 'reset-after-change@example.com';
      const password = 'OriginalPassword123!';
      const registration = await registerVerified({ email, password, displayName: 'Change Password', role: 'LEARNER' });
      const resetInput = await requestResetOtp(email);
      await request(app).post('/api/v1/auth/me/password')
        .set('Authorization', `Bearer ${registration.body.data.accessToken}`)
        .send({ currentPassword: password, newPassword: 'ChangedPassword123!' }).expect(204);
      await request(app).post('/api/v1/auth/password/reset').send(resetInput).expect(400);
    });
  });

  // ==========================================
  // UC-01: Đăng ký tài khoản (Register)
  // ==========================================
  describe('UC-01: Register', () => {
    it('[UC-01, FR-01, AC-31] should successfully register a LEARNER and return access token and refresh token cookie', async () => {
      const details: RegistrationDetails = {
        email: 'learner@example.com',
        password: 'Password123!',
        displayName: 'John Learner',
        role: 'LEARNER',
      };

      const { payload, response: otpResponse } = await requestOtp(details);
      assert.equal(otpResponse.headers['set-cookie'], undefined);
      assert.equal(otpResponse.body.data.accessToken, undefined);
      assert.equal(otpResponse.body.data.otp, undefined);
      assert.equal((await db.collection('emails').doc(details.email).get()).exists, false);
      assert.equal((await db.collection('users').get()).empty, true);
      assert.equal((await db.collection('refresh_tokens').get()).empty, true);
      const pending = (await db.collection('registration_otps').get()).docs[0];
      assert.notEqual(pending.get('otpHash'), payload.otp);
      assert.equal(pending.get('password'), undefined);

      const res = await request(app)
        .post('/api/v1/auth/register/verify')
        .send(payload)
        .expect(201);

      assert.ok(res.body.data);
      assert.ok(res.body.data.user);
      assert.equal(res.body.data.user.email, 'learner@example.com');
      assert.equal(res.body.data.user.displayName, 'John Learner');
      assert.equal(res.body.data.user.role, 'LEARNER');
      assert.equal(res.body.data.user.avatarId, null);
      assert.equal(res.body.data.user.avatarUrl, null);
      assert.ok(res.body.data.accessToken);
      assert.equal(res.body.data.refreshToken, undefined);
      assert.equal(res.headers['cache-control'], 'no-store');

      // Verify refreshToken in httpOnly cookie (NFR-05)
      const cookies = res.headers['set-cookie'];
      assert.ok(cookies);
      const cookieStr = Array.isArray(cookies) ? cookies.join(';') : cookies;
      assert.ok(cookieStr.includes('refreshToken='));
      assert.ok(cookieStr.includes('HttpOnly'));
      assert.ok(cookieStr.includes('SameSite=Lax'));

      // Verify Firestore state: users document and emails document (NFR-13)
      const emailDoc = await db.collection('emails').doc('learner@example.com').get();
      assert.equal(emailDoc.exists, true);

      const userId = emailDoc.data()?.userId;
      assert.ok(userId);
      const userDoc = await db.collection('users').doc(userId).get();
      assert.equal(userDoc.exists, true);
      assert.equal(userDoc.data()?.isActive, true);
      assert.ok(userDoc.data()?.emailVerifiedAt);
      assert.match(userDoc.get('passwordHash'), /^scrypt\$v1\$/);
      assert.equal((await pending.ref.get()).exists, false);
      await request(app).post('/api/v1/auth/register/verify').send(payload).expect(400);
    });

    it('[UC-01, FR-01, AC-31] should successfully register an INSTRUCTOR', async () => {
      const payload: RegistrationDetails = {
        email: 'instructor@example.com',
        password: 'Password123!',
        displayName: 'Jane Instructor',
        role: 'INSTRUCTOR',
      };

      const res = await registerVerified(payload);

      assert.ok(res.body.data);
      assert.equal(res.body.data.user.role, 'INSTRUCTOR');
    });

    it('uses the whole password, including characters beyond the legacy bcrypt limit', async () => {
      const prefix = 'ộ'.repeat(30);
      const email = 'long-password@example.com';
      await registerVerified({ email, password: `${prefix}a`, displayName: 'Long Password', role: 'LEARNER' });
      await request(app).post('/api/v1/auth/login').send({ email, password: `${prefix}b` }).expect(401);
      await request(app).post('/api/v1/auth/login').send({ email, password: `${prefix}a` }).expect(200);
    });

    it('[UC-01, AC-31] should reject registration with ADMIN role (public registration cannot create ADMIN)', async () => {
      const payload = {
        email: 'admin@example.com',
        password: 'Password123!',
        displayName: 'Admin User',
        role: 'ADMIN',
      };

      const res = await request(app)
        .post('/api/v1/auth/register')
        .send(payload)
        .expect(400);

      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    });

    it('[UC-01 3b, NFR-01] should reject registration with password shorter than 8 characters', async () => {
      const payload = {
        email: 'shortpass@example.com',
        password: 'pass',
        displayName: 'Short Pass',
        role: 'LEARNER',
      };

      const res = await request(app)
        .post('/api/v1/auth/register')
        .send(payload)
        .expect(400);

      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    });

    it('[UC-01 3b, NFR-03] should reject registration with invalid email format', async () => {
      const payload = {
        email: 'not-a-valid-email',
        password: 'Password123!',
        displayName: 'Invalid Email',
        role: 'LEARNER',
      };

      const res = await request(app)
        .post('/api/v1/auth/register')
        .send(payload)
        .expect(400);

      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    });

    it('[UC-01 3a, NFR-13] should reject duplicate email with 409 conflict (case-insensitive)', async () => {
      const payload1: RegistrationDetails = {
        email: 'duplicate@example.com',
        password: 'Password123!',
        displayName: 'First User',
        role: 'LEARNER',
      };

      await registerVerified(payload1);

      // Attempt registration with same email but uppercase
      const payload2 = {
        email: 'DUPLICATE@EXAMPLE.COM',
        password: 'AnotherPassword123!',
        displayName: 'Second User',
        role: 'LEARNER',
      };

      const res = await request(app)
        .post('/api/v1/auth/register')
        .send(payload2)
        .expect(409);

      assert.equal(res.body.error.code, 'EMAIL_ALREADY_EXISTS');
    });

    it('rejects OTP use for a different email and locks the challenge after five incorrect attempts', async () => {
      const { payload } = await requestOtp({
        email: 'verify@example.com',
        password: 'Password123!',
        displayName: 'Verify User',
        role: 'LEARNER',
      });

      await request(app)
        .post('/api/v1/auth/register/verify')
        .send({ ...payload, email: 'another@example.com' })
        .expect(400);

      const wrongOtp = payload.otp === '000000' ? '000001' : '000000';
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const res = await request(app)
          .post('/api/v1/auth/register/verify')
          .send({ ...payload, otp: wrongOtp })
          .expect(400);
        assert.equal(res.body.error.code, 'OTP_INVALID');
      }

      await request(app).post('/api/v1/auth/register/verify').send(payload).expect(400);
      assert.equal((await db.collection('users').get()).empty, true);
    });

    it('rejects expired and superseded codes, then accepts the latest resend', async () => {
      const details: RegistrationDetails = {
        email: 'resend@example.com',
        password: 'Password123!',
        displayName: 'Resend User',
        role: 'LEARNER',
      };
      const { payload } = await requestOtp(details);
      await request(app).post('/api/v1/auth/register').send(details).expect(429);
      const pending = (await db.collection('registration_otps').get()).docs[0];
      await pending.ref.update({ expiresAt: 0, nextSendAt: 0 });

      await request(app).post('/api/v1/auth/register/verify').send(payload).expect(400);
      const replacement = await requestOtp(details);
      assert.notEqual(payload.challengeId, replacement.payload.challengeId);
      await request(app).post('/api/v1/auth/register/verify').send(payload).expect(400);
      await request(app).post('/api/v1/auth/register/verify').send(replacement.payload).expect(201);
    });

    it('keeps registration unverified when email delivery fails', async () => {
      failDelivery = true;
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          email: 'failed-send@example.com',
          password: 'Password123!',
          displayName: 'Failed Delivery',
          role: 'LEARNER',
        })
        .expect(503);
      assert.equal(res.body.error.code, 'EMAIL_DELIVERY_FAILED');
      assert.equal(res.headers['set-cookie'], undefined);
      assert.equal((await db.collection('users').get()).empty, true);
      assert.equal((await db.collection('registration_otps').get()).docs[0].get('expiresAt'), 0);
    });
  });

  // ==========================================
  // UC-02: Đăng nhập (Login)
  // ==========================================
  describe('UC-02: Login', () => {
    beforeEach(async () => {
      // Seed a user for login tests
      await registerVerified({
        email: 'validuser@example.com',
        password: 'Password123!',
        displayName: 'Valid User',
        role: 'LEARNER',
      });
    });

    it('[UC-02, FR-01, NFR-05] should successfully log in with valid credentials', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: 'validuser@example.com',
          password: 'Password123!',
        })
        .expect(200);

      assert.ok(res.body.data.accessToken);
      assert.equal(res.body.data.user.email, 'validuser@example.com');

      const cookies = res.headers['set-cookie'];
      assert.ok(cookies);
      const cookieStr = Array.isArray(cookies) ? cookies.join(';') : cookies;
      assert.ok(cookieStr.includes('refreshToken='));
    });

    it('[UC-02 2a] should return generic 401 INVALID_CREDENTIALS for wrong password', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: 'validuser@example.com',
          password: 'WrongPassword!',
        })
        .expect(401);

      assert.equal(res.body.error.code, 'INVALID_CREDENTIALS');
    });

    it('[UC-02 2a] should return generic 401 INVALID_CREDENTIALS for non-existent email', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: 'nonexistent@example.com',
          password: 'Password123!',
        })
        .expect(401);

      assert.equal(res.body.error.code, 'INVALID_CREDENTIALS');
    });

    it('limits login attempts for an email regardless of capitalization or whitespace', async () => {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        await request(app).post('/api/v1/auth/login').send({
          email: '  LimitedLogin@EXAMPLE.com ', password: 'WrongPassword!',
        }).expect(401);
      }

      const limited = await request(app).post('/api/v1/auth/login').send({
        email: 'limitedlogin@example.com', password: 'WrongPassword!',
      }).expect(429);
      assert.equal(limited.body.error.code, 'RATE_LIMIT_EXCEEDED');
      assert.ok(Number(limited.headers['retry-after']) > 0);
      assert.ok(Number(limited.headers['retry-after']) <= 900);
      await request(app).post('/api/v1/auth/login').send({
        email: 'another-login@example.com', password: 'WrongPassword!',
      }).expect(401);
    });

    it('upgrades a compatible bcrypt password after successful credential verification', async () => {
      const email = 'legacy-login@example.com';
      const password = 'LegacyPassword123!';
      const registration = await registerVerified({ email, password, displayName: 'Legacy User', role: 'LEARNER' });
      const user = db.collection('users').doc(registration.body.data.user.id);
      const legacyHash = await bcrypt.hash(password, 10);
      await user.update({ passwordHash: legacyHash });

      await request(app).post('/api/v1/auth/login').send({ email, password: 'WrongPassword!' }).expect(401);
      assert.equal((await user.get()).get('passwordHash'), legacyHash);
      await request(app).post('/api/v1/auth/login').send({ email, password }).expect(200);
      assert.match((await user.get()).get('passwordHash'), /^scrypt\$v1\$/);
      await request(app).post('/api/v1/auth/login').send({ email, password }).expect(200);
    });

    it('[UC-02 2b, AC-30] should reject login with 403 ACCOUNT_DISABLED if account is inactive', async () => {
      // Find user and deactivate
      const emailDoc = await db.collection('emails').doc('validuser@example.com').get();
      const userId = emailDoc.data()?.userId;
      await db.collection('users').doc(userId).update({ isActive: false });

      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: 'validuser@example.com',
          password: 'Password123!',
        })
        .expect(403);

      assert.equal(res.body.error.code, 'ACCOUNT_DISABLED');
    });
  });

  // ==========================================
  // UC-02: Phiên làm việc & Middleware (Protected routes)
  // ==========================================
  describe('UC-02: Session verification & /me', () => {
    let accessToken: string;
    let userId: string;

    beforeEach(async () => {
      const res = await registerVerified({
        email: 'activeuser@example.com',
        password: 'Password123!',
        displayName: 'Active User',
        role: 'LEARNER',
      });

      accessToken = res.body.data.accessToken;
      userId = res.body.data.user.id;
    });

    it('[UC-02, Sequence Diagram 4.3] should return current user info when valid access token provided', async () => {
      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      assert.equal(res.body.data.user.id, userId);
      assert.equal(res.body.data.user.email, 'activeuser@example.com');
    });

    it('[UC-02, Sequence Diagram 4.3] should return 401 TOKEN_INVALID when no token is provided', async () => {
      const res = await request(app)
        .get('/api/v1/auth/me')
        .expect(401);

      assert.equal(res.body.error.code, 'TOKEN_INVALID');
    });

    it('[UC-02, Sequence Diagram 4.3 step 14, AC-30] should reject with 401 ACCOUNT_DISABLED when active user gets deactivated', async () => {
      // Deactivate the user directly in Firestore
      await db.collection('users').doc(userId).update({ isActive: false });

      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(401);

      assert.equal(res.body.error.code, 'ACCOUNT_DISABLED');
    });
  });

  // ==========================================
  // UC-02: Session Refresh & Rotation (Sequence Diagram 4.4)
  // ==========================================
  describe('UC-02: Session Refresh (Token Rotation)', () => {
    it('[UC-02, NFR-05, Sequence Diagram 4.4] should rotate refresh token and issue new access token', async () => {
      const regRes = await registerVerified({
        email: 'refreshtest@example.com',
        password: 'Password123!',
        displayName: 'Refresh User',
        role: 'LEARNER',
      });

      const cookies = regRes.headers['set-cookie'];
      assert.ok(cookies);
      const rawCookie = Array.isArray(cookies) ? cookies[0] : cookies;
      const refreshTokenCookie = rawCookie.split(';')[0]; // "refreshToken=..."

      // Perform refresh
      const refreshRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', refreshTokenCookie)
        .expect(200);

      assert.ok(refreshRes.body.data.accessToken);
      assert.notEqual(refreshRes.body.data.accessToken, regRes.body.data.accessToken);

      // Verify new refresh token cookie received
      const newCookies = refreshRes.headers['set-cookie'];
      assert.ok(newCookies);
      const newCookieStr = Array.isArray(newCookies) ? newCookies[0] : newCookies;
      const newRefreshTokenCookie = newCookieStr.split(';')[0];
      assert.notEqual(newRefreshTokenCookie, refreshTokenCookie);

      // Attempt replay with old refresh token should fail (NFR-05)
      const replayRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', refreshTokenCookie)
        .expect(401);

      assert.equal(replayRes.body.error.code, 'TOKEN_INVALID');
      assert.equal(replayRes.headers['set-cookie'], undefined);

      // Refresh with new token should succeed
      const nextRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', newRefreshTokenCookie)
        .expect(200);
      const latestCookies = nextRefresh.headers['set-cookie'];
      assert.ok(latestCookies);
      const latestCookie = (Array.isArray(latestCookies) ? latestCookies[0] : latestCookies).split(';')[0];
      const independentLogin = await request(app).post('/api/v1/auth/login').send({
        email: 'refreshtest@example.com', password: 'Password123!',
      }).expect(200);

      // Logout from a tab that still holds an older cookie revokes the entire session.
      await request(app)
        .post('/api/v1/auth/logout')
        .set('Cookie', refreshTokenCookie)
        .expect(200);
      await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', latestCookie)
        .expect(401);
      for (const session of [regRes, refreshRes, nextRefresh]) {
        await request(app).get('/api/v1/auth/me')
          .set('Authorization', `Bearer ${session.body.data.accessToken}`).expect(401);
      }
      await request(app).get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${independentLogin.body.data.accessToken}`).expect(200);
      const independentAuthorization = `Bearer ${independentLogin.body.data.accessToken}`;
      await request(app).post('/api/v1/auth/logout').set('Authorization', independentAuthorization).expect(200);
      await request(app).get('/api/v1/auth/me').set('Authorization', independentAuthorization).expect(401);
    });

    it('accepts the configured browser origin for authentication requests', async () => {
      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .expect(401);

      assert.equal(res.body.error.code, 'TOKEN_INVALID');

      await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'https://example.com')
        .expect(403);
    });
  });

  // ==========================================
  // UC-02: Logout (Sequence Diagram 4.2 & AC-41)
  // ==========================================
  describe('UC-02: Logout', () => {
    it('[UC-02 5, AC-41, Sequence Diagram 4.2] should revoke refresh token and clear cookie', async () => {
      const regRes = await registerVerified({
        email: 'logouttest@example.com',
        password: 'Password123!',
        displayName: 'Logout User',
        role: 'LEARNER',
      });

      const cookies = regRes.headers['set-cookie'];
      assert.ok(cookies);
      const rawCookie = Array.isArray(cookies) ? cookies[0] : cookies;
      const refreshTokenCookie = rawCookie.split(';')[0];

      // Perform logout
      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Cookie', refreshTokenCookie)
        .expect(200);

      // Verify cookie is cleared (Max-Age=0 or expires in past)
      const logoutCookies = logoutRes.headers['set-cookie'];
      assert.ok(logoutCookies);
      const logoutCookieStr = Array.isArray(logoutCookies) ? logoutCookies.join(';') : logoutCookies;
      assert.ok(logoutCookieStr.includes('refreshToken=;'));

      // Subsequent refresh attempt with revoked token must fail
      const refreshRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', refreshTokenCookie)
        .expect(401);

      assert.equal(refreshRes.body.error.code, 'TOKEN_INVALID');
    });
  });
});
