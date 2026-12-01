import crypto from 'node:crypto';
import type { Timestamp as FirestoreTimestamp, Transaction } from 'firebase-admin/firestore';
import { db, FieldValue, Timestamp } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import {
  EmailDocument,
  RefreshTokenDocument,
  UserDocument,
  UserResponse,
} from '../../types/auth.types.js';
import { LoginInput, PasswordChangeInput, ProfileInput, VerifyRegistrationInput } from './auth.schema.js';
import { canUpgradePassword, hashPassword, verifyPassword } from './passwords.js';
import { checkRegistrationOtp } from './registration-otp.js';
import {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  isRefreshToken,
  refreshTokenTtlMs,
  verifyAccessToken,
} from './token.utils.js';

function prepareRefreshToken(userId: string, now: FirestoreTimestamp, sessionVersion: number, sessionRootHash?: string) {
  const value = generateRefreshToken();
  const tokenHash = hashToken(value);
  const data: RefreshTokenDocument = {
    userId,
    tokenHash,
    expiresAt: Timestamp.fromMillis(now.toMillis() + refreshTokenTtlMs),
    createdAt: now,
    revokedAt: null,
    sessionVersion,
  };
  if (sessionRootHash) {
    data.sessionRootHash = sessionRootHash;
  }
  return { value, data, ref: db.collection('refresh_tokens').doc(tokenHash) };
}

async function readRefreshSession(transaction: Transaction, rawRefreshToken: string) {
  const tokenRef = db.collection('refresh_tokens').doc(hashToken(rawRefreshToken));
  const snapshot = await transaction.get(tokenRef);
  const token = snapshot.data() as RefreshTokenDocument | undefined;
  if (!token) {
    return;
  }

  // An existing refresh token without session metadata starts its own chain.
  const root = token.sessionRootHash
    ? await transaction.get(tokenRef.parent.doc(token.sessionRootHash))
    : snapshot;
  if (!root.exists || root.get('sessionRevokedAt')) {
    return;
  }
  return { token, tokenRef, rootRef: root.ref };
}

export class AuthService {
  /**
   * Helper to format UserDocument into safe UserResponse (without passwordHash).
   */
  public sanitizeUser(doc: UserDocument): UserResponse {
    return {
      id: doc.id,
      email: doc.email,
      displayName: doc.displayName,
      role: doc.role,
      isActive: doc.isActive,
      bio: doc.bio || '',
      avatarUrl: doc.avatarUrl || null,
      avatarId: doc.avatarId || null,
      createdAt: doc.createdAt?.toDate ? doc.createdAt.toDate().toISOString() : new Date().toISOString(),
      updatedAt: doc.updatedAt?.toDate ? doc.updatedAt.toDate().toISOString() : new Date().toISOString(),
    };
  }

  /**
   * UC-01: Đăng ký tài khoản (Register)
   * Traced rules: FR-01, NFR-01, NFR-03, NFR-05, NFR-12, NFR-13, AC-31.
   * Diagram 4.1 steps 1–14.
   */
  public async verifyRegistration(input: VerifyRegistrationInput): Promise<{
    user: UserResponse;
    accessToken: string;
    refreshToken: string;
  }> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const userId = crypto.randomUUID();

    const emailRef = db.collection('emails').doc(normalizedEmail);
    const userRef = db.collection('users').doc(userId);

