import { subscriptionCopyId, subscriptionLabel } from '@/utils/subscriptionLabel';
import { TariffCopyChoiceSheet } from '@/components/subscription/purchase/TariffCopyChoiceSheet';
import {
  renewableCopies,
  tariffCopiesEnabled,
} from '@/components/subscription/purchase/tariffAction';
import { useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { subscriptionApi } from '../api/subscription';
import { WebBackButton } from '../components/WebBackButton';
import { getGlassColors } from '../utils/glassTheme';
import { useTheme } from '../hooks/useTheme';
import type { ClassicPurchaseOptions } from '../types';
import { useCloseOnSuccessNotification } from '../store/successNotification';
import { SwitchTariffSheet } from '../components/subscription/sheets/SwitchTariffSheet';
import { TariffPurchaseForm } from '../components/subscription/purchase/TariffPurchaseForm';
import {
  canConfigureExpiredClassic,
  canOpenTariffSwitch,
  needsTariff,
} from '../utils/legacySubscription';
import { TariffPickerGrid } from '../components/subscription/purchase/TariffPickerGrid';
import { ClassicPurchaseStepHeader } from '../components/subscription/purchase/ClassicPurchaseStepHeader';
import {
  getClassicDefaultPeriod,
  getClassicPurchaseSteps,
} from '../components/subscription/purchase/classicPurchaseSteps';
import { ClassicPurchaseWizard } from '../components/subscription/purchase/ClassicPurchaseWizard';
import { ExclamationIcon } from '@/components/icons';
import { SubscriptionFlowSkeleton } from '../components/subscription/SubscriptionFlowSkeleton';
import { motion, useReducedMotion } from 'framer-motion';
import {
  SubscriptionLoadingHeight,
  type SubscriptionLoadingStage,
} from '../components/subscription/SubscriptionLoadingHeight';
import { PageEntrance } from '@/components/motion/PageEntrance';
import { fadeIn } from '@/components/motion/transitions';
import { hasBot53Contract, hasTargetBotContract } from '../config/upstreamBotContract';
import { resolvePayHotTarget } from '@/utils/payhotRecurring';
import { canSetupCisPayTariff, resolveCisPayTarget } from '@/utils/cispayRecurring';
import { useAuthStore } from '../store/auth';
import { usePageMobileNavigation } from '@/components/layout/AppShell/MobileNavigation';

export default function SubscriptionPurchase() {
  const accountId = useAuthStore((state) => state.user?.id);
  const [searchParams] = useSearchParams();
  const scope = JSON.stringify([
    accountId,
    searchParams.get('subscriptionId'),
    searchParams.get('mode'),
  ]);
  return <PurchaseFlow key={scope} searchParams={searchParams} />;
}

function PurchaseFlow({ searchParams }: { searchParams: URLSearchParams }) {
  const { t } = useTranslation();
  const reducedMotion = useReducedMotion();
  const navigate = useNavigate();
  const configureRequested = searchParams.get('mode') === 'configure';
  const rawSubscriptionId = searchParams.get('subscriptionId');
  const subscriptionId =
    rawSubscriptionId && /^\d+$/.test(rawSubscriptionId) ? Number(rawSubscriptionId) : undefined;
  const invalidId =
    rawSubscriptionId !== null && (!subscriptionId || !Number.isSafeInteger(subscriptionId));
  const { isDark } = useTheme();
  const g = getGlassColors(isDark);

  // Purchase options
  const {
    data: purchaseOptions,
    isLoading: optionsLoading,
    isFetchedAfterMount: optionsRefreshed,
    isError: optionsError,
    refetch: refetchOptions,
  } = useQuery({
    queryKey: ['purchase-options', subscriptionId],
    queryFn: () => subscriptionApi.getPurchaseOptions(subscriptionId),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // Sales mode detection
  const isTariffsMode = purchaseOptions?.sales_mode === 'tariffs';
  const classicOptions = !isTariffsMode ? (purchaseOptions as ClassicPurchaseOptions) : null;
  const tariffs =
    isTariffsMode && purchaseOptions && 'tariffs' in purchaseOptions ? purchaseOptions.tariffs : [];
  const requiresList = !isTariffsMode || tariffCopiesEnabled(purchaseOptions);
  const subscriptionRequired = !isTariffsMode || subscriptionId !== undefined;
  const {
    data: subscriptionResponse,
    isLoading,
    isFetchedAfterMount: subscriptionRefreshed,
    isError: primarySubscriptionError,
    refetch: refetchSubscription,
  } = useQuery({
    queryKey: ['subscription', subscriptionId],
    queryFn: () => subscriptionApi.getSubscription(subscriptionId),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    enabled: !invalidId && !!purchaseOptions && subscriptionRequired,
  });
  const subscription = subscriptionRequired ? (subscriptionResponse?.subscription ?? null) : null;
  const subscriptionError = subscriptionRequired && primarySubscriptionError;
  const scopedSwitch =
    hasTargetBotContract() &&
    searchParams.get('mode') === 'switch' &&
    isTariffsMode &&
    subscriptionId !== undefined &&
    subscription?.id === subscriptionId &&
    canOpenTariffSwitch(subscription) &&
    !purchaseOptions.subscription_on_free_tariff;

  // Multi-tariff: check via subscriptions list query
  const multiSubQuery = useQuery({
    queryKey: ['subscriptions-list'],
    queryFn: () => subscriptionApi.getSubscriptions(),
    staleTime: 60_000,
    retry: false,
  });
  const multiSubData = multiSubQuery.data;
  const isMultiTariff = multiSubData?.multi_tariff_enabled ?? false;
  const copiesEnabled = isMultiTariff && tariffCopiesEnabled(purchaseOptions);
  const catalogueTariffs = scopedSwitch
    ? tariffs.filter(
        (tariff) =>
          tariff.id !== subscription?.tariff_id && (copiesEnabled || !tariff.is_purchased),
      )
    : tariffs;

  // (active promo discount + applyPromoDiscount live in usePromoDiscount;
  //  consumed directly by the sub-components, not threaded as props)

  // (classic-mode state moved into <ClassicPurchaseWizard>)

  // Tariffs mode state
  const [selectionError, setSelectionError] = useState<string>();
  const choiceTrigger = useRef<HTMLButtonElement>(null);
  const [choiceId, setChoiceId] = useState<number | null>(null);
  const choice =
    copiesEnabled && subscriptionId === undefined
      ? tariffs.find((item) => item.id === choiceId && item.is_purchased)
      : undefined;
  const [selection, selectTariff] = useState<{ id: number; asCopy?: boolean } | null>(null);
  const cisPaySetup =
    searchParams.get('mode') === 'cispay' &&
    isTariffsMode &&
    purchaseOptions.cispay_recurrent_enabled === true &&
    subscription?.id === subscriptionId &&
    !!subscriptionId;
  const currentTariff = cisPaySetup
    ? tariffs.find((tariff) => tariff.id === subscription?.tariff_id)
    : undefined;
  const cisPaySetupTariff = canSetupCisPayTariff(currentTariff) ? currentTariff : undefined;
  const selectedTariff = tariffs.find((item) => item.id === selection?.id);
  const asCopy = selection?.asCopy === true && !cisPaySetupTariff;
  const copyAllowed = subscriptionId === undefined && copiesEnabled && selectedTariff?.is_purchased;
  const purchaseTariff = cisPaySetupTariff ?? (asCopy && !copyAllowed ? undefined : selectedTariff);
  const showPurchaseForm = !!purchaseTariff;
  // (selectedTariffPeriod / customDays / customTrafficGb / useCustomDays /
  //  useCustomTraffic moved into <TariffPurchaseForm>; form remounts with
  //  fresh state via key=tariff.id when the parent picks a new tariff)

  // (tariffPurchaseRef moved into <TariffPurchaseForm>; switch-modal ref
  //  moved into <SwitchTariffSheet>)

  // Tariff switch
  const [switchTariffId, setSwitchTariffId] = useState<number | null>(null);

  // Auto-close all modals on success notification
  const handleCloseAllModals = () => {
    // setShowPurchaseForm moved into <ClassicPurchaseWizard>'s own useCloseOnSuccessNotification
    selectTariff(null);
    setSwitchTariffId(null);
    setChoiceId(null);

    // (selectedTariffPeriod lives inside <TariffPurchaseForm> now; unmount clears it)
  };
  useCloseOnSuccessNotification(handleCloseAllModals);
  const initiallyLoading =
    isLoading ||
    optionsLoading ||
    (requiresList && multiSubQuery.isPending) ||
    (configureRequested &&
      subscriptionId !== undefined &&
      (!optionsRefreshed || !subscriptionRefreshed));
  const paidClassic = classicOptions
    ? subscription && !subscription.is_trial
      ? subscription
      : multiSubData?.subscriptions.find((sub) => !sub.is_trial)
    : undefined;
  const configureClassic =
    Boolean(classicOptions) &&
    configureRequested &&
    subscriptionId !== undefined &&
    subscription?.id === subscriptionId &&
    canConfigureExpiredClassic(subscription);
  usePageMobileNavigation(!invalidId && switchTariffId === null ? 'section' : 'action');
  const copyId =
    subscription?.id === subscriptionId
      ? subscriptionCopyId(subscriptionId, multiSubData?.subscriptions)
      : undefined;
  const pageHeader = (
    <div className="flex items-end gap-3">
      {subscriptionId && <WebBackButton to={`/subscriptions/${subscriptionId}`} inPageHeading />}
      <h1 className="text-xl font-bold leading-8 text-dark-50 min-[360px]:text-2xl sm:text-3xl">
        {scopedSwitch
          ? t('subscription.switchTariff.title')
          : needsTariff(subscription)
            ? t('subscription.cta.moveToTariff')
            : isMultiTariff && !subscriptionId
              ? t('subscription.newTariff', 'Новый тариф')
              : !isMultiTariff && subscription?.is_daily && !subscription?.is_trial
                ? t('subscription.switchTariff.title')
                : t('subscription.getSubscription')}
        {scopedSwitch && copyId && subscription?.tariff_name && (
          <span className="block break-words text-sm font-normal text-dark-300">
            {subscriptionLabel(subscription.tariff_name, copyId)}
          </span>
        )}
      </h1>
    </div>
  );

  // (switch preview query + switchTariffMutation moved into <SwitchTariffSheet>)

  // (tariffPurchaseMutation moved into <TariffPurchaseForm>)
  // (auto-scroll effects: switch-modal into <SwitchTariffSheet>,
  //  tariff-purchase into <TariffPurchaseForm>)

  // (classic-mode helpers moved into <ClassicPurchaseWizard>)

  const catalogueNotices =
    isTariffsMode && (purchaseOptions.subscription_is_expired || needsTariff(subscription)) ? (
      <>
        {/* Expired subscription notice */}
        {isTariffsMode &&
          purchaseOptions &&
          'subscription_is_expired' in purchaseOptions &&
          purchaseOptions.subscription_is_expired && (
            <div
              className="mb-6 rounded-[14px] p-4"
              style={{
                background: 'linear-gradient(135deg, rgba(255,59,92,0.08), rgba(255,184,0,0.06))',
                border: '1px solid rgba(255,59,92,0.15)',
              }}
            >
              <div className="flex items-start gap-3">
                <div
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-[10px]"
                  style={{
                    background: 'rgba(255,59,92,0.12)',
                    color: 'rgb(var(--color-critical-500))',
                  }}
                >
                  <ExclamationIcon className="h-4 w-4" />
                </div>
                <div>
                  <div
                    className="text-sm font-semibold"
                    style={{ color: 'rgb(var(--color-critical-500))' }}
                  >
                    {t('subscription.expiredBanner.title')}
                  </div>
                  <div className="mt-1 text-[12px] text-dark-400">
                    {t('subscription.expiredBanner.selectTariff')}
                  </div>
                </div>
              </div>
            </div>
          )}

        {/* Legacy subscription notice */}
        {needsTariff(subscription) && (
          <div className="mb-6 rounded-xl border border-accent-500/30 bg-accent-500/10 p-4">
            <div className="mb-2 font-medium text-accent-400">
              {t('subscription.legacy.selectTariffTitle')}
            </div>
            <div className="text-sm text-dark-300">
              {t('subscription.legacy.selectTariffDescription')}
            </div>
            <div className="mt-2 text-xs text-dark-500">
              {t('subscription.legacy.currentSubContinues')}
            </div>
          </div>
        )}
      </>
    ) : null;

  // Keep the same body container mounted as API responses arrive.
  const renderPage = (stage: SubscriptionLoadingStage, body: ReactNode) => (
    <PageEntrance className="space-y-6">
      {pageHeader}
      <SubscriptionLoadingHeight stage={stage} smooth={!reducedMotion} animateReady={false}>
        {body}
      </SubscriptionLoadingHeight>
    </PageEntrance>
  );

  if (invalidId) return <Navigate to="/subscriptions" replace />;
  const listError = requiresList && multiSubQuery.isError;
  const loadError = subscriptionError || listError || optionsError;
  if (!loadError && initiallyLoading) {
    return renderPage(
      purchaseOptions ? 'known' : 'pending',
      <SubscriptionFlowSkeleton
        mode={purchaseOptions ? (isTariffsMode ? 'tariffs' : 'classic') : 'unknown'}
        count={isTariffsMode ? catalogueTariffs.length : classicOptions?.periods.length}
        conditions={catalogueNotices}
        stepHeader={
          classicOptions && classicOptions.periods.length > 0 ? (
            <ClassicPurchaseStepHeader
              steps={getClassicPurchaseSteps(
                getClassicDefaultPeriod(classicOptions),
                subscription?.is_trial,
              )}
              index={0}
              loading
            />
          ) : undefined
        }
      />,
    );
  }

  if (loadError || (!purchaseOptions && !optionsLoading)) {
    return renderPage(
      'ready',
      <div
        className="rounded-3xl p-6 text-center"
        style={{
          background: g.cardBg,
          border: `1px solid ${g.cardBorder}`,
        }}
      >
        <p className="mb-4 text-dark-300">
          {t('subscription.loadError', 'Не удалось загрузить варианты подписки')}
        </p>
        <button
          onClick={() => {
            if (subscriptionError) void refetchSubscription();
            else if (listError) void multiSubQuery.refetch();
            else void refetchOptions();
          }}
          className="rounded-xl bg-accent-500 px-6 py-2 text-sm font-medium text-on-accent transition-colors hover:bg-accent-600"
        >
          {t('common.retry')}
        </button>
      </div>,
    );
  }

  if (subscriptionId && subscription?.id !== subscriptionId) {
    return <Navigate to="/subscriptions" replace />;
  }
  if (paidClassic && !configureClassic)
    return <Navigate to={`/subscriptions/${paidClassic.id}`} replace />;

  return renderPage(
    'ready',
    <>
      {/* Tariffs Section */}
      {isTariffsMode && tariffs.length > 0 && (
        <motion.div variants={fadeIn}>
          <section data-purchase-layout="tariffs">
            {catalogueNotices}
            {selectionError && !showPurchaseForm && (
              <p role="alert" className="text-sm text-error-400">
                {t(selectionError)}
              </p>
            )}
            {copiesEnabled && multiSubData && (
              <TariffCopyChoiceSheet
                tariff={choice}
                restoreFocusTo={choiceTrigger.current}
                copies={choice ? renewableCopies(choice, multiSubData.subscriptions) : []}
                onRenew={(id) => navigate(`/subscriptions/${id}/renew`)}
                onClose={() => setChoiceId(null)}
                onBuyAnother={() => {
                  setChoiceId(null);
                  if (choice) selectTariff({ id: choice.id, asCopy: true });
                }}
              />
            )}

            {/* Switch Tariff Preview Modal */}
            <SwitchTariffSheet
              current={subscription ? { ...subscription, copyId } : undefined}
              open={switchTariffId !== null}
              tariffId={switchTariffId}
              subscriptionId={subscriptionId}
              tariffs={tariffs}
              onClose={() => setSwitchTariffId(null)}
              onExpiredFallback={(tariff) => {
                selectTariff({ id: tariff.id });
              }}
            />

            {scopedSwitch &&
              !showPurchaseForm &&
              switchTariffId === null &&
              catalogueTariffs.length === 0 && (
                <p className="py-4 text-sm text-dark-400">
                  {t('subscription.switchTariff.noAlternatives')}
                </p>
              )}
            {!showPurchaseForm &&
            scopedSwitch &&
            switchTariffId !== null ? null : !showPurchaseForm ? (
              <TariffPickerGrid
                tariffs={catalogueTariffs}
                subscription={subscription}
                purchaseOptions={purchaseOptions}
                isTariffsMode={isTariffsMode}
                isMultiTariff={isMultiTariff}
                switchOnly={scopedSwitch}
                subscriptionId={subscriptionId}
                onChooseCopy={(tariff, trigger) => {
                  choiceTrigger.current = trigger;
                  setSelectionError(undefined);
                  setChoiceId(tariff.id);
                }}
                onSelectTariff={(tariff) => {
                  selectTariff({ id: tariff.id });
                }}
                onSwitchTariff={(tariffId) => setSwitchTariffId(tariffId)}
              />
            ) : (
              purchaseTariff && (
                /* Tariff Purchase Form (extracted into its own component) */
                <TariffPurchaseForm
                  key={`${purchaseTariff.id}:${asCopy}`}
                  tariff={purchaseTariff}
                  asCopy={asCopy}
                  onInvalidSelection={(key) => {
                    setSelectionError(key);
                    selectTariff(null);
                    if (cisPaySetupTariff)
                      navigate(`/subscriptions/${subscriptionId}`, { replace: true });
                  }}
                  subscriptionId={asCopy ? undefined : subscriptionId}
                  balanceKopeks={purchaseOptions?.balance_kopeks}
                  sbpPurchaseEnabled={
                    isTariffsMode &&
                    purchaseOptions !== undefined &&
                    'platega_recurrent_enabled' in purchaseOptions &&
                    purchaseOptions.platega_recurrent_enabled === true
                  }
                  lavaPurchaseEnabled={
                    isTariffsMode &&
                    purchaseOptions !== undefined &&
                    'lava_recurrent_enabled' in purchaseOptions &&
                    purchaseOptions.lava_recurrent_enabled === true
                  }
                  casheraPurchaseEnabled={
                    isTariffsMode &&
                    purchaseOptions !== undefined &&
                    'cashera_recurrent_enabled' in purchaseOptions &&
                    purchaseOptions.cashera_recurrent_enabled === true
                  }
                  cispayPurchaseEnabled={
                    isTariffsMode && purchaseOptions.cispay_recurrent_enabled === true
                  }
                  cispaySubscriptionId={
                    asCopy
                      ? undefined
                      : resolveCisPayTarget(
                          subscriptionId,
                          subscription,
                          purchaseTariff.id,
                          isMultiTariff,
                        )
                  }
                  payhotMethods={
                    hasBot53Contract() &&
                    !cisPaySetupTariff &&
                    purchaseOptions.payhot_recurrent_enabled === true
                      ? purchaseOptions.payhot_recurrent_methods
                      : undefined
                  }
                  payhotSubscriptionId={
                    asCopy
                      ? undefined
                      : resolvePayHotTarget(
                          subscriptionId,
                          subscription,
                          purchaseTariff.id,
                          isMultiTariff,
                        )
                  }
                  onBack={() => {
                    if (cisPaySetupTariff) {
                      navigate('/subscriptions/' + subscriptionId, { replace: true });
                      return;
                    }
                    selectTariff(null);
                  }}
                />
              )
            )}
          </section>
        </motion.div>
      )}

      {/* Purchase/Extend Section - Classic Mode */}
      {classicOptions && classicOptions.periods.length > 0 && (
        <ClassicPurchaseWizard
          classicOptions={classicOptions}
          subscription={subscription}
          subscriptionId={subscriptionId}
          allowExpiredConfiguration={configureClassic}
        />
      )}

      {/* No options available fallback */}
      {purchaseOptions &&
        !optionsLoading &&
        !(isTariffsMode && tariffs.length > 0) &&
        !(classicOptions && classicOptions.periods.length > 0) && (
          <motion.div
            variants={fadeIn}
            className="rounded-3xl p-6 text-center"
            style={{
              background: g.cardBg,
              border: `1px solid ${g.cardBorder}`,
            }}
          >
            <p className="mb-4 text-dark-300">
              {t('subscription.noOptionsAvailable', 'Нет доступных вариантов подписки')}
            </p>
            <button
              onClick={() => refetchOptions()}
              className="rounded-xl bg-accent-500 px-6 py-2 text-sm font-medium text-on-accent transition-colors hover:bg-accent-600"
            >
              {t('common.retry')}
            </button>
          </motion.div>
        )}
    </>,
  );
}
