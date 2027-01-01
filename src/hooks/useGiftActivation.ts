import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { giftApi, type ActivateGiftResponse } from '@/api/gift';
import { tokenStorage } from '@/utils/token';
import { getApiErrorMessage, getApiErrorCode } from '@/utils/api-error';
import { getLocalizedApiErrorMessage } from '@/utils/api-error-display';
import {
  tariffChoiceFromError,
  isOfferedChoice,
  type AccountTariffChoiceAnswer,
  type TariffChoiceSubscription,
} from '@/utils/tariffChoice';

export function useGiftActivation() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [choice, setChoice] = useState<{ code: string; items: TariffChoiceSubscription[] } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ActivateGiftResponse>();
  const [completed, setCompleted] = useState<ReadonlySet<string>>(() => new Set());
  const [refundedCode, setRefundedCode] = useState<string>();
  const running = useRef(false);
  const canActivate = (code: string) =>
    Boolean(code && !busy && !result && code !== refundedCode && !completed.has(code));
  async function activate(code: string, answer?: AccountTariffChoiceAnswer) {
    if (running.current || !canActivate(code)) return;
    if (answer && (choice?.code !== code || !isOfferedChoice(choice.items, answer))) return;
    const session = tokenStorage.sessionSignal;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      const activated = await giftApi.activateGiftCode(code, answer);
      if (session.aborted || session !== tokenStorage.sessionSignal) return;
      setChoice(null);
      setCompleted((previous) => new Set(previous).add(code));
      setResult(activated);
      for (const key of [
        'gift-received',
        'gift-sent',
        'balance',
        'subscription',
        'subscriptions-list',
      ]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    } catch (err) {
      if (session.aborted || session !== tokenStorage.sessionSignal) return;
      const items = tariffChoiceFromError(err);
      setChoice(items ? { code, items } : null);
      if (getApiErrorCode(err) === 'purchase_refunded') {
        setRefundedCode(code);
        setError(t('apiErrors.purchaseRefunded'));
        return;
      }
      if (!items)
        setError(
          getApiErrorMessage(err, '') === 'Cannot activate your own gift'
            ? t('gift.activateSelfError')
            : getLocalizedApiErrorMessage(err, t('gift.activateError'), t),
        );
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  function cancel() {
    if (!running.current) {
      setChoice(null);
      setError(null);
    }
  }
  function dismissSuccess() {
    if (result) setResult(undefined);
  }
  return {
    activate,
    busy,
    result,
    choice,
    error,
    cancel,
    refundedCode,
    canActivate,
    dismissSuccess,
  };
}
