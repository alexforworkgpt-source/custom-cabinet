import type { WithdrawalItem } from '@/api/withdrawals';
import { withdrawalHoldState } from '@/utils/withdrawalRisk';
import { useTranslation } from 'react-i18next';

export function WithdrawalHold({ item }: { item: WithdrawalItem }) {
  const { t } = useTranslation();
  const state = withdrawalHoldState(item);
  const returned =
    (item.status === 'rejected' || item.status === 'cancelled') && item.is_hold_released === true;
  if (!returned && !state) return null;
  return (
    <p className="mt-1 text-xs text-dark-400">
      {returned
        ? t('referral.withdrawal.holdReleased')
        : state === 'held'
          ? t('referral.withdrawal.amountHeld')
          : t('referral.withdrawal.legacy')}
    </p>
  );
}
