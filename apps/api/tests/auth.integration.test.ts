process.env.NODE_ENV = 'test';
process.env.RATE_LIMIT_DISABLED = 'true';
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.FIREBASE_PROJECT_ID = 'codepath-local';

import { describe, it, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../src/app.js';
import { db } from '../src/db/firestore.js';
import { clearFirestore } from './setup.js';

describe('UC-01 & UC-02: Authentication Integration Tests', () => {
  beforeEach(async () => {
    await clearFirestore();
  });

  after(async () => {
    await clearFirestore();
  });

  // ==========================================
  // UC-01: Đăng ký tài khoản (Register)
  // ==========================================
  describe('UC-01: Register', () => {
    it('[UC-01, FR-01, AC-31] should successfully register a LEARNER and return access token and refresh token cookie', async () => {
      const payload = {
        email: 'learner@example.com',
        password: 'Password123!',
        displayName: 'John Learner',
        role: 'LEARNER',
      };

      const res = await request(app)
        .post('/api/v1/auth/register')
        .send(payload)
        .expect(201);

      assert.ok(res.body.data);
      assert.ok(res.body.data.user);
      assert.equal(res.body.data.user.email, 'learner@example.com');
      assert.equal(res.body.data.user.displayName, 'John Learner');
      assert.equal(res.body.data.user.role, 'LEARNER');
      assert.ok(res.body.data.accessToken);

      // Verify refreshToken in httpOnly cookie (NFR-05)
      const cookies = res.headers['set-cookie'];
      assert.ok(cookies);
      const cookieStr = Array.isArray(cookies) ? cookies.join(';') : cookies;
      assert.ok(cookieStr.includes('refreshToken='));
      assert.ok(cookieStr.includes('HttpOnly'));

      // Verify Firestore state: users document and emails document (NFR-13)
      const emailDoc = await db.collection('emails').doc('learner@example.com').get();
      assert.equal(emailDoc.exists, true);

      const userId = emailDoc.data()?.userId;
      assert.ok(userId);
      const userDoc = await db.collection('users').doc(userId).get();
      assert.equal(userDoc.exists, true);
      assert.equal(userDoc.data()?.isActive, true);
      // Verify password is not plaintext
      assert.notEqual(userDoc.data()?.passwordHash, 'Password123!');
    });

    it('[UC-01, FR-01, AC-31] should successfully register an INSTRUCTOR', async () => {
      const payload = {
        email: 'instructor@example.com',
        password: 'Password123!',
        displayName: 'Jane Instructor',
        role: 'INSTRUCTOR',
      };

      const res = await request(app)
        .post('/api/v1/auth/register')
        .send(payload)
        .expect(201);

      assert.ok(res.body.data);
      assert.equal(res.body.data.user.role, 'INSTRUCTOR');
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
      const payload1 = {
        email: 'duplicate@example.com',
        password: 'Password123!',
        displayName: 'First User',
        role: 'LEARNER',
      };

      await request(app)
        .post('/api/v1/auth/register')
        .send(payload1)
        .expect(201);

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
  });

  // ==========================================
  // UC-02: Đăng nhập (Login)
  // ==========================================
  describe('UC-02: Login', () => {
    beforeEach(async () => {
      // Seed a user for login tests
      await request(app)
        .post('/api/v1/auth/register')
        .send({
          email: 'validuser@example.com',
          password: 'Password123!',
          displayName: 'Valid User',
          role: 'LEARNER',
        })
        .expect(201);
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
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          email: 'activeuser@example.com',
          password: 'Password123!',
          displayName: 'Active User',
          role: 'LEARNER',
        })
        .expect(201);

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
      const regRes = await request(app)
        .post('/api/v1/auth/register')
        .send({
          email: 'refreshtest@example.com',
          password: 'Password123!',
          displayName: 'Refresh User',
          role: 'LEARNER',
        })
        .expect(201);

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

      // Refresh with new token should succeed
      await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', newRefreshTokenCookie)
        .expect(200);
    });
  });

  // ==========================================
  // UC-02: Logout (Sequence Diagram 4.2 & AC-41)
  // ==========================================
  describe('UC-02: Logout', () => {
    it('[UC-02 5, AC-41, Sequence Diagram 4.2] should revoke refresh token and clear cookie', async () => {
      const regRes = await request(app)
        .post('/api/v1/auth/register')
        .send({
          email: 'logouttest@example.com',
          password: 'Password123!',
          displayName: 'Logout User',
          role: 'LEARNER',
        })
        .expect(201);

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
