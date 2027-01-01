import { useTransientOverlayBackHandler } from '@/providers/TransientOverlayBackProvider';
import { useTranslation } from 'react-i18next';
import { ResponsiveOverlay } from '@/components/primitives/ResponsiveOverlay';
import { Button } from '@/components/primitives/Button';
import type { Tariff, SubscriptionListItem } from '@/types';

interface Props {
  tariff: Tariff | undefined;
  restoreFocusTo: HTMLButtonElement | null;
  copies: (Pick<SubscriptionListItem, 'id' | 'end_date'> & { label: string })[];
  onRenew: (id: number) => void;
  onClose: () => void;
  onBuyAnother: () => void;
}

export function TariffCopyChoiceSheet({
  tariff,
  restoreFocusTo,
  copies,
  onRenew,
  onClose,
  onBuyAnother,
}: Props) {
  const { t, i18n } = useTranslation();
  useTransientOverlayBackHandler(!!tariff, onClose);

  return (
    <ResponsiveOverlay
      open={!!tariff}
      restoreFocusTo={restoreFocusTo}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t('subscription.copies.title', { name: tariff?.name })}
      description={t('subscription.copies.description')}
    >
      <div className="space-y-2">
        {copies.map((copy) => (
          <Button
            key={copy.id}
            fullWidth
            variant="secondary"
            className="h-auto flex-col py-3"
            onClick={() => onRenew(copy.id)}
          >
            <span className="break-words">{copy.label}</span>
            <span className="text-sm">
              {copy.end_date
                ? t('subscription.copies.renewUntil', {
                    date: new Date(copy.end_date).toLocaleDateString(i18n.language),
                  })
                : t('subscription.copies.renew')}
            </span>
          </Button>
        ))}
        <Button fullWidth className="touch-target" onClick={onBuyAnother}>
          {t('subscription.copies.buyAnother')}
        </Button>
      </div>
    </ResponsiveOverlay>
  );
}
