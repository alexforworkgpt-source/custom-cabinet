import { Card } from '@/components/data-display/Card';
import { Button } from '@/components/primitives/Button';
import { WebBackButton } from '@/components/WebBackButton';
import { usePageMobileNavigation } from '@/components/layout/AppShell/MobileNavigation';
import { useAuthStore } from '@/store/auth';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { rafflesApi, type TicketStatus, type UserTicket } from '@/api/raffles';

import { TicketStatusBadge } from '@/components/raffles/TicketStatusBadge';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { formatDate, formatDateTime } from '@/utils/raffle';

const LIMIT = 20;
const SUMMARY_STATUSES: TicketStatus[] = [
  'active',
  'pending_profile',
  'won',
  'burned',
  'annulled',
  'carried',
];

export function TicketRow({ ticket }: { ticket: UserTicket }) {
  const { t, i18n } = useTranslation();
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-dark-800/50 px-4 py-3">
      <div className="min-w-0">
        {ticket.live_number != null ? (
          <div className="text-lg font-bold tabular-nums text-dark-50">
            {t('raffle.tickets.number', { number: ticket.live_number })}
          </div>
        ) : (
          (ticket.status === 'active' || ticket.status === 'pending_profile') && (
            <div className="text-sm text-dark-300">{t('raffle.tickets.numberLater')}</div>
          )
        )}
        <div className="break-all font-mono text-xs text-dark-400">{ticket.public_code}</div>
        <div className="text-xs text-dark-400">
          {t('raffle.tickets.issued', { date: formatDateTime(ticket.issued_at, i18n.language) })}
          {ticket.expires_at &&
            ` · ${t('raffle.tickets.expires', { date: formatDate(ticket.expires_at, i18n.language) })}`}
        </div>
        {ticket.carry_over && (
          <div className="text-xs text-accent-400">{t('raffle.tickets.carryOver')}</div>
        )}
      </div>
      <TicketStatusBadge status={ticket.status} />
    </li>
  );
}

export default function RaffleTickets() {
  const { t } = useTranslation();
  const id = Number(useParams().id);
  usePageMobileNavigation('section');
  const owner = useAuthStore((s) => s.user?.id);
  const valid = owner != null && Number.isSafeInteger(id) && id > 0;
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['raffle-tickets', id, owner, page],
    queryFn: () => rafflesApi.getTickets(id, page, LIMIT),

    enabled: valid,
    retry: false,
  });
  // Аннулированные билеты остаются в списке, но в число билетов участника не входят.
  const held = data ? data.total - (data.by_status.annulled ?? 0) : 0;
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <WebBackButton to={`/raffles/${id}`} inPageHeading />{' '}
        <h1 className="text-2xl font-bold text-dark-50 sm:text-3xl">{t('raffle.myTickets')}</h1>
      </div>
      {isLoading && (
        <SkeletonGroup className="space-y-3">
          <Skeleton variant="card" count={3} className="h-20" />
        </SkeletonGroup>
      )}
      {isError && (
        <Card role="alert" className="space-y-3 border-error-500/20 bg-error-500/10">
          <p className="text-error-400">{t('raffle.loadFailed')}</p>
          <Button variant="secondary" disabled={!valid} onClick={() => refetch()}>
            {t('common.retry')}
          </Button>
        </Card>
      )}
      {!isError && data && (
        <>
          <Card className="space-y-3">
            <div className="text-lg font-semibold text-dark-100">
              {t('raffle.myTicketsCount', { count: held })}
            </div>
            <div className="flex flex-wrap gap-2">
              {SUMMARY_STATUSES.filter((s) => (data.by_status[s] ?? 0) > 0).map((status) => (
                <span key={status} className="flex items-center gap-1.5 text-sm text-dark-300">
                  <TicketStatusBadge status={status} />
                  {data.by_status[status]}
                </span>
              ))}
            </div>
            {(data.by_status.burned ?? 0) > 0 && (
              <p className="text-xs text-dark-400">{t('raffle.tickets.burnedHint')}</p>
            )}
          </Card>
          {data.items.length === 0 ? (
            <p className="text-dark-400">{t('raffle.tickets.empty')}</p>
          ) : (
            <ul className="space-y-2">
              {data.items.map((ticket) => (
                <TicketRow key={ticket.public_code} ticket={ticket} />
              ))}
            </ul>
          )}
          {pages > 1 && (
            <div className="flex items-center justify-center gap-3">
              <Button
                type="button"
                variant="secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                {t('common.back')}
              </Button>
              <span className="text-sm text-dark-300">
                {page} / {pages}
              </span>
              <Button
                type="button"
                variant="secondary"
                disabled={page >= pages}
                onClick={() => setPage((p) => p + 1)}
              >
                {t('common.next')}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
