import React, { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { User, AuthResponse } from '../types/auth';
import { apiFetch, setAccessToken } from '../api/client';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string, role: 'LEARNER' | 'INSTRUCTOR') => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const hasInitialized = useRef(false);

  // Initialize session on mount via refresh endpoint (NFR-05)
  // Protected against React 18 StrictMode double-mount race conditions
  useEffect(() => {
    if (hasInitialized.current) return;
    hasInitialized.current = true;

    async function initAuth() {
      try {
        const res = await apiFetch<AuthResponse>('/auth/refresh', { method: 'POST' });
        if (res?.data) {
          setAccessToken(res.data.accessToken);
          setUser(res.data.user);
        }
      } catch {
        // User not logged in or cookie expired - remain unauthenticated
        setAccessToken(null);
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    }
    initAuth();
  }, []);

  const login = async (email: string, password: string): Promise<void> => {
    const res = await apiFetch<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAccessToken(res.data.accessToken);
    setUser(res.data.user);
  };

  const register = async (
    email: string,
    password: string,
    displayName: string,
    role: 'LEARNER' | 'INSTRUCTOR'
  ): Promise<void> => {
    const res = await apiFetch<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, displayName, role }),
    });
    setAccessToken(res.data.accessToken);
    setUser(res.data.user);
  };

  const logout = async (): Promise<void> => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, login, register, logout }}>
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
