import { useEffect, useState, useCallback, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { copyToClipboard } from '../utils/clipboard';
import { isIOS, openAppScheme } from '../utils/openAppScheme';
import { CheckIcon, CopyIcon, ExclamationIcon, ExternalLinkIcon } from '@/components/icons';
import { Card } from '@/components/data-display/Card';

type Status = 'countdown' | 'fallback' | 'error';

// App schemes configuration - same as miniapp
const appSchemes = [
  { scheme: 'happ://', name: 'Happ' },
  { scheme: 'incy://', name: 'INCY' },
  { scheme: 'dodoapp://', name: 'DoDo' },
  { scheme: 'nimb://', name: 'Nimb' },
  { scheme: 'flclash://', name: 'FlClash' },
  { scheme: 'clash://', name: 'Clash Meta' },
  { scheme: 'sing-box://', name: 'sing-box' },
  { scheme: 'v2rayng://', name: 'v2rayNG' },
  { scheme: 'sub://', name: 'Shadowrocket' },
  { scheme: 'shadowrocket://', name: 'Shadowrocket' },
  { scheme: 'hiddify://', name: 'Hiddify' },
  { scheme: 'streisand://', name: 'Streisand' },
  { scheme: 'quantumult://', name: 'Quantumult X' },
  { scheme: 'surge://', name: 'Surge' },
  { scheme: 'loon://', name: 'Loon' },
  { scheme: 'nekobox://', name: 'NekoBox' },
  { scheme: 'v2box://', name: 'V2Box' },
];

// Same mobile store destinations as public/miniapp/redirect.html.
function getStoreLink(scheme?: string) {
  if (isIOS()) {
    if (scheme === 'happ://')
      return 'https://apps.apple.com/us/app/happ-proxy-utility/id6504287215';
    if (scheme === 'incy://') return 'https://apps.apple.com/us/app/incy/id6756943388';
  } else if (/Android/i.test(navigator.userAgent)) {
    if (scheme === 'happ://') return 'https://play.google.com/store/apps/details?id=com.happproxy';
    if (scheme === 'incy://') return 'https://play.google.com/store/apps/details?id=llc.itdev.incy';
  }
  return null;
}

const COUNTDOWN_SECONDS = 5;

// Validate deep link to prevent javascript: and other dangerous schemes
const isValidDeepLink = (url: string): boolean => {
  if (!url) return false;
  const lowerUrl = url.toLowerCase().trim();
  // Block dangerous schemes
  // eslint-disable-next-line no-script-url -- listing dangerous schemes to block them
  const dangerousSchemes = ['javascript:', 'data:', 'vbscript:', 'file:'];
  if (dangerousSchemes.some((scheme) => lowerUrl.startsWith(scheme))) {
    return false;
  }
  // Only allow known app schemes
  return appSchemes.some((app) => lowerUrl.startsWith(app.scheme));
};

export default function DeepLinkRedirect() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState<Status>('countdown');
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const [copied, setCopied] = useState(false);
  const fallbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Parse raw query string to preserve '+' chars in base64 crypto links.
  // URLSearchParams decodes '+' as space, breaking ss://, vless:// etc.
  // decodeURIComponent does NOT treat '+' as space, so parsing raw pairs is correct.
  const getRawParam = (key: string): string => {
    const search = window.location.search.substring(1);
    for (const pair of search.split('&')) {
      const idx = pair.indexOf('=');
      if (idx === -1) continue;
      if (decodeURIComponent(pair.substring(0, idx)) === key) {
        return decodeURIComponent(pair.substring(idx + 1));
      }
    }
    return '';
  };

  // Get parameters
  const deepLink = getRawParam('url') || getRawParam('deeplink') || '';
  const subscriptionUrl = getRawParam('sub') || '';
  const appParam = searchParams.get('app') || '';

  // Detect app from deep link
  const appInfo = deepLink
    ? appSchemes.find((a) => deepLink.toLowerCase().startsWith(a.scheme))
    : null;
  const appName = appInfo?.name || appParam || 'VPN';
  const storeLink = getStoreLink(appInfo?.scheme);
  const logo = ['Happ', 'INCY', 'Hiddify'].includes(appName) ? appName.toLowerCase() : null;

  // Open deep link via a contained iframe attempt so a custom scheme the in-app
  // WebView can't resolve doesn't replace this page with net::ERR_UNKNOWN_URL_SCHEME
  // (Android) / silently fail (iOS) and wipe the fallback UI. See openAppScheme.
  const openDeepLink = useCallback(() => {
    if (!deepLink || !isValidDeepLink(deepLink)) return;
    openAppScheme(deepLink);
  }, [deepLink]);

  // Countdown timer effect
  useEffect(() => {
    if (!deepLink || !isValidDeepLink(deepLink)) {
      setStatus('error');
      return;
    }

    if (status !== 'countdown') return;

    // React can replay state updaters in StrictMode. Launch only from the timer.
    let remaining = COUNTDOWN_SECONDS;
    const timer = setInterval(() => {
      remaining -= 1;
      setCountdown(remaining);
      if (remaining === 0) {
        clearInterval(timer);
        openDeepLink();
        fallbackTimeoutRef.current = setTimeout(() => setStatus('fallback'), 2000);
      }
    }, 1000);

    return () => {
      clearInterval(timer);
      // Cleanup fallback timeout on unmount
      if (fallbackTimeoutRef.current) {
        clearTimeout(fallbackTimeoutRef.current);
        fallbackTimeoutRef.current = null;
      }
    };
  }, [deepLink, status, openDeepLink]);

  const handleCopyLink = async () => {
    const linkToCopy = subscriptionUrl || deepLink;
    // Clear previous timeout to prevent stacking
    if (copiedTimeoutRef.current) {
      clearTimeout(copiedTimeoutRef.current);
    }
    await copyToClipboard(linkToCopy);
    setCopied(true);
    copiedTimeoutRef.current = setTimeout(() => setCopied(false), 2000);
  };

  // Cleanup copied timeout on unmount
  useEffect(() => {
    return () => {
      if (copiedTimeoutRef.current) {
        clearTimeout(copiedTimeoutRef.current);
      }
    };
  }, []);

  // Progress percentage
  const progress = ((COUNTDOWN_SECONDS - countdown) / COUNTDOWN_SECONDS) * 100;

  return (
    <main className="min-h-viewport flex items-center justify-center p-4">
      <Card size="lg" className="w-full max-w-sm text-center">
        {status !== 'error' && (
          <header className="mb-5 flex items-center gap-3.5 border-b border-dark-700 pb-5 text-start">
            <div className="relative h-[54px] w-[54px] shrink-0">
              <svg
                className="h-full w-full rounded-[14px] bg-accent-500/15 text-accent-400"
                viewBox="0 0 54 54"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M27 11.5c4 3 8.5 4.7 13 5v9c0 8-5.8 14.1-13 17-7.2-2.9-13-9-13-17v-9c4.5-.3 9-2 13-5Z"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                />
                <circle cx="27" cy="25" r="3.3" fill="currentColor" />
                <path d="M27 27v5" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
              </svg>
              {logo && (
                <img
                  alt=""
                  className="absolute inset-0 h-full w-full rounded-[14px]"
                  src={`/miniapp/${logo}.svg`}
                  onError={(e) => {
                    e.currentTarget.hidden = true;
                  }}
                />
              )}
            </div>
            <div>
              <strong className="text-lg">{appName}</strong>
              <p className="text-sm text-dark-400">{t('deepLink.adding')}</p>
            </div>
          </header>
        )}
        {status === 'countdown' && (
          <>
            <h1 className="text-[22px] font-bold leading-tight tracking-tight">
              {t('deepLink.opening', { app: appName })}
            </h1>
            <p className="mt-2 text-balance text-sm text-dark-400">{t('deepLink.confirm')}</p>
            <div
              className="my-6 h-1 overflow-hidden rounded-full bg-accent-500/15"
              role="progressbar"
              aria-label={t('deepLink.redirecting')}
              aria-valuenow={progress}
            >
              <div
                className="h-full rounded-full bg-accent-500 transition-all duration-1000 ease-linear motion-reduce:transition-none"
                style={{ width: `${progress}%` }}
              />
            </div>
            <button
              type="button"
              onClick={openDeepLink}
              className="btn-primary flex w-full items-center justify-center gap-2 py-3"
            >
              {t('deepLink.launch', { app: appName })}
              <ExternalLinkIcon className="h-5 w-5" />
            </button>
          </>
        )}

        {status === 'fallback' && (
          <>
            <h1 className="text-[22px] font-bold leading-tight tracking-tight">
              {t('deepLink.trouble', { app: appName })}
            </h1>
            <p className="mt-2 text-balance text-sm text-dark-400">
              {t('deepLink.checkInstalled')}
            </p>
            <button type="button" onClick={openDeepLink} className="btn-primary mt-6 w-full py-3">
              {t('deepLink.tryAgain')}
            </button>
          </>
        )}

        {status !== 'error' && (
          <button
            type="button"
            aria-live="polite"
            onClick={handleCopyLink}
            className="btn-secondary mt-2.5 flex w-full items-center justify-center gap-2 py-3"
          >
            {copied ? (
              <>
                <CheckIcon className="h-5 w-5" />
                {t('deepLink.copied')}
              </>
            ) : (
              <>
                <CopyIcon className="h-5 w-5" />
                {t('deepLink.copy')}
              </>
            )}
          </button>
        )}
        {status === 'fallback' && (
          <>
            {storeLink && (
              <a
                className="btn-secondary mt-2.5 flex w-full items-center justify-center gap-2 py-3"
                href={storeLink}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('deepLink.install', { app: appName })}
                <ExternalLinkIcon className="h-5 w-5" />
              </a>
            )}
            <details className="mt-5 border-t border-dark-700 pt-2">
              <summary className="cursor-pointer py-3 text-sm font-semibold">
                {t('deepLink.manualConnect')}
              </summary>
              <ol className="space-y-3 text-start text-sm">
                {[
                  t('deepLink.step1'),
                  `${t('deepLink.step2')} ${appName}`,
                  t('deepLink.step3'),
                  t('deepLink.step4'),
                ].map((step, i) => (
                  <li key={step} className="flex items-start gap-2">
                    <span
                      aria-hidden="true"
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-500/15 text-xs font-semibold text-accent-400"
                    >
                      {i + 1}
                    </span>
                    {step}
                  </li>
                ))}
              </ol>
            </details>
            <button
              type="button"
              onClick={() => navigate('/subscriptions')}
              className="mt-2 w-full py-2 text-sm text-dark-400 hover:text-dark-200"
            >
              {t('deepLink.backToCabinet')}
            </button>
          </>
        )}
        {/* Error State */}
        {status === 'error' && (
          <>
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-error-500/15">
              <ExclamationIcon className="h-8 w-8 text-error-400" />
            </div>
            <h1 className="mb-2 text-[22px] font-bold leading-tight tracking-tight">
              {t('deepLink.invalidTitle')}
            </h1>
            <p className="mb-6 text-sm text-dark-400">{t('deepLink.invalidHelp')}</p>
            <button onClick={() => navigate('/subscriptions')} className="btn-primary w-full py-3">
              {t('deepLink.goToSubscription')}
            </button>
          </>
        )}
      </Card>
    </main>
  );
}
