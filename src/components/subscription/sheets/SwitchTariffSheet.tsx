import { SwitchTariffComparison, type CurrentLimits } from './SwitchTariffComparison';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useIsMutating, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { subscriptionApi } from '../../../api/subscription';
import { getApiErrorCode } from '@/utils/api-error';
import { getLocalizedApiErrorMessage } from '@/utils/api-error-display';
import { useCurrency } from '../../../hooks/useCurrency';
import { usePromoDiscount } from '../../../hooks/usePromoDiscount';
import { getDailyPriceQuote } from '../../../utils/pricing';
import InsufficientBalancePrompt from '../../InsufficientBalancePrompt';
import type { Tariff } from '../../../types';
import { Skeleton, SkeletonGroup } from '../../ui/skeleton';

// ──────────────────────────────────────────────────────────────────
// SwitchTariffSheet
//
// Inline preview + confirm of a tariff switch on an existing
// subscription. Self-owns:
//   - the previewTariffSwitch query
//   - the switchTariff mutation
//   - the auto-scroll-into-view effect
//
// The parent keeps the `switchTariffId` selection state because the
// trigger lives on a tariff card inside TariffPickerGrid. When the
// backend reports `subscription_expired` (the user's subscription
// lapsed while the modal was open), the sheet hands off to the
// parent via `onExpiredFallback(tariff)`, which opens the regular
// TariffPurchaseForm instead of attempting another switch.
// ──────────────────────────────────────────────────────────────────

// The backend rejects a switch that must instead go through the purchase flow:
// the subscription lapsed (`subscription_expired`), it is a trial that has no
// paid value to prorate and would otherwise be handed a full target period
// (`trial_cannot_switch`, bug #629889), or it sits on a free 0₽ tariff whose
// spammed/gifted remainder must reset rather than be prorated and carried
// (`free_tariff_cannot_switch`, TARIFF_SWITCH_RESET_FREE_DAYS). All arrive as
// detail.code + use_purchase_flow=true; some payloads use the legacy
// `error_code` key, so we accept either.
function shouldUsePurchaseFlow(error: unknown): boolean {
  if (!(error instanceof AxiosError)) return false;
  const detail = error.response?.data?.detail as
    | { code?: string; error_code?: string; use_purchase_flow?: boolean }
    | undefined;
  if (!detail || typeof detail !== 'object') return false;
  const code = detail.code ?? detail.error_code;
  return (
    (code === 'subscription_expired' ||
      code === 'trial_cannot_switch' ||
      code === 'free_tariff_cannot_switch') &&
    detail.use_purchase_flow === true
  );
}

export interface SwitchTariffSheetProps {
  current?: CurrentLimits;
  open: boolean;
  tariffId: number | null;
  subscriptionId: number | undefined;
  tariffs: Tariff[];
  onClose: () => void;
  onExpiredFallback: (tariff: Tariff) => void;
}

export function SwitchTariffSheet(props: SwitchTariffSheetProps) {
  if (!props.open || !props.tariffId) return null;
  return <SwitchTerms key={JSON.stringify([props.subscriptionId, props.tariffId])} {...props} />;
}

