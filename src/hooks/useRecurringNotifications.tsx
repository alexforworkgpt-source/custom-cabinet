import { shouldNotifyRecurring } from '@/utils/paymentNotices';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import type { WSMessage } from './useWebSocket';
import { useToast } from '@/components/Toast';
import { useAuthStore } from '@/store/auth';
import { useCurrency } from './useCurrency';

const PROVIDER_RECURRING = {
  cashera: { name: 'Cashera', queryKey: 'cashera-recurring' },
  lava: { name: 'Lava', queryKey: 'lava-recurring' },
} as const;

const RECURRING_TOASTS = {
  activated: { key: 'activated', type: 'success', icon: '🔁', duration: 8000 },
  confirmed: { key: 'confirmed', type: 'success', icon: '🔁', duration: 8000 },
  failed: { key: 'failed', type: 'error', icon: '❌', duration: 10000 },
  past_due: { key: 'pastDue', type: 'warning', icon: '⚠️', duration: 10000 },
  cancelled: { key: 'cancelled', type: 'warning', icon: '🔕', duration: 8000 },
} as const;

export function useRecurringNotifications() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const owner = useAuthStore((state) => state.user?.id);
  const refreshUser = useAuthStore((state) => state.refreshUser);
  const { formatAmount, currencySymbol } = useCurrency();
  const refreshSubscriptions = () => {
    queryClient.invalidateQueries({
      predicate: (query) => Array.isArray(query.queryKey) && query.queryKey[0] === 'subscription',
    });
    queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
  };
  return (message: WSMessage) => {
    const { type } = message;
    const amount =
      message.amount_rubles ??
      (message.amount_kopeks == null ? undefined : message.amount_kopeks / 100);
    const notify = (provider: string, kind: string) =>
      shouldNotifyRecurring(queryClient, owner, provider, message.subscription_id, kind, amount);
    if (type === 'payhot_recurring.updated') {
      // Sent when a PayHot charge has been accepted. `status` is the state of
      // the recurring agreement, not of the charge: REVIEW (refund check) and
      // FAILED (binding failed) are not reported as a successful auto-payment.
      const agreementStatus = String(message.status ?? '').toUpperCase();
      if (agreementStatus === 'CANCELLED' || agreementStatus === 'PAST_DUE') {
        const key = agreementStatus === 'CANCELLED' ? 'cancelled' : 'pastDue';
        const params = { provider: 'HOT Pay' };
        if (notify('payhot', key))
          showToast({
            type: 'warning',
            title: t(`wsNotifications.providerRecurring.${key}Title`, params),
            message: t(`wsNotifications.providerRecurring.${key}Message`, params),
            duration: 8000,
          });
      } else if (agreementStatus === 'ACTIVE' && notify('payhot', 'confirmed')) {
        showToast({
          type: 'success',
          title: t('wsNotifications.payhotRecurring.chargedTitle'),
          message:
            amount != null
              ? t('wsNotifications.payhotRecurring.chargedAmountMessage', {
                  amount: formatAmount(amount),
                  currency: currencySymbol,
                })
              : t('wsNotifications.payhotRecurring.chargedMessage'),
          icon: <span className="text-lg">🔁</span>,
          onClick: () => navigate('/subscriptions'),
          duration: 8000,
        });
      }
      queryClient.invalidateQueries({ queryKey: ['payhot-recurring'] });
      refreshSubscriptions();
      queryClient.invalidateQueries({ queryKey: ['balance'] });
      return true;
    }

    // Cashera / Lava recurring events: `<provider>_recurring.<kind>`
    const recurringMatch =
      /^(cashera|lava)_recurring\.(activated|confirmed|failed|past_due|cancelled)$/.exec(type);
    if (recurringMatch) {
      const [, providerKey, kind] = recurringMatch;
      const provider = PROVIDER_RECURRING[providerKey as keyof typeof PROVIDER_RECURRING];
      const toast = RECURRING_TOASTS[kind as keyof typeof RECURRING_TOASTS];
      const params = {
        provider: provider.name,
        amount: amount == null ? undefined : formatAmount(amount),
        currency: currencySymbol,
      };
      // A failed charge on an agreement the user already cancelled (e.g. an
      // expired invoice) is routine: refresh the data without an error toast.
      const status = String(message.status ?? '').toUpperCase();
      const silent =
        (kind === 'failed' && status === 'CANCELLED') ||
        (toast.type === 'success' &&
          ['CANCELLED', 'CANCELED', 'FAILED', 'REVIEW', 'PAST_DUE'].includes(status));
      if (!silent && notify(providerKey, kind)) {
        showToast({
          type: toast.type,
          title: t(`wsNotifications.providerRecurring.${toast.key}Title`, params),
          message:
            kind === 'confirmed' && amount == null
              ? t('wsNotifications.providerRecurring.confirmedNoAmount', params)
              : t(`wsNotifications.providerRecurring.${toast.key}Message`, params),
          icon: <span className="text-lg">{toast.icon}</span>,
          onClick: () => navigate('/subscriptions'),
          duration: toast.duration,
        });
      }
      queryClient.invalidateQueries({
        queryKey:
          message.subscription_id != null
            ? [provider.queryKey, message.subscription_id]
            : [provider.queryKey],
      });
      refreshSubscriptions();
      if (kind === 'confirmed' || kind === 'activated') {
        refreshUser();
      }
      return true;
    }

    return false;
  };
}
