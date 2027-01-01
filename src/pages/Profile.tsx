import { uiLocale } from '@/utils/uiLocale';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { usePlatform } from '@/platform';
import { useQuery } from '@tanstack/react-query';
import { promoApi } from '@/api/promo';
import { motion } from 'framer-motion';
import { useAuthStore } from '../store/auth';
import { useUserAvatar } from '@/hooks/useUserAvatar';
import { ProfileIdentity } from '@/components/profile/ProfileIdentity';
import { emailProofState } from '../utils/emailProof';
import { brandingApi, type EmailAuthEnabled } from '../api/branding';
import { Card } from '@/components/data-display/Card';
import { LogoutButton } from '@/components/LogoutButton';
import { fadeIn, staggerItem } from '@/components/motion/transitions';
import { PageEntrance } from '@/components/motion/PageEntrance';
import {
  CalendarBlankIcon,
  ChevronRightIcon,
  MailIcon,
  TelegramIcon,
  UsersIcon,
} from '@/components/icons';
import ProfileHubSections, { ProfileAdminSection } from '@/components/profile/ProfileHubSections';
import { useTheme } from '@/hooks/useTheme';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';

export default function Profile() {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const avatar = useUserAvatar(user);
  const { data: promoGroup } = useQuery({
    queryKey: ['promo-group-discounts'],
    queryFn: promoApi.getGroupDiscounts,
    enabled: Boolean(user),
    staleTime: 30_000,
    retry: false,
  });
  const isAdmin = useAuthStore((state) => state.isAdmin);
  const logout = useAuthStore((state) => state.logout);
  const { toggleTheme, isDark, canToggle: canToggleTheme } = useTheme();
  const { wheelEnabled, hasContests, hasRaffles, hasPolls, giftEnabled } = useFeatureFlags();

  // Check if email auth is enabled
  const { data: emailAuthConfig } = useQuery<EmailAuthEnabled>({
    queryKey: ['email-auth-enabled'],
    queryFn: brandingApi.getEmailAuthEnabled,
    staleTime: 60000,
  });
  const isEmailAuthEnabled = emailAuthConfig?.enabled ?? true;

  const { haptic } = usePlatform();

  return (
    <PageEntrance className="space-y-6">
      <motion.div variants={fadeIn}>
        <h1 className="text-2xl font-bold text-dark-50 sm:text-3xl">{t('profile.title')}</h1>
      </motion.div>

      {/* User Info Card */}
      <motion.div variants={fadeIn}>
        <Card size="md" className="p-0">
          <ProfileIdentity user={user} avatar={avatar} groupName={promoGroup?.group_name?.trim()} />
          <div className="relative -mt-3 rounded-t-2xl bg-dark-900 px-4 pb-4 pt-2">
            <div className="divide-y divide-dark-700">
              <div className="flex min-h-12 items-center justify-between gap-4 py-2">
                <span className="flex min-w-0 items-center gap-3 text-dark-400">
                  <TelegramIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{t('profile.telegramId')}</span>
                </span>
                {user?.telegram_id ? (
                  <span className="min-w-0 break-all text-right font-medium text-dark-100">
                    {user.telegram_id}
                  </span>
                ) : (
                  <Link
                    to="/profile/accounts"
                    aria-label={`${t('profile.accounts.link')} ${t('profile.telegramId')}`}
                    className="flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-medium text-accent-400 transition-colors hover:bg-dark-800/70 hover:text-accent-300"
                  >
                    {t('profile.accounts.link')}
                  </Link>
                )}
              </div>
              {isEmailAuthEnabled && (
                <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 max-[360px]:gap-x-1.5">
                  <span className="flex min-w-0 items-center gap-3 text-dark-400 max-[360px]:gap-1">
                    <MailIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span>{t('auth.email')}</span>
                  </span>
                  {user?.email ? (
                    <span className="ms-auto min-w-0 break-all text-right text-sm font-medium text-dark-100">
                      {user.email}
                      {emailProofState(user) === 'notProven' && (
                        <span className="block break-normal text-warning-400">
                          {t('profile.emailNotProven')}
                        </span>
                      )}
                    </span>
                  ) : (
                    <Link
                      to="/profile/accounts"
                      aria-label={`${t('profile.accounts.link')} ${t('auth.email')}`}
                      className="flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-medium text-accent-400 transition-colors hover:bg-dark-800/70 hover:text-accent-300"
                    >
                      {t('profile.accounts.link')}
                    </Link>
                  )}
                </div>
              )}
              <div className="flex min-h-12 items-center justify-between gap-4 py-2">
                <span className="flex min-w-0 items-center gap-3 text-dark-400">
                  <CalendarBlankIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{t('profile.registeredAt')}</span>
                </span>
                <span className="font-medium text-dark-100">
                  {user?.created_at
                    ? new Date(user.created_at).toLocaleDateString(uiLocale())
                    : '-'}
                </span>
              </div>
            </div>
            <Link
              to="/profile/accounts"
              className="group mt-2 flex min-h-12 items-center gap-3 rounded-xl py-2 text-dark-200 transition-colors hover:bg-dark-800/70 hover:text-dark-100"
            >
              <UsersIcon className="h-5 w-5 shrink-0 text-dark-400 transition-colors group-hover:text-accent-400" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">
                  {t('profile.accounts.goToAccounts')}
                </span>
                <span className="block text-xs text-dark-400">
                  {t('profile.accounts.subtitle')}
                </span>
              </span>
              <ChevronRightIcon className="h-4 w-4 shrink-0 text-dark-500 transition-colors group-hover:text-dark-300 rtl:rotate-180" />
            </Link>
          </div>
        </Card>
      </motion.div>

      <motion.div variants={staggerItem}>
        <ProfileHubSections
          isDark={isDark}
          canToggleTheme={canToggleTheme}
          onToggleTheme={() => {
            haptic.impact('light');
            toggleTheme();
          }}
          giftEnabled={giftEnabled}
          wheelEnabled={wheelEnabled}
          hasContests={hasContests}
          hasRaffles={hasRaffles}
          hasPolls={hasPolls}
        />
      </motion.div>

      {isAdmin && (
        <motion.div variants={staggerItem}>
          <ProfileAdminSection />
        </motion.div>
      )}

      <motion.div variants={staggerItem} className="pt-2">
        <LogoutButton
          variant="profile"
          onLogout={() => {
            haptic.impact('light');
            logout();
          }}
        />
      </motion.div>
    </PageEntrance>
  );
}
