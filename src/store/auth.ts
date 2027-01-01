import { CanceledError, isCancel } from 'axios';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { AuthResponse, CampaignBonusInfo, RegisterResponse, User } from '../types';
import { isBackendUnavailableError } from '../api/health';
import { authApi } from '../api/auth';
import { apiClient, wasSessionRetried } from '../api/client';
import {
  captureCampaignFromUrl,
  consumeCampaignSlug,
  getPendingCampaignSlug,
} from '../utils/campaign';
import {
  captureReferralFromUrl,
  consumeReferralCode,
  getPendingReferralCode,
} from '../utils/referral';
import {
  tokenStorage,
  isTokenValid,
  tokenRefreshManager,
  restoreRefreshTokenFromCloud,
} from '../utils/token';
import { usePermissionStore } from './permissions';
import { safeLocal } from '../utils/safeStorage';
import { clearRenewalSelections } from '../utils/renewalSelection';
import { clearDeviceIntents } from '../utils/deviceIntent';

export interface TelegramWidgetData {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
}

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isAdmin: boolean;
  pendingCampaignBonus: CampaignBonusInfo | null;

  acceptPurchaseSession: (response: AuthResponse) => void;
  setTokens: (accessToken: string, refreshToken: string) => void;
  setUser: (user: User) => void;
  setIsAdmin: (isAdmin: boolean) => void;
  clearCampaignBonus: () => void;
  logout: (options?: { skipServer?: boolean }) => void;
  initialize: () => Promise<void>;
  refreshUser: () => Promise<void>;
  checkAdminStatus: () => Promise<void>;
  loginWithTelegram: (initData: string, acceptedLegalDocuments?: string[]) => Promise<void>;
  loginWithTelegramWidget: (
    data: TelegramWidgetData,
    acceptedLegalDocuments?: string[],
  ) => Promise<void>;
  loginWithTelegramOIDC: (idToken: string, acceptedLegalDocuments?: string[]) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  loginWithOAuth: (
    provider: string,
    code: string,
    state: string,
    deviceId?: string | null,
  ) => Promise<void>;
  loginWithDeepLink: (
    token: string,
    campaignSlug?: string | null,
    signal?: AbortSignal,
  ) => Promise<void>;
  registerWithEmail: (
    email: string,
    password: string,
    firstName?: string,
    referralCode?: string,
    acceptedLegalDocuments?: string[],
  ) => Promise<RegisterResponse>;
}

