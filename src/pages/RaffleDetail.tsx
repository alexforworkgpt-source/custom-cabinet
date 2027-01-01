import { Card } from '@/components/data-display/Card';
import { Button } from '@/components/primitives/Button';
import { WebBackButton } from '@/components/WebBackButton';
import { usePageMobileNavigation } from '@/components/layout/AppShell/MobileNavigation';
import { useAuthStore } from '@/store/auth';
import type { RaffleCard } from '@/api/raffles';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { rafflesApi } from '@/api/raffles';
import { resolveNewsMediaUrl } from '@/api/newsMedia';
import {
  BroadcastIcon,
  CalendarIcon,
  ExternalLinkIcon,
  TicketIcon,
  TrophyIcon,
  WalletIcon,
} from '@/components/icons';
import { RaffleCountdown } from '@/components/raffles/RaffleCountdown';
import { RaffleHtml } from '@/components/raffles/RaffleHtml';

import { ThresholdsTable } from '@/components/raffles/ThresholdsTable';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { formatDateTime } from '@/utils/raffle';
import { tokenStorage } from '@/utils/token';

export default function RaffleDetail() {
  const { t, i18n } = useTranslation();
  const id = Number(useParams().id);
  usePageMobileNavigation('section');
  const owner = useAuthStore((s) => s.user?.id);
  const valid = owner != null && Number.isSafeInteger(id) && id > 0;
  const client = useQueryClient();
  const isCurrent = ({ signal, owner }: { signal: AbortSignal; owner: number | undefined }) =>
    owner != null &&
    !signal.aborted &&
    tokenStorage.sessionSignal === signal &&
    useAuthStore.getState().user?.id === owner;
  const accept = useMutation({
    mutationKey: ['raffle-rules', id, owner],
    mutationFn: async (target: { id: number; owner: number; signal: AbortSignal }) => {
      if (!isCurrent(target)) return false;
      await rafflesApi.acceptRules(target.id, target.signal);
      return true;
    },
    onSuccess: async (accepted, target) => {
      if (!accepted || !isCurrent(target)) return;
      const { id, owner } = target;
      client.setQueryData<RaffleCard>(
        ['raffle', id, owner],
        (prev) =>
          prev && {
            ...prev,
            profile: { ...prev.profile, rules_accepted: true },
          },
      );
      await Promise.all([
        client.invalidateQueries({ queryKey: ['raffle', id, owner] }),
        client.invalidateQueries({ queryKey: ['raffles', owner] }),
        client.invalidateQueries({ queryKey: ['raffles-summary'] }),
        client.invalidateQueries({ queryKey: ['raffle-tickets', id] }),
      ]);
    },
  });
  const {
    data: raffle,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['raffle', id, owner],
    queryFn: () => rafflesApi.get(id),
    enabled: valid,
    retry: false,
  });

  if (isLoading) {
    return (
      <SkeletonGroup className="space-y-4">
        <Skeleton variant="card" className="h-48" />
        <Skeleton variant="card" className="h-32" />
      </SkeletonGroup>
    );
  }
  if (isError || !raffle || raffle.id !== id) {
    return (
      <Card role="alert" className="space-y-3 border-error-500/20 bg-error-500/10">
        <p className="text-error-400">{t('raffle.loadFailed')}</p>
        <Button variant="secondary" disabled={!valid} onClick={() => refetch()}>
          {t('common.retry')}
        </Button>
      </Card>
    );
  }

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const canEarn = raffle.status === 'active';

  return (
    <div className="space-y-6 break-words">
      <WebBackButton to="/profile" inPageHeading />
      {raffle.banner_url && (
        <img
          src={resolveNewsMediaUrl(raffle.banner_url, true)}
          alt=""
          className="aspect-[3/1] w-full rounded-3xl object-cover"
        />
      )}
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-dark-50 sm:text-3xl">{raffle.title}</h1>
        <span className="inline-flex rounded-full bg-dark-800 px-2.5 py-0.5 text-xs text-dark-300">
          {t(`raffle.status.${raffle.status}`)}
        </span>
      </div>

      <Card className="space-y-4">
        <div className="flex items-start gap-3">
          <CalendarIcon className="mt-0.5 h-5 w-5 shrink-0 text-accent-400" />
          <div>
            <div className="font-semibold text-dark-50">
              {t('raffle.drawAt', {
                date: formatDateTime(raffle.draw_at, i18n.language),
              })}
            </div>
            <div className="text-xs text-dark-400">
              {t('raffle.timezoneNote', {
                browser: tz,
                raffle: raffle.timezone,
              })}
            </div>
            <div className="text-xs text-dark-400">
              {t('raffle.accrualPeriod', {
                from: formatDateTime(raffle.accrual_starts_at, i18n.language),
                to: formatDateTime(raffle.accrual_ends_at, i18n.language),
              })}
            </div>
          </div>
        </div>
        {raffle.status !== 'completed' && <RaffleCountdown drawAt={raffle.draw_at} />}
        {raffle.stream_url &&
          ['https://', 'http://'].some((prefix) => raffle.stream_url?.startsWith(prefix)) && (
            <Button asChild variant="secondary">
              <a
                href={raffle.stream_url}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto"
              >
                <BroadcastIcon className="h-4 w-4" /> {t('raffle.stream')}
                <ExternalLinkIcon className="h-4 w-4" />
              </a>
            </Button>
          )}
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <TicketIcon className="h-6 w-6 text-accent-400" />
          <div>
            <div className="text-lg font-semibold text-dark-100">
              {t('raffle.myTicketsCount', {
                count: raffle.my_tickets_summary.total,
              })}
            </div>
            {raffle.my_tickets_summary.pending_profile > 0 && (
              <div className="text-sm text-warning-400">
                {t('raffle.pendingProfileCount', {
                  count: raffle.my_tickets_summary.pending_profile,
                })}
              </div>
            )}
          </div>
        </div>
        <Button asChild variant="secondary">
          <Link to={`/raffles/${raffle.id}/tickets`}>{t('raffle.myTickets')}</Link>
        </Button>
      </Card>

      {raffle.description_html && (
        <Card className="space-y-2">
          <h2 className="text-lg font-semibold text-dark-100">{t('raffle.description')}</h2>
          <RaffleHtml html={raffle.description_html} />
        </Card>
      )}

      {raffle.prizes.length > 0 && (
        <Card className="space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-dark-100">
            <TrophyIcon className="h-5 w-5 text-accent-400" /> {t('raffle.prizes')}
          </h2>
          <ul className="space-y-2">
            {raffle.prizes.map((prize, index) => (
              <li key={index} className="rounded-2xl bg-dark-800/50 px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-dark-50">{prize.title}</span>
                  {prize.quantity > 1 && (
                    <span className="text-sm text-dark-300">×{prize.quantity}</span>
                  )}
                </div>
                {prize.description && (
                  <p className="mt-1 text-sm text-dark-400">{prize.description}</p>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold text-dark-100">{t('raffle.howToGet')}</h2>
        <p className="text-sm text-dark-300">{t('raffle.howToGetText')}</p>
        <ThresholdsTable thresholds={raffle.thresholds} />
        {raffle.max_tickets_per_user != null && (
          <p className="text-sm text-dark-300">
            {t('raffle.ticketLimit', { limit: raffle.max_tickets_per_user })}
          </p>
        )}
        {canEarn && (
          <Button asChild className="touch-target">
            <Link to="/balance/top-up" className="w-full sm:w-auto">
              <WalletIcon className="h-4 w-4" /> {t('raffle.topUp')}
            </Link>
          </Button>
        )}
      </Card>

      {raffle.profile.mode !== 'none' && (
        <Card className="space-y-2">
          {(raffle.status !== 'completed' || raffle.profile.mode === 'at_handover') && (
            <>
              <p>
                {t(
                  raffle.profile.mode === 'before_draw'
                    ? 'raffle.profile.modeBeforeDraw'
                    : 'raffle.profile.modeAtHandover',
                )}
              </p>
              {raffle.profile.complete ? (
                <p className="text-sm text-success-400">{t('raffle.profile.complete')}</p>
              ) : (
                raffle.profile.missing_fields.length > 0 && (
                  <p className="text-sm text-dark-300">
                    {t('raffle.profile.missing', {
                      fields: raffle.profile.missing_fields
                        .map((field) => t(`raffle.profile.fields.${field}`))
                        .join(', '),
                    })}
                  </p>
                )
              )}
            </>
          )}
          <Button asChild variant="secondary">
            <Link to="/raffles/profile">{t('raffle.profile.title')}</Link>
          </Button>
        </Card>
      )}
      {(raffle.rules_html || raffle.profile.mode !== 'none') && (
        <Card className="space-y-2" id="rules">
          <h2 className="text-lg font-semibold text-dark-100">{t('raffle.rules')}</h2>
          <RaffleHtml html={raffle.rules_html} />
          {['active', 'frozen'].includes(raffle.status) && (
            <Button
              className="touch-target"
              aria-label={t('raffle.profile.rules')}
              loading={accept.isPending}
              disabled={raffle.profile.rules_accepted}
              onClick={() => {
                const signal = tokenStorage.sessionSignal;
                if (valid && isCurrent({ signal, owner }) && !accept.isPending)
                  accept.mutate({ id, owner, signal });
              }}
            >
              {t('raffle.profile.rules')}
            </Button>
          )}
          {accept.isError && accept.variables && isCurrent(accept.variables) && (
            <p role="alert" className="text-sm text-error-400">
              {t('raffle.errors.unknown')}
            </p>
          )}
        </Card>
      )}

      {raffle.status === 'completed' && raffle.numbers_published && (
        <Button asChild variant="secondary">
          <a href={`/raffles/${raffle.id}/numbers`}>{t('raffle.publicNumbers.open')}</a>
        </Button>
      )}
      {raffle.snapshot_hash && (
        <Card className="space-y-1">
          <h2 className="text-lg font-semibold text-dark-100">{t('raffle.snapshot')}</h2>
          <p className="text-sm text-dark-300">
            {t('raffle.snapshotEntries', {
              count: raffle.frozen_entries_count ?? 0,
            })}
          </p>
          <code className="block break-all text-xs text-dark-400">{raffle.snapshot_hash}</code>
        </Card>
      )}
    </div>
  );
}
