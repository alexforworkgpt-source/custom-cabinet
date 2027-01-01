import { useCallback, useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { isTokenValid, tokenStorage } from '../utils/token';
import { authApi } from '../api/auth';
import { useAuthStore } from '../store/auth';

/**
 * The purchase and gift pages hand out an auto-login token once: it lives
 * 15 minutes and later status responses carry null. Keep the first non-null
 * value for the life of the page.
 */
export function useRetainedAutoLoginToken(value: string | null | undefined): string | null {
  const [kept, setKept] = useState<string | null>(null);
  if (value?.trim() && kept === null) {
    // Derived state: React re-renders right away with the stored value.
    setKept(value);
  }
  return kept ?? (value?.trim() ? value : null);
}

/** signed-in; expired: the token was refused (401), sign in with a password; failed: try again. */
export type AutoLoginOutcome = 'signed-in' | 'expired' | 'failed';

export function useAutoLogin(): (token: string) => Promise<AutoLoginOutcome> {
  const consumed = useRef<string | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const acceptPurchaseSession = useAuthStore((s) => s.acceptPurchaseSession);
  const checkAdminStatus = useAuthStore((s) => s.checkAdminStatus);

  return useCallback(
    async (token: string) => {
      if (!token.trim() || consumed.current === token) return 'failed';
      consumed.current = token;
      let accepted = false;
      try {
        const session = tokenStorage.sessionSignal;
        const response = await authApi.autoLogin(token);
        if (!mounted.current || session !== tokenStorage.sessionSignal || session.aborted)
          return 'failed';
        if (
          !isTokenValid(response.access_token) ||
          !response.refresh_token?.trim() ||
          !Number.isSafeInteger(response.user?.id) ||
          !(response.user.id > 0)
        )
          return 'failed';
        accepted = true;
        acceptPurchaseSession(response);
        await checkAdminStatus();
        return 'signed-in';
      } catch (err) {
        if (isAxiosError(err) && err.response?.status === 401) {
          accepted = true;
          return 'expired';
        }
        return 'failed';
      } finally {
        if (!accepted && consumed.current === token) consumed.current = null;
      }
    },
    [acceptPurchaseSession, checkAdminStatus],
  );
}
