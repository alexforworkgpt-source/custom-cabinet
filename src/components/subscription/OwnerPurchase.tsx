import { hasBot54Contract } from '@/config/upstreamBotContract';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { saveReturnUrl } from '@/utils/token';
import { useAuthStore } from '@/store/auth';
import { useOwnerPurchaseActivation } from '@/hooks/useOwnerPurchaseActivation';
import { TariffChoicePrompt } from './TariffChoicePrompt';
import { ClockIcon } from '@/components/icons';
import { Button } from '@/components/primitives/Button';
import type { PurchaseStatus } from '@/api/landings';

interface Props {
  token: string;
  status: PurchaseStatus;
  recipient: boolean;
  onActivated: (result: PurchaseStatus) => void;
}

export function OwnerPurchase({ token, status, recipient, onActivated }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const authenticated = useAuthStore((state) => state.isAuthenticated);
  const { activate, busy, error, choice, cancel, refunded } =
    useOwnerPurchaseActivation(onActivated);
  if (refunded)
    return (
      <div className="space-y-3 text-center">
        <h1 className="text-xl font-bold text-dark-50">{t('landing.purchaseRefunded')}</h1>
        <p className="text-sm text-dark-300" role="alert">
          {error}
        </p>
      </div>
    );
  const pending = status.status === 'pending_activation';
  const from = '/buy/success/' + encodeURIComponent(token) + (recipient ? '?activate=1' : '');
  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-accent-500/10">
        <ClockIcon className="h-10 w-10 text-accent-400" />
      </div>
      <div>
        <h1 className="text-xl font-bold text-dark-50">
          {t(
            authenticated
              ? pending
                ? 'landing.pendingActivation'
                : 'landing.purchaseActivated'
              : 'landing.accountLoginRequiredTitle',
          )}
        </h1>
        {status.tariff_name && status.period_days != null && (
          <p className="mt-1 break-words text-sm text-dark-300">
            {status.tariff_name} — {status.period_days} {t('landing.daysAccess')}
          </p>
        )}
        {!authenticated && (
          <p className="mt-2 text-sm text-dark-400">
            {t(
              pending
                ? 'landing.accountLoginRequiredPendingText'
                : 'landing.accountLoginRequiredText',
            )}
          </p>
        )}
      </div>
      {authenticated ? (
        !pending || !hasBot54Contract() ? (
          <Button fullWidth variant="legacyPrimary" onClick={() => navigate('/')}>
            {t('landing.goToCabinet')}
          </Button>
        ) : choice ? (
          <TariffChoicePrompt
            name={status.tariff_name}
            subscriptions={choice}
            busy={busy}
            onCancel={cancel}
            onAnswer={(answer) => activate(token, answer)}
          />
        ) : (
          <Button fullWidth variant="legacyPrimary" disabled={busy} onClick={() => activate(token)}>
            {busy ? t('common.loading') : t('landing.signInToActivate')}
          </Button>
        )
      ) : (
        <Button
          fullWidth
          variant="legacyPrimary"
          onClick={() => {
            saveReturnUrl(from);
            navigate('/login', { state: { from } });
          }}
        >
          {t('landing.signIn')}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm text-error-400">
          {error}
        </p>
      )}
      {!authenticated && !pending && status.bot_link && (
        <a
          href={status.bot_link}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-secondary w-full"
        >
          {t('landing.openBot')}
        </a>
      )}
    </div>
  );
}
