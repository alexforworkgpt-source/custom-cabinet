import { subscriptionCopyId, subscriptionLabel } from '@/utils/subscriptionLabel';
import type { SubscriptionListItem, PurchaseOptions, Subscription, Tariff } from '../../../types';
import { needsTariff } from '@/utils/legacySubscription';

/**
 * Что делает нажатие на тариф.
 *
 * Решение принимается до запроса цены и перехода к оплате.
 */
export type TariffActionKind =
  /** Текущий посуточный тариф: продлевать нечего, списание идёт само. */
  | 'current-daily'
  /** Текущий тариф: продлеваем его же. */
  | 'extend'
  /** Старая подписка без тарифа: тариф надевается на неё. */
  | 'moveToTariff'
  /** Смена тарифа с пересчётом остатка. */
  | 'switch'
  /**
   * Мультитариф, витрина без выбранной подписки, тариф у человека уже есть:
   * спросить, продлить имеющуюся подписку (какую) или купить ещё одну.
   */
  | 'chooseCopy'
  /** Обычная покупка. */
  | 'purchase';

export interface TariffActionInput {
  tariff: Pick<Tariff, 'id' | 'is_current' | 'is_purchased'>;
  subscription: Subscription | null;
  purchaseOptions: PurchaseOptions | undefined;
  isTariffsMode: boolean;
  isMultiTariff: boolean;
  subscriptionId?: number;
}

export function renewableCopies(tariff: Tariff, subscriptions: SubscriptionListItem[]) {
  return subscriptions
    .filter(
      (item) =>
        item.tariff_id === tariff.id &&
        !item.is_trial &&
        (item.status === 'active' || item.status === 'limited'),
    )
    .map(({ id, end_date, tariff_name }) => ({
      id,
      end_date,
      label: subscriptionLabel(tariff_name || tariff.name, subscriptionCopyId(id, subscriptions)),
    }));
}

export function tariffCopiesEnabled(options: PurchaseOptions | undefined) {
  return options?.sales_mode === 'tariffs' && options.tariff_copies_enabled === true;
}

export function tariffAction({
  tariff,
  subscription,
  purchaseOptions,
  isTariffsMode,
  isMultiTariff,
  subscriptionId,
}: TariffActionInput): TariffActionKind {
  // Бэкенд без копий тарифа флага не шлёт — тогда купленные тарифы прячутся, как раньше.
  if (
    isMultiTariff &&
    subscriptionId === undefined &&
    tariff.is_purchased &&
    tariffCopiesEnabled(purchaseOptions)
  ) {
    return 'chooseCopy';
  }

  const isCurrent = Boolean(tariff.is_current) || tariff.id === subscription?.tariff_id;

  if (isCurrent) {
    return subscription?.is_daily ? 'current-daily' : 'extend';
  }

  if (needsTariff(subscription)) {
    return 'moveToTariff';
  }

  const options =
    isTariffsMode && purchaseOptions?.sales_mode === 'tariffs' ? purchaseOptions : undefined;
  const expired = options?.subscription_is_expired === true;
  // Бесплатный (0 ₽) исходный тариф: бэкенд запрещает пересчёт при смене
  // (free_tariff_cannot_switch), поэтому ведём обычной покупкой.
  const onFreeTariff = options?.subscription_on_free_tariff === true;

  const canSwitch =
    (!isMultiTariff || (subscriptionId !== undefined && subscriptionId === subscription?.id)) &&
    Boolean(subscription?.tariff_id) &&
    !subscription?.is_trial &&
    !expired &&
    !onFreeTariff &&
    Boolean(subscription?.is_active || subscription?.is_limited);

  return canSwitch ? 'switch' : 'purchase';
}
