import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi } from '@/api/raffles';
import PageLoader from '@/components/common/PageLoader';
import { raffleErrorMessage } from '@/utils/raffle';
import { positiveRouteId, safeProfileUserId } from '@/components/raffles/admin/liveChannel';
import { useHiddenLookup } from '@/components/raffles/admin/useHiddenLookup';
import { DetachedRaffleProfile } from '@/components/raffles/admin/DetachedRaffleProfile';
import { AdminUserDetailContent } from './AdminUserDetail';

function ProfileWindow({ id, lookupId }: { id: number; lookupId: number }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { hidden, ready, queryKey, hide } = useHiddenLookup('profile', id, lookupId);
  const { data, error } = useQuery({
    queryKey,
    queryFn: ({ signal }) => adminRafflesApi.profileLink(id, lookupId, signal),
    enabled: ready && !hidden,
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    // Clear the private tab's detail data even if the browser refuses to close a direct window.
    if (hidden) client.clear();
  }, [hidden, client]);
  if (hidden) return <p className="p-6 text-dark-300">{t('admin.raffles.live.contactsHidden')}</p>;
  const userId = data && safeProfileUserId(data.url);
  if (userId)
    return (
      <DetachedRaffleProfile onClose={hide}>
        <AdminUserDetailContent key={userId} privateUserId={userId} onPrivateClose={hide} />
      </DetachedRaffleProfile>
    );
  if (error || data)
    return (
      <div className="min-h-screen space-y-4 bg-dark-950 p-6">
        <p role="alert" className="text-error-400">
          {error ? raffleErrorMessage(error, t) : t('admin.raffles.live.loadFailed')}
        </p>
        <button type="button" className="btn-secondary" onClick={hide}>
          {t('common.close')}
        </button>
      </div>
    );
  return <PageLoader variant="light" />;
}

export default function AdminRaffleLiveProfile() {
  const { t } = useTranslation();
  const params = useParams();
  const id = positiveRouteId(params.id);
  const lookupId = positiveRouteId(params.lookupId);
  if (id == null || lookupId == null)
    return (
      <p role="alert" className="p-6 text-error-400">
        {t('admin.raffles.live.loadFailed')}
      </p>
    );
  return <ProfileWindow key={id + ':' + lookupId} id={id} lookupId={lookupId} />;
}
