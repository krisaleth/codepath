import React, { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { User, AuthResponse, ProfileInput, RegistrationInput, EmailOtpChallenge } from '../types/auth';
import { apiFetch, apiFetchBlob, refreshSession, setAccessToken } from '../api/client';

interface AuthContextType {
  user: User | null;
  avatarSrc?: string;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  requestRegistration: (input: RegistrationInput) => Promise<EmailOtpChallenge>;
  verifyRegistration: (input: RegistrationInput, challengeId: string, otp: string) => Promise<void>;
  updateProfile: (input: ProfileInput) => Promise<void>;
  updateAvatar: (image?: { file: File; type: string }) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  resetPassword: (email: string, challengeId: string, otp: string, newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [avatarImage, setAvatarImage] = useState<{ userId: string; avatarId: string; url: string }>();
  const hasInitialized = useRef(false);
  const userId = user?.id;
  const avatarId = user?.avatarId;

  // Initialize session on mount via refresh endpoint (NFR-05)
  // Protected against React 18 StrictMode double-mount race conditions
  useEffect(() => {
    if (hasInitialized.current) return;
    hasInitialized.current = true;

    async function initAuth() {
      try {
        const session = await refreshSession();
        setUser(session?.user ?? null);
      } finally {
        setIsLoading(false);
      }
    }
    initAuth();
  }, []);

  useEffect(() => {
    if (!userId || !avatarId) return;
    const controller = new AbortController();
    let url: string | undefined;
    void apiFetchBlob('/auth/me/avatar', controller.signal).then((image) => {
      if (!controller.signal.aborted) {
        url = URL.createObjectURL(image);
        setAvatarImage({ userId, avatarId, url });
      }
    }).catch(() => {});
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [userId, avatarId]);

  const avatarSrc = avatarId
    ? (avatarImage?.userId === userId && avatarImage?.avatarId === avatarId ? avatarImage.url : undefined)
    : user?.avatarUrl ?? undefined;

  const login = async (email: string, password: string): Promise<void> => {
    const res = await apiFetch<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAccessToken(res.data.accessToken);
    setUser(res.data.user);
  };

  const requestRegistration = async (input: RegistrationInput): Promise<EmailOtpChallenge> => {
    const res = await apiFetch<{ data: EmailOtpChallenge }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.data;
  };

  const verifyRegistration = async (
    input: RegistrationInput,
    challengeId: string,
    otp: string
  ): Promise<void> => {
    const res = await apiFetch<AuthResponse>('/auth/register/verify', {
      method: 'POST',
      body: JSON.stringify({ ...input, challengeId, otp }),
    });
    setAccessToken(res.data.accessToken);
    setUser(res.data.user);
  };

  const logout = async (): Promise<void> => {
    await apiFetch('/auth/logout', { method: 'POST' });
    setAccessToken(null);
    setUser(null);
  };

  const updateProfile = async (input: ProfileInput) => {
    const response = await apiFetch<{ data: { user: User } }>('/auth/me', {
      method: 'PATCH', body: JSON.stringify(input),
    });
    setUser(response.data.user);
  };

  const updateAvatar = async (image?: { file: File; type: string }) => {
    const { data } = await apiFetch<{ data: { user: User } }>('/auth/me/avatar', image ? {
      method: 'PUT', body: image.file, headers: { 'Content-Type': image.type },
    } : { method: 'DELETE' });
    setUser((current) => current?.id === data.user.id
      ? { ...current, avatarId: data.user.avatarId, avatarUrl: data.user.avatarUrl }
      : current);
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    await apiFetch('/auth/me/password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) });
    setAccessToken(null);
    setUser(null);
  };

  const resetPassword = async (email: string, challengeId: string, otp: string, newPassword: string) => {
    await apiFetch('/auth/password/reset', {
      method: 'POST', body: JSON.stringify({ email, challengeId, otp, newPassword }),
    });
    if (user?.email.toLowerCase() === email.trim().toLowerCase()) {
      setAccessToken(null);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, avatarSrc, isLoading, login, requestRegistration, verifyRegistration,
      updateProfile, updateAvatar, changePassword, resetPassword, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
