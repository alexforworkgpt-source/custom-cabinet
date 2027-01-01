import { useEffect } from 'react';
import { getApiErrorCode, getApiErrorMessage } from '@/utils/api-error';

export function tariffSelectionError(error: unknown) {
  const code = getApiErrorCode(error) ?? getApiErrorMessage(error, '');
  if (code === 'copy_requires_new_subscription' || code === 'subscription_tariff_mismatch')
    return 'subscription.copies.chooseAgain';
  if (code === 'max_subscriptions_reached' || code === 'Maximum number of subscriptions reached')
    return 'apiErrors.maxSubscriptionsReached';
  return undefined;
}

export function useTariffSelectionError(
  onInvalid: ((key: string) => void) | undefined,
  ...errors: unknown[]
) {
  const key = errors.map(tariffSelectionError).find(Boolean);
  useEffect(() => {
    if (key) onInvalid?.(key);
  }, [key, onInvalid]);
  return key;
}
