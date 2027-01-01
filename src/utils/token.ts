import axios, { type AxiosError } from 'axios';
import {
  getCloudStorageItem,
  setCloudStorageItem,
  deleteCloudStorageItem,
} from '@telegram-apps/sdk-react';
import { isInTelegramWebApp } from '../hooks/useTelegramSDK';
import { API } from '../config/constants';
import { hasBot54Contract } from '../config/upstreamBotContract';
import { isBackendUnavailableError, reportPossibleBackendDown } from '../api/health';
import { safeLocal, safeSession } from './safeStorage';

const TOKEN_KEYS = {
  ACCESS: 'access_token',
  REFRESH: 'refresh_token',
  USER: 'user',
  TELEGRAM_INIT: 'telegram_init_data',
} as const;

// --- Telegram CloudStorage backup for the refresh token ---
// The Telegram WebView can wipe localStorage between sessions. Mirroring the refresh
// token to per-user CloudStorage lets initialize() recover the session instead of
// dropping the user to the login screen. Best-effort: failures fall back to localStorage.
const CLOUD_REFRESH_KEY = TOKEN_KEYS.REFRESH;

function mirrorRefreshTokenToCloud(refreshToken: string): void {
  if (!isInTelegramWebApp()) return;
  try {
    void setCloudStorageItem(CLOUD_REFRESH_KEY, refreshToken).catch(() => {});
  } catch {}
}

function removeRefreshTokenFromCloud(): void {
  if (!isInTelegramWebApp()) return;
  try {
    void deleteCloudStorageItem(CLOUD_REFRESH_KEY).catch(() => {});
  } catch {}
}

export async function restoreRefreshTokenFromCloud(): Promise<string | null> {
  if (!isInTelegramWebApp()) return null;
  try {
    const signal = tokenStorage.sessionSignal;
    const value = await getCloudStorageItem(CLOUD_REFRESH_KEY);
    if (signal.aborted) return null;
    const current = tokenStorage.getRefreshToken();
    if (current) return current;
    const token = value || null;
    if (token) {
      try {
        localStorage.setItem(TOKEN_KEYS.REFRESH, token);
      } catch {}
    }
    return token;
  } catch {
    return null;
  }
}

interface JWTPayload {
  exp?: number;
  iat?: number;
  sub?: string;
  [key: string]: unknown;
}

export function decodeJWT(token: string): JWTPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const payload = parts[1];
    const decoded = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(decoded);
  } catch {
    return null;
  }
}

export function isTokenExpired(token: string | null, bufferSeconds = 30): boolean {
  if (!token) return true;

  const payload = decodeJWT(token);
  if (!payload?.exp) return true;

  const now = Math.floor(Date.now() / 1000);
  return payload.exp <= now + bufferSeconds;
}

export function isTokenValid(token: string | null): boolean {
  if (!token) return false;
  return !isTokenExpired(token);
}

// Login and logout end the lifetime of pending work. Rotation keeps the same session.
let session = new AbortController();
const SESSION_ID = 'cabinet_session_id';
let sessionId = safeLocal.getItem(SESSION_ID);
// Keep both credentials in memory when either shared write fails. A missing
// login marker also prevents publishing this private login to Telegram.
let privateRefresh: string | null | undefined;
let privateAccess: string | undefined;

// Refresh tokens are shared, access tokens belong to one tab. A new login must
// interrupt old requests even before the browser delivers its storage event.
function isCurrentSession(): boolean {
  if (sessionId === safeLocal.getItem(SESSION_ID)) return !session.signal.aborted;
  if (!session.signal.aborted) {
    session.abort();
    privateAccess = undefined;
    safeSession.removeItem(TOKEN_KEYS.ACCESS);
    safeSession.removeItem(TOKEN_KEYS.REFRESH);
    safeSession.removeItem(TOKEN_KEYS.USER);
    window.location.replace('/login');
  }
  return false;
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === SESSION_ID || event.key === null) isCurrentSession();
  });
}

function replaceSession() {
  session.abort();
  session = new AbortController();
  // randomUUID is unavailable on local HTTP origins; getRandomValues is still
  // available and keeps the cross-tab session marker cryptographically random.
  sessionId =
    typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
          byte.toString(16).padStart(2, '0'),
        ).join('');
  privateRefresh = undefined;
  privateAccess = undefined;
  if (!safeLocal.setItem(SESSION_ID, sessionId)) {
    safeLocal.removeItem(TOKEN_KEYS.REFRESH);
    safeLocal.removeItem(SESSION_ID);
    sessionId = null;
    privateRefresh = null;
    safeSession.removeItem(SESSION_ID);
    return;
  }
  safeSession.setItem(SESSION_ID, sessionId);
}

