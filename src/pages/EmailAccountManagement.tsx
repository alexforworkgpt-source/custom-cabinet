import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { authApi } from '@/api/auth';
import { Button } from '@/components/primitives/Button';
import { UI } from '@/config/constants';
import { tokenStorage } from '@/utils/token';
import { applyReissuedSession, useAuthStore } from '@/store/auth';
import { isAxiosError } from 'axios';
import { getRetryAfterSeconds } from '@/utils/emailAuthError';
import { getLocalizedApiErrorMessage } from '@/utils/api-error-display';
import { isRateLimitedError, getApiErrorMessage } from '@/utils/api-error';
import type { EmailProofState } from '@/utils/emailProof';
import { isValidEmail } from '@/utils/validation';

interface EmailAccountManagementProps {
  email: string;
  proof: EmailProofState;
  verificationEnabled: boolean;
  actionContainer?: HTMLElement | null;
}

type ChangeStep = 'email' | 'code' | 'success' | null;

export default function EmailAccountManagement({
  email,
  proof,
  verificationEnabled,
  actionContainer,
}: EmailAccountManagementProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const setUser = useAuthStore((state) => state.setUser);
  const [step, setStep] = useState<ChangeStep>(null);
  const [newEmail, setNewEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [verificationCooldown, setVerificationCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0 && verificationCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((value) => Math.max(0, value - 1));
      setVerificationCooldown((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown, verificationCooldown]);

  const refreshUser = async () => {
    const current = tokenStorage.sessionSignal;
    const user = await authApi.getMe();
    if (current.aborted) return;
    setUser(user);
    await queryClient.invalidateQueries({ queryKey: ['linked-providers'] });
  };

  const resendVerification = useMutation({
    mutationFn: authApi.resendVerification,
    onSuccess: () => {
      setError(null);
      setNotice(t('profile.verificationResent'));
      setVerificationCooldown(UI.RESEND_COOLDOWN_SEC);
    },
    onError: (mutationError: unknown) => {
      setNotice(null);
      if (isRateLimitedError(mutationError)) {
        setVerificationCooldown(getRetryAfterSeconds(mutationError) ?? UI.RESEND_COOLDOWN_SEC);
        setError(t('profile.resendTooOften'));
      } else if (isAxiosError(mutationError) && mutationError.response?.status === 503) {
        setError(t('profile.emailSendingUnavailable'));
      } else {
        setError(getLocalizedApiErrorMessage(mutationError, t('common.error'), t, 'hide'));
      }
    },
  });

  const requestChange = useMutation({
    mutationFn: authApi.requestEmailChange,
    onMutate: () => tokenStorage.sessionSignal,
    onSuccess: async (result, _email, signal) => {
      if (signal.aborted) return;
      setError(null);
      if (result.expires_in_minutes === 0) {
        await refreshUser();
        setStep('success');
        return;
      }
      setStep('code');
      setResendCooldown(UI.RESEND_COOLDOWN_SEC);
    },
    onError: (mutationError: unknown) => {
      const detail = getApiErrorMessage(mutationError, '');
      if (detail.includes('already registered') || detail.includes('already in use')) {
        setError(t('profile.changeEmail.emailAlreadyUsed'));
      } else if (detail.includes('same as current')) {
        setError(t('profile.changeEmail.sameEmail'));
      } else if (detail.includes('rate limit') || detail.includes('too many')) {
        setError(t('profile.changeEmail.tooManyRequests'));
      } else {
        setError(getLocalizedApiErrorMessage(mutationError, t('common.error'), t, 'hide'));
      }
    },
  });

  const verifyChange = useMutation({
    mutationFn: authApi.verifyEmailChange,
    onMutate: () => tokenStorage.sessionSignal,
    onSuccess: async (result, _code, signal) => {
      if (signal.aborted) return;
      applyReissuedSession(result.session);
      setError(null);
      await refreshUser();
      setStep('success');
    },
    onError: (mutationError: unknown) => {
      const detail = getApiErrorMessage(mutationError, '');
      if (detail.includes('invalid') || detail.includes('wrong')) {
        setError(t('profile.changeEmail.invalidCode'));
      } else if (detail.includes('expired')) {
        setError(t('profile.changeEmail.codeExpired'));
      } else {
        setError(getLocalizedApiErrorMessage(mutationError, t('common.error'), t, 'hide'));
      }
    },
  });

  const resetChange = () => {
    setStep(null);
    setNewEmail('');
    setCode('');
    setError(null);
    setNotice(null);
    setResendCooldown(0);
  };

  const submitEmail = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const value = newEmail.trim();
    if (!value) {
      setError(t('profile.emailRequired'));
    } else if (!isValidEmail(value)) {
      setError(t('profile.invalidEmail'));
    } else if (value.toLowerCase() === email.toLowerCase()) {
      setError(t('profile.changeEmail.sameEmail'));
    } else {
      requestChange.mutate(value);
    }
  };

  const submitCode = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (code.trim().length < 4) {
      setError(t('profile.changeEmail.invalidCode'));
      return;
    }
    verifyChange.mutate(code.trim());
  };

  const changeEmailAction = step === null && (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      className={actionContainer ? undefined : 'mt-2'}
      onClick={() => {
        setError(null);
        setNotice(null);
        setStep('email');
      }}
    >
      {t('profile.changeEmail.button')}
    </Button>
  );
  const canVerify = verificationEnabled && (proof === 'unverified' || proof === 'notProven');
  const hasDetails = canVerify || step !== null || Boolean(error || notice);

  return (
    <>
      {actionContainer && createPortal(changeEmailAction, actionContainer)}
      <section
        aria-label={t('profile.emailAuth')}
        className={
          actionContainer && !hasDetails ? 'hidden' : 'mt-4 border-t border-dark-700/30 pt-4'
        }
      >
        {canVerify && (
          <div className="mt-2 rounded-linear border border-warning-500/30 bg-warning-500/10 p-3">
            <p className="text-sm text-warning-400">
              {t(
                proof === 'notProven'
                  ? 'profile.emailNotProvenHint'
                  : 'profile.verificationRequired',
              )}
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-2"
              loading={resendVerification.isPending}
              disabled={verificationCooldown > 0}
              onClick={() => resendVerification.mutate()}
            >
              {verificationCooldown > 0
                ? t('profile.resendIn', { seconds: verificationCooldown })
                : t(
                    proof === 'notProven' && !notice
                      ? 'profile.confirmEmail'
                      : 'profile.resendVerification',
                  )}
            </Button>
          </div>
        )}

        {!actionContainer && changeEmailAction}

        {step === 'email' && (
          <form className="mt-3 space-y-3" onSubmit={submitEmail}>
            <label htmlFor="profile-new-email" className="label">
              {t('profile.changeEmail.newEmail')}
            </label>
            <input
              id="profile-new-email"
              type="email"
              value={newEmail}
              onChange={(event) => setNewEmail(event.target.value)}
              className="input w-full"
              autoComplete="email"
              aria-invalid={Boolean(error)}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" loading={requestChange.isPending}>
                {t('profile.changeEmail.sendCode')}
              </Button>
              <Button type="button" variant="secondary" size="sm" onClick={resetChange}>
                {t('common.cancel')}
              </Button>
            </div>
          </form>
        )}

        {step === 'code' && (
          <form className="mt-3 space-y-3" onSubmit={submitCode}>
            <p className="text-sm text-accent-400">
              {t('profile.changeEmail.codeSentTo', { email: newEmail })}
            </p>
            <label htmlFor="profile-email-verification-code" className="label">
              {t('profile.changeEmail.verificationCode')}
            </label>
            <input
              id="profile-email-verification-code"
              type="text"
              inputMode="numeric"
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
              maxLength={6}
              className="input w-full text-center tracking-[0.5em]"
              autoComplete="one-time-code"
              aria-invalid={Boolean(error)}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" loading={verifyChange.isPending}>
                {t('profile.changeEmail.verify')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={resendCooldown > 0}
                loading={requestChange.isPending}
                onClick={() => requestChange.mutate(newEmail.trim())}
              >
                {resendCooldown > 0
                  ? t('profile.changeEmail.resendIn', { seconds: resendCooldown })
                  : t('profile.changeEmail.resendCode')}
              </Button>
            </div>
          </form>
        )}

        {step === 'success' && (
          <div role="status" className="mt-3 text-sm text-success-400">
            {t('profile.changeEmail.success')}
          </div>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-error-400">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="mt-2 text-sm text-success-400">
            {notice}
          </p>
        )}
      </section>
    </>
  );
}
