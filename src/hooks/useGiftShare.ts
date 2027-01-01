import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { brandingApi } from '@/api/branding';
import { hasBot54Contract } from '@/config/upstreamBotContract';
import { buildGiftClaimArtifacts, type GiftClaimSource } from '@/utils/giftShare';

export function useGiftShare(gift: GiftClaimSource) {
  const { t } = useTranslation();
  const legacy = !hasBot54Contract();
  const { data: widgetConfig } = useQuery({
    queryKey: ['telegram-widget-config'],
    queryFn: brandingApi.getTelegramWidgetConfig,
    enabled: legacy,
    staleTime: 60000,
  });
  const { code, botLink, cabinetLink } = buildGiftClaimArtifacts(gift, {
    botUsername: legacy
      ? widgetConfig?.bot_username || import.meta.env.VITE_TELEGRAM_BOT_USERNAME || ''
      : '',
    origin: legacy ? window.location.origin : '',
  });
  const message = [
    t('gift.shareText'),
    code ? `${t('gift.codeLabel')} ${code}` : null,
    botLink ? `${t('gift.shareModalActivateVia')} ${botLink}` : null,
    cabinetLink ? `${t('gift.shareModalActivateViaCabinet')} ${cabinetLink}` : null,
  ]
    .filter(Boolean)
    .join('\n');
  return { code, botLink, cabinetLink, message };
}
