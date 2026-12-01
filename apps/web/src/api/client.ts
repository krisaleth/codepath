import { AuthResponse } from '../types/auth';

const API_BASE = '/api/v1';

let currentAccessToken: string | null = null;
let sessionVersion = 0;

export function setAccessToken(token: string | null): void {
  currentAccessToken = token;
  sessionVersion += 1;
}

export function getAccessToken(): string | null {
  return currentAccessToken;
}

const sessionEndpoints = new Set([
  '/auth/login', '/auth/register', '/auth/register/verify', '/auth/refresh', '/auth/logout', '/auth/me/password',
  '/auth/password/reset/request', '/auth/password/reset',
]);
let refreshPromise: Promise<AuthResponse['data'] | null> | null = null;

export function refreshSession(): Promise<AuthResponse['data'] | null> {
  if (!refreshPromise) {
    const refreshVersion = sessionVersion;
    refreshPromise = (async () => {
      try {
        const refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
        });

        if (refreshRes.ok) {
          const { data }: AuthResponse = await refreshRes.json();
          if (refreshVersion !== sessionVersion) {
            return null;
          }
          currentAccessToken = data.accessToken;
          return data;
        }
        if (refreshRes.status === 401 && refreshVersion === sessionVersion) {
          currentAccessToken = null;
        }
        return null;
      } catch {
        return null;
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
async function apiResponse(
  endpoint: string,
  options: RequestInit = {}
): Promise<Response> {
  const changesSession = sessionEndpoints.has(endpoint);
  if (changesSession && refreshPromise) {
    await refreshPromise;
  }

  const requestAccessToken = currentAccessToken;
  const requestSessionVersion = sessionVersion;
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  if (requestAccessToken) {
    headers.set('Authorization', `Bearer ${requestAccessToken}`);
  }

  const config: RequestInit = {
    ...options,
    headers,
    credentials: 'include', // Includes httpOnly refreshToken cookie
  };

  let response = await fetch(`${API_BASE}${endpoint}`, config);

  if (response.status === 401 && !changesSession && requestSessionVersion === sessionVersion) {
    if (requestAccessToken === currentAccessToken) {
      await refreshSession();
    }
    if (requestSessionVersion === sessionVersion && currentAccessToken && currentAccessToken !== requestAccessToken) {
      headers.set('Authorization', `Bearer ${currentAccessToken}`);
      response = await fetch(`${API_BASE}${endpoint}`, config);
    }
  }

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const errorMsg = data.error?.message || `Request failed with status ${response.status}`;
    throw Object.assign(new Error(errorMsg), {
      code: data.error?.code,
      details: data.error?.details,
      status: response.status,
    });
  }

  return response;
}

export async function apiFetch<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const response = await apiResponse(endpoint, options);
  return response.json().catch(() => ({}));
}

export async function apiFetchBlob(endpoint: string, signal?: AbortSignal): Promise<Blob> {
  const response = await apiResponse(endpoint, { signal });
  return response.blob();
}

export function apiErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) return 'Đã xảy ra lỗi. Vui lòng thử lại.';
  const details = (error as Error & { details?: (string | { message: string })[] }).details;
  return [error.message, ...(details ?? []).map((detail) => typeof detail === 'string' ? detail : detail.message)].join('\n');
}
