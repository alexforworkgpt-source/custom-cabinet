import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { PendingPayment } from '@/types';
import { balanceApi } from '@/api/balance';
import { useAuthStore } from '@/store/auth';
import { useSuccessNotification } from '@/store/successNotification';
import { shouldNotifyManual } from '@/utils/paymentNotices';
import { isPaidStatus, isFailedStatus } from '@/utils/paymentStatus';
import {
  clearTopUpPendingInfo,
  loadTopUpPendingInfo,
  type TopUpPendingInfo,
} from '@/utils/topUpStorage';

function matches(
  payment: PendingPayment | undefined,
  attempt: TopUpPendingInfo | null,
): payment is PendingPayment {
  return (
    !!attempt &&
    payment?.id === Number(attempt.payment_id) &&
    payment.method === 'yookassa' &&
    (payment.source == null || payment.source === 'provider') &&
    (payment.user_id == null || payment.user_id === attempt.owner_id) &&
    payment.amount_kopeks === attempt.amount_kopeks &&
    typeof payment.status === 'string'
  );
}

function awaiting(payment: PendingPayment | undefined, attempt: TopUpPendingInfo | null) {
  return (
    !!attempt &&
    Date.now() - attempt.created_at < 600000 &&
    matches(payment, attempt) &&
    payment.status === 'pending' &&
    payment.is_paid === false
  );
}

export function useYooKassaStatus(attempt: TopUpPendingInfo | null) {
  const client = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id);
  const refreshUser = useAuthStore((state) => state.refreshUser);
  const show = useSuccessNotification((state) => state.show);
  const id = Number(attempt?.payment_id);
  const [settled, setSettled] = useState<{ attempt: TopUpPendingInfo; paid: boolean }>();
  const current = attempt && loadTopUpPendingInfo();
  const canRead =
    !!userId &&
    current?.owner_id === userId &&
    current.payment_id === attempt?.payment_id &&
    current.created_at === attempt?.created_at &&
    attempt?.owner_id === userId &&
    attempt.method_id === 'yookassa' &&
    /^[1-9]\d*$/.test(attempt.payment_id) &&
    Number.isSafeInteger(id);
  const query = useQuery({
    queryKey: ['topup-status', 'yookassa', id, userId, attempt?.created_at],
    queryFn: () => balanceApi.getPendingPayment('yookassa', id),
    enabled: canRead,
    retry: false,
    refetchInterval: ({ state }) =>
      state.status === 'success' && awaiting(state.data, attempt) ? 3000 : false,
    refetchOnMount: 'always',
  });
  const payment = canRead && query.isFetchedAfterMount && query.isSuccess ? query.data : undefined;
  const verified = matches(payment, attempt);
  const paid = verified && payment.is_paid === true && isPaidStatus(payment.status);

  const failed = verified && payment.is_paid === false && isFailedStatus(payment.status);
  useEffect(() => {
    if ((!paid && !failed) || !attempt) return;
    const current = loadTopUpPendingInfo();
    if (
      current?.owner_id !== userId ||
      current?.payment_id !== attempt.payment_id ||
      current?.created_at !== attempt.created_at
    )
      return;
    setSettled({ attempt, paid });
    clearTopUpPendingInfo();
    if (failed) return;
    for (const key of [
      'balance',
      'transactions',
      'subscription',
      'subscriptions-list',
      'purchase-options',
      'device-price',
      'renewal-options',
    ]) {
      client.invalidateQueries({ queryKey: [key] });
    }
    refreshUser();
    if (
      shouldNotifyManual(client, userId, {
        from: 'poll',
        payment: { method: attempt.method_id, id: attempt.payment_id },
        amount: attempt.amount_kopeks,
      })
    )
      show({ type: 'balance_topup', amountKopeks: attempt.amount_kopeks });
  }, [attempt, paid, failed, client, userId, refreshUser, show]);
  const resolved =
    settled && settled.attempt === attempt && userId === attempt?.owner_id ? settled : undefined;
  return {
    source:
      userId && attempt?.owner_id === userId && attempt.method_id === 'yookassa'
        ? attempt.returnTo
        : undefined,
    paid: resolved?.paid === true,
    failed: resolved?.paid === false,
    checking: canRead && (query.isFetching || awaiting(payment, attempt)),
    check: canRead ? query.refetch : undefined,
  };
}
