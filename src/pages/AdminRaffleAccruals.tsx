import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient, useIsMutating } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { tokenStorage } from '@/utils/token';
import { usePermissionStore } from '@/store/permissions';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type AdminAward } from '@/api/raffles';
import { RaffleAdminHeader } from '@/components/raffles/admin/RaffleAdminHeader';
import { useAdminRaffle } from '@/components/raffles/admin/useAdminRaffle';
import { CARD, EmptyState, Field, LoadError, Message, Pager } from '@/components/raffles/admin/ui';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { METHOD_LABELS } from '@/constants/paymentMethods';
import { cn } from '@/lib/utils';
import { useNativeDialog } from '@/platform/hooks/useNativeDialog';
import {
  formatDateTime,
  formatRubles,
  isCapReachedAward,
  raffleErrorMessage,
} from '@/utils/raffle';

const LIMIT = 50;
const AWARD_TONE: Record<AdminAward['status'], string> = {
  active: 'bg-success-500/20 text-success-400',
  annulled: 'bg-dark-600 text-dark-300',
  late: 'bg-warning-500/20 text-warning-400',
};
type Reason = 'admin' | 'payment_refund' | 'payment_disputed';

export default function AdminRaffleAccruals() {
  const { id } = useParams();
  return <Accruals key={id} />;
}

