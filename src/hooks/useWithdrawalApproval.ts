import { useEffect, useRef, useState } from 'react';
import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { withdrawalApi, type AdminWithdrawalDetailResponse } from '@/api/withdrawals';
import { useNativeDialog } from '@/platform/hooks/useNativeDialog';
import { usePermissionStore } from '@/store/permissions';
import { useAuthStore } from '@/store/auth';
import { getRiskConfirmationRequired } from '@/utils/withdrawalRisk';
import { getLocalizedApiErrorMessage } from '@/utils/api-error-display';

export function useWithdrawalApproval(
  id: string | undefined,
  detail: AdminWithdrawalDetailResponse | undefined,
) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { confirm } = useNativeDialog();
  const [error, setError] = useState<string>();
  const [isPending, setPending] = useState(false);
  const locked = useRef(false);
  const owner = useAuthStore((s) => s.user?.id);
  const active = useRef<{ id?: string; owner?: number } | null>(null);
  useEffect(() => {
    active.current = { id, owner };
    setError(undefined);
    setPending(false);
    locked.current = false;
    return () => {
      active.current = null;
    };
  }, [id, owner]);
  const key = ['admin-withdrawal-detail', id];
  const mutationKey = ['admin-withdrawal-approve', Number(id)];
  const submissions = useMutationState({
    filters: { mutationKey },
    select: ({ state }) => state.status,
  });
  const submitted = submissions.includes('success');
  const sending = submissions.includes('pending');
  const approval = useMutation({
    mutationKey,
    retry: false,
    mutationFn: ({ withdrawalId, confirmRisk }: { withdrawalId: number; confirmRisk: boolean }) =>
      withdrawalApi.approve(withdrawalId, undefined, confirmRisk),
  });
  async function refresh() {
    await Promise.all([
      client.invalidateQueries({ queryKey: key }),
      client.invalidateQueries({ queryKey: ['admin-withdrawals'] }),
    ]);
  }
  const risk = detail?.requires_risk_confirmation
    ? { score: detail.risk_score, threshold: detail.risk_confirm_threshold }
    : undefined;
  const incomplete = risk && (!Number.isFinite(risk.score) || !Number.isFinite(risk.threshold));
  const warning = risk
    ? incomplete
      ? t('admin.withdrawals.detail.riskChanged')
      : t('admin.withdrawals.detail.riskWarning', risk)
    : undefined;

  async function approve() {
    if (
      detail?.status !== 'pending' ||
      detail.id !== Number(id) ||
      locked.current ||
      client.isFetching({ queryKey: key }) > 0 ||
      submitted ||
      sending ||
      client
        .getMutationCache()
        .findAll({ mutationKey })
        .some(({ state }) => state.status === 'success' || state.status === 'pending') ||
      !owner ||
      incomplete
    )
      return;
    locked.current = true;
    setPending(true);
    setError(undefined);
    const scope = active.current;
    const canUpdateRequest = () =>
      useAuthStore.getState().user?.id === owner &&
      usePermissionStore.getState().hasPermission('withdrawals:approve');
    const authorized = () => scope && active.current === scope && canUpdateRequest();
    try {
      if (
        risk &&
        !(await confirm(
          t('admin.withdrawals.detail.riskConfirm', {
            ...risk,
            amount: `${(detail.amount_kopeks / 100).toFixed(2)} ₽`,
          }),
        ))
      )
        return;
      if (!authorized()) return;
      if (client.getQueryData(key) !== detail) {
        setError(t('admin.withdrawals.detail.riskChanged'));
        return;
      }
      await approval.mutateAsync({ withdrawalId: detail.id, confirmRisk: !!risk });
      await refresh();
    } catch (err) {
      const conflict = getRiskConfirmationRequired(err);
      if (authorized())
        setError(
          conflict
            ? t('admin.withdrawals.detail.riskChanged')
            : getLocalizedApiErrorMessage(err, t('common.error'), t),
        );
      // Never submit from the error handler. A new approval must confirm the new terms.
      await refresh();
      // The operator may have reopened this request during the POST.
      // Update only its cache, without reviving the old confirmation.
      if (conflict && canUpdateRequest()) {
        client.setQueryData<AdminWithdrawalDetailResponse>(key, (current) => {
          if (!current || current.id !== detail.id || current.status !== 'pending') return current;
          if (
            current !== detail &&
            current.requires_risk_confirmation &&
            (current.risk_score !== detail.risk_score ||
              current.risk_confirm_threshold !== detail.risk_confirm_threshold)
          )
            return current;
          return {
            ...current,
            risk_level: current.risk_score === conflict.score ? current.risk_level : '',
            risk_score: conflict.score,
            risk_confirm_threshold: conflict.threshold,
            requires_risk_confirmation: true,
          };
        });
      }
    } finally {
      if (active.current === scope) {
        locked.current = false;
        setPending(false);
      }
    }
  }
  return {
    approve,
    warning,
    error,
    isPending: isPending || sending,
    submitted,
    incomplete,
    refresh,
  };
}
