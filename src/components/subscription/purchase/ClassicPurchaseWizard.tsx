import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { canConfigureExpiredClassic } from '../../../utils/legacySubscription';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { subscriptionApi } from '../../../api/subscription';
import { useCurrency } from '../../../hooks/useCurrency';
import { usePromoDiscount } from '../../../hooks/usePromoDiscount';
import { useClassicPurchasePreview } from '../../../hooks/useClassicPurchasePreview';
import { formatTraffic } from '../../../utils/formatTraffic';
import { getMonthlyPriceKopeks } from '../../../utils/pricing';
import { PeriodCardContent } from '../PeriodCardContent';
import { useCloseOnSuccessNotification } from '../../../store/successNotification';
import {
  getErrorMessage,
  getSavedCartTopUpPath,
  type PurchaseStep,
} from '../../../utils/subscriptionHelpers';
import { CheckIcon, InfinityIcon } from '../../icons';
import { ClassicPurchaseStepHeader } from './ClassicPurchaseStepHeader';
import {
  getClassicDefaultPeriod,
  getClassicPurchaseSteps,
  getClassicServers,
} from './classicPurchaseSteps';
import { PurchaseOrderSummary, PurchaseOrderSummarySkeleton } from './PurchaseOrderSummary';
import { PurchaseFundingNotice } from './PurchaseFundingNotice';
import Twemoji from 'react-twemoji';
import type {
  ClassicPurchaseOptions,
  PeriodOption,
  PurchaseSelection,
  Subscription,
} from '../../../types';

const optionClassName = (selected: boolean) =>
  `bento-card-hover period-option animate-none relative flex min-w-0 flex-col !p-3 text-start light:border-2 sm:!p-4 ${
    selected ? 'bento-card-glow border-accent-500 light:!border-accent-500' : ''
  }`;

// ──────────────────────────────────────────────────────────────────
// ClassicPurchaseWizard
//
// The classic-mode (non-tariff) purchase flow: a step wizard with
// period → traffic (optional) → servers (when >1) → devices
// (optional) → confirm. Self-owns:
//   - the preview query and confirmed summary via useClassicPurchasePreview
//   - the submitPurchase mutation
//   - all six pieces of wizard state (currentStep, selectedPeriod,
//     selectedTraffic, selectedServers, selectedDevices, showForm)
//   - the steps memo + currentSelection memo
//   - the init effect that seeds defaults from classicOptions.selection
//   - useCloseOnSuccessNotification (resets form + step on global
//     success notification)
//
// Parent only supplies the loaded options and the subscription
// context. Replaces ~411 lines of inline JSX in SubscriptionPurchase.
// ──────────────────────────────────────────────────────────────────

export interface ClassicPurchaseWizardProps {
  classicOptions: ClassicPurchaseOptions;
  subscription: Subscription | null;
  subscriptionId: number | undefined;
  allowExpiredConfiguration?: boolean;
}

