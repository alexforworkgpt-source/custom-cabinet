// @vitest-environment jsdom
import axios, { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

function jwt(exp: number): string {
  return `masked.${btoa(JSON.stringify({ exp }))}.signature`;
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

it.each([false, true])(
  'finishes bootstrap without losing tokens when getMe is offline (expired=%s)',
  async (expired) => {
    const { tokenStorage } = await import('../utils/token');
    const { authApi } = await import('../api/auth');
    const { useAuthStore } = await import('./auth');
    const access = jwt(expired ? 1 : Date.now() / 1000 + 3600);
    const refreshed = jwt(Date.now() / 1000 + 7200);
    tokenStorage.setTokens(access, 'masked-refresh');
    vi.spyOn(axios, 'post').mockResolvedValue({ data: { access_token: refreshed } });
    vi.spyOn(authApi, 'getMe').mockRejectedValue(new AxiosError('Offline', 'ERR_NETWORK'));

    await expect(useAuthStore.getState().initialize()).resolves.toBeUndefined();

    expect(tokenStorage.getRefreshToken()).toBe('masked-refresh');
    expect(tokenStorage.getAccessToken()).toBe(expired ? refreshed : access);
    expect(useAuthStore.getState().isLoading).toBe(false);
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  },
);

it('keeps the refreshed session when getMe fails offline after an initial authentication rejection', async () => {
  const { tokenStorage } = await import('../utils/token');
  const { authApi } = await import('../api/auth');
  const { useAuthStore } = await import('./auth');
  const refreshed = jwt(Date.now() / 1000 + 7200);
  tokenStorage.setTokens(jwt(Date.now() / 1000 + 3600), 'masked-refresh');
  vi.spyOn(axios, 'post').mockResolvedValue({ data: { access_token: refreshed } });
  vi.spyOn(authApi, 'getMe')
    .mockRejectedValueOnce({ response: { status: 401 } })
    .mockRejectedValueOnce(new AxiosError('Offline', 'ERR_NETWORK'));

  await useAuthStore.getState().initialize();

  expect(tokenStorage.getRefreshToken()).toBe('masked-refresh');
  expect(tokenStorage.getAccessToken()).toBe(refreshed);
  expect(useAuthStore.getState().isLoading).toBe(false);
});

it('clears a session whose refresh credentials are rejected', async () => {
  const { tokenStorage } = await import('../utils/token');
  const { useAuthStore } = await import('./auth');
  tokenStorage.setTokens(jwt(1), 'masked-refresh');
  vi.spyOn(axios, 'post').mockRejectedValue({ response: { status: 401 } });

  await useAuthStore.getState().initialize();

  expect(tokenStorage.getRefreshToken()).toBeNull();
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
  expect(useAuthStore.getState().isLoading).toBe(false);
});

it('can resume initialization after a temporary profile failure', async () => {
  const { tokenStorage } = await import('../utils/token');
  const { authApi } = await import('../api/auth');
  const { apiClient } = await import('../api/client');
  const { useAuthStore } = await import('./auth');
  tokenStorage.setTokens(jwt(Date.now() / 1000 + 3600), 'masked-refresh');
  const user = { id: 42 } as Awaited<ReturnType<typeof authApi.getMe>>;
  const getMe = vi
    .spyOn(authApi, 'getMe')
    .mockRejectedValue(new AxiosError('Offline', 'ERR_NETWORK'));
  vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { is_admin: false } });
  vi.spyOn(axios, 'post').mockResolvedValue({
    data: { access_token: jwt(Date.now() / 1000 + 7200) },
  });

  await useAuthStore.getState().initialize();
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
  getMe.mockResolvedValue(user);
  await useAuthStore.getState().initialize();

  expect(useAuthStore.getState().isAuthenticated).toBe(true);
  expect(useAuthStore.getState().user?.id).toBe(42);
});

