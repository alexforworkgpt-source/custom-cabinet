import { usePermissionStore } from '@/store/permissions';
import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { RaffleStatus } from '@/api/raffles';
import { AdminBackButton } from '@/components/admin/AdminBackButton';
import { cn } from '@/lib/utils';

const tones: Record<RaffleStatus, string> = {
  draft: 'bg-dark-500/20 text-dark-300',
  active: 'bg-success-500/15 text-success-400',
  frozen: 'bg-accent-500/15 text-accent-400',
  completed: 'bg-dark-500/20 text-dark-200',
  cancelled: 'bg-error-500/15 text-error-400',
};

export function RaffleStatusBadge({
  status,
  published,
}: {
  status: RaffleStatus;
  published?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className={cn('rounded px-2 py-0.5 text-xs', tones[status])}>
        {t(`raffle.status.${status}`)}
      </span>
      {published != null && (
        <span
          className={cn(
            'rounded px-2 py-0.5 text-xs',
            published ? 'bg-accent-500/15 text-accent-400' : 'bg-dark-500/20 text-dark-400',
          )}
        >
          {t(published ? 'admin.raffles.published' : 'admin.raffles.unpublished')}
        </span>
      )}
    </span>
  );
}

export function RaffleAdminHeader({
  raffleId,
  title,
  status,
  published,
}: {
  raffleId: number;
  title?: string;
  status?: RaffleStatus;
  published?: boolean;
}) {
  const { t } = useTranslation();
  const base = `/admin/raffles/${raffleId}`;
  const canDraw = usePermissionStore((state) => state.hasPermission('raffle:draw'));
  return (
    <div className="space-y-4">
      <div className="flex min-w-0 items-center gap-3">
        <AdminBackButton to="/admin/raffles" />
        <div className="min-w-0 space-y-1">
          <h1 className="break-words text-xl font-bold text-dark-100">{title ?? `#${raffleId}`}</h1>
          {status && <RaffleStatusBadge status={status} published={published} />}
        </div>
      </div>
      {canDraw && status && status !== 'draft' && status !== 'cancelled' && (
        <a href={`${base}/live`} target="_blank" rel="noopener" className="btn-secondary">
          {t('admin.raffles.openLive')}
        </a>
      )}
      <nav
        aria-label={t('admin.raffles.sections')}
        className="scrollbar-hide flex gap-1 overflow-x-auto rounded-xl bg-dark-800/30 p-1"
      >
        {(['settings', 'stats', 'participants', 'accruals', 'draw'] as const).map((tab) => (
          <NavLink
            key={tab}
            to={tab === 'settings' ? base : `${base}/${tab}`}
            end
            className={({ isActive }) =>
              cn(
                'shrink-0 whitespace-nowrap rounded-lg px-3 py-2.5 text-xs font-medium transition-colors sm:text-sm',
                isActive ? 'bg-dark-700/60 text-dark-100' : 'text-dark-400 hover:text-dark-300',
              )
            }
          >
            {t(`admin.raffles.tabs.${tab}`)}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
