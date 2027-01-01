import { Button } from '@/components/primitives/Button';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownIcon, ArrowUpIcon } from '@/components/icons';
import type {
  UserDetailResponse,
  UserSubscriptionInfo,
  PanelSyncStatusResponse,
} from '../../../api/adminUsers';
import { panelSyncRows } from './panelSyncRows';

// ──────────────────────────────────────────────────────────────────
// Sync tab — compares bot DB vs panel data, offers a 2-way push
// ──────────────────────────────────────────────────────────────────

export interface SyncTabProps {
  user: UserDetailResponse;
  syncStatus: PanelSyncStatusResponse | null;
  userSubscriptions: UserSubscriptionInfo[];
  activeSubscriptionId: number | null;
  onActiveSubscriptionChange: (id: number | null) => void;
  actionLoading: boolean;
  syncFailed?: boolean;
  onSyncFromPanel: (allowUnconfirmedEmail?: boolean) => void;
  onSyncToPanel: () => void;
  locale: string;
}

function ConfirmBinding({
  user,
  actionLoading,
  onSyncFromPanel,
}: Pick<SyncTabProps, 'user' | 'actionLoading' | 'onSyncFromPanel'>) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="space-y-3 rounded-xl border border-warning-500/30 bg-warning-500/10 p-4">
      <p role="alert" className="text-sm text-warning-400">
        {t('admin.syncUnconfirmedEmailWarning')}
      </p>
      <div className="break-all text-sm text-dark-100">
        #{user.id} · {user.email}
      </div>
      {confirming ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={actionLoading}
            onClick={() => {
              setConfirming(false);
              onSyncFromPanel(true);
            }}
          >
            {t('common.confirm')}
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="secondary"
          disabled={actionLoading || !user.email}
          onClick={() => setConfirming(true)}
        >
          {t('admin.syncBindAnyway')}
        </Button>
      )}
    </div>
  );
}

