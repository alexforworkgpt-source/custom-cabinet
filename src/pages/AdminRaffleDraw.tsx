import { useRef, useState } from 'react';
import { useParams } from 'react-router';
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  adminRafflesApi,
  type AdminRaffleDetail,
  type AdminWinner,
  type HandoverStatus,
} from '@/api/raffles';
import { ContactLinks } from '@/components/raffles/admin/ContactLinks';
import { ExportButtons } from '@/components/raffles/admin/ExportButtons';
import { RaffleAdminHeader } from '@/components/raffles/admin/RaffleAdminHeader';
import { RaffleDrawLog } from '@/components/raffles/admin/RaffleDrawLog';
import { useAdminRaffle } from '@/components/raffles/admin/useAdminRaffle';
import { CARD, EmptyState, LoadError, Message, Section } from '@/components/raffles/admin/ui';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useNativeDialog } from '@/platform/hooks/useNativeDialog';
import { usePermissionStore } from '@/store/permissions';
import { formatDateTime, raffleErrorMessage } from '@/utils/raffle';
import { tokenStorage } from '@/utils/token';

const HANDOVER: HandoverStatus[] = ['pending', 'contacted', 'handed_over', 'refused'];
type WinnerOperation = (
  | { kind: 'handover'; winnerId: number; status: HandoverStatus; note?: string }
  | { kind: 'revoke'; winnerId: number }
) & { signal: AbortSignal };

export default function AdminRaffleDraw() {
  const { id } = useParams();
  const canPii = usePermissionStore((s) => s.hasPermission('raffle:pii'));
  return <Draw key={id + ':' + canPii} canPii={canPii} />;
}

