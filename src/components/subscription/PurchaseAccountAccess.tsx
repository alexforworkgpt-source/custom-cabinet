import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Button } from '@/components/primitives/Button';
import { useAuthStore } from '@/store/auth';
import { useAutoLogin } from '@/hooks/useAutoLogin';
import { tokenStorage } from '@/utils/token';
import { useState, useRef, useEffect, useCallback } from 'react';

export function PurchaseAccountAccess({
  token,
  autoGuest = false,
}: {
  token: string | null;
  autoGuest?: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const authenticated = useAuthStore((state) => state.isAuthenticated);
  const signedIn = authenticated || Boolean(tokenStorage.getRefreshToken());
  const loading = useAuthStore((state) => state.isLoading);
  const login = useAutoLogin();
  const [expired, setExpired] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const attempted = useRef(false);
  const start = useCallback(async () => {
    if (!token || busy) return;
    setBusy(true);
    setFailed(false);
    const result = await login(token);
    if (result === 'signed-in') navigate('/', { replace: true });
    else {
      setBusy(false);
      setExpired(result === 'expired');
      setFailed(result === 'failed');
    }
  }, [token, busy, login, navigate]);
  useEffect(() => {
    if (!autoGuest || attempted.current || loading || signedIn || !token) return;
    attempted.current = true;
    void start();
  }, [autoGuest, loading, signedIn, start, token]);
  return (
    <div className="flex w-full flex-col items-center gap-3 text-center">
      {busy || loading ? (
        <p role="status" className="py-3 text-sm text-dark-300">
          {t('landing.autoLoginProcessing')}
        </p>
      ) : !token || expired ? (
        <>
          <p role="alert" className="text-sm text-dark-300">
            {t('landing.purchaseSignInExpired')}
          </p>
          {!signedIn && (
            <Button
              fullWidth
              variant="legacyPrimary"
              onClick={() => navigate('/login', { replace: true })}
            >
              {t('landing.signIn')}
            </Button>
          )}
        </>
      ) : (
        <>
          {signedIn && <p className="text-sm text-dark-300">{t('landing.confirmAccountSwitch')}</p>}
          <Button
            variant="legacyPrimary"
            fullWidth
            disabled={busy || loading || !token}
            onClick={start}
          >
            {t(signedIn ? 'landing.switchAccount' : 'landing.goToCabinet')}
          </Button>
        </>
      )}
      {failed && (
        <p role="alert" className="text-sm text-error-400">
          {t('landing.autoLoginFailed')}
        </p>
      )}
      {signedIn && (
        <Button
          fullWidth
          className="touch-target"
          variant="secondary"
          disabled={busy}
          onClick={() => navigate('/', { replace: true })}
        >
          {t('landing.stay')}
        </Button>
      )}
    </div>
  );
}
