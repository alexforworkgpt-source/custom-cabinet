import { useCallback, useRef } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi } from '@/api/raffles';
import { ContactLinks } from '@/components/raffles/admin/ContactLinks';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { usePermissionStore } from '@/store/permissions';
import { raffleErrorMessage } from '@/utils/raffle';
import {
  closePrivateWindow,
  openPrivateLookupWindow,
  positiveRouteId,
} from '@/components/raffles/admin/liveChannel';
import { useHiddenLookup } from '@/components/raffles/admin/useHiddenLookup';

function ContactsWindow({ id, lookupId }: { id: number; lookupId: number }) {
  const { t } = useTranslation();
  const profile = useRef<Window | null>(null);
  const closeProfile = useCallback(() => {
    closePrivateWindow(profile.current);
    profile.current = null;
  }, []);
  const { hidden, ready, queryKey, hide } = useHiddenLookup('contacts', id, lookupId, closeProfile);
  const canProfile = usePermissionStore((s) => s.hasAllPermissions('raffle:pii', 'users:read'));
  const { data, isLoading, error } = useQuery({
    queryKey,
    queryFn: ({ signal }) => adminRafflesApi.contacts(id, lookupId, signal),
    enabled: ready && !hidden,
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const result = !hidden && data?.lookup_id === lookupId ? data : null;
  return (
    <div className="min-h-screen bg-dark-950 p-4 text-dark-100">
      <div className="mx-auto max-w-md space-y-4">
        <h1 className="text-xl font-bold text-dark-100">{t('admin.raffles.live.contactsTitle')}</h1>
        {hidden ? (
          <p className="text-dark-300">{t('admin.raffles.live.contactsHidden')}</p>
        ) : (
          <>
            {isLoading && (
              <SkeletonGroup className="space-y-2">
                <Skeleton count={4} className="h-6 w-full" />
              </SkeletonGroup>
            )}
            {error && (
              <p role="alert" className="text-error-400">
                {raffleErrorMessage(error, t)}
              </p>
            )}
            {data && !result && (
              <p role="alert" className="text-error-400">
                {t('raffle.errors.lookup_superseded')}
              </p>
            )}
            {result && (
              <section className="bento-card space-y-3">
                <div className="text-4xl font-black tabular-nums text-dark-50">
                  <bdi dir="ltr">№{result.live_number}</bdi>
                </div>
                {!result.has_profile || !result.profile ? (
                  <p className="text-warning-400">{t('admin.raffles.live.noProfile')}</p>
                ) : (
                  <>
                    <dl className="space-y-1 text-sm">
                      {(
                        [
                          ['last_name', result.profile.last_name],
                          ['first_name', result.profile.first_name],
                          ['middle_name', result.profile.middle_name],
                          ['phone', result.profile.phone],
                          [
                            'telegram_username',
                            result.profile.telegram_username &&
                              `@${result.profile.telegram_username}`,
                          ],
                          ['whatsapp', result.profile.whatsapp],
                        ] as const
                      )
                        .filter(([, value]) => value)
                        .map(([field, value]) => (
                          <div key={field} className="flex flex-wrap justify-between gap-3">
                            <dt className="text-dark-400">{t(`raffle.profile.fields.${field}`)}</dt>
                            <dd className="min-w-0 break-all text-dark-50">
                              <bdi
                                dir={
                                  field === 'phone' ||
                                  field === 'telegram_username' ||
                                  field === 'whatsapp'
                                    ? 'ltr'
                                    : 'auto'
                                }
                              >
                                {value}
                              </bdi>
                            </dd>
                          </div>
                        ))}
                      {result.preferred_contact && (
                        <div className="flex flex-wrap justify-between gap-3">
                          <dt className="text-dark-400">
                            {t('raffle.profile.fields.preferred_contact')}
                          </dt>
                          <dd className="text-dark-50">
                            {t(`raffle.contact.${result.preferred_contact}`)}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </>
                )}
                <div className="space-y-1">
                  <div className="text-xs text-dark-400">{t('admin.raffles.live.contact')}</div>
                  <ContactLinks links={result.contact_links} preferred={result.preferred_contact} />
                </div>
                {canProfile && (
                  <button
                    type="button"
                    className="btn-secondary w-full"
                    onClick={() => {
                      if (
                        usePermissionStore.getState().hasAllPermissions('raffle:pii', 'users:read')
                      )
                        profile.current = openPrivateLookupWindow(id, lookupId, 'profile');
                    }}
                  >
                    {t('admin.raffles.live.openProfile')}
                  </button>
                )}
              </section>
            )}
            <button type="button" className="btn-secondary w-full" onClick={hide}>
              {t('admin.raffles.live.hideContacts')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export default function AdminRaffleLiveContacts() {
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
  return <ContactsWindow key={`${id}:${lookupId}`} id={id} lookupId={lookupId} />;
}
