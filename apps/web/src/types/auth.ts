export type UserRole = 'LEARNER' | 'INSTRUCTOR' | 'ADMIN';

export interface User {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  avatarUrl?: string | null;
  avatarId?: string | null;
  bio?: string;
  createdAt: string;
}

export interface AuthResponse {
  data: {
    user: User;
    accessToken: string;
  };
  error?: {
    code: string;
    message: string;
    details?: unknown[];
  };
}

export interface RegistrationInput {
  email: string;
  password: string;
  displayName: string;
  role: Exclude<UserRole, 'ADMIN'>;
}

export interface EmailOtpChallenge {
  id: string;
  expiresInSeconds: number;
  resendAfterSeconds: number;
}

export interface ProfileInput {
  displayName: string;
  bio: string;
}
