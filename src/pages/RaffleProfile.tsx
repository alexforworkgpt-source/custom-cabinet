import { useTranslation } from 'react-i18next';
import { RaffleProfileForm } from '@/components/raffles/RaffleProfileForm';
import { WebBackButton } from '@/components/WebBackButton';
import { Card } from '@/components/data-display/Card';
import { useAuthStore } from '@/store/auth';
import { usePageMobileNavigation } from '@/components/layout/AppShell/MobileNavigation';
export default function RaffleProfile() {
  const { t } = useTranslation();
  const owner = useAuthStore((s) => s.user?.id);
  usePageMobileNavigation('section');
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <WebBackButton to="/raffles" inPageHeading />
        <h1 className="text-2xl font-bold text-dark-50 sm:text-3xl">{t('raffle.profile.title')}</h1>
      </div>
      {owner != null && (
        <Card>
          <RaffleProfileForm key={owner} owner={owner} />
        </Card>
      )}
    </div>
  );
}
