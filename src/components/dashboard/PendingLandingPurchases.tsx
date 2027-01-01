import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { landingApi, type PendingLandingPurchase } from '@/api/landings';
import { useOwnerPurchaseActivation } from '@/hooks/useOwnerPurchaseActivation';
import { TariffChoicePrompt } from '../subscription/TariffChoicePrompt';
import { Card } from '@/components/data-display/Card';
import { Button } from '@/components/primitives/Button';

function PendingLandingPurchaseRow({ purchase }: { purchase: PendingLandingPurchase }) {
  const { t } = useTranslation();
  const { activate, busy, error, choice, cancel, refunded } = useOwnerPurchaseActivation();
  return (
    <li className="space-y-3 border-t border-dark-800/50 pt-3 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words font-medium text-dark-100">{purchase.tariff_name ?? '—'}</p>
          <p className="text-sm text-dark-400">
            {t('landing.pendingPurchasePeriod', {
              days: purchase.period_days,
              count: purchase.period_days,
            })}
          </p>
        </div>
        {!choice && !refunded && (
          <Button
            className="touch-target"
            aria-label={t('landing.activate')}
            loading={busy}
            onClick={() => activate(purchase.token)}
          >
            {t('landing.activate')}
          </Button>
        )}
      </div>
      {choice && (
        <TariffChoicePrompt
          name={purchase.tariff_name}
          subscriptions={choice}
          busy={busy}
          onCancel={cancel}
          onAnswer={(answer) => activate(purchase.token, answer)}
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-error-400">
          {error}
        </p>
      )}
    </li>
  );
}

export default function PendingLandingPurchases({ userId }: { userId: number }) {
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: ['landing-pending-purchases', userId],
    queryFn: landingApi.getMyPendingPurchases,
    retry: false,
  });
  if (!data?.length) return null;
  return (
    <Card>
      <h2 className="mb-4 text-lg font-semibold text-dark-100">
        {t('landing.pendingPurchasesTitle')}
      </h2>
      <ul className="space-y-3">
        {data.map((purchase) => (
          <PendingLandingPurchaseRow key={purchase.token} purchase={purchase} />
        ))}
      </ul>
    </Card>
  );
}
