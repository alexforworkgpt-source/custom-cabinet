import type { GiftClaimArtifacts } from '@/utils/giftShare';
import { useTranslation } from 'react-i18next';
import { CopyableField } from './CopyableField';

export function GiftShareFields({ code, botLink, cabinetLink }: GiftClaimArtifacts) {
  const { t } = useTranslation();
  return (
    <div className="w-full space-y-3">
      {code && <CopyableField label={t('gift.codeLabel')} value={code} />}
      {botLink && <CopyableField label={t('landing.giftLink.telegramLabel')} value={botLink} />}
      {cabinetLink && <CopyableField label={t('landing.giftLink.linkLabel')} value={cabinetLink} />}
    </div>
  );
}