const initState = {
  promise: null as Promise<void> | null,
  isInitializing: false,
  isInitialized: false,
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      isAuthenticated: false,
      isLoading: true,
      isAdmin: false,
      pendingCampaignBonus: null,

      clearCampaignBonus: () => set({ pendingCampaignBonus: null }),

      setTokens: (accessToken, refreshToken) => {
        if (!accessToken || !refreshToken) {
          throw new Error('Invalid tokens: cannot store empty credentials');
        }
        tokenStorage.setTokens(accessToken, refreshToken);
        set({
          accessToken,
          refreshToken,
          isAuthenticated: true,
        });
      },

      acceptPurchaseSession: ({ access_token, refresh_token, user }) => {
        clearRenewalSelections();
        clearDeviceIntents();
        tokenStorage.setTokens(access_token, refresh_token);
        usePermissionStore.getState().reset();
        set({
          accessToken: access_token,
          refreshToken: refresh_token,
          user,
          isAuthenticated: true,
          isLoading: false,
          isAdmin: false,
          pendingCampaignBonus: null,
        });
      },

      setUser: (user) => {
        set({ user });
      },

      setIsAdmin: (isAdmin) => {
        set({ isAdmin });
      },

      logout: (options) => {
        clearRenewalSelections();
        clearDeviceIntents();
        const refreshToken = tokenStorage.getRefreshToken();
        if (refreshToken && !options?.skipServer) {
          authApi.logout(refreshToken).catch(() => {});
        }
        tokenStorage.clearTokens();
        usePermissionStore.getState().reset();
        set({
          accessToken: null,
          refreshToken: null,
          user: null,
          isAuthenticated: false,
          isAdmin: false,
          pendingCampaignBonus: null,
        });
      },

      checkAdminStatus: async () => {
        const signal = tokenStorage.sessionSignal;
        try {
          const token = tokenStorage.getAccessToken();
          if (!token || !isTokenValid(token)) {
            set({ isAdmin: false });
            usePermissionStore.getState().reset();
            return;
          }
          const response = await apiClient.get<{ is_admin: boolean }>('/cabinet/auth/me/is-admin');
          if (signal.aborted) return;
          set({ isAdmin: response.data.is_admin });
          if (response.data.is_admin) {
            await usePermissionStore.getState().fetchPermissions();
          } else {
            usePermissionStore.getState().reset();
          }
        } catch {
          if (signal.aborted) return;
          set({ isAdmin: false });
          usePermissionStore.getState().reset();
        }
      },

      refreshUser: async () => {
        const signal = tokenStorage.sessionSignal;
        try {
          const user = await authApi.getMe();
          if (!signal.aborted) set({ user });
        } catch {}
      },

      initialize: async () => {
        if (initState.isInitialized) {
          return;
        }

        if (initState.isInitializing && initState.promise) {
          return initState.promise;
        }

        const signal = tokenStorage.sessionSignal;
        const applySession = async (accessToken: string | null, refreshTokenValue: string) => {
          const user = await authApi.getMe();
          if (signal.aborted) return;
          await get().checkAdminStatus();
          if (signal.aborted) return;
          // Either HTTP call can rotate the pair while the session is loading.
          set({
            accessToken: tokenStorage.getAccessToken() ?? accessToken,
            refreshToken: tokenStorage.getRefreshToken() ?? refreshTokenValue,
            user,
            isAuthenticated: true,
            isLoading: false,
          });
        };
        const clearSession = (): void => {
          clearRenewalSelections();
          tokenStorage.clearTokens();
          set({
            accessToken: null,
            refreshToken: null,
            user: null,
            isAuthenticated: false,
            isLoading: false,
          });
        };

        let retryableFailure = false;
        const keepSessionForRetry = (): void => {
          retryableFailure = true;
          set({ isLoading: false });
        };

        initState.isInitializing = true;
        initState.promise = (async () => {
          try {
            set({ isLoading: true });

            tokenStorage.migrateFromLocalStorage();

            const accessToken = tokenStorage.getAccessToken();
            let refreshToken = tokenStorage.getRefreshToken();

            if (!refreshToken) {
              // localStorage may have been wiped by the Telegram WebView; try to
              // recover the refresh token from Telegram CloudStorage before giving up.
              refreshToken = await restoreRefreshTokenFromCloud();
              if (signal.aborted) return;
              if (!refreshToken) {
                set({ isLoading: false, isAuthenticated: false });
                return;
              }
            }

            if (isTokenValid(accessToken)) {
              try {
                await applySession(accessToken, refreshToken);
                return;
              } catch (error) {
                if (signal.aborted) return;
                if (isCancel(error) || isBackendUnavailableError(error)) throw error;
                // The HTTP client may already have refreshed and retried this profile.
                if (wasSessionRetried(error)) {
                  clearSession();
                  return;
                }
              }
            }

            const newToken = await tokenRefreshManager.refreshAccessToken();
            if (signal.aborted) return;
            if (!newToken) {
              if (tokenRefreshManager.lastFailureWasRejection) clearSession();
              else keepSessionForRetry();
              return;
            }

            try {
              await applySession(newToken, refreshToken);
            } catch (error) {
              if (signal.aborted) return;
              if (isCancel(error) || isBackendUnavailableError(error)) throw error;
              clearSession();
            }
          } catch (error) {
            if (signal.aborted) return;
            // A profile request may fail after a successful refresh as well.
            // Keep credentials and allow recovery to rerun the incomplete boot.
            if (isCancel(error) || isBackendUnavailableError(error)) {
              keepSessionForRetry();
            } else {
              throw error;
            }
          } finally {
            if (signal.aborted && get().isLoading) set({ isLoading: false });
            initState.isInitializing = false;
            initState.isInitialized = !retryableFailure;
            initState.promise = null;
          }
        })();

        return initState.promise;
      },

      loginWithTelegram: async (initData, acceptedLegalDocuments) => {
        const campaignSlug = getPendingCampaignSlug();
        const referralCode = getPendingReferralCode();
        const response = await authApi.loginTelegram(
          initData,
          campaignSlug,
          referralCode,
          acceptedLegalDocuments,
        );
        // Clear only after successful auth — retry keeps the slugs
        consumeCampaignSlug();
        consumeReferralCode();
        tokenStorage.setTokens(response.access_token, response.refresh_token);
        set({
          accessToken: response.access_token,
          refreshToken: response.refresh_token,
          user: response.user,
          isAuthenticated: true,
          pendingCampaignBonus: response.campaign_bonus || null,
        });
        await get().checkAdminStatus();
      },

      loginWithTelegramWidget: async (data, acceptedLegalDocuments) => {
        const campaignSlug = getPendingCampaignSlug();
        const referralCode = getPendingReferralCode();
        const response = await authApi.loginTelegramWidget(
          data,
          campaignSlug,
          referralCode,
          acceptedLegalDocuments,
        );
        consumeCampaignSlug();
        consumeReferralCode();
        tokenStorage.setTokens(response.access_token, response.refresh_token);
        set({
          accessToken: response.access_token,
          refreshToken: response.refresh_token,
          user: response.user,
          isAuthenticated: true,
          pendingCampaignBonus: response.campaign_bonus || null,
        });
        await get().checkAdminStatus();
      },

      loginWithTelegramOIDC: async (idToken, acceptedLegalDocuments) => {
        const campaignSlug = getPendingCampaignSlug();
        const referralCode = getPendingReferralCode();
        const response = await authApi.loginTelegramOIDC(
          idToken,
          campaignSlug,
          referralCode,
          acceptedLegalDocuments,
        );
        consumeCampaignSlug();
        consumeReferralCode();
        tokenStorage.setTokens(response.access_token, response.refresh_token);
        set({
          accessToken: response.access_token,
          refreshToken: response.refresh_token,
          user: response.user,
          isAuthenticated: true,
          pendingCampaignBonus: response.campaign_bonus || null,
        });
        await get().checkAdminStatus();
      },

      loginWithEmail: async (email, password) => {
        const campaignSlug = getPendingCampaignSlug();
        const referralCode = getPendingReferralCode();
        const response = await authApi.loginEmail(email, password, campaignSlug, referralCode);
        consumeCampaignSlug();
        consumeReferralCode();
        tokenStorage.setTokens(response.access_token, response.refresh_token);
        set({
          accessToken: response.access_token,
          refreshToken: response.refresh_token,
          user: response.user,
          isAuthenticated: true,
          pendingCampaignBonus: response.campaign_bonus || null,
        });
        await get().checkAdminStatus();
      },

      loginWithOAuth: async (provider, code, state, deviceId) => {
        const campaignSlug = getPendingCampaignSlug();
        const referralCode = getPendingReferralCode();
        const response = await authApi.oauthCallback(
          provider,
          code,
          state,
          deviceId,
          campaignSlug,
          referralCode,
        );
        consumeCampaignSlug();
        consumeReferralCode();
        tokenStorage.setTokens(response.access_token, response.refresh_token);
        set({
          accessToken: response.access_token,
          refreshToken: response.refresh_token,
          user: response.user,
          isAuthenticated: true,
          pendingCampaignBonus: response.campaign_bonus || null,
        });
        await get().checkAdminStatus();
      },

      loginWithDeepLink: async (token, campaignSlug, signal) => {
        const session = tokenStorage.sessionSignal;
        const response = await authApi.pollDeepLinkToken(token, campaignSlug, signal);
        if (signal?.aborted || session.aborted) throw new CanceledError('Sign-in attempt ended');
        if (!response.access_token || !response.refresh_token) {
          throw new Error('Invalid auth response: missing tokens');
        }
        tokenStorage.setTokens(response.access_token, response.refresh_token);
        set({
          accessToken: response.access_token,
          refreshToken: response.refresh_token,
          user: response.user,
          isAuthenticated: true,
          pendingCampaignBonus: response.campaign_bonus || null,
        });
        await get().checkAdminStatus();
      },

      registerWithEmail: async (
        email,
        password,
        firstName,
        referralCode,
        acceptedLegalDocuments,
      ) => {
        const code = referralCode || getPendingReferralCode() || undefined;
        const campaignSlug = getPendingCampaignSlug() || undefined;
        const response = await authApi.registerEmailStandalone({
          email,
          password,
          first_name: firstName,
          language: navigator.language.split('-')[0] || 'ru',
          referral_code: code,
          campaign_slug: campaignSlug,
          accepted_legal_documents: acceptedLegalDocuments,
        });
        consumeReferralCode();
        return response;
      },
    }),
    {
      name: 'cabinet-auth',
      // Дефолт persist ходит в голый localStorage. createJSONStorage ловит только
      // БРОСОК геттера (заблокированное хранилище деградирует штатно), но не
      // случай, когда глобала попросту нет: тогда он строит хранилище поверх
      // undefined и роняет TypeError на каждом set(). Ровно так ведёт себя node
      // 25+ под jsdom и часть встроенных вебвью. Явный safeLocal это закрывает.
      // Тонкая обёртка, а не safeLocal напрямую: StateStorage у zustand выводит
      // generic из setItem, и boolean оттуда потребовал бы boolean и от removeItem.
      storage: createJSONStorage(() => ({
        getItem: (name) => safeLocal.getItem(name),
        setItem: (name, value) => {
          safeLocal.setItem(name, value);
        },
        removeItem: (name) => {
          safeLocal.removeItem(name);
        },
      })),
      partialize: (state) => ({
        user: state.user,
      }),
    },
  ),
);

export function applyReissuedSession(
  session: { access_token?: string | null; refresh_token?: string | null } | null | undefined,
): boolean {
  if (!session?.access_token || !session.refresh_token) return false;
  useAuthStore.getState().setTokens(session.access_token, session.refresh_token);
  return true;
}

captureCampaignFromUrl();
captureReferralFromUrl();

// Note: initialize() is kicked off from main.tsx after the Telegram SDK is set up,
// so CloudStorage-backed token recovery can run during bootstrap.
