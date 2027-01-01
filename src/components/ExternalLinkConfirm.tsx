import { isAxiosError } from 'axios';
import { useNavigate } from 'react-router';
import { useEffect, useState, type RefObject, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { authApi } from '../api/auth';
import { useTransientOverlayBackHandler } from '../providers/TransientOverlayBackProvider';
import { useDialogFocusRestore } from '../hooks/useDialogFocusRestore';
import { useToast } from './Toast';
import { Button } from './primitives/Button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from './primitives/Dialog';

interface ExternalLinkConfirmProps {
  trigger: RefObject<HTMLButtonElement | null>;
  linkState: string;
  expiresAt: number;
  onClose: () => void;
}

export function ExternalLinkConfirm({
  linkState,
  expiresAt,
  onClose,
  trigger,
}: ExternalLinkConfirmProps) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const restoreFocus = useDialogFocusRestore(trigger);
  useTransientOverlayBackHandler(true, onClose);

  useEffect(() => {
    const expire = () => {
      if (Date.now() < expiresAt) return;
      onClose();
      showToast({ type: 'warning', message: t('profile.accounts.pollingTimeout') });
    };
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) {
      expire();
      return;
    }
    const timer = setTimeout(expire, remaining);
    document.addEventListener('visibilitychange', expire);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', expire);
    };
  }, [expiresAt, onClose, showToast, t]);
  const confirm = useMutation({
    mutationFn: (value: string) => authApi.linkServerConfirm(linkState, value),
  });
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (Date.now() >= expiresAt || !code.trim() || confirm.isPending) return;
    setError('');
    confirm.mutate(code.trim(), {
      onError: (err) => {
        const status = isAxiosError(err) ? err.response?.status : undefined;
        if (status === 429) {
          setError(t('apiErrors.tooManyRequests'));
          return;
        }
        setError(
          t(status === 400 ? 'profile.accounts.linkConfirmInvalid' : 'profile.accounts.linkError'),
        );
      },
      onSuccess: (response) => {
        if (response.merge_required && response.merge_token) {
          onClose();
          navigate(`/merge/${response.merge_token}`, { replace: true });
          return;
        }
        if (!response.success || response.merge_required) {
          setError(t('profile.accounts.linkError'));
          return;
        }
        client.invalidateQueries({ queryKey: ['linked-providers'] });
        const message = t('profile.accounts.linkSuccess');
        showToast({
          type: 'success',
          message: response.provider_email ? `${message} (${response.provider_email})` : message,
        });
        onClose();
      },
    });
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent stationary {...restoreFocus} className="w-[calc(100%-2rem)] max-w-sm">
        <DialogTitle className="pr-9">{t('profile.accounts.linkConfirmCodeTitle')}</DialogTitle>
        <DialogDescription>{t('profile.accounts.continueInBrowser')}</DialogDescription>
        <form className="space-y-3" onSubmit={submit}>
          <div>
            <label htmlFor="external-link-code" className="label">
              {t('profile.accounts.linkConfirmEnterCode')}
            </label>
            <input
              id="external-link-code"
              dir="ltr"
              aria-invalid={
                Boolean(error) &&
                isAxiosError(confirm.error) &&
                confirm.error.response?.status === 400
              }
              aria-describedby={error ? 'external-link-error' : undefined}
              type="text"
              className="input font-mono tracking-wider"
              value={code}
              maxLength={32}
              placeholder="XXXX-XXXX"
              autoComplete="one-time-code"
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(event) => {
                setError('');
                setCode(event.target.value.toUpperCase());
              }}
            />
          </div>
          {error && (
            <p id="external-link-error" role="alert" className="text-sm text-error-400">
              {error}
            </p>
          )}
          <Button type="submit" fullWidth disabled={!code.trim()} loading={confirm.isPending}>
            {t('profile.accounts.linkConfirm')}
          </Button>
          <Button type="button" fullWidth variant="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
