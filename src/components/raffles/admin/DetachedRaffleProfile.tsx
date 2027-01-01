import type { ReactNode } from 'react';
import { PromptDialogHost } from '@/components/PromptDialogHost';
import { useTranslation } from 'react-i18next';

/** The existing user card is embedded in the paired-permission profile route. */
export function DetachedRaffleProfile({
  onClose,
  children,
}: {
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <main className="min-h-screen bg-dark-950 p-4 sm:p-6">
      <button type="button" className="btn-secondary mb-4" onClick={onClose}>
        {t('common.close')}
      </button>
      <PromptDialogHost />
      {children}
    </main>
  );
}
