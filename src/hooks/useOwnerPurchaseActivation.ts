import { getApiErrorCode } from '../utils/api-error';
import { tokenStorage } from '../utils/token';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { landingApi, type PendingLandingPurchase, type PurchaseStatus } from '../api/landings';
import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import {
  tariffChoiceFromError,
  isOfferedChoice,
  type AccountTariffChoiceAnswer,
  type TariffChoiceSubscription,
} from '../utils/tariffChoice';

/**
 * Activation of a landing purchase credited to the signed-in owner's account.
 * Multi-tariff: when the tariff is already live the server asks (409
 * `tariff_choice_required` with the owner's subscriptions), and the answer repeats
 * the request — add the days to a chosen subscription or activate a separate copy.
 */
export function useOwnerPurchaseActivation(onActivated?: (result: PurchaseStatus) => void) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [refunded, setRefunded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<{ token: string; items: TariffChoiceSubscription[] } | null>(
    null,
  );
  const running = useRef(false);
  const completed = useRef<string | null>(null);

  const activate = useCallback(
    async (token: string, answer?: AccountTariffChoiceAnswer) => {
      if (running.current || completed.current === token) return;
      if (answer && (prompt?.token !== token || !isOfferedChoice(prompt.items, answer))) return;
      const session = tokenStorage.sessionSignal;
      running.current = true;
      setBusy(true);
      setError(null);
      try {
        const result = await landingApi.activateMyPurchase(token, answer);
        if (session !== tokenStorage.sessionSignal || session.aborted) return;
        setPrompt(null);
        completed.current = token;
        const pending = { queryKey: ['landing-pending-purchases'] };
        queryClient.setQueriesData<PendingLandingPurchase[]>(pending, (list) =>
          list?.filter((item) => item.token !== token),
        );
        void queryClient.invalidateQueries(pending);
        void queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
        void queryClient.invalidateQueries({ queryKey: ['subscription'] });
        onActivated?.(result);
      } catch (err) {
        if (session !== tokenStorage.sessionSignal || session.aborted) return;
        const code = getApiErrorCode(err);
        if (code === 'purchase_refunded' || code === 'account_login_required') {
          if (code === 'purchase_refunded') {
            completed.current = token;
            setRefunded(true);
            setPrompt(null);
            setError(t('apiErrors.purchaseRefunded'));
          }
          void queryClient.invalidateQueries({ queryKey: ['landing-pending-purchases'] });
          await queryClient.invalidateQueries({ queryKey: ['purchase-status', token] });
          if (
            code === 'purchase_refunded' ||
            session.aborted ||
            session !== tokenStorage.sessionSignal
          )
            return;
        }
        const subscriptions = tariffChoiceFromError(err);
        setPrompt(subscriptions ? { token, items: subscriptions } : null);
        if (!subscriptions) {
          setError(getLocalizedApiErrorMessage(err, t('landing.activationFailed'), t));
        }
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [onActivated, queryClient, t, prompt],
  );

  const cancel = () => {
    if (!running.current) setPrompt(null);
  };
  return { activate, busy, error, refunded, choice: prompt?.items ?? null, cancel };
}
