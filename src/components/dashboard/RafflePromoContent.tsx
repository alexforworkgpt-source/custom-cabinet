import { useTranslation } from 'react-i18next';
import type { RaffleBanner } from '@/api/raffles';
import { resolveNewsMediaUrl } from '@/api/newsMedia';
import { TicketIcon } from '@/components/icons';
import { formatDateTime } from '@/utils/raffle';

export default function RafflePromoContent({ banner }: { banner: RaffleBanner }) {
  const { t, i18n } = useTranslation();
  const count = banner.my_tickets?.total ?? 0;
  const pending = banner.my_tickets?.pending_profile ?? 0;
  const draw = formatDateTime(banner.draw_at, i18n.language);
  const timing =
    banner.status === 'frozen'
      ? t('raffle.banner.frozen', { date: draw })
      : t('raffle.banner.active', {
          date: formatDateTime(banner.accrual_ends_at, i18n.language),
          draw,
        });
  return (
    <>
      <div className="relative z-10 min-w-0 flex-1 text-[var(--promo-secondary)]">
        <h2 className="truncate font-display text-base font-semibold leading-tight text-[var(--promo-title)] sm:text-xl">
          {banner.title}
        </h2>
        <p className="mt-1 text-xs">{timing}</p>
        <p className="mt-1 text-xs font-medium text-[var(--promo-primary)]">
          {count
            ? t('raffle.banner.tickets', { count })
            : t(
                banner.status === 'active'
                  ? 'raffle.banner.noTickets'
                  : 'raffle.banner.noTicketsFrozen',
              )}
          {pending > 0 && <> · {t('raffle.pendingProfileCount', { count: pending })}</>}
        </p>
      </div>
      <div className="mt-7 shrink-0 self-center ps-2" aria-hidden="true">
        {banner.banner_url ? (
          <img
            src={resolveNewsMediaUrl(banner.banner_url, true)}
            alt=""
            className="h-12 w-12 rounded-xl object-cover sm:h-16 sm:w-24"
          />
        ) : (
          <TicketIcon className="h-10 w-10 text-[var(--promo-primary)]" />
        )}
      </div>
    </>
  );
}
