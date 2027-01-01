import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type { PaymentMethod, PaymentMethodOption } from '@/types';
import type { useSavedTopUp } from '@/hooks/useSavedTopUp';
import { staggerItem } from '@/components/motion/transitions';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/primitives/Button';
import { SavedCardPicker } from '@/components/SavedCardPicker';
const sortOptionsWithSbpFirst = (options?: PaymentMethod['options']) => {
  if (!options || options.length <= 1) return options ?? [];

  const isPreferredOption = (option: PaymentMethodOption) => {
    const normalizedId = option.id.toLowerCase();
    const normalizedName = option.name.toLowerCase();
    return (
      normalizedId.includes('sbp') ||
      normalizedName.includes('сбп') ||
      normalizedName.includes('sbp')
    );
  };

  return [...options].sort((left, right) => {
    const leftIsPreferred = isPreferredOption(left);
    const rightIsPreferred = isPreferredOption(right);

    if (leftIsPreferred === rightIsPreferred) return 0;
    return leftIsPreferred ? -1 : 1;
  });
};

export function getPreferredOptionId(method?: PaymentMethod) {
  return (
    sortOptionsWithSbpFirst(method?.options).find(
      (option) => method?.id !== 'yookassa' || option.id !== 'link_method',
    )?.id ?? null
  );
}
interface Props {
  method: PaymentMethod;
  saved: ReturnType<typeof useSavedTopUp>;
  selectedOption: string | null;
  disabled: boolean;
  onChoose: (option: string) => void;
  onLink: () => void;
}
export function TopUpOptions({ method, saved, selectedOption, disabled, onChoose, onLink }: Props) {
  const { t } = useTranslation();
  const activeOption = saved.selected || saved.missing ? null : selectedOption;
  const hostedOnly = saved.canLink && (saved.cards.length > 0 || saved.missing);
  const orderedOptions = sortOptionsWithSbpFirst(method.options).filter(
    (opt) => method.id !== 'yookassa' || (!hostedOnly && opt.id !== 'link_method'),
  );

  return (
    <>
      {saved.loading ? (
        <Skeleton variant="card" className="h-16" />
      ) : (
        saved.cards.length > 0 && (
          <SavedCardPicker
            cards={saved.cards}
            card={saved.selected ?? saved.cards[0]}
            active={!!saved.selected}
            disabled={disabled}
            onSelect={saved.choose}
          />
        )
      )}
      {saved.missing && (
        <p role="alert" className="text-sm text-error-400">
          {t('balance.selectAnotherSavedMethod')}
        </p>
      )}
      {/* Payment options (if any) */}
      {orderedOptions.length > 0 && (
        <motion.div variants={staggerItem} className="space-y-2">
          <label className="text-sm font-medium text-dark-400">{t('balance.paymentMethod')}</label>
          <div className="grid grid-cols-2 gap-2">
            {orderedOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={activeOption === opt.id}
                disabled={saved.loading || disabled}
                onClick={() => {
                  saved.choose('external');
                  onChoose(opt.id);
                }}
                className={`relative rounded-xl border px-4 py-3 text-sm font-semibold transition-all duration-200 ${
                  activeOption === opt.id
                    ? 'border-transparent bg-accent-500/15 text-accent-400 ring-2 ring-accent-500/40'
                    : 'border-dark-700/50 bg-dark-800/70 text-dark-300 hover:bg-dark-700/70'
                }`}
              >
                {method.id === 'yookassa' && opt.id === 'sbp'
                  ? t('balance.sbpLabel')
                  : method.id === 'yookassa' && opt.id === 'card'
                    ? t('balance.savedCards.card')
                    : opt.name}
                {activeOption === opt.id && (
                  <span className="absolute right-1.5 top-1.5">
                    <span className="block h-2 w-2 rounded-full bg-accent-500" />
                  </span>
                )}
              </button>
            ))}
          </div>
        </motion.div>
      )}

      {method.id === 'yookassa' && saved.canLink && !saved.loading && (
        <Button
          variant="secondary"
          fullWidth
          className="touch-target h-auto py-3"
          disabled={disabled}
          onClick={() => onLink()}
        >
          {t(hostedOnly ? 'balance.otherPaymentMethod' : 'balance.payAndLinkMethod')}
        </Button>
      )}
    </>
  );
}
