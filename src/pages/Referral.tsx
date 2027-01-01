import { RewardSettings } from '@/components/referral/RewardSettings';
import '@/styles/cabinetPageHero.css';
import { ProgrammeTerms } from '@/components/referral/ProgrammeTerms';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery, useMutation, useMutationState, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { referralApi, type ReferralEarning } from '../api/referral';
import { usePlatform } from '../platform';
import { copyToClipboard } from '../utils/clipboard';
import { brandingApi } from '../api/branding';
import { partnerApi } from '../api/partners';
import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { refreshAfterWithdrawalChange } from '../utils/withdrawalRefresh';
import { WithdrawalHold } from '../components/referral/WithdrawalHold';
import { WithdrawalAmounts } from '../components/referral/WithdrawalAmounts';
import { withdrawalApi } from '../api/withdrawals';
import { CampaignCard } from '../components/partner/CampaignCard';
import { useCurrency } from '../hooks/useCurrency';
import { StatCard } from '@/components/stats';
import { PageSkeleton, Skeleton } from '@/components/ui/skeleton';
import { motion } from 'framer-motion';
import { PageEntrance } from '@/components/motion/PageEntrance';
import { fadeIn, staggerItem } from '@/components/motion/transitions';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BanknotesIcon,
  CardIcon,
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  CopyIcon,
  ExclamationIcon,
  GiftIcon,
  LinkIcon,
  PartnerIcon,
  PercentIcon,
  ShareIcon,
  TelegramIcon,
  UserPlusIcon,
  UsersIcon,
  WalletIcon,
} from '@/components/icons';

function getWithdrawalStatusBadge(status: string): string {
  switch (status) {
    case 'completed':
      return 'badge-success';
    case 'approved':
      return 'badge-info';
    case 'pending':
      return 'badge-warning';
    case 'rejected':
    case 'cancelled':
      return 'badge-error';
    default:
      return 'badge-neutral';
  }
}

