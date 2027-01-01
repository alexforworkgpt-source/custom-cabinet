import { useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { balanceApi } from '@/api/balance';
import { useAuthStore } from '@/store/auth';
import { useSuccessNotification } from '@/store/successNotification';
import { shouldNotifyManual } from '@/utils/paymentNotices';
import { isFailedStatus, isPaidStatus } from '@/utils/paymentStatus';
import { useYooKassaStatus } from './useYooKassaStatus';
import {
  loadTopUpPendingInfo,
  clearTopUpPendingInfo,
  type TopUpPendingInfo,
} from '@/utils/topUpStorage';

/** Observe only the payment created on this screen; leaving does not cancel it. */
export function useCreatedTopUpStatus(
  methodId: string | undefined,
  paymentId?: string,
  attempt: TopUpPendingInfo | null = null,
) {
  const yoo = methodId === 'yookassa';
  const verified = useYooKassaStatus(yoo ? attempt : null);
  const queryClient = useQueryClient();
  const owner = useAuthStore((state) => state.user?.id);
  const refreshUser = useAuthStore((state) => state.refreshUser);
  const showSuccess = useSuccessNotification((state) => state.show);
  const handledPayment = useRef<string | null>(null);
  const startedAt = useMemo(() => ({ paymentId, time: Date.now() }), [paymentId]);
  const numericId = paymentId && /^\d+$/.test(paymentId) ? Number(paymentId) : NaN;

  const { data } = useQuery({
    queryKey: ['topup-status', methodId, numericId],
    queryFn: () => {
      if (!methodId) throw new Error('Payment method is required');
      return balanceApi.getPendingPayment(methodId, numericId);
    },
    enabled: !yoo && Boolean(methodId && Number.isSafeInteger(numericId) && numericId > 0),
    refetchOnWindowFocus: 'always',
    refetchInterval: (query) => {
      const payment = query.state.data;
      if (
        Date.now() - startedAt.time >= 10 * 60 * 1000 ||
        payment?.is_paid ||
        (payment && (isPaidStatus(payment.status) || isFailedStatus(payment.status)))
      ) {
        return false;
      }
      return 3_000;
    },
    retry: 2,
  });

  useEffect(() => {
    if (yoo || !methodId || !paymentId || !data || handledPayment.current === paymentId) return;
    if (!data.is_paid && !isPaidStatus(data.status)) return;
    handledPayment.current = paymentId;
    const pending = loadTopUpPendingInfo();
    if (pending?.method_id === methodId && pending.payment_id === paymentId)
      clearTopUpPendingInfo(pending);
    queryClient.invalidateQueries({ queryKey: ['balance'] });
    queryClient.invalidateQueries({ queryKey: ['transactions'] });
    queryClient.invalidateQueries({ queryKey: ['purchase-options'] });
    queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
    queryClient.invalidateQueries({ queryKey: ['subscription'] });
    refreshUser();
    if (
      shouldNotifyManual(queryClient, owner, {
        from: 'poll',
        payment: { method: methodId, id: paymentId },
        amount: data.amount_kopeks,
      })
    )
      showSuccess({ type: 'balance_topup', amountKopeks: data.amount_kopeks });
  }, [yoo, owner, methodId, data, paymentId, queryClient, refreshUser, showSuccess]);
  return verified;
}