function saveAccess(accessToken: string) {
  // A quota failure must not leave the previous account's token on disk.
  safeSession.removeItem(TOKEN_KEYS.ACCESS);
  if (privateRefresh !== undefined) privateAccess = accessToken;
  else safeSession.setItem(TOKEN_KEYS.ACCESS, accessToken);
}

function savePair(accessToken: string, refreshToken: string) {
  safeSession.removeItem(TOKEN_KEYS.REFRESH);
  if (privateRefresh !== undefined || !safeLocal.setItem(TOKEN_KEYS.REFRESH, refreshToken)) {
    if (privateRefresh === null) removeRefreshTokenFromCloud();
    if (privateRefresh === undefined) safeLocal.removeItem(TOKEN_KEYS.REFRESH);
    privateRefresh = refreshToken;
  }
  saveAccess(accessToken);
  if (sessionId || privateRefresh === undefined) mirrorRefreshTokenToCloud(refreshToken);
}

export const tokenStorage = {
  get sessionSignal(): AbortSignal {
    isCurrentSession();
    return session.signal;
  },

  getAccessToken(): string | null {
    return privateAccess ?? safeSession.getItem(TOKEN_KEYS.ACCESS);
  },

  getRefreshToken(): string | null {
    if (!isCurrentSession()) return null;
    if (privateRefresh !== undefined) return privateRefresh;
    try {
      return localStorage.getItem(TOKEN_KEYS.REFRESH) || sessionStorage.getItem(TOKEN_KEYS.REFRESH);
    } catch {
      return null;
    }
  },

  setTokens(accessToken: string, refreshToken: string): void {
    replaceSession();
    savePair(accessToken, refreshToken);
  },

  setAccessToken(accessToken: string): void {
    saveAccess(accessToken);
  },

  clearTokens(): void {
    if (!isCurrentSession()) return;
    replaceSession();
    try {
      safeSession.removeItem(TOKEN_KEYS.ACCESS);
      sessionStorage.removeItem(TOKEN_KEYS.REFRESH);
      sessionStorage.removeItem(TOKEN_KEYS.USER);
      localStorage.removeItem(TOKEN_KEYS.ACCESS);
      localStorage.removeItem(TOKEN_KEYS.REFRESH);
      localStorage.removeItem(TOKEN_KEYS.USER);
      removeRefreshTokenFromCloud();
    } catch {}
  },

  migrateFromLocalStorage(): void {
    // A suspended tab may reload without receiving the storage event.
    if (sessionId && safeSession.getItem(SESSION_ID) !== sessionId) {
      safeSession.removeItem(TOKEN_KEYS.ACCESS);
      safeSession.removeItem(TOKEN_KEYS.REFRESH);
      safeSession.setItem(SESSION_ID, sessionId);
    }
    try {
      const accessToken = localStorage.getItem(TOKEN_KEYS.ACCESS);
      if (accessToken && !sessionStorage.getItem(TOKEN_KEYS.ACCESS)) {
        sessionStorage.setItem(TOKEN_KEYS.ACCESS, accessToken);
      }
      localStorage.removeItem(TOKEN_KEYS.ACCESS);

      const refreshInSession = sessionStorage.getItem(TOKEN_KEYS.REFRESH);
      if (refreshInSession && !localStorage.getItem(TOKEN_KEYS.REFRESH)) {
        localStorage.setItem(TOKEN_KEYS.REFRESH, refreshInSession);
      }
      sessionStorage.removeItem(TOKEN_KEYS.REFRESH);
    } catch {}
  },

  getTelegramInitData(): string | null {
    try {
      return sessionStorage.getItem(TOKEN_KEYS.TELEGRAM_INIT);
    } catch {
      return null;
    }
  },

  setTelegramInitData(data: string): void {
    try {
      sessionStorage.setItem(TOKEN_KEYS.TELEGRAM_INIT, data);
    } catch {}
  },
};

function extractTelegramUserId(initData: string): string | null {
  try {
    const params = new URLSearchParams(initData);
    const userJson = params.get('user');
    if (!userJson) return null;
    const user = JSON.parse(userJson);
    return user.id != null ? String(user.id) : null;
  } catch {
    return null;
  }
}

