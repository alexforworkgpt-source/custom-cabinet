import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/components/primitives/Button';

export function GiftShareUnavailable({ refresh, busy }: { refresh: () => void; busy: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="w-full space-y-3 text-center">
      <p role="status" className="text-sm text-dark-300">
        {t('gift.noClaimData')}
      </p>
      <Button
        fullWidth
        className="touch-target h-auto py-3"
        aria-label={t('common.refresh')}
        loading={busy}
        onClick={refresh}
      >
        {t('common.refresh')}
      </Button>
      <Button fullWidth className="touch-target h-auto py-3" variant="secondary" asChild>
        <Link to="/support">{t('nav.support')}</Link>
      </Button>
    </div>
  );
}
