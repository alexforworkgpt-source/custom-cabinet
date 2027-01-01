import { useState } from 'react';
import { DisputeDialog, type DisputeSelection } from './DisputeDialog';
import { Button } from '@/components/primitives/Button';
import { useMutationState, useInfiniteQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  adminUsersApi,
  type UserTransactionItem,
  type DisputeTransactionResponse,
} from '@/api/adminUsers';
import { useCurrency } from '@/hooks/useCurrency';
import type { BalanceTabProps } from './BalanceTab';

function canDispute(tx: UserTransactionItem) {
  const method = tx.payment_method?.trim().toLowerCase();
  return (
    tx.is_completed &&
    !tx.disputed_at &&
    (tx.type === 'deposit' || tx.type === 'subscription_payment') &&
    !!method &&
    method !== 'manual' &&
    method !== 'balance'
  );
}
export function TransactionHistory({
  hasPermission,
  userId,
  user,
  formatDate,
}: Pick<BalanceTabProps, 'userId' | 'user' | 'formatDate' | 'hasPermission'>) {
  const { t } = useTranslation();
  const [selection, select] = useState<DisputeSelection | null>(null);
  const { formatWithCurrency } = useCurrency();
  const attempts = useMutationState({
    filters: { mutationKey: ['admin-dispute', userId] },
    select: ({ state }) => ({
      id: (state.variables as { id: number } | undefined)?.id,
      data: state.data as DisputeTransactionResponse | undefined,
    }),
  });
  const history = useInfiniteQuery({
    queryKey: ['admin-user-transactions', userId],
    queryFn: ({ pageParam }) =>
      adminUsersApi.getTransactions(userId, { offset: pageParam, limit: 20 }),
    initialPageParam: 0,
    getNextPageParam: ({ offset, limit, total }) =>
      limit > 0 && offset + limit < total ? offset + limit : undefined,
    retry: false,
  });
  const denied =
    (history.error as { response?: { status: number } } | null)?.response?.status === 403;
  const transactions =
    history.data?.pages.flatMap((page) => page.transactions) ?? user.recent_transactions;
  const rows = Array.from(new Map(transactions.map((tx) => [tx.id, tx])).values());
  if (!selection && !rows.length && !history.isError) return null;
  const current = rows.find((tx) => tx.id === selection?.tx.id);
  const valid =
    !!selection &&
    !!current &&
    canDispute(current) &&
    current.amount_kopeks === selection.tx.amount_kopeks &&
    current.type === selection.tx.type &&
    current.payment_method === selection.tx.payment_method &&
    !history.isError;
  const next = () => history.fetchNextPage({ cancelRefetch: false });
  return (
    <div className="rounded-xl bg-dark-800/50 p-4">
      {denied ? (
        <p role="alert" className="text-sm text-error-400">
          {t('admin.users.detail.balance.historyDenied')}
        </p>
      ) : (
        <>
          <div className="mb-3 font-medium text-dark-200">
            {t('admin.users.detail.balance.recentTransactions')}
          </div>
          <div className="max-h-48 space-y-2 overflow-y-auto">
            {rows.map((tx) => {
              const attempt = attempts.find((a) => a.id === tx.id);
              const disputedAt = tx.disputed_at || attempt?.data?.disputed_at;
              return (
                <div
                  key={tx.id}
                  tabIndex={-1}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-dark-700 py-2 last:border-0"
                >
                  <div className="min-w-0 break-words">
                    <div className="text-sm text-dark-200">{tx.description || tx.type}</div>
                    <div className="text-xs text-dark-500">{formatDate(tx.created_at)}</div>
                  </div>
                  <div className={tx.amount_kopeks >= 0 ? 'text-success-400' : 'text-error-400'}>
                    {tx.amount_kopeks >= 0 ? '+' : ''}
                    {formatWithCurrency(tx.amount_rubles)}
                  </div>
                  {disputedAt ? (
                    <span className="text-xs text-error-400">
                      {t('admin.users.detail.balance.dispute.badge', {
                        date: formatDate(disputedAt),
                      })}
                    </span>
                  ) : (
                    !attempt &&
                    history.data &&
                    !history.isError &&
                    hasPermission('users:balance') &&
                    canDispute(tx) && (
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={(event) =>
                          select({
                            tx,
                            trigger: event.currentTarget,
                            row: event.currentTarget.parentElement,
                          })
                        }
                      >
                        {t('admin.users.detail.balance.dispute.action')}
                      </Button>
                    )
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
      {hasPermission('users:balance') && (
        <DisputeDialog
          hideDetails={denied}
          valid={valid}
          recheck={() =>
            hasPermission('users:balance') && hasPermission('users:read') && !history.isFetching
          }
          userId={userId}
          selection={selection}
          onClose={() => select(null)}
          formatDate={formatDate}
        />
      )}
      {!denied && (history.hasNextPage || history.isError) && (
        <Button
          variant="secondary"
          fullWidth
          className="mt-3"
          disabled={history.isFetching}
          onClick={() =>
            void (history.isRefetchError || !history.data ? history.refetch() : next())
          }
        >
          {t(history.isError ? 'common.retry' : 'admin.users.detail.loadMore')}
        </Button>
      )}
    </div>
  );
}
