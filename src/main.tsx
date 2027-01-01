import React from 'react';
import { BrowserRouter, matchPath, Route, Routes } from 'react-router';
import { PlatformProvider } from './platform/PlatformProvider';
import { hasBot54Contract } from './config/upstreamBotContract';
import { raffleRoutes } from './config/raffleRoutes';
import ReactDOM from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  init,
  restoreInitData,
  mountMiniApp,
  miniAppReady,
  mountViewport,
  expandViewport,
  mountSwipeBehavior,
  disableVerticalSwipes,
  mountClosingBehavior,
  disableClosingConfirmation,
  mountBackButton,
  bindThemeParamsCssVars,
  bindViewportCssVars,
  requestFullscreen,
  isFullscreen,
} from '@telegram-apps/sdk-react';
import { clearStaleSessionIfNeeded } from './utils/token';
import { installEncodingSurrogateGuard } from './utils/installEncodingSurrogateGuard';
import { getTelegramInitData } from './utils/telegramInitData';
import { captureContactPrefillFromUrl } from './utils/contactPrefill';
import { useAuthStore } from './store/auth';
import { AppWithNavigator } from './AppWithNavigator';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initLogoPreload } from './api/branding';
import { checkBackendOnStartup } from './api/health';
import { getCachedFullscreenEnabled, isTelegramMobile } from './hooks/useTelegramSDK';
import { applyTelegramLanguage, i18nReady } from './i18n';
import { themeColorsQueryOptions } from './api/themeColors';
import { applyThemeColors } from './hooks/useThemeColors';
import { readThemeColorsHint } from './utils/themeColorsHint';
import { UI } from './config/constants';
import './styles/fonts/manrope.css';
import './styles/globals.css';

// Harden the global encoders against lone UTF-16 surrogates (truncated emoji in
// backend names/remarks) BEFORE anything renders or fetches — otherwise such a
// string crashes any encodeURI/encodeURIComponent/btoa path on iOS WebKit,
// including qrcode.react's internal encodeURI. See installEncodingSurrogateGuard.
installEncodingSurrogateGuard();

// Polyfill Object.hasOwn for older iOS/Android WebViews (Safari < 15.4, old Chrome).
// @telegram-apps/sdk v3 depends on valibot which uses Object.hasOwn internally.
// Without this, init() throws LaunchParamsRetrieveError on affected devices.
// See: https://github.com/Telegram-Mini-Apps/tma.js/issues/683
const objectWithHasOwn = Object as {
  hasOwn?: (obj: object, prop: PropertyKey) => boolean;
};
if (typeof objectWithHasOwn.hasOwn !== 'function') {
  objectWithHasOwn.hasOwn = (obj: object, prop: PropertyKey): boolean =>
    // biome-ignore lint/suspicious/noPrototypeBuiltins: This is the Object.hasOwn polyfill for older WebViews.
    Object.prototype.hasOwnProperty.call(obj, prop);
}

// Capture and remove contact before auth, health, analytics, or landing API
// requests can expose it through a later URL or Referer.
captureContactPrefillFromUrl();

// Public results never start an account session, even in a signed-in browser.
const publicResults =
  hasBot54Contract() && Boolean(matchPath(raffleRoutes.numbers.path, location.pathname));
const PublicRaffleNumbers = React.lazy(() => import('./pages/PublicRaffleNumbers'));

// Only initialize Telegram SDK when running inside Telegram
const isTelegramEnv =
  !!(window as unknown as Record<string, unknown>).TelegramWebviewProxy ||
  location.hash.includes('tgWebApp') ||
  location.search.includes('tgWebApp');

const HMR_KEY = '__tg_sdk_initialized';
const alreadyInitialized = (window as unknown as Record<string, unknown>)[HMR_KEY] === true;
let telegramLanguageReady = Promise.resolve();

if (!publicResults && isTelegramEnv && !alreadyInitialized) {
  (window as unknown as Record<string, unknown>)[HMR_KEY] = true;

  try {
    init();
    restoreInitData();

    clearStaleSessionIfNeeded(getTelegramInitData());

    // Adopt the user's Telegram client language on first run (no explicit choice yet).
    telegramLanguageReady = applyTelegramLanguage();

    // Each mount in its own try/catch so one failure doesn't block others.
    // mountMiniApp() internally mounts themeParams in SDK v3,
    // so we don't call mountThemeParams() separately to avoid ConcurrentCallError.
    try {
      mountMiniApp();
    } catch {}
    try {
      bindThemeParamsCssVars();
    } catch {}
    try {
      mountSwipeBehavior();
      disableVerticalSwipes();
    } catch {}
    try {
      mountClosingBehavior();
      disableClosingConfirmation();
    } catch {}
    try {
      mountBackButton();
    } catch {}
    // Viewport must be mounted before requesting fullscreen
    mountViewport()
      .then(() => {
        bindViewportCssVars();
        expandViewport();

        // Auto-enter fullscreen if enabled in settings (mobile only)
        if (getCachedFullscreenEnabled() && isTelegramMobile()) {
          if (!isFullscreen()) {
            requestFullscreen();
          }
        }
      })
      .catch(() => {});

    miniAppReady();
  } catch {}
} else if (!publicResults && !isTelegramEnv) {
  // Outside Telegram — still clear stale session tokens if any
  clearStaleSessionIfNeeded(null);
}

if (!publicResults) {
  // Bootstrap auth after the Telegram SDK is initialised so CloudStorage-backed
  // refresh-token recovery can run inside initialize() (launch params + CloudStorage
  // are only available post-init()).
  void useAuthStore.getState().initialize();

  // In parallel with auth bootstrap, eagerly check backend liveness so a dead
  // backend paints the ServiceUnavailableScreen immediately instead of flashing
  // the /login page first.
  void checkBackendOnStartup();

  if ('requestIdleCallback' in window) {
    requestIdleCallback(() => initLogoPreload());
  } else {
    setTimeout(initLogoPreload, 100);
  }
}
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

// Query keys are shared within an account. Logout and identity changes must
// discard the previous account's data before another protected route mounts.
useAuthStore.subscribe((state, previous) => {
  if (previous.user && previous.user.id !== state.user?.id) queryClient.clear();
});

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Application root element #root was not found');
}

// On the first visit, give the operator palette a bounded chance to arrive.
// Later visits already have the validated inline hint from index.html.
const themeColorsReady =
  publicResults || readThemeColorsHint()
    ? Promise.resolve()
    : Promise.race([
        queryClient
          .fetchQuery(themeColorsQueryOptions())
          .then((colors) => applyThemeColors(colors))
          .catch(() => undefined),
        new Promise<void>((resolve) => setTimeout(resolve, UI.THEME_COLORS_FIRST_PAINT_TIMEOUT_MS)),
      ]);

void Promise.all([i18nReady, telegramLanguageReady, themeColorsReady]).then(() => {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <ErrorBoundary level="app">
        <QueryClientProvider client={queryClient}>
          <MotionConfig reducedMotion="user">
            {publicResults ? (
              <PlatformProvider>
                <BrowserRouter>
                  <React.Suspense fallback={null}>
                    <Routes>
                      <Route path={raffleRoutes.numbers.path} element={<PublicRaffleNumbers />} />
                    </Routes>
                  </React.Suspense>
                </BrowserRouter>
              </PlatformProvider>
            ) : (
              <AppWithNavigator />
            )}
          </MotionConfig>
        </QueryClientProvider>
      </ErrorBoundary>
    </React.StrictMode>,
  );
});