const TG_USER_ID_KEY = 'tg_user_id';

export function clearStaleSessionIfNeeded(freshInitData: string | null): void {
  if (!freshInitData) return;

  try {
    const currentTgUserId = extractTelegramUserId(freshInitData);
    const storedTgUserId = localStorage.getItem(TG_USER_ID_KEY);

    if (storedTgUserId && currentTgUserId && storedTgUserId !== currentTgUserId) {
      replaceSession();
      safeSession.removeItem(TOKEN_KEYS.ACCESS);
      sessionStorage.removeItem(TOKEN_KEYS.REFRESH);
      sessionStorage.removeItem(TOKEN_KEYS.USER);
      localStorage.removeItem(TOKEN_KEYS.REFRESH);
      safeLocal.removeItem('cabinet-auth');
    }

    if (currentTgUserId) {
      localStorage.setItem(TG_USER_ID_KEY, currentTgUserId);
    }

    sessionStorage.setItem(TOKEN_KEYS.TELEGRAM_INIT, freshInitData);
    localStorage.removeItem(TOKEN_KEYS.TELEGRAM_INIT);
  } catch {}
}

const ROTATION_WAIT_MS = 3000;
const ROTATION_POLL_MS = 150;

function waitForRotatedRefreshToken(previous: string, signal: AbortSignal): Promise<string | null> {
  return new Promise((resolve) => {
    const deadline = Date.now() + ROTATION_WAIT_MS;
    const finish = (token: string | null) => {
      clearInterval(timer);
      signal.removeEventListener('abort', cancel);
      resolve(token);
    };
    const cancel = () => finish(null);
    const poll = () => {
      const current = tokenStorage.getRefreshToken();
      if (current !== previous) finish(current);
      else if (Date.now() >= deadline) cancel();
    };
    const timer = setInterval(poll, ROTATION_POLL_MS);
    signal.addEventListener('abort', cancel);
    poll();
  });
}

class TokenRefreshManager {
  private refreshSession?: AbortSignal;
  private refreshPromise: Promise<string | null> | null = null;
  private subscribers: ((token: string | null) => void)[] = [];
  private refreshEndpoint = '/api/cabinet/auth/refresh';

  /**
   * True when the most recent refresh failed at the TRANSPORT level (backend
   * unreachable / timeout) rather than because the refresh token was rejected.
   * Callers read this right after a null `refreshAccessToken()` to decide whether
   * to destroy the session (rejected token) or KEEP it so the recoverable
   * ServiceUnavailableScreen can resume once the backend returns. Synchronously
   * accurate: it is set inside doRefresh before the shared promise resolves, so
   * every awaiter (including deduped concurrent callers) reads a consistent value.
   */
  lastFailureWasTransport = false;
  lastFailureWasRejection = false;

  setRefreshEndpoint(endpoint: string): void {
    this.refreshEndpoint = endpoint;
  }

  async refreshAccessToken(): Promise<string | null> {
    if (this.isRefreshInProgress && this.refreshPromise) {
      return this.refreshPromise;
    }

    this.lastFailureWasTransport = false;
    this.lastFailureWasRejection = false;

    const refreshToken = tokenStorage.getRefreshToken();
    if (!refreshToken) {
      return null;
    }

    const signal = tokenStorage.sessionSignal;
    this.refreshSession = signal;
    this.refreshPromise = this.doRefresh(refreshToken, signal);
    try {
      const result = await this.refreshPromise;
      if (signal.aborted) return null;
      this.notifySubscribers(result);
      return result;
    } finally {
      if (this.refreshSession === signal) this.refreshPromise = null;
    }
  }

