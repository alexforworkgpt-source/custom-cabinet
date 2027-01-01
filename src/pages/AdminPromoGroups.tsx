import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { promocodesApi, type PromoGroup } from '../api/promocodes';
import { usePlatform } from '../platform/hooks/usePlatform';
import { useFocusTrap } from '../hooks/useFocusTrap';
import {
  BackIcon,
  PlusIcon,
  EditIcon,
  TrashIcon,
  UsersIcon,
  TagIcon,
  BoltIcon,
  RefreshIcon,
} from '@/components/icons';
import { StatCard } from '@/components/stats';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { usePermissionStore } from '@/store/permissions';
import { useRecalculation } from './adminPromoGroups/useRecalculation';

export default function AdminPromoGroups() {
  const canDelete = usePermissionStore((state) => state.hasPermission('promo_groups:delete'));
  const canCreate = usePermissionStore((state) => state.hasPermission('promo_groups:create'));
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { capabilities } = usePlatform();
  const canEdit = usePermissionStore((state) => state.hasPermission('promo_groups:edit'));
  const recalculation = useRecalculation();

  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);
  const deleteDialogRef = useFocusTrap<HTMLDivElement>(canDelete && !!deleteConfirm, {
    onEscape: () => setDeleteConfirm(null),
  });

  // Query
  const { data: groupsData, isLoading } = useQuery({
    queryKey: ['admin-promo-groups'],
    queryFn: () => promocodesApi.getPromoGroups({ limit: 100 }),
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: promocodesApi.deletePromoGroup,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-promo-groups'] });
      setDeleteConfirm(null);
    },
  });

  const groups = groupsData?.items || [];

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          {/* Show back button only on web, not in Telegram Mini App */}
          {!capabilities.hasBackButton && (
            <button
              onClick={() => navigate('/admin')}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-dark-700 bg-dark-800 transition-colors hover:border-dark-600"
            >
              <BackIcon />
            </button>
          )}
          <div>
            <h1 className="text-xl font-semibold text-dark-100">{t('admin.promoGroups.title')}</h1>
            <p className="text-sm text-dark-400">{t('admin.promoGroups.subtitle')}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={recalculation.start}
              disabled={
                recalculation.isActive ||
                recalculation.isStarting ||
                recalculation.isStatusLoading ||
                recalculation.isStatusError
              }
              title={t('admin.promoGroups.recalculateHint')}
              className="btn-secondary flex items-center justify-center gap-2"
            >
              <RefreshIcon spinning={recalculation.isActive || recalculation.isStarting} />
              {t('admin.promoGroups.recalculate')}
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => navigate('/admin/promo-groups/create')}
              className="btn-primary flex items-center justify-center gap-2"
            >
              <PlusIcon />
              {t('admin.promoGroups.addGroup')}
            </button>
          )}
        </div>
      </div>

      {((recalculation.status &&
        (recalculation.isActive || recalculation.status.last || recalculation.pollLimitReached)) ||
        recalculation.isStatusError ||
        recalculation.isStartError) && (
        <div
          role="status"
          aria-live="polite"
          className={`mb-6 rounded-xl border px-4 py-3 text-sm ${
            recalculation.status?.last &&
            !recalculation.status.last.error &&
            !recalculation.isActive
              ? 'border-success-500/30 bg-success-500/10 text-success-400'
              : recalculation.status?.last?.error ||
                  recalculation.isStatusError ||
                  recalculation.isStartError
                ? 'border-error-500/30 bg-error-500/10 text-error-400'
                : 'border-dark-700 bg-dark-800 text-dark-300'
          }`}
        >
          {recalculation.pollLimitReached
            ? t('admin.promoGroups.recalculatePollLimit')
            : recalculation.isStatusError || recalculation.isStartError
              ? t('admin.promoGroups.recalculateFailed')
              : recalculation.status?.queued
                ? t('admin.promoGroups.recalculationQueued')
                : recalculation.status?.running
                  ? t('admin.promoGroups.recalculating')
                  : recalculation.status?.last?.error
                    ? t('admin.promoGroups.recalculateFailed')
                    : recalculation.status?.last
                      ? t('admin.promoGroups.recalculateDone', {
                          checked: recalculation.status.last.checked,
                          changed: recalculation.status.last.changed,
                        })
                      : null}
        </div>
      )}

      {/* Stats */}
      {groups.length > 0 && (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <StatCard
            label={t('admin.promoGroups.stats.total')}
            value={groups.length}
            icon={<TagIcon className="h-5 w-5" />}
            tone="neutral"
          />
          <StatCard
            label={t('admin.promoGroups.stats.members')}
            value={groups.reduce((sum, g) => sum + g.members_count, 0)}
            icon={<UsersIcon className="h-5 w-5" />}
            tone="accent"
          />
          <StatCard
            label={t('admin.promoGroups.stats.autoAssign')}
            value={groups.filter((g) => g.auto_assign_total_spent_kopeks).length}
            icon={<BoltIcon className="h-5 w-5" />}
            tone="warning"
          />
        </div>
      )}

      {/* List */}
      {isLoading ? (
        <SkeletonGroup className="space-y-3">
          <Skeleton variant="card" count={3} className="h-16" />
        </SkeletonGroup>
      ) : groups.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-dark-400">{t('admin.promoGroups.noGroups')}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map((group: PromoGroup) => (
            <div key={group.id} className="rounded-xl border border-dark-700 bg-dark-800 p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex items-center gap-2">
                    <h3 className="font-medium text-dark-100">{group.name}</h3>
                    {group.is_default && (
                      <span className="rounded bg-accent-500/20 px-2 py-0.5 text-xs text-accent-400">
                        {t('admin.promoGroups.default')}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-dark-400">
                    {group.server_discount_percent > 0 && (
                      <span>
                        {t('admin.promoGroups.servers')}: -{group.server_discount_percent}%
                      </span>
                    )}
                    {group.traffic_discount_percent > 0 && (
                      <span>
                        {t('admin.promoGroups.traffic')}: -{group.traffic_discount_percent}%
                      </span>
                    )}
                    {group.device_discount_percent > 0 && (
                      <span>
                        {t('admin.promoGroups.devices')}: -{group.device_discount_percent}%
                      </span>
                    )}
                    {group.period_discounts &&
                      Object.keys(group.period_discounts).length > 0 &&
                      Object.entries(group.period_discounts).map(([days, percent]) => (
                        <span key={days} className="text-accent-400">
                          {t('admin.promoGroups.daysShort', { days })}: -{percent}%
                        </span>
                      ))}
                    {group.auto_assign_total_spent_kopeks &&
                      group.auto_assign_total_spent_kopeks > 0 && (
                        <span className="text-warning-400">
                          {t('admin.promoGroups.autoFrom', {
                            amount: group.auto_assign_total_spent_kopeks / 100,
                          })}
                        </span>
                      )}
                    <span className="flex items-center gap-1">
                      <UsersIcon />
                      {t('admin.promoGroups.members', { count: group.members_count })}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {canEdit && (
                    <button
                      onClick={() => navigate(`/admin/promo-groups/${group.id}/edit`)}
                      className="rounded-lg bg-dark-700 p-2 text-dark-300 transition-colors hover:bg-dark-600 hover:text-dark-100"
                      title={t('admin.promoGroups.actions.edit')}
                    >
                      <EditIcon />
                    </button>
                  )}
                  {canDelete && (
                    <button
                      onClick={() => setDeleteConfirm(group.id)}
                      className="rounded-lg bg-dark-700 p-2 text-dark-300 transition-colors hover:bg-error-500/20 hover:text-error-400"
                      title={t('admin.promoGroups.actions.delete')}
                      disabled={group.is_default}
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Delete Confirmation */}
      {canDelete && deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-dark-950/60"
            onClick={() => setDeleteConfirm(null)}
            aria-hidden="true"
          />
          <div
            ref={deleteDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="promo-group-delete-title"
            tabIndex={-1}
            className="relative w-full max-w-sm rounded-xl bg-dark-800 p-6"
          >
            <h3 id="promo-group-delete-title" className="mb-2 text-lg font-semibold text-dark-100">
              {t('admin.promoGroups.confirm.title')}
            </h3>
            <p className="mb-6 text-dark-400">{t('admin.promoGroups.confirm.text')}</p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 text-dark-300 transition-colors hover:text-dark-100"
              >
                {t('admin.promoGroups.confirm.cancel')}
              </button>
              <button
                onClick={() => deleteMutation.mutate(deleteConfirm)}
                className="rounded-lg bg-error-500 px-4 py-2 text-white transition-colors hover:bg-error-600"
              >
                {t('admin.promoGroups.confirm.delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