export default function Referral() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { formatAmount, currencySymbol, formatPositive, formatWithCurrency } = useCurrency();
  const queryClient = useQueryClient();
  const [copiedLink, setCopiedLink] = useState<'cabinet' | 'bot' | null>(null);
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [withdrawalOpen, setWithdrawalOpen] = useState(false);
  const [rewardChoiceError, setRewardChoiceError] = useState<string | null>(null);

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const {
    data: info,
    isLoading,
    isError: infoError,
    refetch: refetchInfo,
  } = useQuery({
    queryKey: ['referral-info'],
    queryFn: referralApi.getReferralInfo,
  });

  // Build referral link for cabinet registration
  const referralLink = info?.referral_code
    ? `${window.location.origin}/login?ref=${info.referral_code}`
    : '';
  const botReferralLink = info?.bot_referral_link || '';

  const rewardChoiceMutation = useMutation({
    mutationFn: referralApi.updateRewardChoice,
    // Ответ эндпоинта — те же условия целиком, поэтому кладём их в кэш сразу:
    // повторный запрос показал бы прежний выбор на долю секунды.
    onSuccess: (updated) => queryClient.setQueryData(['referral-terms'], updated),
    onError: () => setRewardChoiceError(t('referral.rewardSettings.saveError')),
  });

  const { data: terms, isLoading: termsLoading } = useQuery({
    queryKey: ['referral-terms'],
    queryFn: referralApi.getReferralTerms,
  });

  const { data: referralList } = useQuery({
    queryKey: ['referral-list'],
    queryFn: () => referralApi.getReferralList({ per_page: 10 }),
  });

  const { data: earnings } = useQuery({
    queryKey: ['referral-earnings'],
    queryFn: () => referralApi.getReferralEarnings({ per_page: 10 }),
  });

  const { data: branding } = useQuery({
    queryKey: ['branding'],
    queryFn: brandingApi.getBranding,
    staleTime: 60000,
  });

  // Partner status query
  const { data: partnerStatus } = useQuery({
    queryKey: ['partner-status'],
    queryFn: partnerApi.getStatus,
  });

  const isPartner = partnerStatus?.partner_status === 'approved';

  // Withdrawal is available to any referrer: the backend endpoints
  // (/cabinet/referral/withdrawal/*) do not require partner_status, so the
  // section is gated only by the admin visibility flag.
  const withdrawalVisible = terms?.partner_section_visible !== false;

  const {
    data: withdrawalBalance,
    isPending: withdrawalBalancePending,
    isError: withdrawalBalanceFailed,
  } = useQuery({
    queryKey: ['withdrawal-balance'],
    queryFn: withdrawalApi.getBalance,
    enabled: withdrawalVisible,
  });

  const { data: withdrawalHistory } = useQuery({
    queryKey: ['withdrawal-history'],
    queryFn: withdrawalApi.getHistory,
    enabled: withdrawalVisible,
  });
  const withdrawalEnabled = withdrawalBalance?.is_withdrawal_enabled ?? withdrawalBalanceFailed;
  const withdrawalTurnedOff = withdrawalBalance?.is_withdrawal_enabled === false;
  const hasWithdrawalHistory = (withdrawalHistory?.items?.length ?? 0) > 0;
  const withdrawalSectionVisible =
    withdrawalVisible && !withdrawalBalancePending && (withdrawalEnabled || hasWithdrawalHistory);

  // Withdrawal cancel mutation
  const cancelKey = ['withdrawal-cancel'];
  const cancellations = useMutationState({
    filters: {
      mutationKey: cancelKey,
      predicate: ({ state }) => state.status === 'pending' || state.status === 'success',
    },
    select: ({ state }) => state.variables,
  });
  const cancelWithdrawalMutation = useMutation({
    mutationKey: cancelKey,
    mutationFn: withdrawalApi.cancel,
    onSuccess: () => refreshAfterWithdrawalChange(queryClient),
  });

  const isLevelsScheme = terms?.scheme === 'levels';
  const isTiersScheme = isLevelsScheme && terms?.levels_mode === 'tiers';

  /**
   * A reward can be money, subscription days, or both. Days carry
   * amount_kopeks = 0 by design, so formatting by the money amount alone renders
   * a real "+7 days" reward as "+0.00 ₽". Zero money is omitted next to days for
   * the same reason it is on the bot side: it reports the absence of something
   * this programme never promised.
   */
  const formatEarning = useCallback(
    (earning: ReferralEarning) => {
      const days = earning.days_granted ?? 0;
      const money = earning.amount_rubles ?? 0;
      const daysLabel = days
        ? earning.tariff_name
          ? t('referral.daysWithTariff', { count: days, tariff: earning.tariff_name })
          : t('referral.days', { count: days })
        : '';

      if (days && !money) return `+${daysLabel}`;
      if (days) return `${formatPositive(money)} + ${daysLabel}`;
      return formatPositive(money);
    },
    [formatPositive, t],
  );

  const programTerms = useMemo(() => {
    if (!terms) return null;

    // Под схемой `levels` плоские поля ниже не управляют ни одним начислением:
    // выплаты идут по таблице уровней. Показывать их как «условия программы»
    // значило бы обещать пользователю то, чего бот не платит.
    if (terms.scheme === 'levels') {
      return <ProgrammeTerms terms={terms} />;
    }

    const showNewUserBonus = terms.first_topup_bonus_kopeks > 0;
    const showInviterBonus = terms.inviter_bonus_kopeks > 0;
    const cardCount = 2 + (showNewUserBonus ? 1 : 0) + (showInviterBonus ? 1 : 0);
    const gridColsMap: Record<number, string> = {
      2: 'md:grid-cols-2',
      3: 'md:grid-cols-3',
      4: 'md:grid-cols-4',
    };
    const gridCols = gridColsMap[cardCount] ?? 'md:grid-cols-4';

    return (
      <div className="bento-card">
        <h2 className="mb-4 text-lg font-semibold text-dark-100">{t('referral.terms.title')}</h2>
        <div className={`grid grid-cols-2 gap-4 ${gridCols}`}>
          <StatCard
            label={t('referral.terms.commission')}
            value={`${terms.commission_percent}%`}
            icon={<PercentIcon className="h-5 w-5" />}
            tone="neutral"
          />
          <StatCard
            label={t('referral.terms.minTopup')}
            value={`${formatAmount(terms.minimum_topup_rubles)} ${currencySymbol}`}
            icon={<BanknotesIcon className="h-5 w-5" />}
            tone="neutral"
          />
          {showNewUserBonus && (
            <StatCard
              label={t('referral.terms.newUserBonus')}
              value={formatPositive(terms.first_topup_bonus_rubles)}
              icon={<GiftIcon className="h-5 w-5" />}
              tone="success"
            />
          )}
          {showInviterBonus && (
            <StatCard
              label={t('referral.terms.inviterBonus')}
              value={formatPositive(terms.inviter_bonus_rubles)}
              icon={<UserPlusIcon className="h-5 w-5" />}
              tone="success"
            />
          )}
        </div>
      </div>
    );
  }, [terms, t, formatAmount, formatPositive, currencySymbol]);

  const copyLink = async (link: string, type: 'cabinet' | 'bot') => {
    if (!link) return;
    try {
      await copyToClipboard(link);
      setCopiedLink(type);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedLink(null), 2000);
    } catch {
      // clipboard write failed silently
    }
  };

  const { openTelegramLink } = usePlatform();

  const shareLink = () => {
    if (!referralLink) return;
    // Under the levels scheme commission_percent governs nothing — payouts come
    // from the level table — so the invite must not name a rate. This text is what
    // the user forwards to a friend; a wrong number here is a promise made in their
    // name. The bot's own invite was fixed the same way.
    const botName = branding?.name || import.meta.env.VITE_APP_NAME || 'Cabinet';
    const shareText = isLevelsScheme
      ? terms?.referee_bonus_description
        ? t('referral.shareMessageBonus', { bonus: terms.referee_bonus_description, botName })
        : t('referral.shareMessagePlain', { botName })
      : t('referral.shareMessage', { percent: info?.commission_percent || 0, botName });

    if (navigator.share) {
      navigator
        .share({
          title: t('referral.title'),
          text: shareText,
          url: referralLink,
        })
        .catch(() => {});
      return;
    }

    const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(
      referralLink,
    )}&text=${encodeURIComponent(shareText)}`;
    openTelegramLink(telegramUrl);
  };

  if (isLoading || termsLoading) {
    return (
      <PageSkeleton titleWidth="w-40">
        <Skeleton variant="card" className="h-[145px] sm:h-[152px]" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
          <div className="col-span-2 md:col-span-1">
            <StatCard loading />
          </div>
          <StatCard loading />
          <StatCard loading />
        </div>
        <Skeleton variant="card" className="h-48" />
      </PageSkeleton>
    );
  }

  // Show disabled state if referral program is disabled
  if (terms && !terms.is_enabled) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6">
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-dark-800">
          <UsersIcon className="h-12 w-12 text-dark-500" />
        </div>
        <div className="text-center">
          <h1 className="mb-2 text-2xl font-bold text-dark-100">{t('referral.title')}</h1>
          <p className="text-dark-400">{t('referral.disabled')}</p>
        </div>
      </div>
    );
  }

  const invitationUnavailable = infoError && !info;
  const invitationHint = botReferralLink
    ? referralLink
      ? 'referral.inviteBothLinks'
      : 'referral.inviteBotLink'
    : referralLink
      ? 'referral.inviteCabinetLink'
      : 'referral.inviteNoLinks';
  const partnerStatusValue = partnerStatus?.partner_status ?? 'none';
  const showApplySection = partnerStatusValue === 'none';
  const showPendingSection = partnerStatusValue === 'pending';
  const showApprovedSection = partnerStatusValue === 'approved';
  const showRejectedSection = partnerStatusValue === 'rejected';

  return (
    <PageEntrance className="space-y-6">
      <motion.h1
        variants={fadeIn}
        className="text-xl font-bold leading-8 text-dark-50 min-[360px]:text-2xl sm:text-3xl"
      >
        {t('referral.title')}
      </motion.h1>

      <motion.section
        variants={fadeIn}
        className="cabinet-page-hero cabinet-page-hero--referral"
        aria-labelledby="referral-invite-title"
      >
        <h2 id="referral-invite-title" className="text-base font-semibold sm:text-xl">
          {t('dashboard.inviteFriends')}
        </h2>
        {invitationUnavailable ? (
          <div className="space-y-2" role="alert">
            <p className="text-xs leading-snug sm:text-sm">{t('referral.inviteLoadError')}</p>
            <button type="button" className="btn-secondary" onClick={() => void refetchInfo()}>
              {t('common.retry')}
            </button>
          </div>
        ) : (
          <p className="text-xs leading-snug sm:text-sm">{t(invitationHint)}</p>
        )}
      </motion.section>

      {/* Stats Cards */}
      <motion.div variants={staggerItem} className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
        <div className="col-span-2 md:col-span-1">
          <StatCard
            label={t('referral.stats.totalReferrals')}
            value={invitationUnavailable ? '—' : info?.total_referrals || 0}
            icon={<UsersIcon className="h-5 w-5" />}
            tone="neutral"
            subValue={
              invitationUnavailable
                ? undefined
                : `${info?.active_referrals || 0} ${t('referral.stats.activeReferrals').toLowerCase()}`
            }
          />
        </div>
        <StatCard
          label={t('referral.stats.totalEarnings')}
          value={invitationUnavailable ? '—' : formatPositive(info?.total_earnings_rubles || 0)}
          icon={<BanknotesIcon className="h-5 w-5" />}
          tone="success"
          subValue={
            info?.total_earnings_days
              ? t('referral.stats.earnedDays', { count: info.total_earnings_days })
              : undefined
          }
        />
        <StatCard
          label={
            // В режиме «за приглашённых» глубины сети не существует — цепочка не
            // обходится вовсе. Показывать её там значит обещать выплаты за
            // приглашённых чужими приглашёнными, которых в этом режиме не бывает.
            isTiersScheme
              ? t('referral.stats.yourLevel')
              : isLevelsScheme
                ? t('referral.stats.chainDepth')
                : t('referral.stats.commissionRate')
          }
          value={
            isTiersScheme
              ? (terms?.tier_current_level ?? null) === null
                ? t('referral.stats.levelNotReached')
                : String(terms?.tier_current_level)
              : isLevelsScheme
                ? t('referral.stats.levelsValue', { count: terms?.max_level_depth || 1 })
                : invitationUnavailable
                  ? '—'
                  : `${info?.commission_percent || 0}%`
          }
          icon={<PercentIcon className="h-5 w-5" />}
          tone="accent"
        />
      </motion.div>

      {/* Referral Links */}
      {(referralLink || botReferralLink) && (
        <section className="bento-card" aria-labelledby="referral-links-title">
          <h2 id="referral-links-title" className="mb-4 text-lg font-semibold text-dark-100">
            {t('referral.yourLink')}
          </h2>
          <div className="space-y-3">
            {/* Bot link */}
            {botReferralLink && (
              <div>
                <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-dark-300">
                  <TelegramIcon className="h-4 w-4 text-accent-400" />
                  {t('referral.botLink')}
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    readOnly
                    value={botReferralLink}
                    aria-label={t('referral.botLink')}
                    className="input flex-1 text-sm"
                  />
                  <button
                    onClick={() => copyLink(botReferralLink, 'bot')}
                    className={`btn-primary shrink-0 px-4 ${
                      copiedLink === 'bot' ? 'bg-success-500 hover:bg-success-500' : ''
                    }`}
                  >
                    {copiedLink === 'bot' ? <CheckIcon /> : <CopyIcon />}
                    <span className="ml-2">
                      {copiedLink === 'bot' ? t('referral.copied') : t('referral.copyLink')}
                    </span>
                  </button>
                </div>
              </div>
            )}
            {/* Cabinet link */}
            {referralLink && (
              <div>
                <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-dark-300">
                  <LinkIcon className="h-4 w-4 text-accent-400" />
                  {t('referral.cabinetLink')}
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    readOnly
                    value={referralLink}
                    aria-label={t('referral.cabinetLink')}
                    className="input flex-1 text-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={() => copyLink(referralLink, 'cabinet')}
                      className={`btn-primary shrink-0 px-4 ${
                        copiedLink === 'cabinet' ? 'bg-success-500 hover:bg-success-500' : ''
                      }`}
                    >
                      {copiedLink === 'cabinet' ? <CheckIcon /> : <CopyIcon />}
                      <span className="ml-2">
                        {copiedLink === 'cabinet' ? t('referral.copied') : t('referral.copyLink')}
                      </span>
                    </button>
                    <button
                      onClick={shareLink}
                      className="btn-secondary flex shrink-0 items-center px-4"
                    >
                      <ShareIcon className="h-4 w-4" />
                      <span className="ml-2">{t('referral.shareButton')}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
          <p className="mt-3 text-sm text-dark-500">
            {isLevelsScheme
              ? t('referral.shareHintLevels')
              : t('referral.shareHint', { percent: info?.commission_percent || 0 })}
          </p>
        </section>
      )}

      {/* Program Terms */}
      {programTerms}

      {/* Reward Settings */}
      {terms && (
        <div className="mt-6">
          <RewardSettings
            terms={terms}
            pending={rewardChoiceMutation.isPending}
            onChange={(payload) => {
              setRewardChoiceError(null);
              rewardChoiceMutation.mutate(payload);
            }}
          />
          {/* Ошибка сохранения обязана быть видна: без неё нажатие выглядит
              принятым, а выбор остаётся прежним. */}
          {rewardChoiceError && (
            <p className="mt-2 rounded-xl border border-error-500/30 bg-error-500/10 p-3 text-sm text-error-400">
              {rewardChoiceError}
            </p>
          )}
        </div>
      )}

      {/* Referrals List */}
      <div className="bento-card">
        <h2 className="mb-4 text-lg font-semibold text-dark-100">{t('referral.yourReferrals')}</h2>
        {referralList?.items && referralList.items.length > 0 ? (
          <div className="space-y-3">
            {referralList.items.map((ref) => (
              <div
                key={ref.id}
                className="flex items-center justify-between rounded-xl border border-dark-700/30 bg-dark-800/30 p-3"
              >
                <div>
                  <div className="font-medium text-dark-100">
                    {ref.first_name || ref.username || t('referral.anonymousUser', { id: ref.id })}
                  </div>
                  <div className="mt-0.5 text-xs text-dark-500">
                    {new Date(ref.created_at).toLocaleDateString(i18n.language)}
                  </div>
                </div>
                {ref.has_paid ? (
                  <span className="badge-success">{t('referral.status.paid')}</span>
                ) : (
                  <span className="badge-neutral">{t('referral.status.pending')}</span>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="py-12 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-dark-800">
              <UsersIcon className="h-8 w-8 text-dark-500" />
            </div>
            <div className="text-dark-400">{t('referral.noReferrals')}</div>
          </div>
        )}
      </div>

      {/* Earnings History */}
      {earnings?.items && earnings.items.length > 0 && (
        <div className="bento-card">
          <h2 className="mb-4 text-lg font-semibold text-dark-100">
            {t('referral.earningsHistory')}
          </h2>
          <div className="space-y-3">
            {earnings.items.map((earning) => (
              <div
                key={earning.id}
                className="flex items-center justify-between rounded-xl border border-dark-700/30 bg-dark-800/30 p-3"
              >
                <div>
                  <div className="text-dark-100">
                    {earning.referral_first_name ||
                      earning.referral_username ||
                      t('referral.anonymousReferral')}
                  </div>
                  <div className="mt-0.5 text-xs text-dark-500">
                    {t(`referral.reasons.${earning.reason}`, earning.reason)}
                    {(earning.level ?? 1) > 1 &&
                      ` • ${t('referral.levelBadge', { count: earning.level ?? 1 })}`}{' '}
                    • {new Date(earning.created_at).toLocaleDateString(i18n.language)}
                  </div>
                </div>
                <div className="font-semibold text-success-400">{formatEarning(earning)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== Partner Application Section ==================== */}

      {terms?.partner_section_visible !== false && (
        <button
          type="button"
          className="bento-card flex min-h-11 w-full items-center justify-between text-left md:hidden"
          aria-expanded={partnerOpen}
          aria-controls="referral-partner-content"
          onClick={() => setPartnerOpen((open) => !open)}
        >
          <span className="flex items-center gap-3 font-semibold text-dark-100">
            <PartnerIcon className="h-5 w-5 text-accent-400" />
            {t('referral.partner.partnerStatus')}
          </span>
          <ChevronDownIcon
            className={`h-5 w-5 text-dark-400 transition-transform ${partnerOpen ? 'rotate-180' : ''}`}
          />
        </button>
      )}

      <div
        id="referral-partner-content"
        className={`space-y-6 ${partnerOpen ? 'block' : 'hidden md:block'}`}
      >
        {/* Status: none — Become a Partner CTA */}
        {terms?.partner_section_visible !== false && showApplySection && (
          <div className="bento-card">
            <div className="flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-accent-500/10 text-accent-400">
                <PartnerIcon className="h-8 w-8" />
              </div>
              <div className="flex-1">
                <h2 className="text-lg font-semibold text-dark-100">
                  {t('referral.partner.becomePartner')}
                </h2>
                <p className="mt-1 text-sm text-dark-400">
                  {t(
                    withdrawalTurnedOff
                      ? 'referral.partner.becomePartnerDescNoWithdrawal'
                      : 'referral.partner.becomePartnerDesc',
                  )}
                </p>
                <button
                  onClick={() => navigate('/referral/partner/apply')}
                  className="btn-primary mt-4 px-6"
                >
                  {t('referral.partner.applyButton')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Status: pending — Application Under Review */}
        {terms?.partner_section_visible !== false && showPendingSection && (
          <div className="bento-card border-warning-500/20">
            <div className="flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-warning-500/10 text-warning-400">
                <ClockIcon />
              </div>
              <div className="flex-1">
                <h2 className="text-lg font-semibold text-dark-100">
                  {t('referral.partner.underReview')}
                </h2>
                <p className="mt-1 text-sm text-dark-400">
                  {t('referral.partner.underReviewDesc')}
                </p>
                {partnerStatus?.latest_application?.created_at && (
                  <p className="mt-2 text-xs text-dark-500">
                    {t('referral.partner.submittedAt', {
                      date: new Date(
                        partnerStatus.latest_application.created_at,
                      ).toLocaleDateString(i18n.language),
                    })}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Status: approved — Partner Badge */}
        {terms?.partner_section_visible !== false && showApprovedSection && (
          <div className="bento-card border-success-500/20">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-success-500/10 text-success-400">
                <PartnerIcon className="h-8 w-8" />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-semibold text-dark-100">
                    {t('referral.partner.partnerStatus')}
                  </h2>
                  <span className="badge-success">{t('referral.partner.active')}</span>
                </div>
                <p className="mt-1 text-sm text-dark-400">
                  {t('referral.partner.commissionInfo', {
                    percent: partnerStatus?.commission_percent ?? 0,
                  })}
                </p>
              </div>
              {withdrawalSectionVisible && (
                <a href="#withdrawal-section" className="btn-secondary hidden px-4 sm:flex">
                  {t('referral.withdrawal.goToWithdrawal')}
                </a>
              )}
            </div>
          </div>
        )}

        {/* Status: rejected — Rejection Notice */}
        {terms?.partner_section_visible !== false && showRejectedSection && (
          <div className="bento-card border-error-500/20">
            <div className="flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-error-500/10 text-error-400">
                <ExclamationIcon className="h-8 w-8" />
              </div>
              <div className="flex-1">
                <h2 className="text-lg font-semibold text-dark-100">
                  {t('referral.partner.rejected')}
                </h2>
                {partnerStatus?.latest_application?.admin_comment && (
                  <p className="mt-1 text-sm text-dark-300">
                    {partnerStatus.latest_application.admin_comment}
                  </p>
                )}
                <button
                  onClick={() => navigate('/referral/partner/apply')}
                  className="btn-primary mt-4 px-6"
                >
                  {t('referral.partner.reapplyButton')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================== Partner Campaigns Section ==================== */}

        {terms?.partner_section_visible !== false &&
          isPartner &&
          partnerStatus?.campaigns &&
          partnerStatus.campaigns.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-500/10 text-accent-400">
                  <LinkIcon />
                </div>
                <h2 className="text-lg font-semibold text-dark-100">
                  {t('referral.partner.yourCampaigns')}
                </h2>
              </div>

              {partnerStatus.campaigns.map((campaign) => (
                <CampaignCard key={campaign.id} campaign={campaign} />
              ))}
            </div>
          )}
      </div>

      {/* ==================== Withdrawal Section ==================== */}

      {withdrawalSectionVisible && (
        <>
          <button
            type="button"
            className="bento-card flex min-h-11 w-full items-center justify-between text-left md:hidden"
            aria-label={t('referral.withdrawal.title')}
            aria-expanded={withdrawalOpen}
            aria-controls="withdrawal-section"
            onClick={() => setWithdrawalOpen((open) => !open)}
          >
            <span className="flex items-center gap-3 font-semibold text-dark-100">
              <WalletIcon className="h-5 w-5 text-accent-400" />
              {t('referral.withdrawal.title')}
            </span>
            <ChevronDownIcon
              className={`h-5 w-5 text-dark-400 transition-transform ${withdrawalOpen ? 'rotate-180' : ''}`}
            />
          </button>

          <div
            id="withdrawal-section"
            className={`space-y-6 ${withdrawalOpen ? 'block' : 'hidden md:block'}`}
          >
            {/* Withdrawal Balance Card */}
            {withdrawalEnabled && withdrawalBalance && (
              <div className="bento-card">
                <div className="mb-4 flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-500/10 text-accent-400">
                    <WalletIcon className="h-8 w-8" />
                  </div>
                  <h2 className="text-lg font-semibold text-dark-100">
                    {t('referral.withdrawal.title')}
                  </h2>
                </div>

                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  <div className="col-span-2 md:col-span-1">
                    <StatCard
                      label={t('referral.withdrawal.available')}
                      value={formatWithCurrency(withdrawalBalance.available_total / 100)}
                      icon={<WalletIcon className="h-5 w-5" />}
                      tone="success"
                    />
                  </div>
                  <StatCard
                    label={t('referral.withdrawal.totalEarned')}
                    value={formatWithCurrency(withdrawalBalance.total_earned / 100)}
                    icon={<BanknotesIcon className="h-5 w-5" />}
                    tone="neutral"
                  />
                  <StatCard
                    label={t('referral.withdrawal.withdrawn')}
                    value={formatWithCurrency(withdrawalBalance.withdrawn / 100)}
                    icon={<ArrowUpIcon className="h-5 w-5" />}
                    tone="neutral"
                  />
                  <StatCard
                    label={t('referral.withdrawal.spent')}
                    value={formatWithCurrency(withdrawalBalance.referral_spent / 100)}
                    icon={<CardIcon className="h-5 w-5" />}
                    tone="neutral"
                  />
                  <StatCard
                    label={t('referral.withdrawal.pending')}
                    value={formatWithCurrency(withdrawalBalance.pending / 100)}
                    icon={<ArrowDownIcon className="h-5 w-5" />}
                    tone="warning"
                  />
                </div>

                <WithdrawalAmounts balance={withdrawalBalance} />
                <div className="mt-4">
                  <button
                    onClick={() => navigate('/referral/withdrawal/request')}
                    disabled={!withdrawalBalance.can_request}
                    className={`btn-primary w-full px-6 sm:w-auto ${
                      !withdrawalBalance.can_request ? 'cursor-not-allowed opacity-50' : ''
                    }`}
                  >
                    {t('referral.withdrawal.requestButton')}
                  </button>
                  {!withdrawalBalance.can_request && withdrawalBalance.cannot_request_reason ? (
                    <p className="mt-2 text-xs text-dark-500">
                      {withdrawalBalance.cannot_request_reason}
                    </p>
                  ) : (
                    withdrawalBalance.min_amount_kopeks > 0 && (
                      <p className="mt-2 text-xs text-dark-500">
                        {t('referral.withdrawal.minAmount', {
                          amount: formatWithCurrency(withdrawalBalance.min_amount_kopeks / 100),
                        })}
                      </p>
                    )
                  )}
                </div>
              </div>
            )}

            {/* Withdrawal History */}
            <div className="bento-card">
              <h2 className="mb-4 text-lg font-semibold text-dark-100">
                {t('referral.withdrawal.history')}
              </h2>
              {cancelWithdrawalMutation.isError && (
                <p role="alert" className="mb-3 text-sm text-error-400">
                  {getLocalizedApiErrorMessage(
                    cancelWithdrawalMutation.error,
                    t('referral.withdrawal.cancelError'),
                    t,
                  )}
                </p>
              )}
              {withdrawalHistory?.items && withdrawalHistory.items.length > 0 ? (
                <div className="space-y-3">
                  {withdrawalHistory.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded-xl border border-dark-700/30 bg-dark-800/30 p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-dark-100">
                            {formatWithCurrency(item.amount_rubles)}
                          </span>
                          <span className={getWithdrawalStatusBadge(item.status)}>
                            {t(`referral.withdrawal.status.${item.status}`, item.status)}
                          </span>
                        </div>
                        <WithdrawalHold item={item} />
                        <div className="mt-0.5 text-xs text-dark-500">
                          {new Date(item.created_at).toLocaleDateString(i18n.language)}
                          {item.payment_details && (
                            <span className="ml-1">
                              &bull;{' '}
                              {item.payment_details.length > 40
                                ? `${item.payment_details.slice(0, 40)}...`
                                : item.payment_details}
                            </span>
                          )}
                        </div>
                        {item.admin_comment && (
                          <div className="mt-1 text-xs text-dark-400">{item.admin_comment}</div>
                        )}
                      </div>
                      {item.status === 'pending' && !cancellations.includes(item.id) && (
                        <button
                          onClick={() => cancelWithdrawalMutation.mutate(item.id)}
                          disabled={cancelWithdrawalMutation.isPending}
                          className="ml-3 shrink-0 text-sm text-error-400 transition-colors hover:text-error-300"
                        >
                          {t('common.cancel')}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center">
                  <div className="text-dark-400">{t('referral.withdrawal.noHistory')}</div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </PageEntrance>
  );
}
