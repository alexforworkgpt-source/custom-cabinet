import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Button } from '@/components/primitives/Button';
import { saveReturnUrl } from '@/utils/token';
import type { useGiftActivation } from '@/hooks/useGiftActivation';
import { TariffChoicePrompt } from './TariffChoicePrompt';

interface Props {
  token?: string;
  name: string | null;
  signed: ReturnType<typeof useGiftActivation>;
  busy: boolean;
  authenticated: boolean;
  choosing: boolean;
}

export function GiftAccountAction({ token, name, signed, busy, authenticated, choosing }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return authenticated ? (
    <>
      {signed.choice ? (
        <TariffChoicePrompt
          name={name}
          subscriptions={signed.choice.items}
          busy={signed.busy}
          onCancel={signed.cancel}
          onAnswer={(answer) => signed.choice && signed.activate(signed.choice.code, answer)}
        />
      ) : (
        <Button
          className="touch-target h-auto py-3"
          fullWidth
          disabled={signed.busy || busy}
          onClick={() => token && signed.activate(token)}
        >
          {t('gift.activateSignedIn')}
        </Button>
      )}
      {signed.error && (
        <p role="alert" className="text-sm text-error-400">
          {signed.error}
        </p>
      )}
    </>
  ) : (
    <Button
      className="touch-target h-auto py-3"
      fullWidth
      disabled={busy}
      onClick={() => {
        if (!token) return;
        const from = `/buy/gift/${encodeURIComponent(token)}`;
        saveReturnUrl(from);
        navigate('/login', { state: { from } });
      }}
    >
      {t(choosing ? 'gift.chooseAfterLogin' : 'landing.signIn')}
    </Button>
  );
}