function Accruals() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const dialog = useNativeDialog();
  const {
    id,
    valid,
    data: raffle,
    isError: detailError,
    refetch: refetchDetail,
  } = useAdminRaffle();
  const canEdit = usePermissionStore((s) => s.hasPermission('raffle:edit'));
  const canUsers = usePermissionStore((s) => s.hasPermission('users:read'));
  const confirming = useRef(false);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [reason, setReason] = useState<Reason>('admin');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-raffle-accruals', id, status, page],
    queryFn: () =>
      adminRafflesApi.accruals(id, {
        status: status || undefined,
        page,
        limit: LIMIT,
      }),
    enabled: valid && !!raffle,
  });
  const mutationKey = ['admin-raffle', id, 'write'];
  const busy = useIsMutating({ mutationKey }) > 0;
  const annul = useMutation({
    mutationKey,
    mutationFn: ({
      awardId,
      reason,
      signal,
    }: {
      awardId: number;
      reason: Reason;
      signal: AbortSignal;
    }) =>
      signal.aborted ||
      tokenStorage.sessionSignal !== signal ||
      !usePermissionStore.getState().hasAllPermissions('raffle:read', 'raffle:edit')
        ? Promise.resolve(undefined)
        : adminRafflesApi.annulAccrual(id, awardId, reason),
    onSuccess: async (result, { signal }) => {
      if (signal.aborted || !result) return;
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['admin-raffle-accruals', id],
        }),
        queryClient.invalidateQueries({ queryKey: ['admin-raffle', id] }),
        queryClient.invalidateQueries({
          queryKey: ['admin-raffle-participants', id],
        }),
        queryClient.invalidateQueries({ queryKey: ['admin-raffle-stats', id] }),
      ]);
      if (signal.aborted) return;
      setMessage({
        ok: result.awards_annulled > 0,
        text: t('admin.raffles.accruals.annulled', {
          tickets: result.tickets_annulled,
          winners: result.winners_revoked.length,
        }),
      });
    },
    onError: (err, { signal }) => {
      if (!signal.aborted) setMessage({ ok: false, text: raffleErrorMessage(err, t) });
    },
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;
  useEffect(() => {
    if (data && page > pages) setPage(pages);
  }, [data, page, pages]);
  const confirmAnnul = async (award: AdminAward) => {
    if (!canEdit || busy || confirming.current || award.status !== 'active') return;
    const signal = tokenStorage.sessionSignal;
    confirming.current = true;
    try {
      if (
        (await dialog.confirm(t('admin.raffles.accruals.annulConfirm'))) &&
        !signal.aborted &&
        queryClient.isMutating({ mutationKey }) === 0 &&
        usePermissionStore.getState().hasAllPermissions('raffle:read', 'raffle:edit')
      ) {
        setMessage(null);
        await annul.mutateAsync({ awardId: award.id, reason, signal }).catch(() => undefined);
      }
    } finally {
      confirming.current = false;
    }
  };

  if (!valid)
    return (
      <p role="alert" className="text-error-400">
        {t('admin.raffles.loadFailed')}
      </p>
    );
  if (detailError) return <LoadError onRetry={() => refetchDetail()} />;
  if (!raffle) return <Skeleton variant="card" className="h-48" />;
  return (
    <div className="animate-fade-in space-y-6">
      <RaffleAdminHeader
        raffleId={id}
        title={raffle?.title}
        status={raffle?.status}
        published={raffle?.is_published}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('admin.raffles.accruals.status')}>
          <select
            className="input"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('common.all')}</option>
            {['active', 'annulled', 'late'].map((s) => (
              <option key={s} value={s}>
                {t(`admin.raffles.awardStatus.${s}`)}
              </option>
            ))}
          </select>
        </Field>
        {canEdit && (
          <>
            <Field label={t('admin.raffles.accruals.reason')}>
              <select
                className="input"
                value={reason}
                onChange={(e) => setReason(e.target.value as Reason)}
              >
                {(['admin', 'payment_refund', 'payment_disputed'] as const).map((r) => (
                  <option key={r} value={r}>
                    {t(`admin.raffles.accruals.reasons.${r}`)}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
      </div>
      {message && <Message ok={message.ok}>{message.text}</Message>}
      {isLoading && (
        <SkeletonGroup className="space-y-2">
          <Skeleton variant="card" count={4} className="h-14" />
        </SkeletonGroup>
      )}
      {isError && <LoadError onRetry={() => refetch()} />}
      {!isError && data && data.items.length === 0 && (
        <EmptyState>{t('admin.raffles.accruals.empty')}</EmptyState>
      )}
      {!isError && data && data.items.length > 0 && (
        <ul className="space-y-3">
          {data.items.map((a) => (
            <li key={a.id} className={cn(CARD, 'space-y-3')}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium text-dark-100">
                    {(a.payment_method && METHOD_LABELS[a.payment_method]) ||
                      a.payment_method ||
                      a.source_kind}
                  </div>
                  <div className="text-sm text-dark-400">
                    {formatDateTime(a.paid_at, i18n.language)}
                  </div>
                </div>
                <div className="shrink-0 text-end">
                  <div className="font-semibold tabular-nums text-dark-100">
                    {formatRubles(a.amount_kopeks)}
                  </div>
                  {a.threshold_min_kopeks != null && (
                    <div className="text-xs text-dark-500">
                      {t('raffle.thresholds.from', {
                        amount: formatRubles(a.threshold_min_kopeks),
                      })}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className={cn('rounded px-2 py-0.5', AWARD_TONE[a.status])}>
                  {t(`admin.raffles.awardStatus.${a.status}`)}
                </span>
                {isCapReachedAward(a) && (
                  <span className="rounded bg-warning-500/20 px-2 py-0.5 text-warning-400">
                    {t('admin.raffles.accruals.capReached')}
                  </span>
                )}
                {a.annul_reason && (
                  <span className="text-dark-400">
                    {t(`admin.raffles.accruals.reasons.${a.annul_reason}`, a.annul_reason)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0 text-sm text-dark-400">
                  <div>
                    {t('admin.raffles.counters.tickets')}: {a.tickets_count} ·{' '}
                    {canUsers ? (
                      <Link
                        to={`/admin/users/${a.user_id}`}
                        className="text-accent-400 hover:underline"
                      >
                        {t('admin.raffles.participants.user')} #{a.user_id}
                      </Link>
                    ) : (
                      <span>
                        {t('admin.raffles.participants.user')} #{a.user_id}
                      </span>
                    )}
                  </div>
                  <div className="break-all text-xs text-dark-500">{a.source_key}</div>
                </div>
                {a.status === 'active' && canEdit && (
                  <button
                    type="button"
                    className="btn-danger"
                    disabled={busy}
                    onClick={() => confirmAnnul(a)}
                  >
                    {t('admin.raffles.accruals.annul')}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} pages={pages} onPage={setPage} />
    </div>
  );
}