  // Uses plain axios (not apiClient) to avoid circular dependency
  private async doRefresh(
    refreshToken: string,
    signal: AbortSignal,
    retry = false,
  ): Promise<string | null> {
    try {
      const response = await axios.post<{ access_token?: string; refresh_token?: string }>(
        this.refreshEndpoint,
        hasBot54Contract()
          ? { refresh_token: refreshToken, rotate: true }
          : { refresh_token: refreshToken },
        // Without an explicit timeout this inherits axios's default of 0 (no
        // timeout): on the persisted-token bootstrap path an unreachable backend
        // would hang the refresh indefinitely, pinning the app on a blank loader.
        { headers: { 'Content-Type': 'application/json' }, timeout: API.TIMEOUT_MS, signal },
      );

      if (signal.aborted || tokenStorage.getRefreshToken() !== refreshToken) return null;
      const newAccessToken = response.data.access_token;

      if (newAccessToken) {
        if (response.data.refresh_token) {
          savePair(newAccessToken, response.data.refresh_token);
        } else {
          tokenStorage.setAccessToken(newAccessToken);
        }
        return newAccessToken;
      }

      return null;
    } catch (err) {
      if (signal.aborted) return null;
      const response = (err as AxiosError<{ detail?: string }> | null)?.response;
      if (
        !retry &&
        response?.status === 401 &&
        response.data?.detail === 'Refresh token was already rotated'
      ) {
        const replacement = await waitForRotatedRefreshToken(refreshToken, signal);
        if (signal.aborted) return null;
        if (replacement) return this.doRefresh(replacement, signal, true);
      }
      if (tokenStorage.getRefreshToken() !== refreshToken) return null;
      this.lastFailureWasRejection = response?.status === 401 || response?.status === 403;
      // This bare-axios call bypasses the apiClient interceptor, so a dead
      // backend on the refresh-only bootstrap path would otherwise be swallowed
      // here and silently fall through to a login redirect. Distinguish a
      // transport-level failure (no response) from an invalid/expired token (a
      // 4xx response) and surface the service-unavailable screen for the former.
      if (isBackendUnavailableError(err)) {
        this.lastFailureWasTransport = true;
        void reportPossibleBackendDown();
      }
      return null;
    }
  }

  subscribe(callback: (token: string | null) => void): () => void {
    const signal = tokenStorage.sessionSignal;
    const listener = (token: string | null) => {
      if (!signal.aborted) callback(token);
    };
    this.subscribers.push(listener);
    return () => {
      this.subscribers = this.subscribers.filter((cb) => cb !== listener);
    };
  }

  private notifySubscribers(token: string | null): void {
    const pending = this.subscribers;
    this.subscribers = [];
    for (const callback of pending) callback(token);
  }

  get isRefreshInProgress(): boolean {
    return this.refreshPromise !== null && !this.refreshSession?.aborted;
  }

  async waitForRefresh(): Promise<string | null> {
    if (this.isRefreshInProgress && this.refreshPromise) {
      return this.refreshPromise;
    }
    return tokenStorage.getAccessToken();
  }
}

export const tokenRefreshManager = new TokenRefreshManager();

const RETURN_URL_KEY = 'auth_return_url';

// Called from the render body of ProtectedRoute/AdminRoute right before the
// redirect, so a throwing sessionStorage here would keep the user from ever
// reaching the login screen — the `typeof window` check only guards SSR.
export function saveReturnUrl(path?: string): void {
  if (typeof window !== 'undefined') {
    const currentPath = path ?? window.location.pathname + window.location.search;
    if (currentPath && currentPath !== '/login') {
      safeSession.setItem(RETURN_URL_KEY, currentPath);
    }
  }
}

export function getAndClearReturnUrl(): string | null {
  if (typeof window !== 'undefined') {
    const url = safeSession.getItem(RETURN_URL_KEY);
    safeSession.removeItem(RETURN_URL_KEY);
    return url;
  }
  return null;
}

/** Only recognized local routes may override the callback destination. */
export function consumeLoginCallbackPath(): string {
  const path = safeSession.getItem(RETURN_URL_KEY);
  if (!path) return '/';
  const [route, query, ...extra] = path.split('?');
  const gift = route.startsWith('/buy/gift/');
  const prefix = gift ? '/buy/gift/' : '/buy/success/';
  const token = route.startsWith(prefix) ? route.slice(prefix.length) : '';
  const purchase =
    token &&
    token !== '.' &&
    token !== '..' &&
    /^[A-Za-z0-9._~%!-]+$/.test(token) &&
    extra.length === 0 &&
    (query === undefined || (!gift && query === 'activate=1'));
  if (!purchase && !path.startsWith('/verify-email?token=')) return '/';
  safeSession.removeItem(RETURN_URL_KEY);
  return path;
}

export function safeRedirectToLogin(): void {
  if (typeof window !== 'undefined') {
    // Guard: don't redirect if already on /login to prevent infinite reload loops
    if (window.location.pathname === '/login') return;
    saveReturnUrl();
    window.location.href = '/login';
  }
}
