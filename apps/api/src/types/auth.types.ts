import { Timestamp } from 'firebase-admin/firestore';

/**
 * Roles defined in requirements.md §2:
 * GUEST, LEARNER, INSTRUCTOR (inherits Learner), ADMIN (does not inherit Learner).
 */
export type UserRole = 'LEARNER' | 'INSTRUCTOR' | 'ADMIN';

export interface UserDocument {
  id: string;
  email: string;
  normalizedEmail: string;
  displayName: string;
  passwordHash: string;
  role: UserRole;
  isActive: boolean;
  sessionVersion?: number;
  emailVerifiedAt?: Timestamp;
  bio?: string;
  avatarUrl?: string | null;
  avatarId?: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface EmailDocument {
  userId: string;
  createdAt: Timestamp;
}

export interface RefreshTokenDocument {
  userId: string;
  tokenHash: string;
  expiresAt: Timestamp;
  createdAt: Timestamp;
  revokedAt: Timestamp | null;
  sessionVersion?: number;
  sessionRootHash?: string;
  sessionRevokedAt?: Timestamp;
}

export interface UserResponse {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  bio?: string;
  avatarUrl?: string | null;
  avatarId?: string | null;
  createdAt: string;
  updatedAt: string;
}
