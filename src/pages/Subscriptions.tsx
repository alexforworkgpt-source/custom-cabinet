import { subscriptionCopyId } from '@/utils/subscriptionLabel';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ClipboardIcon, TariffsIcon } from '@/components/icons';
import { subscriptionApi } from '../api/subscription';
import { balanceApi } from '../api/balance';
import { useTheme } from '../hooks/useTheme';
import { getGlassColors } from '../utils/glassTheme';
import { useAuthStore } from '../store/auth';
import { getApiErrorMessage } from '../utils/api-error';
import { hasLegacySubscription } from '../utils/legacySubscription';
import SubscriptionListCard from '../components/subscription/SubscriptionListCard';
import TrialOfferCard from '../components/dashboard/TrialOfferCard';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { PageEntrance, PageEntranceItem } from '@/components/motion/PageEntrance';
import { fadeIn } from '@/components/motion/transitions';
import { WebBackButton } from '@/components/WebBackButton';

function EmptyState({ onBuy }: { onBuy: () => void }) {
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const g = getGlassColors(isDark);

  return (
    <div
      className="rounded-2xl border p-10 text-center"
      style={{ background: g.cardBg, borderColor: g.cardBorder }}
    >
      <div
        className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl"
        style={{ background: g.innerBg }}
      >
        <ClipboardIcon className="h-8 w-8 opacity-40" />
      </div>
      <h3 className="mb-2 text-xl font-semibold" style={{ color: g.text }}>
        {t('subscriptions.empty', 'Нет подписок')}
      </h3>
      <p className="mb-6 text-sm" style={{ color: g.textSecondary }}>
        {t('subscriptions.emptyDesc', 'У вас пока нет активных подписок')}
      </p>
      <button
        onClick={onBuy}
        className="rounded-xl bg-accent-500 px-8 py-3 text-sm font-medium text-on-accent transition-colors hover:bg-accent-600"
      >
        {t('subscriptions.buy', 'Купить подписку')}
      </button>
    </div>
  );
}

