import { useState, useRef, useEffect, useCallback } from 'react';
import { getYooKassaPaymentId } from '@/utils/paymentStatus';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';

import { useAuthStore } from '../store/auth';
import { hasTargetBotContract } from '../config/upstreamBotContract';
import { balanceApi, CheckoutStorageError } from '../api/balance';
import { useCurrency } from '../hooks/useCurrency';
import { checkRateLimit, getRateLimitResetTime, RATE_LIMIT_KEYS } from '../utils/rateLimit';
import { useCloseOnSuccessNotification } from '../store/successNotification';
import { useHaptic, usePlatform } from '@/platform';
import { fadeIn, staggerContainer, staggerItem } from '@/components/motion/transitions';
import type { SubscriptionsListResponse } from '../types';
import BentoCard from '../components/ui/BentoCard';
import {
  loadTopUpPendingInfo,
  clearTopUpPendingInfo,
  saveTopUpPendingInfo,
  type TopUpPendingInfo,
} from '../utils/topUpStorage';
import { getReadyTopUpClosePath, getTopUpReturnPath } from '../utils/topUpReturnPath';
import { openPaymentUrl } from '../utils/openPaymentUrl';
import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { copyToClipboard } from '@/utils/clipboard';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useTransientOverlayBackHandler } from '@/providers/TransientOverlayBackProvider';
import { YooKassaNotice } from './YooKassaResult';
import { useSavedTopUp } from '@/hooks/useSavedTopUp';
import { TopUpOptions, getPreferredOptionId } from '@/components/TopUpOptions';
import { savedMethodChannel } from '@/utils/savedMethodChannel';
import { useCreatedTopUpStatus } from '@/hooks/useCreatedTopUpStatus';
import {
  CardIcon,
  CheckIcon,
  CopyIcon,
  CryptoIcon,
  ExclamationIcon,
  ExternalLinkIcon,
  SparklesIcon,
  StarIcon,
} from '@/components/icons';

function isCurrentTopUp(started: TopUpPendingInfo) {
  const current = loadTopUpPendingInfo();
  return (
    useAuthStore.getState().user?.id === started.owner_id &&
    current?.created_at === started.created_at &&
    current.owner_id === started.owner_id &&
    current.method_id === started.method_id &&
    current.payment_id === ''
  );
}

const getMethodIcon = (methodId: string) => {
  const id = methodId.toLowerCase();
  if (id.includes('stars')) return <StarIcon />;
  if (id.includes('crypto') || id.includes('ton') || id.includes('usdt')) return <CryptoIcon />;
  return <CardIcon />;
};

