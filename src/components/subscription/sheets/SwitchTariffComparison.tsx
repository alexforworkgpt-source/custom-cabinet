import { subscriptionLabel } from '@/utils/subscriptionLabel';
import { useTranslation } from 'react-i18next';
import type { subscriptionApi } from '@/api/subscription';
import type { Subscription, Tariff } from '@/types';
import { tariffTrafficLabel } from '@/utils/tariffTrafficLabel';

type Preview = Awaited<ReturnType<typeof subscriptionApi.previewTariffSwitch>>;
export type CurrentLimits = Pick<Subscription, 'id' | 'traffic_limit_gb' | 'device_limit'> & {
  copyId?: number;
};

export function SwitchTariffComparison({
  current,
  target,
  quote,
  daily,
  formatPrice,
}: {
  current?: CurrentLimits;
  target?: Tariff;
  quote: Preview;
  daily: boolean;
  formatPrice: (kopeks: number) => string;
}) {
  const { t } = useTranslation();
  const before = quote.current_device_limit ?? current?.device_limit;
  const after = quote.new_device_limit ?? target?.device_limit;
  const traffic = quote.new_traffic_limit_gb ?? target?.traffic_limit_gb;
  const kept = quote.kept_traffic_gb ?? 0;
  const extra = quote.extra_devices ?? 0;
  const includesAddons = !daily && quote.new_device_limit != null;
  const column = (name: string | null, gb?: number, devices?: number, changed = false) => (
    <div className="min-w-0 space-y-2 break-words">
      <div className="text-xs text-dark-400">
        {t(changed ? 'subscription.switchTariff.after' : 'subscription.switchTariff.now')}
      </div>
      <div className={changed ? 'font-medium text-accent-400' : 'font-medium text-dark-100'}>
        {name || '—'}
      </div>
      <div>
        <div className="text-xs text-dark-400">{t('subscription.traffic')}</div>
        <div>{gb == null ? '—' : tariffTrafficLabel(gb, t)}</div>
      </div>
      <div>
        <div className="text-xs text-dark-400">{t('subscription.devices')}</div>
        <div>
          {devices == null
            ? '—'
            : devices === 0
              ? t('subscription.unlimited')
              : t('subscription.devices', { count: devices })}
        </div>
      </div>
    </div>
  );
  return (
    <div className="space-y-3 text-sm text-dark-300">
      <div className="grid grid-cols-2 gap-3">
        {column(
          subscriptionLabel(quote.current_tariff_name || '—', current?.copyId),
          current?.traffic_limit_gb,
          before,
        )}
        {column(quote.new_tariff_name, traffic, after, true)}
      </div>
      {quote.new_device_limit == null && (
        <p className="text-xs text-dark-400">{t('subscription.switchTariff.newLimits')}</p>
      )}
      {includesAddons && kept > 0 && traffic != null && traffic > 0 && (
        <p>{t('subscription.switchTariff.keptTraffic', { gb: kept })}</p>
      )}
      {includesAddons && extra > 0 && (
        <p>{t('subscription.switchTariff.keptDevices', { devices: extra })}</p>
      )}
      {includesAddons && before != null && after != null && after > 0 && before > after && (
        <p className="text-warning-400">
          {t('subscription.switchTariff.fewerDevices', { from: before, to: after })}
        </p>
      )}
      {includesAddons &&
        extra > 0 &&
        quote.extra_devices_cost_kopeks != null &&
        quote.extra_devices_cost_kopeks > 0 && (
          <p>
            {t('subscription.switchTariff.devicesIncluded', {
              amount: formatPrice(quote.extra_devices_cost_kopeks),
            })}
          </p>
        )}
      {includesAddons && extra > 0 && quote.extra_devices_cost_kopeks === 0 && (
        <p>{t('subscription.switchTariff.extraDevicesLater')}</p>
      )}
    </div>
  );
}
