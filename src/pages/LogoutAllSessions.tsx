import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { authApi } from '@/api/auth';
import { Button } from '@/components/primitives/Button';
import { useDestructiveConfirm } from '@/platform/hooks/useNativeDialog';
import { useAuthStore } from '@/store/auth';
import { tokenStorage } from '@/utils/token';
import { getLocalizedApiErrorMessage } from '@/utils/api-error-display';

export default function LogoutAllSessions() {
  const { t } = useTranslation();
  const confirm = useDestructiveConfirm();
  const navigate = useNavigate();
  const client = useQueryClient();
  const logout = useAuthStore((state) => state.logout);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleLogout = async () => {
    if (busy) return;
    const session = tokenStorage.sessionSignal;
    setError('');
    setBusy(true);
    try {
      const confirmed = await confirm(t('profile.logoutAllConfirm'), t('profile.logoutAll'));
      if (!confirmed || session.aborted) return;
      await authApi.logoutAll();
      if (session.aborted) return;
      logout({ skipServer: true });
      client.clear();
      navigate('/login', { replace: true, state: { sessionsClosed: true } });
    } catch (err) {
      if (!session.aborted) setError(getLocalizedApiErrorMessage(err, t('common.error'), t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <Button fullWidth variant="destructive" loading={busy} onClick={handleLogout}>
        {t('profile.logoutAll')}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-error-400">
          {error}
        </p>
      )}
    </div>
  );
}