export default function TopUpAmount() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { methodId } = useParams<{ methodId: string }>();
  const [searchParams] = useSearchParams();
  const { formatAmount, currencySymbol, convertAmount, convertToRub, targetCurrency } =
    useCurrency();
  const { openInvoice, openTelegramLink, openLink, platform } = usePlatform();
  const haptic = useHaptic();
  const inputRef = useRef<HTMLInputElement>(null);
  const submissionLockRef = useRef(false);

  const returnTo = searchParams.get('returnTo');
  const rawInitialAmount = searchParams.get('amount');
  const initialAmountRubles = rawInitialAmount ? parseFloat(rawInitialAmount) : undefined;

  // Fetch payment methods with a real query (dedupes with the method-selection page and
  // Balance via the shared ['payment-methods'] key). A non-reactive getQueryData read used
  // to dead-end on an infinite spinner whenever the cache was cold — reload, browser-back
  // from the provider page, or a deep link straight to this route.
  const { data: methods, isLoading: isMethodsLoading } = useQuery({
    queryKey: ['payment-methods'],
    queryFn: balanceApi.getPaymentMethods,
  });
  const method = methods?.find((m) => m.id === methodId);
  const requiresPaymentEmail = method?.id === 'antilopay' && hasTargetBotContract();
  const user = useAuthStore((state) => state.user);
  const saved = useSavedTopUp(method, user?.id);
  const [paymentEmail, setPaymentEmail] = useState<{
    accountId: number | undefined;
    email: string;
  }>();
  const emailRef = useRef<HTMLInputElement>(null);
  const customerEmail =
    paymentEmail && paymentEmail.accountId === user?.id ? paymentEmail.email : (user?.email ?? '');

  const handleSuccess = useCallback(() => {
    navigate(getTopUpReturnPath(returnTo), { replace: true });
  }, [navigate, returnTo]);

  // Auto-redirect when success notification appears (e.g., balance topped up via WebSocket)
  useCloseOnSuccessNotification(() => {
    if (methodId === 'yookassa' && loadTopUpPendingInfo()?.method_id === 'yookassa') return;
    handleSuccess();
  });

  const currencyDecimals = targetCurrency === 'IRR' || targetCurrency === 'RUB' ? 0 : 2;
  const getQuickValue = (rub: number) =>
    targetCurrency === 'IRR'
      ? Math.round(convertAmount(rub)).toString()
      : convertAmount(rub).toFixed(currencyDecimals);
  const [amountChoice, setAmountChoice] = useState<
    { kind: 'manual'; value: string } | { kind: 'quick'; rubles: number }
  >();
  const prefillRubles =
    initialAmountRubles && Number.isFinite(initialAmountRubles) && initialAmountRubles > 0
      ? initialAmountRubles
      : undefined;
  const exactRubles =
    amountChoice?.kind === 'quick'
      ? amountChoice.rubles
      : amountChoice === undefined
        ? prefillRubles
        : undefined;
  const amount =
    amountChoice?.kind === 'manual'
      ? amountChoice.value
      : exactRubles === undefined
        ? ''
        : amountChoice === undefined && currencyDecimals === 0
          ? Math.ceil(convertAmount(exactRubles)).toString()
          : getQuickValue(exactRubles);
  const [error, setError] = useState<string | null>(null);
  const [selectedOption, setSelectedOption] = useState<string | null>(getPreferredOptionId(method));
  const [paymentPhone, setPaymentPhone] = useState('');
  const needsPaymentPhone = requiresPaymentPhone(method?.id, selectedOption);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Discard the previous payer's input when its scope changes.
  useEffect(() => setPaymentPhone(''), [user?.id, method?.id, selectedOption]);
  const [attempt, setAttempt] = useState<TopUpPendingInfo | null>(null);
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null);
  const [qrPayload, setQrPayload] = useState<string | null>(null);
  const handleTopUpBack = useCallback(() => {
    if (paymentUrl) {
      const subscriptions = queryClient.getQueryData<SubscriptionsListResponse>([
        'subscriptions-list',
      ]);
      navigate(
        getReadyTopUpClosePath(
          returnTo,
          subscriptions?.subscriptions.map((item) => item.id),
        ),
        { replace: true },
      );
      return;
    }
    const query = searchParams.toString();
    navigate(`/balance/top-up${query ? `?${query}` : ''}`, { replace: true });
  }, [paymentUrl, returnTo, navigate, searchParams, queryClient]);
  useTransientOverlayBackHandler(Boolean(methodId), handleTopUpBack);
  const [copied, setCopied] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);
  // Once methods have loaded, redirect to method selection if this method id is unknown.
  useEffect(() => {
    if (methodId && methods && !method) {
      const params = new URLSearchParams();
      const amount = searchParams.get('amount');
      const rt = searchParams.get('returnTo');
      if (amount) params.set('amount', amount);
      if (rt) params.set('returnTo', rt);
      const qs = params.toString();
      navigate(`/balance/top-up${qs ? `?${qs}` : ''}`, { replace: true });
    }
  }, [methodId, methods, method, navigate, searchParams]);

  useEffect(() => {
    if (!method?.options || method.options.length === 0) {
      if (selectedOption !== null) {
        setSelectedOption(null);
      }
      return;
    }

    const optionExists = method.options.some((option) => option.id === selectedOption);
    if (!optionExists) {
      setSelectedOption(getPreferredOptionId(method));
    }
  }, [method, selectedOption]);

  const starsPaymentMutation = useMutation({
    mutationFn: (amountKopeks: number) => balanceApi.createStarsInvoice(amountKopeks),
    onSuccess: async (data) => {
      if (!data.invoice_url) {
        setError(t('balance.errors.noPaymentLink'));
        submissionLockRef.current = false;
        return;
      }
      try {
        const status = await openInvoice(data.invoice_url);
        if (status === 'paid') {
          haptic.notification('success');
          setError(null);
          handleSuccess();
        } else if (status === 'failed') {
          haptic.notification('error');
          setError(t('wheel.starsPaymentFailed'));
          submissionLockRef.current = false;
        } else {
          submissionLockRef.current = false;
        }
      } catch (e) {
        setError(t('balance.errors.generic', { details: String(e) }));
        submissionLockRef.current = false;
      }
    },
    onError: (err: unknown) => {
      haptic.notification('error');
      setError(getLocalizedApiErrorMessage(err, t('balance.errors.invoiceFailed'), t));
      submissionLockRef.current = false;
    },
  });

  const topUpMutation = useMutation<
    {
      payment_id: string;
      payment_url?: string;
      invoice_url?: string;
      amount_kopeks: number;
      amount_rubles: number;
      status: string;
      expires_at: string | null;
      qr_payload?: string | null;
    },
    unknown,
    { amountKopeks: number; cardId?: number; owner?: number; option?: string },
    TopUpPendingInfo | null
  >({
    onMutate: ({ amountKopeks, owner, cardId }) => {
      if (method?.id !== 'yookassa') return null;
      const pending = {
        owner_id: owner,
        saved_card_id: cardId,
        amount_kopeks: amountKopeks,
        method_id: method.id,
        method_name: method.name || 'YooKassa',
        payment_id: '',
        created_at: Date.now(),
        returnTo: getTopUpReturnPath(returnTo),
      };
      saveTopUpPendingInfo(pending);
      return pending;
    },
    mutationFn: ({ amountKopeks, cardId, owner, option }) => {
      if (!method) throw new Error('Method not loaded');
      if (cardId) {
        if (!owner || useAuthStore.getState().user?.id !== owner)
          throw new Error('Payment owner changed');
        return balanceApi.createSavedCardTopUp(amountKopeks, cardId, owner);
      }
      if (requiresPaymentEmail)
        return balanceApi.createTopUp(amountKopeks, method.id, option, customerEmail.trim());
      if (needsPaymentPhone)
        return balanceApi.createTopUp(
          amountKopeks,
          method.id,
          option,
          undefined,
          paymentPhone.trim(),
        );
      return balanceApi.createTopUp(amountKopeks, method.id, option);
    },
    onSuccess: (data, { amountKopeks, cardId }, started) => {
      const redirectUrl = data?.payment_url || data?.invoice_url;
      if (started) {
        if (!isCurrentTopUp(started)) return;
        const pending = {
          ...started,
          payment_id: getYooKassaPaymentId(data, amountKopeks),
        };
        saveTopUpPendingInfo(pending);
        if (cardId || !redirectUrl || data.amount_kopeks !== amountKopeks) {
          navigate('/balance/top-up/result?method=yookassa', { replace: true });
          return;
        }
        setAttempt(pending);
      }
      if (redirectUrl) {
        // Save payment info for the result page (do BEFORE possible redirect,
        // иначе после window.location.href этот код не выполнится).
        if (!started && method && data.payment_id) {
          const methodKey = method.id.toLowerCase().replace(/-/g, '_');
          const displayName =
            method.name || t(`balance.paymentMethods.${methodKey}.name`, { defaultValue: '' });
          saveTopUpPendingInfo({
            amount_kopeks: data.amount_kopeks,
            method_id: method.id,
            method_name: displayName,
            payment_id: data.payment_id,
            created_at: Date.now(),
            returnTo: getTopUpReturnPath(returnTo),
          });
        }

        // open_url_direct: seamless флоу как при покупке подарка.
        // window.location.href внутри Telegram MiniApp WebView навигирует
        // в том же контейнере без открытия внешнего браузера. После
        // оплаты return_url возвращает на /balance/top-up/result.
        //
        // t.me/ URL (Telegram Stars, CryptoBot) — всегда через нативный
        // handler (openInvoice / openTelegramLink в setPaymentUrl-ветке).
        // Stars уже отбит раньше через starsPaymentMutation, здесь — защита
        // на случай CryptoBot и других Telegram-deep-link провайдеров.
        // toLowerCase для устойчивости к редким провайдерам, которые могут вернуть
        // URL в нестандартном регистре. Также покрываем tg:// scheme на всякий случай.
        const lowerUrl = redirectUrl.toLowerCase();
        const isTelegramDeepLink =
          lowerUrl.startsWith('https://t.me/') ||
          lowerUrl.startsWith('http://t.me/') ||
          lowerUrl.startsWith('tg://');
        if (data.qr_payload) {
          setQrPayload(data.qr_payload);
          setPaymentUrl(redirectUrl);
          return;
        }
        if (method?.open_url_direct && !isTelegramDeepLink) {
          // In the Telegram WebView, same-container navigation to the provider page breaks
          // when it hands off to a bank app via a custom scheme (SBP) — Android shows
          // ERR_UNKNOWN_URL_SCHEME, iOS opens nothing (bug #654272). Open externally there;
          // on web keep same-tab navigation.
          setPaymentUrl(redirectUrl);
          openPaymentUrl(redirectUrl, platform, openLink);
          return;
        }

        setPaymentUrl(redirectUrl);
      } else {
        submissionLockRef.current = false;
      }
    },
    onError: (err: unknown, _amount, started) => {
      if (started) {
        if (!isCurrentTopUp(started)) return;
        if (started.saved_card_id && err instanceof CheckoutStorageError) {
          clearTopUpPendingInfo();
          setError(t('balance.savedCheckoutUnavailable'));
          submissionLockRef.current = false;
          return;
        }
        const status = axios.isAxiosError(err) ? err.response?.status : undefined;
        if (!status || status >= 500 || status === 408 || status === 409) {
          navigate('/balance/top-up/result?method=yookassa', { replace: true });
          return;
        }
        clearTopUpPendingInfo();
      }
      const detail = getLocalizedApiErrorMessage(err, t('balance.errors.paymentFailed'), t);
      setError(detail.includes('not yet implemented') ? t('balance.useBot') : detail);
      submissionLockRef.current = false;
    },
  });

  const status = useCreatedTopUpStatus(methodId, topUpMutation.data?.payment_id, attempt);

  // Auto-focus input (only on desktop — mobile keyboard hides bottom nav)
  useEffect(() => {
    if (platform === 'telegram') return;
    const timer = setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus({ preventScroll: true });
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [platform]);

  // Spinner only while methods are actually loading. Once the query has resolved without
  // this method, the redirect effect above navigates away (so we render nothing here rather
  // than spinning forever on a cold cache).
  if (!method) {
    if (!isMethodsLoading) {
      return null;
    }
    return (
      <SkeletonGroup className="space-y-3">
        <Skeleton variant="card" count={3} className="h-16" />
      </SkeletonGroup>
    );
  }

  const hasOptions = method.options && method.options.length > 0;
  const channel = saved.selected ? savedMethodChannel(saved.selected.method_type) : selectedOption;
  const blocked = saved.blocked || (hasOptions && !channel);
  const minimumFor = (id: string | null | undefined) =>
    Math.max(
      method.min_amount_kopeks,
      method.options?.find((option) => option.id === id)?.min_amount_kopeks ?? 0,
    ) / 100;
  const minRubles = minimumFor(channel);
  const maxRubles = method.max_amount_kopeks / 100;
  const methodKey = method.id.toLowerCase().replace(/-/g, '_');
  const isStarsMethod = methodKey.includes('stars');
  const methodName =
    method.name || t(`balance.paymentMethods.${methodKey}.name`, { defaultValue: '' });

  const handleSubmit = (hosted = false) => {
    if (submissionLockRef.current || saved.loading || (saved.missing && !hosted)) return;
    const minRubles = minimumFor(hosted ? 'link_method' : channel);
    setError(null);
    setPaymentUrl(null);
    setQrPayload(null);
    inputRef.current?.blur();

    if (requiresPaymentEmail && (!customerEmail.trim() || !emailRef.current?.checkValidity())) {
      setError(t('balance.paymentEmailInvalid'));
      emailRef.current?.focus();
      return;
    }
    if (needsPaymentPhone && !isValidPaymentPhone(paymentPhone)) {
      setError(t('balance.paymentPhoneInvalid'));
      return;
    }
    if (!hosted && hasOptions && !channel) {
      setError(t('balance.errors.selectMethod'));
      return;
    }
    const amountCurrency = parseFloat(amount);
    if (Number.isNaN(amountCurrency) || amountCurrency <= 0) {
      setError(t('balance.errors.enterAmount'));
      return;
    }
    const amountRubles = convertToRub(amountCurrency);

    // URL and quick amounts are already exact RUB values. A rate update only changes their display.
    let canonicalRubles = exactRubles ?? amountRubles;
    if (exactRubles === undefined && targetCurrency !== 'RUB') {
      // Hand-typed non-RUB amount: snap up to the minimum when it lands within one
      // display-currency rounding step below it, so typing the advertised (rounded)
      // minimum isn't rejected by FX rounding.
      const decimals = targetCurrency === 'IRR' ? 0 : 2;
      const roundingStep = convertToRub(10 ** -decimals);
      if (canonicalRubles < minRubles && canonicalRubles >= minRubles - roundingStep) {
        canonicalRubles = minRubles;
      }
    }

    if (canonicalRubles < minRubles || canonicalRubles > maxRubles) {
      setError(t('balance.errors.amountRange', { min: minRubles, max: maxRubles }));
      return;
    }

    if (!checkRateLimit(RATE_LIMIT_KEYS.PAYMENT, 3, 30000)) {
      setError(
        t('balance.errors.rateLimit', { seconds: getRateLimitResetTime(RATE_LIMIT_KEYS.PAYMENT) }),
      );
      return;
    }

    // Round for exact sources; ceil a hand-typed amount so float noise never lands sub-kopeck
    // under the chosen value.
    const amountKopeks =
      targetCurrency === 'RUB' || exactRubles !== undefined
        ? Math.round(canonicalRubles * 100)
        : Math.ceil(canonicalRubles * 100);
    submissionLockRef.current = true;
    if (isStarsMethod) {
      starsPaymentMutation.mutate(amountKopeks);
    } else {
      topUpMutation.mutate({
        amountKopeks,
        cardId: hosted ? undefined : saved.selected?.id,
        owner: user?.id,
        option: hosted ? 'link_method' : selectedOption || undefined,
      });
    }
  };

  const quickAmounts = (
    method.quick_amounts != null
      ? method.quick_amounts.map((kopeks) => kopeks / 100)
      : [100, 300, 500, 1000]
  ).filter((a) => a >= minRubles && a <= maxRubles);
  const isPending = topUpMutation.isPending || starsPaymentMutation.isPending;
  const paymentCreated = Boolean(paymentUrl);

  const handleOpenPayment = () => {
    if (!paymentUrl) return;
    if (paymentUrl.includes('t.me/')) {
      openTelegramLink(paymentUrl);
    } else {
      openLink(paymentUrl);
    }
  };

  const handleCopyUrl = async () => {
    if (!paymentUrl) return;
    try {
      await copyToClipboard(paymentUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard write failed silently
    }
  };

  return (
    <motion.div
      className="mx-auto max-w-lg space-y-5"
      variants={staggerContainer}
      initial="initial"
      animate="animate"
    >
      {/* Header icon and method */}
      <motion.div variants={fadeIn} className="flex items-center gap-4 pb-1">
        <div
          className={`flex h-14 w-14 items-center justify-center rounded-2xl ${
            isStarsMethod
              ? 'bg-gradient-to-br from-yellow-500/20 to-orange-500/20 text-yellow-400'
              : 'bg-gradient-to-br from-accent-500/20 to-accent-600/20 text-accent-400'
          }`}
        >
          <div className="flex h-7 w-7 items-center justify-center">{getMethodIcon(method.id)}</div>
        </div>
        <div className="flex-1">
          <h3 className="text-lg font-bold text-dark-100">{methodName}</h3>
          <p className="text-sm text-dark-400">
            {formatAmount(minRubles, 0)} – {formatAmount(maxRubles, 0)} {currencySymbol}
          </p>
        </div>
      </motion.div>

      <TopUpOptions
        method={method}
        selectedOption={selectedOption}
        saved={saved}
        disabled={isPending || paymentCreated}
        onChoose={setSelectedOption}
        onLink={() => handleSubmit(true)}
      />

      {needsPaymentPhone && <PaymentPhoneInput value={paymentPhone} onChange={setPaymentPhone} />}
      {requiresPaymentEmail && (
        <motion.div variants={staggerItem} className="space-y-2">
          <label htmlFor="payment-email" className="text-sm font-medium text-dark-400">
            {t('balance.paymentEmail')}
          </label>
          <input
            id="payment-email"
            ref={emailRef}
            className="input w-full"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={customerEmail}
            aria-describedby="payment-email-help"
            onChange={(event) => {
              setPaymentEmail({ accountId: user?.id, email: event.target.value });
              setError(null);
            }}
          />
          <p id="payment-email-help" className="text-sm text-dark-400">
            {t('balance.paymentEmailHelp')}
          </p>
        </motion.div>
      )}
      {/* Amount input + Submit button - inline */}
      <motion.div variants={staggerItem} className="space-y-2">
        <label htmlFor="top-up-amount" className="text-sm font-medium text-dark-400">
          {t('balance.enterAmount')}
        </label>
        <div className="flex gap-2">
          <div
            className={`relative flex-1 rounded-2xl border transition-all duration-200 ${
              isInputFocused
                ? 'border-transparent bg-dark-800 ring-2 ring-accent-500/50'
                : 'border-dark-700/50 bg-dark-800/70'
            }`}
          >
            <input
              id="top-up-amount"
              ref={inputRef}
              type="number"
              inputMode="decimal"
              enterKeyHint="done"
              value={amount}
              onChange={(e) => {
                setAmountChoice({ kind: 'manual', value: e.target.value });
              }}
              onFocus={() => setIsInputFocused(true)}
              onBlur={() => setIsInputFocused(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder="0"
              className="h-14 w-full bg-transparent px-4 pr-12 rtl:pr-16 text-xl font-bold text-dark-100 placeholder:text-dark-600 focus:outline-none"
              autoComplete="off"
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-base font-semibold text-dark-500">
              {currencySymbol}
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleSubmit()}
            disabled={blocked || isPending || paymentCreated || !amount || parseFloat(amount) <= 0}
            aria-busy={isPending || undefined}
            className={`flex h-14 shrink-0 items-center justify-center gap-2 overflow-hidden rounded-2xl px-6 text-base font-bold transition-colors duration-200 ${
              blocked || isPending || paymentCreated || !amount || parseFloat(amount) <= 0
                ? 'cursor-not-allowed bg-dark-700 text-dark-500'
                : isStarsMethod
                  ? 'bg-gradient-to-r from-yellow-500 to-orange-500 text-white shadow-lg shadow-yellow-500/25 hover:from-yellow-400 hover:to-orange-400 active:from-yellow-600 active:to-orange-600'
                  : 'bg-accent-500 text-on-accent shadow-lg shadow-accent-500/25 transition-colors hover:bg-accent-400 active:bg-accent-600'
            }`}
          >
            {isPending ? (
              <>
                <span
                  aria-hidden="true"
                  className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white"
                />
                <span>{t('common.processing')}</span>
              </>
            ) : (
              <>
                <SparklesIcon className="h-4 w-4" />
                <span>{t('balance.topUp')}</span>
              </>
            )}
          </button>
        </div>
      </motion.div>

      {/* Quick amount buttons */}
      {quickAmounts.length > 0 && (
        <motion.div variants={staggerItem} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {quickAmounts.map((a) => {
            const val = getQuickValue(a);
            const isSelected = amount === val;
            return (
              <BentoCard
                key={a}
                as="button"
                type="button"
                onClick={() => {
                  setAmountChoice({ kind: 'quick', rubles: a });
                  inputRef.current?.blur();
                }}
                hover
                glow={isSelected}
                className={`flex h-12 flex-col items-center justify-center px-2 py-0 ${
                  isSelected ? 'border-accent-500/50 bg-accent-500/10' : ''
                }`}
              >
                <span
                  className={`text-base font-bold ${isSelected ? 'text-accent-400' : 'text-dark-200'}`}
                >
                  {formatAmount(a, 0)}
                </span>
                <span
                  className={`mt-0.5 text-xs ${isSelected ? 'text-accent-400/70' : 'text-dark-500'}`}
                >
                  {currencySymbol}
                </span>
              </BentoCard>
            );
          })}
        </motion.div>
      )}

      {/* Error message */}
      {error && (
        <motion.div
          variants={staggerItem}
          className="flex items-center gap-2 rounded-xl border border-error-500/20 bg-error-500/10 p-3"
          role="alert"
        >
          <ExclamationIcon className="h-5 w-5 shrink-0 text-error-400" />
          <span className="text-sm text-error-400">{error}</span>
        </motion.div>
      )}

      {/* Payment link display - shown when URL is received */}
      {attempt && !status.checking && !status.paid && (
        <div className="flex flex-col gap-3 text-center">
          <YooKassaNotice {...status} />
        </div>
      )}
      {paymentUrl && !status.failed && (
        <motion.div
          variants={staggerItem}
          className="space-y-3 rounded-2xl border border-success-500/20 bg-success-500/10 p-4"
        >
          <div className="flex items-center gap-2 text-success-400">
            <CheckIcon className="h-5 w-5" />
            <span className="font-semibold">{t('balance.paymentReady')}</span>
          </div>

          {qrPayload ? (
            <div className="flex flex-col items-center gap-2">
              <div className="rounded-xl bg-white p-3" data-testid="topup-qr">
                <QRCodeSVG
                  value={qrPayload}
                  size={192}
                  level="M"
                  includeMargin={false}
                  role="img"
                  aria-label={t('balance.scanQrToPay')}
                />
              </div>
              <p className="text-center text-sm text-dark-400">{t('balance.scanQrToPay')}</p>
            </div>
          ) : (
            <p className="text-sm text-dark-400">{t('balance.clickToOpenPayment')}</p>
          )}

          <button
            type="button"
            onClick={handleOpenPayment}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-success-500 font-bold text-white transition-colors hover:bg-success-400 active:bg-success-600"
          >
            <ExternalLinkIcon />
            <span>{t('balance.openPaymentPage')}</span>
          </button>

          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1 rounded-lg border border-dark-700/50 bg-dark-800/70 px-3 py-2">
              <p className="truncate text-xs text-dark-500">{paymentUrl}</p>
            </div>
            <button
              type="button"
              onClick={handleCopyUrl}
              className={`shrink-0 rounded-lg p-2.5 transition-colors ${
                copied
                  ? 'bg-success-500/20 text-success-400'
                  : 'bg-dark-800/70 text-dark-400 hover:bg-dark-700 hover:text-dark-200'
              }`}
              title={t('common.copy')}
            >
              {copied ? <CheckIcon className="h-5 w-5" /> : <CopyIcon className="h-5 w-5" />}
            </button>
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}
import PaymentPhoneInput, {
  isValidPaymentPhone,
  requiresPaymentPhone,
} from '@/components/PaymentPhoneInput';
