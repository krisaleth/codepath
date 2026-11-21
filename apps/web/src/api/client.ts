import { AuthResponse } from '../types/auth';

const API_BASE = '/api/v1';

let currentAccessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  currentAccessToken = token;
}

export function getAccessToken(): string | null {
  return currentAccessToken;
}

let refreshPromise: Promise<boolean> | null = null;

async function doTokenRefresh(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
        });

        if (refreshRes.ok) {
          const refreshData: AuthResponse = await refreshRes.json();
          currentAccessToken = refreshData.data.accessToken;
          return true;
        } else {
          currentAccessToken = null;
          return false;
        }
      } catch {
        currentAccessToken = null;
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

/**
 * Standard fetch wrapper supporting automatic token injection,
 * credentials inclusion (NFR-05 httpOnly cookie), and automatic refresh retry on 401.
 */
export async function apiFetch<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('Content-Type', 'application/json');

  if (currentAccessToken) {
    headers.set('Authorization', `Bearer ${currentAccessToken}`);
  }

  const config: RequestInit = {
    ...options,
    headers,
    credentials: 'include', // Includes httpOnly refreshToken cookie
  };

  let response = await fetch(`${API_BASE}${endpoint}`, config);

  // If 401 and not already refreshing, attempt refresh rotation (NFR-05, Diagram 4.4)
  if (response.status === 401 && !endpoint.includes('/auth/refresh') && !endpoint.includes('/auth/login')) {
    const success = await doTokenRefresh();
    if (success && currentAccessToken) {
      headers.set('Authorization', `Bearer ${currentAccessToken}`);
      response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers,
        credentials: 'include',
      });
    }
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const errorMsg = data.error?.message || `Request failed with status ${response.status}`;
    const err = new Error(errorMsg);
    (err as unknown as { code?: string; status?: number }).code = data.error?.code;
    (err as unknown as { code?: string; status?: number }).status = response.status;
    throw err;
  }

  return data;
}