function Draw({ canPii }: { canPii: boolean }) {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const dialog = useNativeDialog();
  const canEdit = usePermissionStore((s) => s.hasPermission('raffle:edit'));
  const canDraw = usePermissionStore((s) => s.hasPermission('raffle:draw'));
  const {
    id,
    valid,
    data: raffle,
    isError: detailError,
    refetch: refetchDetail,
  } = useAdminRaffle();
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);
  const confirming = useRef(false);
  const key = ['admin-raffle-winners', id, canPii];
  const mutationKey = ['admin-raffle', id, 'write'];
  const busy = useIsMutating({ mutationKey }) > 0;
  const winners = useQuery({
    queryKey: key,
    queryFn: () => adminRafflesApi.winners(id),
    enabled: valid && !!raffle,
    gcTime: 0,
  });
  const includePii = canPii && Boolean(winners.data?.include_pii);

  const allowed = (kind: WinnerOperation['kind'], winnerId: number) => {
    const permission = usePermissionStore.getState();
    const latest = client.getQueryData<AdminRaffleDetail>(['admin-raffle', id]);
    const current = client
      .getQueryData<{ items: AdminWinner[] }>(key)
      ?.items.find((w) => w.id === winnerId);
    return (
      permission.hasPermission('raffle:read') &&
      !!latest &&
      current?.status === 'confirmed' &&
      (kind === 'handover'
        ? permission.hasPermission('raffle:edit')
        : permission.hasPermission('raffle:draw') && latest.status === 'frozen')
    );
  };
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['admin-raffle-winners', id] }),
      client.invalidateQueries({ queryKey: ['admin-raffle-log', id] }),
      client.invalidateQueries({ queryKey: ['admin-raffle', id] }),
      client.invalidateQueries({ queryKey: ['admin-raffles'] }),
      client.invalidateQueries({ queryKey: ['admin-raffle-live', id] }),
      client.invalidateQueries({ queryKey: ['admin-raffle-participants', id] }),
      client.invalidateQueries({ queryKey: ['admin-raffle-stats', id] }),
    ]);
  };
  const write = useMutation({
    mutationKey,
    mutationFn: async (operation: WinnerOperation) => {
      if (operation.signal.aborted || !allowed(operation.kind, operation.winnerId)) return;
      if (operation.kind === 'handover') {
        return adminRafflesApi.setHandover(
          id,
          operation.winnerId,
          operation.status,
          operation.note,
        );
      }
      return adminRafflesApi.revokeWinner(id, operation.winnerId, 'admin');
    },
    onSuccess: async (result, operation) => {
      if (!result || operation.signal.aborted) return;
      setError(null);
      await refresh();
    },
    onError: async (err, operation) => {
      if (operation.signal.aborted) return;
      setError(raffleErrorMessage(err, t));
      await refresh();
    },
    onSettled: () => {
      pending.current = false;
    },
  });
  const submit = (operation: WinnerOperation) => {
    if (
      operation.signal.aborted ||
      pending.current ||
      client.isMutating({ mutationKey }) > 0 ||
      !allowed(operation.kind, operation.winnerId)
    )
      return;
    pending.current = true;
    setError(null);
    write.mutate(operation);
  };
  const revoke = async (winnerId: number) => {
    if (confirming.current || pending.current || busy || !allowed('revoke', winnerId)) return;
    confirming.current = true;
    const signal = tokenStorage.sessionSignal;
    try {
      if (await dialog.confirm(t('admin.raffles.confirm.revoke'))) {
        submit({ kind: 'revoke', winnerId, signal });
      }
    } finally {
      confirming.current = false;
    }
  };

  if (!valid) return <Message ok={false}>{t('admin.raffles.loadFailed')}</Message>;
  if (detailError) return <LoadError onRetry={() => refetchDetail()} />;
  if (!raffle) return <Skeleton variant="card" className="h-48" />;
  return (
    <div className="animate-fade-in space-y-6">
      <RaffleAdminHeader
        raffleId={id}
        title={raffle.title}
        status={raffle.status}
        published={raffle.is_published}
      />
      <Section title={t('admin.raffles.draw.snapshot')}>
        {raffle.snapshot_hash ? (
          <>
            <p className="text-sm text-dark-300">
              {t('admin.raffles.entries', { count: raffle.frozen_entries_count ?? 0 })} ·{' '}
              {formatDateTime(raffle.frozen_at, i18n.language)}
            </p>
            <code className="block break-all text-xs text-dark-500">{raffle.snapshot_hash}</code>
          </>
        ) : (
          <p className="text-sm text-dark-400">{t('admin.raffles.draw.notFrozen')}</p>
        )}
      </Section>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-dark-100">
            {t('admin.raffles.winners.title')}
          </h2>
          <ExportButtons raffleId={id} kinds={['winners']} />
        </div>
        {error && <Message ok={false}>{error}</Message>}
        {winners.isLoading && (
          <SkeletonGroup className="space-y-2">
            <Skeleton variant="card" count={2} className="h-16" />
          </SkeletonGroup>
        )}
        {winners.isError && <LoadError onRetry={() => winners.refetch()} />}
        {!winners.isError && winners.data?.items.length === 0 && (
          <EmptyState>{t('admin.raffles.winners.none')}</EmptyState>
        )}
        {!winners.isError &&
          winners.data?.items.map((w) => (
            <article
              key={w.id}
              className={cn(CARD, 'space-y-3', w.status === 'revoked' && 'opacity-60')}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 break-words">
                  <bdi dir="ltr" className="text-lg font-semibold tabular-nums text-dark-100">
                    №{w.live_number}
                  </bdi>{' '}
                  <span className="text-dark-200">
                    {w.prize_title ?? '#' + w.prize_id} ·{' '}
                    {t('admin.raffles.winners.slot', { n: w.slot_no })}
                  </span>
                  {w.public_code && (
                    <div className="mt-1 font-mono text-xs text-dark-400">
                      <bdi dir="ltr">{w.public_code}</bdi>
                    </div>
                  )}
                </div>
                <span className="text-xs text-dark-400">
                  {t('admin.raffles.winners.status.' + w.status)}
                  {w.revoked_reason &&
                    ' · ' +
                      t('admin.raffles.winners.revokedReason.' + w.revoked_reason, {
                        defaultValue: w.revoked_reason,
                      })}
                </span>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                {w.needs_redraw && (
                  <span className="rounded bg-error-500/15 px-2 py-0.5 text-error-400">
                    {t('admin.raffles.winners.needsRedraw')}
                  </span>
                )}
                {w.profile_missing && (
                  <span className="rounded bg-warning-500/15 px-2 py-0.5 text-warning-400">
                    {t('admin.raffles.winners.profileMissing')}
                  </span>
                )}
                {w.handed_over_but_refunded && (
                  <span className="rounded bg-error-500/15 px-2 py-0.5 text-error-400">
                    {t('admin.raffles.winners.handedOverRefunded')}
                  </span>
                )}
              </div>
              <div className="break-words text-sm text-dark-300">
                <bdi dir="ltr">#{w.user_id}</bdi> {includePii && w.display_name}
                {includePii && w.profile && (
                  <span className="ms-2 text-dark-200">
                    {[w.profile.last_name, w.profile.first_name, w.profile.middle_name]
                      .filter(Boolean)
                      .join(' ')}
                    {w.profile.phone && (
                      <>
                        {' '}
                        · <bdi dir="ltr">{w.profile.phone}</bdi>
                      </>
                    )}
                  </span>
                )}
              </div>
              {includePii && w.contact_links && Object.values(w.contact_links).some(Boolean) && (
                <ContactLinks
                  links={w.contact_links}
                  preferred={w.profile?.preferred_contact}
                  size="sm"
                />
              )}
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-dark-400">
                  {t('admin.raffles.winners.handover')}
                  <select
                    className="input w-auto max-w-full"
                    value={w.handover_status}
                    disabled={w.status !== 'confirmed' || !canEdit || busy}
                    onChange={(e) => {
                      const status = e.target.value as HandoverStatus;
                      if (HANDOVER.includes(status))
                        submit({
                          kind: 'handover',
                          winnerId: w.id,
                          status,
                          note: w.handover_note ?? undefined,
                          signal: tokenStorage.sessionSignal,
                        });
                    }}
                  >
                    {HANDOVER.map((status) => (
                      <option key={status} value={status}>
                        {t('admin.raffles.handoverStatus.' + status)}
                      </option>
                    ))}
                  </select>
                </label>
                {w.status === 'confirmed' && raffle.status === 'frozen' && canDraw && (
                  <button
                    type="button"
                    className="btn-ghost text-error-400"
                    disabled={busy}
                    onClick={() => revoke(w.id)}
                  >
                    {t('admin.raffles.winners.revoke')}
                  </button>
                )}
              </div>
            </article>
          ))}
      </section>
      <RaffleDrawLog raffleId={id} canPii={canPii} />
    </div>
  );
}
