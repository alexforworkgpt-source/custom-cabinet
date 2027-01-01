import { getApiErrorCode } from '@/utils/api-error';
import { useTranslation } from 'react-i18next';
import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { adminUsersApi, type UserTransactionItem } from '@/api/adminUsers';
import { Button } from '@/components/primitives/Button';
import { ResponsiveOverlay } from '@/components/primitives/ResponsiveOverlay';
import { useCurrency } from '@/hooks/useCurrency';
import { useTransientOverlayBackHandler } from '@/providers/TransientOverlayBackProvider';

export interface DisputeSelection {
  tx: UserTransactionItem;
  trigger: HTMLElement;
  row: HTMLElement | null;
}
interface Props {
  hideDetails: boolean;
  valid: boolean;
  recheck: () => boolean;
  userId: number;
  selection: DisputeSelection | null;
  onClose: () => void;
  formatDate: (date: string | null) => string;
}
export function DisputeDialog({
  selection,
  userId,
  hideDetails,
  valid,
  recheck,
  onClose,
  formatDate,
}: Props) {
  const { t } = useTranslation();
  const { formatWithCurrency } = useCurrency();
  const tx = selection?.tx;
  const client = useQueryClient();
  const reason = useRef<HTMLTextAreaElement>(null);
  const mutationKey = ['admin-dispute', userId];
  const dispute = useMutation({
    mutationKey,
    retry: false,
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['admin-user-detail', userId] }),
        client.invalidateQueries({ queryKey: ['admin-user-transactions', userId] }),
      ]),
    mutationFn: ({ id, note }: { id: number; note?: string }) =>
      adminUsersApi.disputeTransaction(userId, id, note),
  });
  const confirm = () => {
    if (!tx || !valid || !recheck() || !dispute.isIdle || client.isMutating({ mutationKey }))
      return;
    dispute.mutate({ id: tx.id, note: reason.current?.value });
  };
  const close = () => {
    if (!dispute.isPending) {
      dispute.reset();
      onClose();
    }
  };
  const result = dispute.data;
  useTransientOverlayBackHandler(!!tx, close);
  return (
    <ResponsiveOverlay
      open={!!tx}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      restoreFocusTo={dispute.isIdle ? selection?.trigger : selection?.row}
      title={t('admin.users.detail.balance.dispute.title')}
      description={t('admin.users.detail.balance.dispute.warning')}
      stationary
      panelClassName="max-w-md"
      contentClassName="space-y-4 overflow-y-auto"
    >
      {tx && (
        <>
          {!hideDetails && (
            <div className="break-words">
              #{tx.id} · {tx.description || tx.type} · {formatWithCurrency(tx.amount_kopeks / 100)}
              <p className="text-sm text-dark-400">
                {formatDate(tx.created_at)} · {tx.payment_method}
              </p>
            </div>
          )}
          {!valid && dispute.isIdle ? (
            <p role="alert">{t('admin.users.detail.balance.dispute.unavailable')}</p>
          ) : dispute.isError ? (
            <p role="alert" className="text-error-400">
              {t(
                getApiErrorCode(dispute.error) === 'not_disputable'
                  ? 'admin.users.detail.balance.dispute.unavailable'
                  : 'admin.users.detail.balance.dispute.failed',
              )}
            </p>
          ) : result ? (
            <div role="status" className="space-y-2">
              {result.already_disputed && <p>{t('admin.users.detail.balance.dispute.already')}</p>}
              <p>
                {t('admin.users.detail.balance.dispute.result', {
                  n: result.earnings_reversed,
                  reversed: formatWithCurrency(result.reversed_kopeks / 100),
                  debited: formatWithCurrency(result.debited_kopeks / 100),
                })}
              </p>
              <p>
                {t('admin.users.detail.balance.dispute.shortfall', {
                  amount: formatWithCurrency(result.shortfall_kopeks / 100),
                })}
              </p>
            </div>
          ) : (
            <>
              <label className="block text-sm">
                {t('admin.users.detail.balance.dispute.reason')}
                <textarea
                  ref={reason}
                  disabled={dispute.isPending}
                  className="input mt-2"
                  maxLength={500}
                  placeholder={t('admin.users.detail.balance.dispute.reasonPlaceholder')}
                  rows={3}
                />
              </label>
              <Button
                fullWidth
                variant="destructive"
                disabled={!recheck()}
                loading={dispute.isPending}
                onClick={confirm}
              >
                {t('admin.users.detail.balance.dispute.confirm')}
              </Button>
            </>
          )}
          <Button variant="secondary" fullWidth disabled={dispute.isPending} onClick={close}>
            {t(result || dispute.isError ? 'common.close' : 'common.cancel')}
          </Button>
        </>
      )}
    </ResponsiveOverlay>
  );
}