it.each([502, 503, 504])(
  'keeps expired credentials and allows retry after gateway status %s',
  async (status) => {
    const { tokenStorage } = await import('../utils/token');
    const { useAuthStore } = await import('./auth');
    const { useBlockingStore } = await import('./blocking');
    tokenStorage.setTokens(jwt(1), 'masked-refresh');
    const headers = new AxiosHeaders();
    vi.spyOn(axios, 'post').mockRejectedValue(
      new AxiosError('Gateway unavailable', 'ERR_BAD_RESPONSE', undefined, undefined, {
        status,
        statusText: '',
        data: '',
        headers,
        config: { headers },
      }),
    );

    await useAuthStore.getState().initialize();

    expect(tokenStorage.getRefreshToken()).toBe('masked-refresh');
    expect(useAuthStore.getState().isLoading).toBe(false);
    expect(useBlockingStore.getState().blockingType).toBe('backend_unavailable');
  },
);

it.each([502, 503, 504])(
  'preserves a valid session when the profile endpoint returns gateway status %s',
  async (status) => {
    const { tokenStorage } = await import('../utils/token');
    const { apiClient } = await import('../api/client');
    const { useAuthStore } = await import('./auth');
    const { useBlockingStore } = await import('./blocking');
    const access = jwt(Date.now() / 1000 + 3600);
    tokenStorage.setTokens(access, 'masked-refresh');
    const adapter = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => {
      throw new AxiosError('Gateway unavailable', 'ERR_BAD_RESPONSE', config, undefined, {
        status,
        statusText: '',
        data: '',
        headers: new AxiosHeaders(),
        config,
      });
    };
    vi.spyOn(axios, 'post').mockRejectedValue({ response: { status: 502 } });
    try {
      await useAuthStore.getState().initialize();
      expect(tokenStorage.getRefreshToken()).toBe('masked-refresh');
      expect(tokenStorage.getAccessToken()).toBe(access);
      expect(useAuthStore.getState().isLoading).toBe(false);
      expect(useBlockingStore.getState().blockingType).toBe('backend_unavailable');
    } finally {
      apiClient.defaults.adapter = adapter;
    }
  },
);

it.each([true, false])(
  'applies the rotated pair after bootstrap refresh (expired=%s)',
  async (expired) => {
    const { tokenStorage } = await import('../utils/token');
    const { authApi } = await import('../api/auth');
    const { apiClient } = await import('../api/client');
    const { useAuthStore } = await import('./auth');
    tokenStorage.setTokens(jwt(expired ? 1 : Date.now() / 1000 + 3600), 'old-refresh');
    const access = jwt(Date.now() / 1000 + 7200);
    const post = vi.spyOn(axios, 'post').mockResolvedValue({
      data: { access_token: access, refresh_token: 'rotated-refresh' },
    });
    const getMe = vi
      .spyOn(authApi, 'getMe')
      .mockResolvedValue({ id: 42 } as Awaited<ReturnType<typeof authApi.getMe>>);
    if (!expired) getMe.mockRejectedValueOnce({ response: { status: 401 } });
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { is_admin: false } });

    await useAuthStore.getState().initialize();
    expect(post).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState()).toMatchObject({
      accessToken: access,
      refreshToken: 'rotated-refresh',
      isAuthenticated: true,
      user: { id: 42 },
    });
  },
);