    // NFR-12 & NFR-13: Firestore transaction with deterministic email doc ID
    try {
      const created = await db.runTransaction(async (transaction) => {
        const otpRef = await checkRegistrationOtp(transaction, normalizedEmail, input.challengeId, input.otp);
        if (!otpRef) {
          return null;
        }
        const emailDoc = await transaction.get(emailRef);
        if (emailDoc.exists) {
          throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email đã được đăng ký trong hệ thống');
        }

        const passwordHash = await hashPassword(input.password);
        const now = Timestamp.now();
        const userData: UserDocument = {
          id: userId,
          email: input.email.trim(),
          normalizedEmail,
          displayName: input.displayName.trim(),
          passwordHash,
          role: input.role,
          isActive: true,
          emailVerifiedAt: now,
          bio: '',
          avatarUrl: null,
          createdAt: now,
          updatedAt: now,
        };
        const emailData: EmailDocument = { userId, createdAt: now };
        const refresh = prepareRefreshToken(userId, now, 0);
        const accessToken = generateAccessToken({ userId, role: userData.role, sessionId: refresh.ref.id });

        transaction.create(emailRef, emailData);
        transaction.create(userRef, userData);
        transaction.create(refresh.ref, refresh.data);
        transaction.delete(otpRef);
        return {
          user: this.sanitizeUser(userData),
          accessToken,
          refreshToken: refresh.value,
        };
      });
      if (!created) {
        throw new AppError(400, 'OTP_INVALID', 'Mã xác nhận sai hoặc đã hết hiệu lực. Bạn có thể yêu cầu mã mới.');
      }
      return created;
    } catch (err: unknown) {
      if (err instanceof AppError) {
        throw err;
      }
      // Firestore ALREADY_EXISTS error code is 6
      const errWithCode = err as { code?: number | string };
      if (errWithCode.code === 6 || errWithCode.code === 'ALREADY_EXISTS') {
        throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email đã được đăng ký trong hệ thống');
      }
      throw err;
    }
  }

  /**
   * UC-02: Đăng nhập (Login)
   * Traced rules: FR-01, NFR-01, NFR-05, UC-02 (2a, 2b), AC-30.
   * Diagram 4.2 steps 1–15.
   */
  public async login(input: LoginInput): Promise<{
    user: UserResponse;
    accessToken: string;
    refreshToken: string;
  }> {
    const normalizedEmail = input.email.trim().toLowerCase();

    const email = (await db.collection('emails').doc(normalizedEmail).get()).data() as EmailDocument | undefined;
    const userRef = email && db.collection('users').doc(email.userId);
    const userData = (await userRef?.get())?.data() as UserDocument | undefined;
    const passwordMatch = await verifyPassword(input.password, userData?.passwordHash);
    if (!userRef || !userData || !passwordMatch) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Thông tin đăng nhập không chính xác');
    }

    if (!userData.isActive) {
      throw new AppError(403, 'ACCOUNT_DISABLED', 'Tài khoản đã bị vô hiệu hóa');
    }

    const upgradedHash = canUpgradePassword(input.password, userData.passwordHash)
      ? await hashPassword(input.password)
      : undefined;

    return db.runTransaction(async (transaction) => {
      const latest = (await transaction.get(userRef)).data() as UserDocument | undefined;
      if (!latest?.isActive || latest.sessionVersion !== userData.sessionVersion ||
          latest.passwordHash !== userData.passwordHash) {
        throw new AppError(409, 'ACCOUNT_CHANGED', 'Tài khoản vừa thay đổi. Vui lòng thử đăng nhập lại.');
      }
      const sessionVersion = latest.sessionVersion ?? 0;
      const refresh = prepareRefreshToken(latest.id, Timestamp.now(), sessionVersion);
      transaction.create(refresh.ref, refresh.data);
      if (upgradedHash) transaction.update(userRef, { passwordHash: upgradedHash });

      return {
        user: this.sanitizeUser(latest),
        accessToken: generateAccessToken({ userId: latest.id, role: latest.role, sessionVersion, sessionId: refresh.ref.id }),
        refreshToken: refresh.value,
      };
    });
  }

  /**
   * UC-02: Làm mới phiên (Session Refresh with Token Rotation)
   * Traced rules: NFR-05, AC-30, Diagram 4.3 steps 4–12.
   */
  public async refresh(rawRefreshToken: unknown): Promise<{
    accessToken: string;
    refreshToken: string;
    user: UserResponse;
  }> {
    if (!isRefreshToken(rawRefreshToken)) {
      throw new AppError(401, 'TOKEN_INVALID', 'Refresh token không hợp lệ hoặc thiếu');
    }

    return db.runTransaction(async (transaction) => {
      const session = await readRefreshSession(transaction, rawRefreshToken);
      if (!session || session.token.revokedAt !== null) {
        throw new AppError(401, 'TOKEN_INVALID', 'Refresh token không hợp lệ hoặc đã bị thu hồi');
      }

      if (session.token.expiresAt.toMillis() <= Date.now()) {
        throw new AppError(401, 'TOKEN_INVALID', 'Refresh token đã hết hạn');
      }

      // Check user still active
      const userRef = db.collection('users').doc(session.token.userId);
      const userSnap = await transaction.get(userRef);

      if (!userSnap.exists) {
        throw new AppError(401, 'TOKEN_INVALID', 'Người dùng không tồn tại');
      }

      const userData = userSnap.data() as UserDocument;

      // AC-30, Diagram 4.3 step 14: Token rejected if account disabled
      if (!userData.isActive) {
        throw new AppError(401, 'ACCOUNT_DISABLED', 'Tài khoản đã bị vô hiệu hóa');
      }
      const sessionVersion = userData.sessionVersion ?? 0;
      if ((session.token.sessionVersion ?? 0) !== sessionVersion) {
        throw new AppError(401, 'TOKEN_INVALID', 'Phiên đăng nhập đã bị thu hồi');
      }

      const now = Timestamp.now();
      const refresh = prepareRefreshToken(userData.id, now, sessionVersion, session.rootRef.id);
      transaction.update(session.tokenRef, { revokedAt: now });
      transaction.create(refresh.ref, refresh.data);

      const accessToken = generateAccessToken({
        userId: userData.id, role: userData.role, sessionVersion, sessionId: session.rootRef.id,
      });

      return {
        accessToken,
        refreshToken: refresh.value,
        user: this.sanitizeUser(userData),
      };
    });
  }

  /**
   * UC-02: Đăng xuất (Logout)
   * Traced rules: FR-02, NFR-05, AC-41, Diagram 4.4 steps 1–7.
   */
  public async logout(rawRefreshToken: unknown, authorization?: string): Promise<void> {
    if (!isRefreshToken(rawRefreshToken)) {
      if (!authorization?.startsWith('Bearer ')) return;
      let payload;
      try {
        payload = verifyAccessToken(authorization.slice(7));
      } catch {
        return;
      }
      if (!payload.sessionId) return;
      const rootRef = db.collection('refresh_tokens').doc(payload.sessionId);
      await db.runTransaction(async (transaction) => {
        const root = await transaction.get(rootRef);
        if (root.get('userId') === payload.userId && !root.get('sessionRevokedAt')) {
          transaction.update(rootRef, { sessionRevokedAt: FieldValue.serverTimestamp() });
        }
      });
      return;
    }

    await db.runTransaction(async (transaction) => {
      const session = await readRefreshSession(transaction, rawRefreshToken);
      if (session) {
        transaction.update(session.rootRef, { sessionRevokedAt: FieldValue.serverTimestamp() });
      }
    });
  }

  /**
   * Get user by ID and verify active status (FR-02)
   */
  public async getUserById(userId: string): Promise<UserResponse> {
    const userSnap = await db.collection('users').doc(userId).get();
    if (!userSnap.exists) {
      throw new AppError(404, 'NOT_FOUND', 'Người dùng không tồn tại');
    }

    const userData = userSnap.data() as UserDocument;
    if (!userData.isActive) {
      throw new AppError(401, 'ACCOUNT_DISABLED', 'Tài khoản đã bị vô hiệu hóa');
    }

    return this.sanitizeUser(userData);
  }

  public async updateProfile(userId: string, input: ProfileInput) {
    const ref = db.collection('users').doc(userId);
    return db.runTransaction(async (transaction) => {
      const current = (await transaction.get(ref)).data() as UserDocument | undefined;
      if (!current?.isActive) throw new AppError(401, 'ACCOUNT_DISABLED', 'Tài khoản đã bị vô hiệu hóa.');
      const updates = { displayName: input.displayName, bio: input.bio, updatedAt: Timestamp.now() };
      transaction.update(ref, updates);
      return this.sanitizeUser({ ...current, ...updates });
    });
  }

  public async changePassword(userId: string, input: PasswordChangeInput) {
    const ref = db.collection('users').doc(userId);
    const current = (await ref.get()).data() as UserDocument | undefined;
    if (!current?.isActive) throw new AppError(401, 'ACCOUNT_DISABLED', 'Tài khoản đã bị vô hiệu hóa.');
    if (!await verifyPassword(input.currentPassword, current.passwordHash)) {
      throw new AppError(403, 'INCORRECT_PASSWORD', 'Mật khẩu hiện tại không đúng.');
    }
    const passwordHash = await hashPassword(input.newPassword);
    await db.runTransaction(async (transaction) => {
      const latest = (await transaction.get(ref)).data() as UserDocument | undefined;
      if (!latest?.isActive) throw new AppError(401, 'ACCOUNT_DISABLED', 'Tài khoản đã bị vô hiệu hóa.');
      if (latest.passwordHash !== current.passwordHash || latest.sessionVersion !== current.sessionVersion) {
        throw new AppError(409, 'ACCOUNT_CHANGED', 'Tài khoản vừa thay đổi. Hãy đăng nhập lại.');
      }
      transaction.update(ref, {
        passwordHash, sessionVersion: (latest.sessionVersion ?? 0) + 1, updatedAt: Timestamp.now(),
      });
    });
  }
}

export const authService = new AuthService();
