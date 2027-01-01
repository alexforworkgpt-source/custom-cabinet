import type { AdminWithdrawalItem } from '@/api/withdrawals';
import { useTranslation } from 'react-i18next';
import { withdrawalHoldState } from '@/utils/withdrawalRisk';

type Request = Pick<
  AdminWithdrawalItem,
  'status' | 'is_amount_held' | 'requires_risk_confirmation'
>;
export function WithdrawalBadges({
  item,
  showHint = false,
}: {
  item: Request;
  showHint?: boolean;
}) {
  const { t } = useTranslation();
  const hold = withdrawalHoldState(item);
  return (
    <>
      {hold === 'held' && (
        <span className="rounded bg-warning-500/20 px-2 py-0.5 text-xs text-warning-400">
          {t('admin.withdrawals.hold.held')}
        </span>
      )}
      {hold === 'held' && showHint && (
        <span className="text-sm text-dark-300">{t('admin.withdrawals.hold.heldHint')}</span>
      )}
      {hold === 'legacy' && (
        <span className="text-xs text-dark-500">{t('admin.withdrawals.hold.legacy')}</span>
      )}
      {item.status === 'pending' && item.requires_risk_confirmation && (
        <span className="rounded bg-error-500/20 px-2 py-0.5 text-xs text-error-400">
          {t('admin.withdrawals.hold.riskConfirmation')}
        </span>
      )}
    </>
  );
}