function SwitchTerms({
  current,
  open,
  tariffId,
  subscriptionId,
  tariffs,
  onClose,
  onExpiredFallback,
}: SwitchTariffSheetProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { formatAmount, currencySymbol } = useCurrency();
  const { activeDiscount } = usePromoDiscount();
  const ref = useRef<HTMLDivElement>(null);

  const formatPrice = (kopeks: number) =>
    kopeks === 0
      ? t('subscription.free', 'Бесплатно')
      : `${formatAmount(kopeks / 100)} ${currencySymbol}`;

  const {
    data: switchPreview,
    isFetching: switchPreviewLoading,
    refetch,
    isError: previewFailed,
    error: previewError,
  } = useQuery({
    queryKey: ['tariff-switch-preview', tariffId, subscriptionId],
    queryFn: async () => {
      if (!tariffId) throw new Error('Tariff ID is required');
      const quote = await subscriptionApi.previewTariffSwitch(tariffId, subscriptionId);
      if (quote.new_tariff_id !== tariffId) throw new Error('Tariff mismatch');
      return quote;
    },
    enabled: open && !!tariffId,
    retry: false,
    refetchOnMount: 'always',
  });

  const mutationKey = ['tariff-switch', subscriptionId];
  const pending = useIsMutating({ mutationKey }) > 0;
  const switchMutation = useMutation({
    mutationKey,
    mutationFn: (id: number) => {
      if (!switchPreview || previewFailed || switchPreviewLoading)
        throw new Error('Missing switch preview');
      return subscriptionApi.switchTariff(id, subscriptionId, {
        upgradeCostKopeks: switchPreview.upgrade_cost_kopeks,
        deviceLimit: switchPreview.new_device_limit,
      });
    },
    onSuccess: () => {
      for (const key of ['subscription', 'subscriptions-list', 'device-price']) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      for (const key of ['devices', 'renewal-options', 'device-reduction-info']) {
        void queryClient.invalidateQueries({ queryKey: [key, subscriptionId] });
      }
      queryClient.invalidateQueries({ queryKey: ['purchase-options', subscriptionId] });
    },
  });
  // These callbacks belong to the currently visible selection only.
  const confirm = () => {
    if (!tariffId || pending || !switchPreview?.can_switch || previewFailed || switchPreviewLoading)
      return;
    switchMutation.mutate(tariffId, {
      onSuccess: () => {
        onClose();
        navigate('/subscriptions', { replace: true });
      },
      onError: async (error: unknown) => {
        if (getApiErrorCode(error) === 'switch_terms_changed') {
          await refetch();
          return;
        }
        // Backend signal: this subscription can't be switched (it lapsed, or it's
        // a trial). Hand the selected tariff back to the parent so it opens the
        // regular purchase form instead.
        if (shouldUsePurchaseFlow(error)) {
          const targetTariff = tariffs.find((tariff) => tariff.id === tariffId);
          if (targetTariff) {
            onClose();
            onExpiredFallback(targetTariff);
            queryClient.invalidateQueries({ queryKey: ['purchase-options', subscriptionId] });
          }
        }
      },
    });
  };

  // Smoothly scroll the panel into view when opened.
  useEffect(() => {
    if (open && ref.current) {
      const timer = setTimeout(() => {
        ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [open]);

  if (!open || !tariffId) return null;

  return (
    <div ref={ref} className="mb-6 space-y-4 rounded-xl bg-dark-800/50 p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-medium text-dark-100">{t('subscription.switchTariff.title')}</h3>
        <button
          onClick={onClose}
          className="text-sm text-dark-400 hover:text-dark-200"
          aria-label={t('common.close', 'Close')}
        >
          ✕
        </button>
      </div>

      {getApiErrorCode(switchMutation.error) === 'switch_terms_changed' && (
        <p role="alert" className="text-sm text-warning-400">
          {getLocalizedApiErrorMessage(switchMutation.error, t('apiErrors.switchTermsChanged'), t)}
        </p>
      )}
      {switchPreviewLoading ? (
        <SkeletonGroup className="space-y-3">
          <Skeleton variant="card" count={3} className="h-16" />
        </SkeletonGroup>
      ) : previewFailed ? (
        <p role="alert" className="text-sm text-error-400">
          {getLocalizedApiErrorMessage(
            previewError,
            t('subscription.switchTariff.previewError'),
            t,
          )}
        </p>
      ) : (
        switchPreview &&
        (() => {
          const targetTariff = tariffs.find((tariff) => tariff.id === tariffId);
          const dailyPrice = targetTariff
            ? (getDailyPriceQuote(targetTariff, activeDiscount)?.price ?? 0)
            : 0;
          const isDailyTariff = dailyPrice > 0;

          return (
            <>
              <div className="space-y-2 text-sm">
                <SwitchTariffComparison
                  formatPrice={formatPrice}
                  current={current?.id === subscriptionId ? current : undefined}
                  target={targetTariff}
                  quote={switchPreview}
                  daily={isDailyTariff}
                />
                <div className="flex justify-between text-dark-300">
                  <span>{t('subscription.switchTariff.remainingDays')}</span>
                  <span>{switchPreview.remaining_days}</span>
                </div>
              </div>

              {isDailyTariff && (
                <div className="rounded-lg border border-accent-500/30 bg-accent-500/10 p-3 text-center">
                  <div className="text-sm text-dark-300">
                    {t('subscription.switchTariff.dailyPayment')}
                  </div>
                  <div className="text-lg font-bold text-accent-400">{formatPrice(dailyPrice)}</div>
                  <div className="mt-1 text-xs text-dark-400">
                    {t('subscription.switchTariff.dailyChargeDescription')}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between border-t border-dark-700/50 pt-3">
                <div>
                  <span className="font-medium text-dark-100">
                    {t('subscription.switchTariff.upgradeCost')}
                  </span>
                  {switchPreview.discount_percent && switchPreview.discount_percent > 0 && (
                    <span className="ml-2 inline-block rounded-full bg-success-500/20 px-2 py-0.5 text-xs font-medium text-success-400">
                      -{switchPreview.discount_percent}%
                    </span>
                  )}
                </div>
                <div className="text-right">
                  {switchPreview.discount_percent &&
                    switchPreview.discount_percent > 0 &&
                    switchPreview.base_upgrade_cost_kopeks &&
                    switchPreview.base_upgrade_cost_kopeks > 0 && (
                      <span className="mr-2 text-sm text-dark-500 line-through">
                        {formatPrice(switchPreview.base_upgrade_cost_kopeks)}
                      </span>
                    )}
                  <span
                    className={`text-lg font-bold ${switchPreview.upgrade_cost_kopeks === 0 ? 'text-success-400' : 'text-accent-400'}`}
                  >
                    {switchPreview.upgrade_cost_kopeks === 0
                      ? `0 ${currencySymbol}`
                      : switchPreview.upgrade_cost_label}
                  </span>
                </div>
              </div>

              {!switchPreview.has_enough_balance && switchPreview.upgrade_cost_kopeks > 0 && (
                <InsufficientBalancePrompt
                  missingAmountKopeks={switchPreview.missing_amount_kopeks}
                  compact
                />
              )}

              <button
                onClick={confirm}
                disabled={
                  pending ||
                  !switchPreview.can_switch ||
                  getApiErrorCode(switchMutation.error) === 'paid_to_free_switch_blocked'
                }
                className="btn-primary w-full py-2.5"
              >
                {pending ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  </span>
                ) : (
                  t('subscription.switchTariff.switch')
                )}
              </button>

              {switchMutation.isError &&
                (() => {
                  // Suppress the toast when the purchase-flow fallback already
                  // triggered (expired / trial): the parent is now showing the
                  // regular purchase form, so the raw axios message would mislead.
                  if (
                    getApiErrorCode(switchMutation.error) === 'switch_terms_changed' ||
                    shouldUsePurchaseFlow(switchMutation.error)
                  ) {
                    return null;
                  }
                  return (
                    <div className="mt-3 text-center text-sm text-error-400">
                      {getLocalizedApiErrorMessage(switchMutation.error, t('common.error'), t)}
                    </div>
                  );
                })()}
            </>
          );
        })()
      )}
    </div>
  );
}
