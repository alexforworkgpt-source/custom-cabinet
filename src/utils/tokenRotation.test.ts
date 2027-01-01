// @vitest-environment jsdom
import axios, { AxiosError, type AxiosResponse } from 'axios';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { restoreRefreshTokenFromCloud, tokenRefreshManager, tokenStorage } from './token';

const cloud = vi.hoisted(() => ({
  remove: vi.fn(async () => {}),
  set: vi.fn(async () => {}),
  get: vi.fn(async () => ''),
}));
vi.mock('@telegram-apps/sdk-react', () => ({
  setCloudStorageItem: cloud.set,
  deleteCloudStorageItem: cloud.remove,
  getCloudStorageItem: cloud.get,
}));
vi.mock('../hooks/useTelegramSDK', () => ({ isInTelegramWebApp: () => true }));

beforeEach(() => {
  vi.stubEnv('VITE_UPSTREAM_BOT_SHA', 'bbcdac1cd47729b848e125e47917fb25e36794bd');
  localStorage.clear();
  sessionStorage.clear();
  tokenStorage.setTokens('old-access', 'shared-refresh');
  cloud.set.mockClear();
  cloud.remove.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it('rotates the session marker and permits login and logout without randomUUID', () => {
  const oldSignal = tokenStorage.sessionSignal;
  const oldMarker = localStorage.getItem('cabinet_session_id');
  const getRandomValues = vi.fn(crypto.getRandomValues.bind(crypto));
  vi.stubGlobal('crypto', { getRandomValues });
  try {
    tokenStorage.setTokens('new-access', 'new-refresh');
    const loginMarker = localStorage.getItem('cabinet_session_id');
    expect(loginMarker).toBeTruthy();
    expect(loginMarker).not.toBe(oldMarker);
    expect(sessionStorage.getItem('cabinet_session_id')).toBe(loginMarker);
    expect(oldSignal.aborted).toBe(true);
    expect(tokenStorage.getAccessToken()).toBe('new-access');
    expect(tokenStorage.getRefreshToken()).toBe('new-refresh');
    const loginSignal = tokenStorage.sessionSignal;
    tokenStorage.clearTokens();
    expect(loginSignal.aborted).toBe(true);
    expect(localStorage.getItem('cabinet_session_id')).not.toBe(loginMarker);
    expect(tokenStorage.getAccessToken()).toBeNull();
    expect(tokenStorage.getRefreshToken()).toBeNull();
    expect(getRandomValues).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('shares a single v5.4 rotation and saves the returned pair in the existing stores', async () => {
  const post = vi.spyOn(axios, 'post').mockResolvedValue({
    data: { access_token: 'fresh-access', refresh_token: 'fresh-refresh' },
  });
  const result = await Promise.all([
    tokenRefreshManager.refreshAccessToken(),
    tokenRefreshManager.refreshAccessToken(),
    tokenRefreshManager.waitForRefresh(),
  ]);

  expect(result).toEqual(['fresh-access', 'fresh-access', 'fresh-access']);
  expect(post).toHaveBeenCalledExactlyOnceWith(
    '/api/cabinet/auth/refresh',
    { refresh_token: 'shared-refresh', rotate: true },
    expect.objectContaining({ timeout: 30000 }),
  );
  expect(sessionStorage.getItem('access_token')).toBe('fresh-access');
  expect(localStorage.getItem('refresh_token')).toBe('fresh-refresh');
  expect(sessionStorage.getItem('refresh_token')).toBeNull();
  expect(cloud.set).toHaveBeenCalledExactlyOnceWith('refresh_token', 'fresh-refresh');
});

function rejected(status: number, detail: string) {
  return new AxiosError('Rejected', 'ERR_BAD_REQUEST', undefined, undefined, {
    status,
    data: { detail },
  } as AxiosResponse);
}

const rotated = 'Refresh token was already rotated';

it('waits for a competing tab and retries once with its replacement for all waiters', async () => {
  vi.useFakeTimers();
  const post = vi
    .spyOn(axios, 'post')
    .mockRejectedValueOnce(rejected(401, rotated))
    .mockResolvedValueOnce({
      data: { access_token: 'retry-access', refresh_token: 'retry-refresh' },
    });

  const first = tokenRefreshManager.refreshAccessToken();
  await vi.advanceTimersByTimeAsync(150);
  localStorage.setItem('refresh_token', 'other-tab');
  const second = tokenRefreshManager.refreshAccessToken();
  await vi.advanceTimersByTimeAsync(149);
  expect(post).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(await Promise.all([first, second])).toEqual(['retry-access', 'retry-access']);
  expect(post).toHaveBeenCalledTimes(2);
  expect(post.mock.calls[1][1]).toEqual({ refresh_token: 'other-tab', rotate: true });
  expect(tokenStorage.getRefreshToken()).toBe('retry-refresh');
});

it('stops waiting after three seconds when no other tab supplies a replacement', async () => {
  vi.useFakeTimers();
  const post = vi.spyOn(axios, 'post').mockRejectedValue(rejected(401, rotated));
  const pending = tokenRefreshManager.refreshAccessToken();
  await vi.advanceTimersByTimeAsync(2999);
  expect(tokenRefreshManager.isRefreshInProgress).toBe(true);
  await vi.advanceTimersByTimeAsync(1);
  expect(await pending).toBeNull();
  expect(tokenRefreshManager.lastFailureWasRejection).toBe(true);
  expect(post).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

it.each([
  [401, 'Revoked'],
  [401, `${rotated}.`],
  [403, rotated],
] as const)('does not wait or retry on refusal %s / %s', async (status, detail) => {
  vi.useFakeTimers();
  const post = vi.spyOn(axios, 'post').mockRejectedValue(rejected(status, detail));
  expect(await tokenRefreshManager.refreshAccessToken()).toBeNull();
  expect(tokenRefreshManager.lastFailureWasRejection).toBe(true);
  expect(tokenRefreshManager.lastFailureWasTransport).toBe(false);
  expect(post).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

it('does not replay a second rotation conflict', async () => {
  const post = vi.spyOn(axios, 'post').mockImplementation(async () => {
    localStorage.setItem('refresh_token', `other-${post.mock.calls.length}`);
    throw rejected(401, rotated);
  });
  expect(await tokenRefreshManager.refreshAccessToken()).toBeNull();
  expect(post).toHaveBeenCalledTimes(2);
  expect(tokenStorage.getRefreshToken()).toBe('other-2');
});

it('keeps the previous contract and refresh token when there is no replacement', async () => {
  vi.stubEnv('VITE_UPSTREAM_BOT_SHA', '64beb370e6d69b23d3b651f91033f3b72e9e1f56');
  const post = vi
    .spyOn(axios, 'post')
    .mockResolvedValue({ data: { access_token: 'fresh-access' } });
  expect(await tokenRefreshManager.refreshAccessToken()).toBe('fresh-access');
  expect(post.mock.calls[0][1]).toEqual({ refresh_token: 'shared-refresh' });
  expect(tokenStorage.getRefreshToken()).toBe('shared-refresh');
  expect(cloud.set).not.toHaveBeenCalled();
});

it('discards a late rotation after logout and permits a new account to refresh independently', async () => {
  const post = vi
    .spyOn(axios, 'post')
    .mockResolvedValueOnce({ data: { access_token: 'late-access', refresh_token: 'late-refresh' } })
    .mockResolvedValueOnce({
      data: { access_token: 'second-access', refresh_token: 'second-refresh' },
    });
  const first = tokenRefreshManager.refreshAccessToken();
  tokenStorage.clearTokens();
  tokenStorage.setTokens('second-login', 'second-login-refresh');
  const second = tokenRefreshManager.refreshAccessToken();

  expect(await first).toBeNull();
  expect(await second).toBe('second-access');
  expect(post).toHaveBeenCalledTimes(2);
  expect(tokenStorage.getRefreshToken()).toBe('second-refresh');
  expect(tokenStorage.getAccessToken()).toBe('second-access');
  expect(cloud.set).not.toHaveBeenCalledWith('refresh_token', 'late-refresh');
});

it('cancels the rotation wait immediately on logout', async () => {
  vi.useFakeTimers();
  const post = vi.spyOn(axios, 'post').mockRejectedValue(rejected(401, rotated));
  const pending = tokenRefreshManager.refreshAccessToken();
  await vi.advanceTimersByTimeAsync(1);
  tokenStorage.clearTokens();
  await vi.advanceTimersByTimeAsync(0); // Flush storage events.
  expect(vi.getTimerCount()).toBe(0);
  expect(await pending).toBeNull();
  expect(post).toHaveBeenCalledTimes(1);
  expect(tokenStorage.getRefreshToken()).toBeNull();
});

it('never overwrites a newer pair when another tab wins while a response is in flight', async () => {
  vi.spyOn(axios, 'post').mockResolvedValue({
    data: { access_token: 'late-access', refresh_token: 'late-refresh' },
  });
  const pending = tokenRefreshManager.refreshAccessToken();
  localStorage.setItem('refresh_token', 'other-tab');
  expect(await pending).toBeNull();
  expect(tokenStorage.getRefreshToken()).toBe('other-tab');
  expect(tokenStorage.getAccessToken()).toBe('old-access');
  expect(cloud.set).not.toHaveBeenCalled();
});

it('does not restore a stale CloudStorage backup over a newer login', async () => {
  tokenStorage.clearTokens();
  cloud.get.mockResolvedValueOnce('backup');
  const pending = restoreRefreshTokenFromCloud();
  tokenStorage.setTokens('new-login', 'current-refresh');
  expect(await pending).toBeNull();
  expect(tokenStorage.getRefreshToken()).toBe('current-refresh');
});

it('never gives a new login token to a subscriber from the previous session', async () => {
  const receive = vi.fn();
  tokenRefreshManager.subscribe(receive);
  vi.spyOn(axios, 'post').mockResolvedValue({ data: { access_token: 'fresh-access' } });
  const first = tokenRefreshManager.refreshAccessToken();
  tokenStorage.setTokens('second-access', 'second-refresh');
  await first;
  await tokenRefreshManager.refreshAccessToken();
  expect(receive).not.toHaveBeenCalledWith('fresh-access');
});

it('does not retry the old request with a different login during rotation', async () => {
  vi.useFakeTimers();
  const post = vi
    .spyOn(axios, 'post')
    .mockRejectedValueOnce(rejected(401, rotated))
    .mockResolvedValueOnce({ data: { access_token: 'other-user-access' } });
  const original = tokenStorage.sessionSignal;
  const pending = tokenRefreshManager.refreshAccessToken();
  await vi.advanceTimersByTimeAsync(150);
  localStorage.setItem('cabinet_session_id', 'different-login');
  localStorage.setItem('refresh_token', 'other-user-refresh');
  await vi.advanceTimersByTimeAsync(150);
  expect(await pending).toBeNull();
  expect(post).toHaveBeenCalledTimes(1);
  expect(original.aborted).toBe(true);
  expect(localStorage.getItem('refresh_token')).toBe('other-user-refresh');
});

it('does not share new credentials when only the session marker exceeds quota', async () => {
  const setItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (this === localStorage && key === 'cabinet_session_id') {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    }
    setItem.call(this, key, value);
  });
  tokenStorage.setTokens('private-access', 'private-refresh');
  expect(tokenStorage.getRefreshToken()).toBe('private-refresh');
  expect(localStorage.getItem('refresh_token')).toBeNull();
  vi.spyOn(axios, 'post').mockResolvedValue({
    data: { access_token: 'rotated-access', refresh_token: 'rotated-private' },
  });
  expect(await tokenRefreshManager.refreshAccessToken()).toBe('rotated-access');
  expect(tokenStorage.getRefreshToken()).toBe('rotated-private');
  expect(tokenStorage.getAccessToken()).toBe('rotated-access');
  expect(sessionStorage.getItem('access_token')).toBeNull();
  expect(cloud.remove).toHaveBeenCalledWith('refresh_token');
  expect(cloud.set).not.toHaveBeenCalled();
  expect(localStorage.getItem('refresh_token')).toBeNull();
  vi.resetModules();
  const afterReload = await import('./token');
  expect(afterReload.tokenStorage.getAccessToken()).toBeNull();
  expect(await afterReload.restoreRefreshTokenFromCloud()).toBeNull();
});

it.each(['access_token', 'refresh_token'])(
  'keeps the replacement pair when %s cannot be written',
  async (unwritable) => {
    const write = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === unwritable) throw new DOMException('Storage full', 'QuotaExceededError');
      write.call(this, key, value);
    });
    tokenStorage.setTokens('next-access', 'next-refresh');
    expect(tokenStorage.getAccessToken()).toBe('next-access');
    expect(tokenStorage.getRefreshToken()).toBe('next-refresh');
    expect(sessionStorage.getItem('access_token')).toBeNull();
    expect(localStorage.getItem('refresh_token')).not.toBe('shared-refresh');
    const post = vi.spyOn(axios, 'post').mockResolvedValue({
      data: { access_token: 'rotated-access', refresh_token: 'rotated-refresh' },
    });
    expect(await tokenRefreshManager.refreshAccessToken()).toBe('rotated-access');
    expect(post.mock.calls[0]?.[1]).toEqual({ refresh_token: 'next-refresh', rotate: true });
    expect(tokenStorage.getAccessToken()).toBe('rotated-access');
    expect(tokenStorage.getRefreshToken()).toBe('rotated-refresh');
    expect(cloud.set).toHaveBeenLastCalledWith('refresh_token', 'rotated-refresh');
    tokenStorage.clearTokens();
    expect(tokenStorage.getAccessToken()).toBeNull();
    expect(tokenStorage.getRefreshToken()).toBeNull();
  },
);
