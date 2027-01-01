import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi } from '@/api/raffles';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/raffle';
import { CARD, EmptyState, LoadError, Pager } from './ui';

const LIMIT = 50;

export function RaffleDrawLog({ raffleId, canPii }: { raffleId: number; canPii: boolean }) {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-raffle-log', raffleId, page, canPii],
    queryFn: () => adminRafflesApi.drawLog(raffleId, page, LIMIT),
    gcTime: 0,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-dark-100">{t('admin.raffles.log.title')}</h2>
        {!isError && data && (
          <span
            className={cn(
              'rounded px-2 py-0.5 text-xs',
              data.chain_valid
                ? 'bg-success-500/15 text-success-400'
                : 'bg-error-500/15 text-error-400',
            )}
          >
            {t(data.chain_valid ? 'admin.raffles.log.chainOk' : 'admin.raffles.log.chainBroken')}
          </span>
        )}
      </div>
      {isLoading && (
        <SkeletonGroup className="space-y-2">
          <Skeleton variant="card" count={3} className="h-16" />
        </SkeletonGroup>
      )}
      {isError && <LoadError onRetry={() => refetch()} />}
      {!isError && data?.items.length === 0 && (
        <EmptyState>{t('admin.raffles.log.empty')}</EmptyState>
      )}
      {!isError && data && data.items.length > 0 && (
        <ul className={cn(CARD, 'divide-y divide-dark-700 py-0')}>
          {data.items.map((entry) => (
            <li
              key={entry.id}
              className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm sm:flex-nowrap"
            >
              <div className="min-w-0">
                <div className="text-dark-100">
                  {t('admin.raffles.log.action.' + entry.action, { defaultValue: entry.action })}
                </div>
                <div className="flex flex-wrap gap-1 break-words text-dark-400">
                  {entry.input_raw != null && (canPii || /^\d+$/.test(entry.input_raw)) && (
                    <bdi dir="auto">«{entry.input_raw}»</bdi>
                  )}
                  {entry.live_number != null && <bdi dir="ltr">№{entry.live_number}</bdi>}
                  {entry.result && (
                    <span>
                      {t(
                        [
                          'admin.raffles.log.result.' + entry.result,
                          'admin.raffles.winners.revokedReason.' + entry.result,
                          'admin.raffles.handoverStatus.' + entry.result,
                        ],
                        { defaultValue: entry.result },
                      )}
                    </span>
                  )}
                </div>
              </div>
              <div className="text-end text-xs text-dark-500">
                <div>{formatDateTime(entry.created_at, i18n.language)}</div>
                {entry.actor_user_id != null && <bdi dir="ltr">#{entry.actor_user_id}</bdi>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} pages={pages} onPage={setPage} />
    </section>
  );
}
