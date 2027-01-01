import type { WithdrawalBalanceResponse } from '@/api/withdrawals';
import { useTranslation } from 'react-i18next';
import { useCurrency } from '@/hooks/useCurrency';

export function WithdrawalAmounts({ balance }: { balance: WithdrawalBalanceResponse }) {
  const { t } = useTranslation();
  const { formatWithCurrency } = useCurrency();
  const {
    pending_held: held = 0,
    maturing_kopeks: maturing = 0,
    earning_hold_days: days = 0,
  } = balance;
  const waiting = maturing > 0 && days > 0;
  if (!(held > 0) && !waiting) return null;
  return (
    <div className="mt-3 space-y-1 text-sm text-dark-400">
      {held > 0 && (
        <p>{t('referral.withdrawal.pendingHeld', { amount: formatWithCurrency(held / 100) })}</p>
      )}
      {waiting && (
        <p>
          {t('referral.withdrawal.maturing', {
            amount: formatWithCurrency(maturing / 100),
            days,
            count: days,
          })}
        </p>
      )}
    </div>
  );
}
