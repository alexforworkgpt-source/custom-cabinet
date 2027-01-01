import { useTranslation } from 'react-i18next';
import { Button } from '@/components/primitives/Button';
import { accountChoiceLabels } from '@/utils/subscriptionLabel';
import type {
  AccountTariffChoiceAnswer,
  PublicTariffChoiceAnswer,
  TariffChoiceSubscription,
} from '@/utils/tariffChoice';

type Props = {
  busy: boolean;
  onCancel: () => void;
} & (
  | {
      name: string | null;
      subscriptions: TariffChoiceSubscription[];
      onAnswer: (answer: AccountTariffChoiceAnswer) => void;
    }
  | {
      name?: never;
      subscriptions?: never;
      onAnswer: (answer: PublicTariffChoiceAnswer) => void;
    }
);

export function TariffChoicePrompt({ name, busy, subscriptions, onCancel, onAnswer }: Props) {
  const { t, i18n } = useTranslation();
  const labels = accountChoiceLabels(name ?? '—', subscriptions ?? []);
  return (
    <div className="w-full max-w-sm space-y-3 text-center" role="group">
      <p className="text-sm text-dark-300">{t('subscription.copies.activationQuestion')}</p>
      {!subscriptions ? (
        <>
          <p className="text-sm text-dark-300">{t('subscription.copies.latestEnd')}</p>
          <Button
            fullWidth
            variant="secondary"
            className="touch-target h-auto py-3"
            disabled={busy}
            onClick={() => onAnswer({ extend_existing: true })}
          >
            {t('subscription.copies.addToExisting')}
          </Button>
        </>
      ) : (
        subscriptions.map((subscription) => (
          <Button
            key={subscription.id}
            fullWidth
            variant="secondary"
            className="touch-target h-auto flex-col py-3"
            disabled={busy}
            onClick={() => onAnswer({ target_subscription_id: subscription.id })}
          >
            <span className="break-words">{labels.get(subscription.id)}</span>
            <span>
              {t('subscription.copies.addToUntil', {
                date: new Date(subscription.end_date).toLocaleDateString(i18n.language),
              })}
            </span>
          </Button>
        ))
      )}
      <Button
        fullWidth
        className="touch-target h-auto py-3"
        disabled={busy}
        onClick={() => onAnswer({ as_copy: true })}
      >
        {t('subscription.copies.separate')}
      </Button>
      <Button fullWidth variant="ghost" className="touch-target" disabled={busy} onClick={onCancel}>
        {t('common.cancel')}
      </Button>
    </div>
  );
}
