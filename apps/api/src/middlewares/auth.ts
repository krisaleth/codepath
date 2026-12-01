import { Request, Response, NextFunction } from 'express';
import { db } from '../db/firestore.js';
import { AppError } from '../errors/AppError.js';
import { verifyAccessToken } from '../modules/auth/token.utils.js';
import { UserDocument, UserResponse } from '../types/auth.types.js';

// Extend Express Request with authenticated user
declare global {
  namespace Express {
    interface Request {
      user?: UserResponse;
    }
  }
}

/**
 * NFR-02: Server-side authentication and role-based authorization check.
 * NFR-05 & AC-30: Check isActive flag on every request; tokens from disabled accounts are immediately rejected.
 * Diagram 4.3 steps 1–3, 13–18.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(new AppError(401, 'TOKEN_INVALID', 'Yêu cầu quyền truy cập: token không hợp lệ hoặc thiếu'));
    return;
  }

  const token = authHeader.split(' ')[1];

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch (err: unknown) {
    const error = err as Error;
    if (error.name === 'TokenExpiredError') {
      next(new AppError(401, 'TOKEN_EXPIRED', 'Token truy cập đã hết hạn'));
      return;
    }
    next(new AppError(401, 'TOKEN_INVALID', 'Token truy cập không hợp lệ'));
    return;
  }

  const userRef = db.collection('users').doc(payload.userId);
  const sessionId = payload.sessionId;
  let userDoc;
  let sessionDoc;
  try {
    if (sessionId) {
      [userDoc, sessionDoc] = await db.getAll(userRef, db.collection('refresh_tokens').doc(sessionId));
    } else {
      userDoc = await userRef.get();
    }
  } catch (error) {
    next(error);
    return;
  }
  if (!userDoc.exists) {
    next(new AppError(401, 'TOKEN_INVALID', 'Tài khoản người dùng không tồn tại'));
    return;
  }

  const userData = userDoc.data() as UserDocument;

  // AC-30, Diagram 4.3 step 14: If account deactivated, reject token with 401
  if (!userData.isActive) {
    next(new AppError(401, 'ACCOUNT_DISABLED', 'Tài khoản đã bị vô hiệu hóa, vui lòng liên hệ quản trị viên'));
    return;
  }

  if (payload.sessionVersion !== (userData.sessionVersion ?? 0) ||
      (sessionId && (!sessionDoc?.exists || sessionDoc.get('userId') !== payload.userId || sessionDoc.get('sessionRevokedAt')))) {
    next(new AppError(401, 'TOKEN_INVALID', 'Phiên đăng nhập đã bị thu hồi'));
    return;
  }

  req.user = {
    id: userData.id,
    email: userData.email,
    displayName: userData.displayName,
    role: userData.role,
    isActive: userData.isActive,
    bio: userData.bio || '',
    avatarUrl: userData.avatarUrl || null,
    avatarId: userData.avatarId || null,
    createdAt: userData.createdAt?.toDate ? userData.createdAt.toDate().toISOString() : new Date().toISOString(),
    updatedAt: userData.updatedAt?.toDate ? userData.updatedAt.toDate().toISOString() : new Date().toISOString(),
  };

  next();
}