it('uses the pair renewed by the HTTP interceptor while fetching the profile', async () => {
  const { tokenStorage } = await import('../utils/token');
  const { apiClient } = await import('../api/client');
  const { useAuthStore } = await import('./auth');
  tokenStorage.setTokens(jwt(Date.now() / 1000 + 3600), 'old-refresh');
  const access = jwt(Date.now() / 1000 + 7200);
  const post = vi.spyOn(axios, 'post').mockResolvedValue({
    data: { access_token: access, refresh_token: 'fresh-refresh' },
  });
  const calls: string[] = [];
  apiClient.defaults.adapter = async (config) => {
    calls.push(config.url ?? '');
    const response = { statusText: '', headers: new AxiosHeaders(), config };
    if (calls.length === 1) {
      throw new AxiosError('Expired', 'ERR_BAD_REQUEST', config, undefined, {
        ...response,
        data: {},
        status: 401,
      });
    }
    return { ...response, data: { id: 42, is_admin: false }, status: 200 };
  };
  await useAuthStore.getState().initialize();

  expect(calls).toEqual(['/cabinet/auth/me', '/cabinet/auth/me', '/cabinet/auth/me/is-admin']);
  expect(post).toHaveBeenCalledTimes(1);
  expect(useAuthStore.getState()).toMatchObject({
    accessToken: access,
    refreshToken: 'fresh-refresh',
  });
});

it('does not clear a new account when an old bootstrap refresh finishes', async () => {
  const { tokenStorage } = await import('../utils/token');
  const { useAuthStore } = await import('./auth');
  tokenStorage.setTokens(jwt(1), 'first-refresh');
  const post = vi.spyOn(axios, 'post').mockResolvedValue({
    data: { access_token: jwt(Date.now() / 1000 + 7200), refresh_token: 'late-refresh' },
  });
  const boot = useAuthStore.getState().initialize();
  expect(post).toHaveBeenCalledTimes(1);
  useAuthStore.getState().setTokens('second-access', 'second-refresh');

  await boot;
  expect(useAuthStore.getState()).toMatchObject({
    isAuthenticated: true,
    isLoading: false,
    accessToken: 'second-access',
    refreshToken: 'second-refresh',
  });
  expect(tokenStorage.getRefreshToken()).toBe('second-refresh');
});

it('ignores a previous profile after logout instead of reopening the session', async () => {
  const { tokenStorage } = await import('../utils/token');
  const { authApi } = await import('../api/auth');
  const { apiClient } = await import('../api/client');
  const { useAuthStore } = await import('./auth');
  tokenStorage.setTokens(jwt(Date.now() / 1000 + 7200), 'first-refresh');
  const logout = vi.spyOn(authApi, 'logout').mockResolvedValue();
  const getMe = vi
    .spyOn(authApi, 'getMe')
    .mockResolvedValue({ id: 1 } as Awaited<ReturnType<typeof authApi.getMe>>);
  const admin = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { is_admin: false } });
  const boot = useAuthStore.getState().initialize();
  expect(getMe).toHaveBeenCalledTimes(1);
  useAuthStore.getState().logout();
  await boot;
  expect(logout).toHaveBeenCalledExactlyOnceWith('first-refresh');
  expect(admin).not.toHaveBeenCalled();
  expect(useAuthStore.getState()).toMatchObject({
    isAuthenticated: false,
    isLoading: false,
    accessToken: null,
    refreshToken: null,
    user: null,
  });
  expect(tokenStorage.getRefreshToken()).toBeNull();
});

it('preserves the winning tab refresh token when an older successful response arrives', async () => {
  const { tokenStorage } = await import('../utils/token');
  const { useAuthStore } = await import('./auth');
  tokenStorage.setTokens(jwt(1), 'first-refresh');
  vi.spyOn(axios, 'post').mockResolvedValue({
    data: { access_token: jwt(Date.now() / 1000 + 7200), refresh_token: 'late-refresh' },
  });
  const boot = useAuthStore.getState().initialize();
  localStorage.setItem('refresh_token', 'other-tab');
  await boot;
  expect(tokenStorage.getRefreshToken()).toBe('other-tab');
  expect(useAuthStore.getState()).toMatchObject({ isLoading: false, isAuthenticated: false });
});