export default function Subscriptions() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isDark } = useTheme();
  const g = getGlassColors(isDark);
  const queryClient = useQueryClient();
  const refreshUser = useAuthStore((state) => state.refreshUser);
  const [trialError, setTrialError] = useState<string | null>(null);

  const { data, isLoading, isFetching, isSuccess, isError, refetch } = useQuery({
    queryKey: ['subscriptions-list'],
    queryFn: () => subscriptionApi.getSubscriptions(),
    staleTime: 30_000,
    refetchOnMount: 'always',
    retry: false,
  });

  const subscriptions = data?.subscriptions ?? [];
  const hasLegacy = hasLegacySubscription(subscriptions);
  const isMultiTariff = data?.multi_tariff_enabled ?? false;
  const hasNoSubscriptions = isSuccess && subscriptions.length === 0;
  const purchaseQuery = useQuery({
    queryKey: ['purchase-options'],
    queryFn: () => subscriptionApi.getPurchaseOptions(),
    enabled: isSuccess && subscriptions.length > 0,
    staleTime: 0,
    retry: false,
  });
  const canBrowse =
    purchaseQuery.data?.sales_mode === 'tariffs' ||
    (purchaseQuery.isSuccess && subscriptions.every((sub) => sub.is_trial));
  // Есть ли хотя бы одна НАСТОЯЩАЯ (платная, не триал) живая подписка. От этого
  // зависит CTA: «+ Купить ещё» — только если уже есть платная; иначе показываем
  // явную «Посмотреть тарифы и купить подписку» (триал/истёкшие — это ещё не покупка).
  const hasActivePaid = subscriptions.some(
    (s) => !s.is_trial && (s.status === 'active' || s.status === 'limited'),
  );

  // Если у юзера нет подписок — проверяем доступность триала, иначе
  // (в multi-tariff) ему вообще негде увидеть оффер.
  const { data: trialInfo, isLoading: trialLoading } = useQuery({
    queryKey: ['trial-info'],
    queryFn: () => subscriptionApi.getTrialInfo(),
    enabled: hasNoSubscriptions,
    staleTime: 30_000,
  });

  const { data: balanceData } = useQuery({
    queryKey: ['balance'],
    queryFn: balanceApi.getBalance,
    enabled: hasNoSubscriptions && !!trialInfo?.is_available,
    staleTime: 30_000,
  });

  const activateTrialMutation = useMutation({
    mutationFn: () => subscriptionApi.activateTrial(),
    onSuccess: () => {
      setTrialError(null);
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
      queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
      queryClient.invalidateQueries({ queryKey: ['trial-info'] });
      queryClient.invalidateQueries({ queryKey: ['balance'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-options'] });
      refreshUser();
    },
    onError: (error: unknown) => {
      setTrialError(getApiErrorMessage(error, t('common.error')));
    },
  });

  // Single-tariff mode with one subscription: skip list, go directly to detail
  if (data && !isFetching && !isError && !isMultiTariff && subscriptions.length === 1) {
    return <Navigate to={`/subscriptions/${subscriptions[0].id}`} replace />;
  }

  return (
    <PageEntrance className="space-y-6">
      {/* Header */}
      <div className="flex items-end justify-between gap-3">
        <WebBackButton to="/" inPageHeading />
        <h1 className="truncate text-2xl font-bold sm:text-3xl" style={{ color: g.text }}>
          {t('subscriptions.title', 'Мои подписки')}
        </h1>
        {/* «+ Купить ещё» — только если уже есть платная активная подписка */}
        {!isLoading && isMultiTariff && canBrowse && hasActivePaid && !hasLegacy && (
          <button
            onClick={() => navigate('/subscription/purchase')}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium transition-colors"
            style={{
              background: 'rgba(var(--color-accent-400), 0.1)',
              color: 'rgb(var(--color-accent-400))',
              border: '1px solid rgba(var(--color-accent-400), 0.2)',
            }}
          >
            <TariffsIcon className="h-4 w-4" />
            {t('subscriptions.buyAnother', 'Новый тариф')}
          </button>
        )}
      </div>

      {/* Есть подписки, но платной активной нет (только триал/истёкшие) —
          даём ЯВНУЮ primary-кнопку покупки: мы продаём подписки. */}
      {!isLoading && canBrowse && subscriptions.length > 0 && !hasActivePaid && !hasLegacy && (
        <button
          onClick={() => navigate('/subscription/purchase')}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-accent-500 p-3.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-600"
        >
          <TariffsIcon className="h-5 w-5" />
          {t('subscriptions.browsePlans', 'Посмотреть тарифы и купить подписку')}
        </button>
      )}

      {/* Loading */}
      {(isError || purchaseQuery.isError) && (
        <div role="alert" className="space-y-3 rounded-xl bg-error-400/10 p-4 text-error-400">
          <p>
            {t(
              isError ? 'dashboard.subscriptionLoadError' : 'subscription.paymentOptionsLoadError',
            )}
          </p>
          <button
            className="btn-secondary"
            disabled={purchaseQuery.isFetching}
            onClick={() => (isError ? refetch() : purchaseQuery.refetch())}
          >
            {t('common.retry')}
          </button>
        </div>
      )}
      {(isLoading || (hasNoSubscriptions && trialLoading)) && (
        <SkeletonGroup>
          <Skeleton variant="card" className="h-24" />
        </SkeletonGroup>
      )}

      {/* Empty state: показываем триал, если доступен; иначе — обычный empty */}
      {hasNoSubscriptions && !trialLoading && trialInfo?.is_available && (
        <PageEntranceItem variants={fadeIn} className="space-y-4">
          <TrialOfferCard
            trialInfo={trialInfo}
            balanceKopeks={balanceData?.balance_kopeks ?? 0}
            balanceRubles={balanceData?.balance_rubles ?? 0}
            activateTrialMutation={activateTrialMutation}
            trialError={trialError}
          />
          {/* Новый пользователь не обязан активировать триал, чтобы попасть
              в витрину — даём явный путь к покупке подписки. Раньше при
              доступном триале это был единственный экран без кнопки «Купить»
              (Telegram-баг #605056/#605063). */}
          <button
            onClick={() => navigate('/subscription/purchase')}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent-500 px-6 py-3 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-600"
          >
            <TariffsIcon className="h-5 w-5" />
            {t('subscriptions.browsePlans', 'Посмотреть тарифы и купить подписку')}
          </button>
        </PageEntranceItem>
      )}
      {hasNoSubscriptions && !trialLoading && !trialInfo?.is_available && (
        <PageEntranceItem variants={fadeIn}>
          <EmptyState onBuy={() => navigate('/subscription/purchase')} />
        </PageEntranceItem>
      )}

      {/* Subscription grid */}
      {subscriptions.length > 0 && (
        <PageEntranceItem
          variants={fadeIn}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:[&>*:last-child:nth-child(odd)]:col-span-2"
        >
          {subscriptions.map((sub) => (
            <SubscriptionListCard
              key={sub.id}
              subscription={sub}
              copyId={subscriptionCopyId(sub.id, subscriptions)}
              onClick={() =>
                navigate(`/subscriptions/${sub.id}`, { state: { backTo: '/subscriptions' } })
              }
            />
          ))}
        </PageEntranceItem>
      )}
    </PageEntrance>
  );
}
