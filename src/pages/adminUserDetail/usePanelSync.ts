import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { adminUsersApi, type UserDetailResponse } from '../../api/adminUsers';

export function usePanelSync(
  user: UserDetailResponse | null,
  subscriptionId: number | null,
  enabled: boolean,
  actionLoading: boolean,
  setActionLoading: (value: boolean) => void,
) {
  const client = useQueryClient();
  const userId = user?.id;
  const key = JSON.stringify([userId, user?.email, subscriptionId]);
  const [failed, setFailed] = useState<string | null>(null);
  const ready =
    enabled &&
    !!userId &&
    (subscriptionId === null
      ? !user?.subscriptions?.length
      : user?.subscriptions?.some((sub) => sub.id === subscriptionId));
  const query = useQuery({
    queryKey: ['admin-user-sync-status', userId, subscriptionId],
    queryFn: () => adminUsersApi.getSyncStatus(userId as number, subscriptionId ?? undefined),
    enabled: ready,
    refetchOnMount: 'always',
  });
  const syncStatus =
    ready &&
    !query.isError &&
    !query.isFetching &&
    query.data &&
    query.data.user_id === userId &&
    query.data.subscription_id === subscriptionId
      ? query.data
      : null;
  async function sync(direction: 'from' | 'to', consent = false) {
    if (!userId || !syncStatus || actionLoading) return;
    if (direction === 'from' && consent !== (syncStatus.matched_by_unconfirmed_email === true))
      return;
    setActionLoading(true);
    try {
      const result =
        direction === 'from'
          ? await adminUsersApi.syncFromPanel(
              userId,
              {
                update_subscription: true,
                update_traffic: true,
                ...(consent ? { allow_unconfirmed_email: true } : {}),
              },
              subscriptionId ?? undefined,
            )
          : await adminUsersApi.syncToPanel(
              userId,
              { create_if_missing: true },
              subscriptionId ?? undefined,
            );
      setFailed(result.success === true ? null : key);
    } catch {
      setFailed(key);
    } finally {
      await Promise.all(
        ['admin-user-detail', 'admin-user-sync-status', 'admin-user-panel-info'].map((key) =>
          client.invalidateQueries({ queryKey: [key, userId] }),
        ),
      );
      setActionLoading(false);
    }
  }
  return {
    syncStatus,
    syncFailed: failed === key || query.isError,
    handleSyncFromPanel: (consent?: boolean) => sync('from', consent),
    handleSyncToPanel: () => sync('to'),
  };
}