it('does not refresh twice when the network fails during HTTP recovery of the profile', async () => {
  const { tokenStorage } = await import('../utils/token');
  const { apiClient } = await import('../api/client');
  const { useAuthStore } = await import('./auth');
  tokenStorage.setTokens(jwt(Date.now() / 1000 + 7200), 'first-refresh');
  const post = vi.spyOn(axios, 'post').mockRejectedValue(new AxiosError('Offline', 'ERR_NETWORK'));
  apiClient.defaults.adapter = async (config) => {
    throw new AxiosError('Expired', 'ERR_BAD_REQUEST', config, undefined, {
      status: 401,
      data: {},
      statusText: '',
      headers: new AxiosHeaders(),
      config,
    });
  };
  await useAuthStore.getState().initialize();
  expect(post).toHaveBeenCalledTimes(1);
  expect(tokenStorage.getRefreshToken()).toBe('first-refresh');
  expect(useAuthStore.getState().isLoading).toBe(false);
});

it('stops after the HTTP layer already retried an unauthorized profile', async () => {
  const { tokenStorage } = await import('../utils/token');
  const { apiClient } = await import('../api/client');
  const { useAuthStore } = await import('./auth');
  tokenStorage.setTokens(jwt(Date.now() / 1000 + 7200), 'first-refresh');
  const post = vi.spyOn(axios, 'post').mockResolvedValue({
    data: { access_token: jwt(Date.now() / 1000 + 8000), refresh_token: 'fresh-refresh' },
  });
  const calls: string[] = [];
  apiClient.defaults.adapter = async (config) => {
    calls.push(config.url ?? '');
    throw new AxiosError('Expired', 'ERR_BAD_REQUEST', config, undefined, {
      status: 401,
      data: {},
      statusText: '',
      headers: new AxiosHeaders(),
      config,
    });
  };
  await useAuthStore.getState().initialize();
  expect(post).toHaveBeenCalledTimes(1);
  expect(calls).toHaveLength(2);
  expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: false, isLoading: false });
});

it('does not apply the former profile or admin status while the new account is loading', async () => {
  const { apiClient } = await import('../api/client');
  const { useAuthStore } = await import('./auth');
  useAuthStore.getState().setTokens(jwt(Date.now() / 1000 + 7200), 'first-refresh');
  const get = vi
    .spyOn(apiClient, 'get')
    .mockResolvedValueOnce({ data: { id: 42 } })
    .mockResolvedValueOnce({ data: { is_admin: false } });
  const profile = useAuthStore.getState().refreshUser();
  const admin = useAuthStore.getState().checkAdminStatus();
  expect(get).toHaveBeenCalledTimes(2);
  useAuthStore.getState().setTokens('second-access', 'second-refresh');
  useAuthStore.getState().setIsAdmin(true);
  await Promise.all([profile, admin]);
  expect(useAuthStore.getState()).toMatchObject({ isAdmin: true, user: null });
});

it('keeps permissions cleared when a previous admin check completes after logout', async () => {
  const { apiClient } = await import('../api/client');
  const { authApi } = await import('../api/auth');
  const { useAuthStore } = await import('./auth');
  const { usePermissionStore } = await import('./permissions');
  useAuthStore.getState().setTokens(jwt(Date.now() / 1000 + 7200), 'first-refresh');
  vi.spyOn(authApi, 'logout').mockResolvedValue();
  const calls: string[] = [];
  apiClient.defaults.adapter = async (config) => {
    calls.push(config.url ?? '');
    const data =
      config.url === '/cabinet/auth/me/is-admin'
        ? { is_admin: true }
        : { permissions: ['users:read'], roles: ['admin'], role_level: 5 };
    if (config.url === '/cabinet/auth/me/permissions') useAuthStore.getState().logout();
    return { data, status: 200, statusText: '', headers: new AxiosHeaders(), config };
  };

  await useAuthStore.getState().checkAdminStatus();
  expect(calls).toEqual(['/cabinet/auth/me/is-admin', '/cabinet/auth/me/permissions']);
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
  expect(usePermissionStore.getState()).toMatchObject({ isLoaded: false, permissions: [] });
});
