export type UserRole = 'LEARNER' | 'INSTRUCTOR' | 'ADMIN';

export interface User {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  avatarUrl?: string;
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
