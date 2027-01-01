import { Link, Navigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { rafflesApi } from '@/api/raffles';
import { resolveNewsMediaUrl } from '@/api/newsMedia';
import { WebBackButton } from '@/components/WebBackButton';
import { Card } from '@/components/data-display/Card';
import { usePageMobileNavigation } from '@/components/layout/AppShell/MobileNavigation';
import { PageEntrance, PageEntranceItem } from '@/components/motion/PageEntrance';
import { fadeIn } from '@/components/motion/transitions';
import { Button } from '@/components/primitives/Button';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useAuthStore } from '@/store/auth';
import { formatDateTime } from '@/utils/raffle';

export default function Raffles() {
  const { t, i18n } = useTranslation();
  usePageMobileNavigation('section');
  const owner = useAuthStore((s) => s.user?.id);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['raffles', owner],
    queryFn: rafflesApi.list,
    enabled: owner != null,
    retry: false,
  });
  if (!isError && data?.length === 1) return <Navigate replace to={`/raffles/${data[0].id}`} />;
  return (
    <PageEntrance className="space-y-6">
      <PageEntranceItem variants={fadeIn} className="flex items-end gap-3">
        <WebBackButton to="/profile" inPageHeading />
        <h1 className="min-w-0 text-2xl font-bold text-dark-50 sm:text-3xl">{t('raffle.title')}</h1>
      </PageEntranceItem>
      {isLoading && (
        <SkeletonGroup className="space-y-3">
          <Skeleton variant="card" count={2} className="h-32" />
        </SkeletonGroup>
      )}
      {isError ? (
        <Card role="alert" className="space-y-3">
          <p className="text-error-400">{t('raffle.loadFailed')}</p>
          <Button onClick={() => refetch()}>{t('common.retry')}</Button>
        </Card>
      ) : (
        <div className="space-y-3">
          {data && (
            <Button asChild variant="secondary">
              <Link to="/raffles/profile">{t('raffle.profile.title')}</Link>
            </Button>
          )}
          {data?.length === 0 && <p className="text-dark-400">{t('raffle.empty')}</p>}
          {data?.map((raffle) => (
            <Card key={raffle.id} asChild interactive className="flex items-center gap-3">
              <Link to={`/raffles/${raffle.id}`}>
                {raffle.banner_url && (
                  <img
                    src={resolveNewsMediaUrl(raffle.banner_url, true)}
                    alt=""
                    className="h-16 w-20 shrink-0 rounded-xl object-cover"
                  />
                )}
                <div className="min-w-0 break-words">
                  <h2 className="font-semibold text-dark-50">{raffle.title}</h2>
                  <p className="text-sm text-dark-400">
                    {t('raffle.drawAt', { date: formatDateTime(raffle.draw_at, i18n.language) })}
                  </p>
                  <p className="text-sm text-dark-300">
                    {t('raffle.myTicketsCount', { count: raffle.my_tickets.total })}
                  </p>
                  <p className="text-xs text-dark-400">{t(`raffle.status.${raffle.status}`)}</p>
                </div>
              </Link>
            </Card>
          ))}
        </div>
      )}
    </PageEntrance>
  );
}
