import type { SubscriptionListItem } from '@/types';

type Identity = Pick<SubscriptionListItem, 'id' | 'tariff_id'>;

// Always use the entire account list, including copies ineligible for renewal.
export function subscriptionCopyId(id: number | undefined, list: readonly Identity[] = []) {
  const tariff = list.find((item) => item.id === id)?.tariff_id;
  return tariff != null && list.some((item) => item.tariff_id === tariff && item.id !== id)
    ? id
    : undefined;
}

export function subscriptionLabel(name: string, copyId?: number) {
  return copyId === undefined ? name : `${name} · #${copyId}`;
}

export function labeledSubscription<T extends { id: number; tariff_name?: string | null }>(
  item: T,
  list?: readonly Identity[],
): T {
  const copyId = subscriptionCopyId(item.id, list);
  return copyId && item.tariff_name
    ? { ...item, tariff_name: subscriptionLabel(item.tariff_name, copyId) }
    : item;
}

// Short account responses are already scoped to one tariff by the server.
export function accountChoiceLabels(name: string, allowed: readonly { id: number }[]) {
  return new Map(allowed.map(({ id }) => [id, subscriptionLabel(name, id)]));
}