export function ClassicPurchaseWizard({
  classicOptions,
  subscription,
  subscriptionId,
  allowExpiredConfiguration = false,
}: ClassicPurchaseWizardProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { formatAmount, formatPositive, currencySymbol, isRussian, isRatesPending } = useCurrency();
  const { applyPromoDiscount, isPending: isDiscountPending } = usePromoDiscount();
  const isCurrencyPending = !isRussian && isRatesPending;
  const pricesLoading = isDiscountPending || isCurrencyPending;
  const hasPaidSubscription =
    !!subscription &&
    !subscription.is_trial &&
    !(
      allowExpiredConfiguration &&
      subscriptionId === subscription.id &&
      canConfigureExpiredClassic(subscription)
    );

  const formatPrice = (kopeks: number) =>
    kopeks === 0
      ? t('subscription.free', 'Бесплатно')
      : `${formatAmount(kopeks / 100)} ${currencySymbol}`;
  const formatCtaPrice = (kopeks: number) =>
    kopeks === 0
      ? t('subscription.free', 'Бесплатно')
      : `${formatAmount(kopeks / 100)} ${currencySymbol}`;

  // Wizard state
  const [currentStep, setCurrentStep] = useState<PurchaseStep>('period');
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodOption | null>(
    () => getClassicDefaultPeriod(classicOptions) ?? null,
  );
  const [selectedTraffic, setSelectedTraffic] = useState<number | null>(
    classicOptions.selection.traffic_value,
  );
  const [selectedServers, setSelectedServers] = useState<string[]>(() => {
    const availableServers = getClassicServers(selectedPeriod, subscription?.is_trial);
    if (availableServers.length === 1) return [availableServers[0].uuid];
    const availableServerUuids = new Set(availableServers.map((server) => server.uuid));
    return classicOptions.selection.servers.filter((uuid) => availableServerUuids.has(uuid));
  });
  const [selectedDevices, setSelectedDevices] = useState(classicOptions.selection.devices);
  const [showPurchaseForm, setShowPurchaseForm] = useState(true);
  const purchaseInFlightRef = useRef(false);

  // Global success-notification handler — resets back to the closed,
  // period-step state. Mirrors the parent's old handleCloseAllModals
  // contract for this flow.
  useCloseOnSuccessNotification(() => {
    setShowPurchaseForm(false);
    setCurrentStep('period');
  });

  const getAvailableServers = useCallback(
    (period: PeriodOption | null | undefined) => getClassicServers(period, subscription?.is_trial),
    [subscription?.is_trial],
  );
  const steps = getClassicPurchaseSteps(selectedPeriod, subscription?.is_trial);

  const fixedTraffic =
    currentStep === 'period' && selectedPeriod?.traffic.selectable === false
      ? (selectedPeriod.traffic.current ?? selectedPeriod.traffic.default ?? selectedTraffic)
      : null;
  const currentStepIndex = steps.indexOf(currentStep);
  const isFirstStep = currentStepIndex === 0;
  const isLastStep = currentStepIndex === steps.length - 1;

  const currentSelection: PurchaseSelection = useMemo(
    () => ({
      period_id: selectedPeriod?.id,
      period_days: selectedPeriod?.period_days,
      traffic_value: selectedTraffic ?? undefined,
      servers: selectedServers,
      devices: selectedDevices,
    }),
    [selectedPeriod, selectedTraffic, selectedServers, selectedDevices],
  );

  const {
    data: preview,
    isFetching: previewLoading,
    isError: previewError,
    refetch: refetchPreview,
    summary,
  } = useClassicPurchasePreview(
    currentSelection,
    selectedPeriod,
    subscriptionId,
    showPurchaseForm && !hasPaidSubscription,
  );

  const summaryPreview = summary?.preview;
  const trafficGb = summary?.selection.traffic_value;
  const confirmedTraffic =
    trafficGb != null && trafficGb >= 0
      ? {
          label: t('subscription.stepTraffic'),
          value:
            trafficGb === 0
              ? t('subscription.unlimited')
              : formatTraffic(trafficGb, undefined, { trimTrailingZero: true }),
        }
      : undefined;
  const ctaPrice =
    summaryPreview && !previewError && !isCurrencyPending
      ? formatCtaPrice(summaryPreview.total_price_kopeks)
      : null;
  const previewTotalValue = summaryPreview
    ? formatPrice(summaryPreview.total_price_kopeks)
    : undefined;
  const previewOriginalTotalValue =
    summaryPreview?.original_price_kopeks &&
    summaryPreview.original_price_kopeks > summaryPreview.total_price_kopeks
      ? formatPrice(summaryPreview.original_price_kopeks)
      : null;
  const previewDiscountValue =
    summaryPreview?.original_price_kopeks &&
    summaryPreview.original_price_kopeks > summaryPreview.total_price_kopeks
      ? `−${formatCtaPrice(summaryPreview.original_price_kopeks - summaryPreview.total_price_kopeks)}`
      : summaryPreview?.discount_label;
  const selectedPeriodDetail = summary
    ? summary.period.months > 0
      ? t('subscription.months', { count: summary.period.months })
      : t('subscription.days', { count: summary.period.period_days })
    : undefined;

  const purchaseMutation = useMutation({
    mutationFn: () => {
      if (hasPaidSubscription) throw new Error('Use subscription renewal');
      return subscriptionApi.submitPurchase(currentSelection, subscriptionId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-options', subscriptionId] });
      queryClient.invalidateQueries({ queryKey: ['balance'] });
      queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
      navigate('/subscriptions', { replace: true });
    },
    onError: (error) => {
      const topUpPath = getSavedCartTopUpPath(
        error,
        preview?.missing_amount_kopeks,
        `${location.pathname}${location.search}`,
      );
      if (topUpPath) navigate(topUpPath);
    },
    onSettled: () => {
      purchaseInFlightRef.current = false;
    },
  });

  const submitPurchase = () => {
    if (
      hasPaidSubscription ||
      purchaseInFlightRef.current ||
      previewLoading ||
      previewError ||
      !preview
    )
      return;
    purchaseInFlightRef.current = true;
    purchaseMutation.mutate();
  };

  const toggleServer = (uuid: string) => {
    if (selectedServers.includes(uuid)) {
      if (selectedServers.length > 1) {
        setSelectedServers(selectedServers.filter((s) => s !== uuid));
      }
    } else {
      setSelectedServers([...selectedServers, uuid]);
    }
  };

  const goToNextStep = () => {
    const nextIndex = currentStepIndex + 1;
    if (nextIndex < steps.length) {
      setCurrentStep(steps[nextIndex]);
    }
  };

  const goToPrevStep = () => {
    const prevIndex = currentStepIndex - 1;
    if (prevIndex >= 0) {
      setCurrentStep(steps[prevIndex]);
    }
  };

  const getStepLabel = (step: PurchaseStep) => {
    switch (step) {
      case 'period':
        return t('subscription.stepPeriod');
      case 'traffic':
        return t('subscription.stepTraffic');
      case 'servers':
        return t('subscription.stepServers');
      case 'devices':
        return t('subscription.stepDevices');
      case 'confirm':
        return t('subscription.stepConfirm');
    }
  };

  if (hasPaidSubscription) return <Navigate to={`/subscriptions/${subscription.id}`} replace />;

  return (
    <section data-purchase-layout="classic">
      {!showPurchaseForm && (
        <div className="flex justify-end">
          <button onClick={() => setShowPurchaseForm(true)} className="btn-primary">
            {subscription && !subscription.is_trial
              ? t('subscription.extend')
              : t('subscription.getSubscription')}
          </button>
        </div>
      )}

      {showPurchaseForm && (
        <div className="space-y-6">
          <ClassicPurchaseStepHeader steps={steps} index={currentStepIndex} />

          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-lg font-medium text-dark-100">
            <span>{getStepLabel(currentStep)}</span>
            {fixedTraffic != null && fixedTraffic >= 0 && (
              <span className="flex items-center gap-1 text-sm text-accent-400">
                {fixedTraffic === 0 ? (
                  <>
                    <InfinityIcon aria-hidden="true" />
                    {t('dashboard.unlimitedTraffic')}
                  </>
                ) : (
                  t('subscription.trafficAllowance', { gb: fixedTraffic })
                )}
              </span>
            )}
          </div>

          {/* Step: Period Selection */}
          {currentStep === 'period' && (
            <div
              className="grid auto-rows-fr grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3"
              aria-busy={pricesLoading}
            >
              {classicOptions.periods.map((period) => {
                const promoPeriod = applyPromoDiscount(
                  period.price_kopeks,
                  period.original_price_kopeks,
                );
                const monthly =
                  period.period_days === 30
                    ? promoPeriod.price
                    : getMonthlyPriceKopeks(promoPeriod.price, period.period_days);

                return (
                  <button
                    key={period.id}
                    aria-pressed={selectedPeriod?.id === period.id}
                    onClick={() => {
                      setSelectedPeriod(period);
                      if (period.traffic.current !== undefined) {
                        setSelectedTraffic(period.traffic.current);
                      }
                      const availableServers = getAvailableServers(period);
                      if (availableServers.length === 1) {
                        setSelectedServers([availableServers[0].uuid]);
                      } else if (period.servers.selected) {
                        const availUuids = new Set(availableServers.map((s) => s.uuid));
                        setSelectedServers(
                          period.servers.selected.filter((uuid) => availUuids.has(uuid)),
                        );
                      }
                      if (period.devices.current) {
                        setSelectedDevices(period.devices.current);
                      }
                    }}
                    className={optionClassName(selectedPeriod?.id === period.id)}
                  >
                    <PeriodCardContent
                      label={period.label}
                      periodDays={period.period_days}
                      price={formatPrice(promoPeriod.price)}
                      originalPrice={
                        promoPeriod.original && promoPeriod.original > promoPeriod.price
                          ? formatPrice(promoPeriod.original)
                          : null
                      }
                      monthlyPrice={
                        monthly !== null
                          ? `${formatAmount(monthly / 100, 0)} ${currencySymbol}/${t('subscription.month')}`
                          : null
                      }
                      priceLoading={pricesLoading}
                      discountPercent={isDiscountPending ? null : promoPeriod.percent}
                      discountClassName={
                        promoPeriod.isPromoGroup
                          ? 'bg-success-500 text-white'
                          : 'bg-warning-500 text-white'
                      }
                    />
                  </button>
                );
              })}
            </div>
          )}

          {/* Step: Traffic Selection */}
          {currentStep === 'traffic' && selectedPeriod?.traffic.options && (
            <div
              className="grid auto-rows-fr grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3"
              aria-busy={pricesLoading}
            >
              {selectedPeriod.traffic.options.map((option) => {
                const promoTraffic = applyPromoDiscount(
                  option.price_kopeks,
                  option.original_price_kopeks,
                );

                return (
                  <button
                    key={option.value}
                    aria-pressed={selectedTraffic === option.value}
                    onClick={() => setSelectedTraffic(option.value)}
                    disabled={!option.is_available}
                    className={`${optionClassName(selectedTraffic === option.value)} ${
                      !option.is_available ? 'cursor-not-allowed opacity-50' : ''
                    }`}
                  >
                    <PeriodCardContent
                      label={option.label}
                      price={
                        promoTraffic.price === 0
                          ? t('subscription.trafficIncluded')
                          : formatPositive(promoTraffic.price / 100)
                      }
                      originalPrice={
                        promoTraffic.original && promoTraffic.original > promoTraffic.price
                          ? formatPositive(promoTraffic.original / 100)
                          : null
                      }
                      priceLoading={pricesLoading}
                      discountPercent={pricesLoading ? null : promoTraffic.percent}
                      discountClassName={
                        promoTraffic.isPromoGroup
                          ? 'bg-success-500 text-white'
                          : 'bg-warning-500 text-white'
                      }
                    />
                  </button>
                );
              })}
            </div>
          )}

          {/* Step: Server Selection */}
          {currentStep === 'servers' && selectedPeriod?.servers.options && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {selectedPeriod.servers.options
                .filter((server) => {
                  if (!server.is_available) return false;
                  if (subscription?.is_trial && server.name.toLowerCase().includes('trial')) {
                    return false;
                  }
                  return true;
                })
                .map((server) => {
                  const promoServer = applyPromoDiscount(
                    server.price_kopeks,
                    server.original_price_kopeks,
                  );

                  return (
                    <button
                      key={server.uuid}
                      onClick={() => toggleServer(server.uuid)}
                      disabled={!server.is_available}
                      className={`relative rounded-xl border p-4 text-left transition-all ${
                        selectedServers.includes(server.uuid)
                          ? 'border-accent-500 bg-accent-500/10'
                          : server.is_available
                            ? 'border-dark-700/50 bg-dark-800/50 hover:border-dark-600'
                            : 'cursor-not-allowed border-dark-800/30 bg-dark-900/30 opacity-50'
                      }`}
                    >
                      {promoServer.percent && promoServer.percent > 0 ? (
                        <div
                          className={`absolute right-2 top-2 z-10 rounded-full px-2 py-0.5 text-xs font-medium text-white shadow-sm ${
                            promoServer.isPromoGroup ? 'bg-success-500' : 'bg-warning-500'
                          }`}
                        >
                          -{promoServer.percent}%
                        </div>
                      ) : null}
                      <div className="flex items-center gap-3">
                        <div
                          className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded border-2 ${
                            selectedServers.includes(server.uuid)
                              ? 'border-accent-500 bg-accent-500'
                              : 'border-dark-600'
                          }`}
                        >
                          {selectedServers.includes(server.uuid) && <CheckIcon />}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate font-medium text-dark-100">
                            <Twemoji options={{ className: 'twemoji', folder: 'svg', ext: '.svg' }}>
                              {server.name}
                            </Twemoji>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-sm text-accent-400">
                              {formatPrice(promoServer.price)}
                              {t('subscription.perMonth')}
                            </span>
                            {promoServer.original && promoServer.original > promoServer.price ? (
                              <span className="text-xs text-dark-500 line-through">
                                {formatPrice(promoServer.original)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
            </div>
          )}

          {/* Step: Device Selection */}
          {currentStep === 'devices' && selectedPeriod && (
            <div className="flex flex-col items-center pt-8">
              <div className="flex items-center gap-6">
                <button
                  onClick={() =>
                    setSelectedDevices(Math.max(selectedPeriod.devices.min, selectedDevices - 1))
                  }
                  disabled={selectedDevices <= selectedPeriod.devices.min}
                  className="btn-secondary flex h-14 w-14 items-center justify-center !p-0 text-2xl"
                >
                  -
                </button>
                <div className="text-center">
                  <div className="text-5xl font-bold text-dark-100">{selectedDevices}</div>
                  <div className="mt-2 text-dark-500">{t('subscription.devices')}</div>
                </div>
                <button
                  onClick={() =>
                    setSelectedDevices(Math.min(selectedPeriod.devices.max, selectedDevices + 1))
                  }
                  disabled={selectedDevices >= selectedPeriod.devices.max}
                  className="btn-secondary flex h-14 w-14 items-center justify-center !p-0 text-2xl"
                >
                  +
                </button>
              </div>
              <div className="mt-4 space-y-1 text-center text-sm text-dark-500">
                <div className="text-accent-400">
                  {t('subscription.devicesFree', { count: selectedPeriod.devices.min })}
                </div>
                {selectedPeriod.devices.max > selectedPeriod.devices.min && (
                  <div>
                    {formatPrice(selectedPeriod.devices.price_per_device_kopeks)}{' '}
                    {t('subscription.perExtraDevice')}
                  </div>
                )}
              </div>
              <div className="mt-6 w-full" aria-busy={summaryPreview ? previewLoading : undefined}>
                {summaryPreview ? (
                  <PurchaseOrderSummary
                    breakdown={summaryPreview.breakdown}
                    details={{
                      period: selectedPeriodDetail,
                      devices: t('subscription.devices', { count: summary?.selection.devices }),
                    }}
                    totalLabel={t('subscription.total')}
                    totalValue={previewTotalValue ?? summaryPreview.total_price_label}
                  />
                ) : !previewError ? (
                  <PurchaseOrderSummarySkeleton />
                ) : null}
              </div>
            </div>
          )}

          {/* Step: Confirm */}
          {currentStep === 'confirm' && (
            <div>
              {summaryPreview ? (
                <div className="space-y-4" aria-busy={previewLoading}>
                  {!!summaryPreview.discount_percent && (
                    <div className="flex items-center justify-center gap-2 rounded-lg border border-warning-500/30 bg-warning-500/10 p-3">
                      <svg
                        className="h-4 w-4 text-warning-400"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"
                        />
                      </svg>
                      <span className="text-sm font-medium text-warning-400">
                        {t('promo.discountApplied')} -{summaryPreview.discount_percent}%
                      </span>
                    </div>
                  )}

                  <PurchaseOrderSummary
                    traffic={confirmedTraffic}
                    breakdown={summaryPreview.breakdown}
                    details={{
                      period: selectedPeriodDetail,
                      devices: t('subscription.devices', { count: summary?.selection.devices }),
                    }}
                    totalLabel={t('subscription.total')}
                    totalValue={previewTotalValue ?? summaryPreview.total_price_label}
                    originalTotalValue={previewOriginalTotalValue}
                    discountLabel={t('subscription.discount')}
                    discountValue={previewDiscountValue}
                  />

                  {!previewLoading &&
                    !previewError &&
                    preview &&
                    !purchaseMutation.isError &&
                    !preview.can_purchase &&
                    (preview.missing_amount_kopeks > 0 ? (
                      <PurchaseFundingNotice
                        missingAmountKopeks={preview.missing_amount_kopeks}
                        messageKey="subscription.classicFundingNotice"
                      />
                    ) : preview.status_message ? (
                      <div className="rounded-lg bg-error-500/10 px-4 py-3 text-center text-sm text-error-400">
                        {preview.status_message}
                      </div>
                    ) : null)}
                </div>
              ) : !previewError ? (
                <PurchaseOrderSummarySkeleton />
              ) : null}
            </div>
          )}

          {/* Navigation Buttons */}
          <div className="flex gap-3 border-t border-dark-800/50 pt-4">
            {!isFirstStep && (
              <button onClick={goToPrevStep} className="btn-secondary flex-1">
                {t('common.back')}
              </button>
            )}

            {!isLastStep ? (
              <button
                onClick={goToNextStep}
                disabled={!selectedPeriod}
                aria-busy={previewLoading || isCurrencyPending}
                className="btn-primary flex-1"
              >
                {ctaPrice
                  ? t('subscription.nextWithPrice', { amount: ctaPrice })
                  : t('common.next')}
              </button>
            ) : (
              <button
                onClick={submitPurchase}
                disabled={
                  purchaseMutation.isPending ||
                  previewLoading ||
                  previewError ||
                  !preview ||
                  (!preview.can_purchase && preview.missing_amount_kopeks <= 0)
                }
                aria-busy={purchaseMutation.isPending}
                className="btn-primary flex-1"
              >
                {purchaseMutation.isPending ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    {t('common.loading')}
                  </span>
                ) : preview && !preview.can_purchase && preview.missing_amount_kopeks > 0 ? (
                  t('dashboard.topUpBalance')
                ) : (
                  t('subscription.pay')
                )}
              </button>
            )}
          </div>

          {purchaseMutation.isError && (
            <div className="text-center text-sm text-error-400">
              {getErrorMessage(purchaseMutation.error)}
            </div>
          )}
          {previewError && (
            <div role="alert" className="space-y-2 text-center text-sm text-error-400">
              <p>{t('subscription.previewLoadError')}</p>
              <button className="btn-secondary" onClick={() => refetchPreview()}>
                {t('common.retry')}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
