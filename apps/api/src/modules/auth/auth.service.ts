import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { db, FieldValue, Timestamp } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import {
  EmailDocument,
  RefreshTokenDocument,
  UserDocument,
  UserResponse,
} from '../../types/auth.types.js';
import { RegisterInput, LoginInput } from './auth.schema.js';
import {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
} from './token.utils.js';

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
      createdAt: doc.createdAt?.toDate ? doc.createdAt.toDate().toISOString() : new Date().toISOString(),
      updatedAt: doc.updatedAt?.toDate ? doc.updatedAt.toDate().toISOString() : new Date().toISOString(),
    };
  }

  /**
   * UC-01: Đăng ký tài khoản (Register)
   * Traced rules: FR-01, NFR-01, NFR-03, NFR-05, NFR-12, NFR-13, AC-31.
   * Diagram 4.1 steps 1–14.
   */
  public async register(input: RegisterInput): Promise<{
    user: UserResponse;
    accessToken: string;
    refreshToken: string;
  }> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const userId = crypto.randomUUID();

    // NFR-01: Password hashed with bcrypt (cost >= 10)
    const passwordHash = await bcrypt.hash(input.password, 10);

    const emailRef = db.collection('emails').doc(normalizedEmail);
    const userRef = db.collection('users').doc(userId);

    const now = Timestamp.now();

    const userData: UserDocument = {
      id: userId,
      email: input.email.trim(),
      normalizedEmail,
      displayName: input.displayName.trim(),
      passwordHash,
      role: input.role,
      isActive: true, // Default active
      bio: '',
      avatarUrl: null,
      createdAt: now,
      updatedAt: now,
    };

    // NFR-12 & NFR-13: Firestore transaction with deterministic email doc ID
    try {
      await db.runTransaction(async (transaction) => {
        const emailDoc = await transaction.get(emailRef);
        if (emailDoc.exists) {
          throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email đã được đăng ký trong hệ thống');
        }

        const emailData: EmailDocument = {
          userId,
          createdAt: now,
        };

        transaction.create(emailRef, emailData);
        transaction.create(userRef, userData);
      });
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

    // NFR-05: Issue access token + refresh token
    const accessToken = generateAccessToken({ userId, role: input.role });
    const refreshToken = generateRefreshToken();
    const tokenHash = hashToken(refreshToken);

    const refreshExpiry = Timestamp.fromDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
    const tokenRef = db.collection('refresh_tokens').doc(tokenHash);

    const tokenDoc: RefreshTokenDocument = {
      userId,
      tokenHash,
      expiresAt: refreshExpiry,
      createdAt: now,
      revokedAt: null,
    };

    await tokenRef.set(tokenDoc);

    return {
      user: this.sanitizeUser(userData),
      accessToken,
      refreshToken,
    };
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

    // 1. Find user by normalized email
    const emailRef = db.collection('emails').doc(normalizedEmail);
    const emailSnap = await emailRef.get();

    // UC-02 2a: Do NOT reveal if email exists. Generic 401.
    if (!emailSnap.exists) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Thông tin đăng nhập không chính xác');
    }

    const { userId } = emailSnap.data() as EmailDocument;
    const userRef = db.collection('users').doc(userId);
    const userSnap = await userRef.get();

    if (!userSnap.exists) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Thông tin đăng nhập không chính xác');
    }

    const userData = userSnap.data() as UserDocument;

    // 2. Verify password with bcrypt
    const passwordMatch = await bcrypt.compare(input.password, userData.passwordHash);
    if (!passwordMatch) {
      // UC-02 2a: Do NOT reveal if email exists. Generic 401.
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Thông tin đăng nhập không chính xác');
    }

    // 3. Check isActive flag after verifying credentials (Diagram 4.2 step 11)
    // UC-02 2b, AC-30: Deactivated account rejected with 403
    if (!userData.isActive) {
      throw new AppError(403, 'ACCOUNT_DISABLED', 'Tài khoản đã bị vô hiệu hóa');
    }

    // 4. Issue access token and rotating refresh token
    const accessToken = generateAccessToken({ userId: userData.id, role: userData.role });
    const refreshToken = generateRefreshToken();
    const tokenHash = hashToken(refreshToken);

    const now = Timestamp.now();
    const refreshExpiry = Timestamp.fromDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
    const tokenRef = db.collection('refresh_tokens').doc(tokenHash);

    const tokenDoc: RefreshTokenDocument = {
      userId: userData.id,
      tokenHash,
      expiresAt: refreshExpiry,
      createdAt: now,
      revokedAt: null,
    };

    await tokenRef.set(tokenDoc);

    return {
      user: this.sanitizeUser(userData),
      accessToken,
      refreshToken,
    };
  }

  /**
   * UC-02: Làm mới phiên (Session Refresh with Token Rotation)
   * Traced rules: NFR-05, AC-30, Diagram 4.3 steps 4–12.
   */
  public async refresh(rawRefreshToken: string): Promise<{
    accessToken: string;
    refreshToken: string;
    user: UserResponse;
  }> {
    if (!rawRefreshToken) {
      throw new AppError(401, 'TOKEN_INVALID', 'Refresh token không hợp lệ hoặc thiếu');
    }

    const tokenHash = hashToken(rawRefreshToken);
    const tokenRef = db.collection('refresh_tokens').doc(tokenHash);

    return await db.runTransaction(async (transaction) => {
      const tokenSnap = await transaction.get(tokenRef);
      if (!tokenSnap.exists) {
        throw new AppError(401, 'TOKEN_INVALID', 'Refresh token không tồn tại');
      }

      const tokenData = tokenSnap.data() as RefreshTokenDocument;

      // Check revoked
      if (tokenData.revokedAt !== null) {
        throw new AppError(401, 'TOKEN_INVALID', 'Refresh token đã bị thu hồi');
      }

      // Check expired
      if (tokenData.expiresAt.toDate() <= new Date()) {
        throw new AppError(401, 'TOKEN_INVALID', 'Refresh token đã hết hạn');
      }

      // Check user still active
      const userRef = db.collection('users').doc(tokenData.userId);
      const userSnap = await transaction.get(userRef);

      if (!userSnap.exists) {
        throw new AppError(401, 'TOKEN_INVALID', 'Người dùng không tồn tại');
      }

      const userData = userSnap.data() as UserDocument;

      // AC-30, Diagram 4.3 step 14: Token rejected if account disabled
      if (!userData.isActive) {
        throw new AppError(401, 'ACCOUNT_DISABLED', 'Tài khoản đã bị vô hiệu hóa');
      }

      // Rotate refresh token (revoke old, create new)
      const now = Timestamp.now();
      transaction.update(tokenRef, { revokedAt: now });

      const newRefreshToken = generateRefreshToken();
      const newTokenHash = hashToken(newRefreshToken);
      const newExpiry = Timestamp.fromDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
      const newTokenRef = db.collection('refresh_tokens').doc(newTokenHash);

      const newTokenDoc: RefreshTokenDocument = {
        userId: userData.id,
        tokenHash: newTokenHash,
        expiresAt: newExpiry,
        createdAt: now,
        revokedAt: null,
      };

      transaction.create(newTokenRef, newTokenDoc);

      const accessToken = generateAccessToken({ userId: userData.id, role: userData.role });

      return {
        accessToken,
        refreshToken: newRefreshToken,
        user: this.sanitizeUser(userData),
      };
    });
  }

  /**
   * UC-02: Đăng xuất (Logout)
   * Traced rules: FR-02, NFR-05, AC-41, Diagram 4.4 steps 1–7.
   */
  public async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) {
      return;
    }

    const tokenHash = hashToken(rawRefreshToken);
    const tokenRef = db.collection('refresh_tokens').doc(tokenHash);

    const tokenSnap = await tokenRef.get();
    if (tokenSnap.exists) {
      await tokenRef.update({
        revokedAt: FieldValue.serverTimestamp(),
      });
    }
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
}

export const authService = new AuthService();