export function SyncTab({
  user,
  syncStatus,
  syncFailed,
  userSubscriptions,
  activeSubscriptionId,
  onActiveSubscriptionChange,
  actionLoading,
  onSyncFromPanel,
  onSyncToPanel,
  locale,
}: SyncTabProps) {
  const { t } = useTranslation();
  const requiresConsent = syncStatus?.matched_by_unconfirmed_email;
  const comparisonRows = syncStatus ? panelSyncRows(syncStatus) : [];
  const hasRealDifferences = comparisonRows.some((row) => row.differs);
  const hasGraceOverlay = comparisonRows.some((row) => row.byGrace);

  return (
    <div className="space-y-4">
      {/* Subscription selector for multi-tariff */}
      {userSubscriptions.length > 1 && (
        <div className="rounded-xl bg-dark-800/50 p-4">
          <div className="mb-2 text-sm text-dark-400">
            {t('admin.users.detail.sync.selectSubscription')}
          </div>
          <select
            value={activeSubscriptionId || ''}
            onChange={(e) => onActiveSubscriptionChange(Number(e.target.value) || null)}
            className="w-full rounded-lg border border-dark-600 bg-dark-700 px-3 py-2 text-sm text-dark-100"
          >
            {userSubscriptions.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.tariff_name || `#${sub.id}`} — {sub.status}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Sync status */}
      {syncFailed && (
        <p role="alert" className="text-sm text-error-400">
          {t('admin.syncFailed')}
        </p>
      )}
      {syncStatus && !syncFailed && !requiresConsent && (
        <div
          className={`rounded-xl border p-4 ${hasRealDifferences ? 'border-warning-500/30 bg-warning-500/10' : hasGraceOverlay ? 'border-accent-500/30 bg-accent-500/10' : 'border-success-500/30 bg-success-500/10'}`}
        >
          <div className="mb-3 flex items-center gap-2">
            {hasRealDifferences ? (
              <span className="font-medium text-warning-400">
                {t('admin.users.detail.sync.hasDifferences')}
              </span>
            ) : hasGraceOverlay ? (
              <span className="font-medium text-accent-400">
                {t('admin.users.detail.sync.graceOverlay')}
              </span>
            ) : (
              <span className="font-medium text-success-400">
                {t('admin.users.detail.sync.synced')}
              </span>
            )}
          </div>

          {comparisonRows.some((row) => row.differs || row.byGrace) && (
            <div className="mb-3 space-y-1">
              {comparisonRows
                .filter((row) => row.differs || row.byGrace)
                .map((row) => (
                  <div
                    key={row.key}
                    className={`text-xs ${row.byGrace ? 'text-accent-300' : 'text-dark-300'}`}
                  >
                    • {t(`admin.users.detail.sync.rows.${row.key}`)}
                    {row.byGrace ? ` — ${t('admin.users.detail.sync.byGrace')}` : ''}
                  </div>
                ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <div className="mb-2 text-xs text-dark-500">{t('admin.users.detail.sync.bot')}</div>
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-dark-400">{t('admin.users.detail.sync.statusLabel')}:</span>
                  <span className="text-dark-200">{syncStatus.bot_subscription_status || '-'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dark-400">{t('admin.users.detail.sync.until')}:</span>
                  <span className="text-dark-200">
                    {syncStatus.bot_subscription_end_date
                      ? new Date(syncStatus.bot_subscription_end_date).toLocaleDateString(locale)
                      : '-'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dark-400">{t('admin.users.detail.sync.traffic')}:</span>
                  <span className="text-dark-200">
                    {syncStatus.bot_traffic_used_gb.toFixed(2)} {t('common.units.gb')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dark-400">{t('admin.users.detail.sync.devices')}:</span>
                  <span className="text-dark-200">{syncStatus.bot_device_limit}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dark-400">{t('admin.users.detail.sync.squads')}:</span>
                  <span className="text-dark-200">{syncStatus.bot_squads?.length || 0}</span>
                </div>
              </div>
            </div>
            <div>
              <div className="mb-2 text-xs text-dark-500">{t('admin.users.detail.sync.panel')}</div>
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-dark-400">{t('admin.users.detail.sync.statusLabel')}:</span>
                  <span className="text-dark-200">{syncStatus.panel_status || '-'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dark-400">{t('admin.users.detail.sync.until')}:</span>
                  <span className="text-dark-200">
                    {syncStatus.panel_expire_at
                      ? new Date(syncStatus.panel_expire_at).toLocaleDateString(locale)
                      : '-'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dark-400">{t('admin.users.detail.sync.traffic')}:</span>
                  <span className="text-dark-200">
                    {syncStatus.panel_traffic_used_gb.toFixed(2)} {t('common.units.gb')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dark-400">{t('admin.users.detail.sync.devices')}:</span>
                  <span className="text-dark-200">{syncStatus.panel_device_limit}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dark-400">{t('admin.users.detail.sync.squads')}:</span>
                  <span className="text-dark-200">{syncStatus.panel_squads?.length || 0}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Panel identity */}
      <div className="rounded-xl bg-dark-800/50 p-4">
        {syncStatus?.subscription_tariff_name && (
          <div className="mb-2 text-xs text-dark-500">{syncStatus.subscription_tariff_name}</div>
        )}
        <div className="mb-1 text-sm text-dark-400">Remnawave ID</div>
        <div className="break-all font-mono text-sm text-dark-100">
          {/* Remnawave 3.0.0 identifies a panel user by a numeric id, so 0 is not
              a valid id but ?? would still render it — check for null explicitly. */}
          {syncStatus?.remnawave_id ?? user.remnawave_id ?? t('admin.users.detail.sync.notLinked')}
        </div>
      </div>

      {requiresConsent && (
        <ConfirmBinding
          key={JSON.stringify([
            user.id,
            user.email,
            activeSubscriptionId,
            syncStatus.subscription_id,
            syncStatus.remnawave_id,
          ])}
          user={user}
          actionLoading={actionLoading}
          onSyncFromPanel={onSyncFromPanel}
        />
      )}
      {/* Sync buttons */}
      <div className={requiresConsent ? 'grid gap-3' : 'grid grid-cols-2 gap-3'}>
        {!requiresConsent && (
          <button
            onClick={() => onSyncFromPanel()}
            disabled={actionLoading || !syncStatus}
            className="flex flex-col items-center justify-center gap-2 rounded-xl border border-accent-500/30 bg-accent-500/10 p-4 text-accent-400 transition-all hover:bg-accent-500/20 disabled:opacity-50"
          >
            <ArrowDownIcon className={`h-6 w-6 ${actionLoading ? 'animate-pulse' : ''}`} />
            <span className="text-center text-xs font-medium">
              {t('admin.users.detail.sync.fromPanel')}
            </span>
          </button>
        )}
        <button
          onClick={onSyncToPanel}
          disabled={actionLoading || !syncStatus}
          className="flex flex-col items-center justify-center gap-2 rounded-xl border border-accent-500/30 bg-accent-500/10 p-4 text-accent-400 transition-all hover:bg-accent-500/20 disabled:opacity-50"
        >
          <ArrowUpIcon className={`h-6 w-6 ${actionLoading ? 'animate-pulse' : ''}`} />
          <span className="text-center text-xs font-medium">
            {t('admin.users.detail.sync.toPanel')}
          </span>
        </button>
      </div>
    </div>
  );
}
