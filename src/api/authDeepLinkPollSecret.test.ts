// @vitest-environment jsdom
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useAuthStore } from '../store/auth';
import { authApi } from './auth';
import { apiClient } from './client';

const originalAdapter = apiClient.defaults.adapter;
const calls: InternalAxiosRequestConfig[] = [];
const pair = { access_token: 'test-access', refresh_token: 'test-refresh' };

function reply(config: InternalAxiosRequestConfig, status: number, data: unknown) {
  const response = { config, status, statusText: '', data, headers: new AxiosHeaders() };
  if (!config.validateStatus?.(status)) {
    throw new AxiosError('Test response', undefined, config, undefined, response);
  }
  return response;
}

function simulate(token: string, ...statuses: number[]) {
  apiClient.defaults.adapter = async (config) => {
    calls.push(config);
    if (config.url === '/cabinet/auth/deeplink/request') {
      return reply(config, 200, {
        token,
        poll_secret: `private-${token}`,
        bot_username: 'test_bot',
        expires_in: 300,
      });
    }
    const status = statuses.shift() ?? 200;
    return reply(config, status, status === 200 ? pair : { detail: 'test' });
  };
}

beforeEach(() => {
  calls.length = 0;
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  apiClient.defaults.adapter = originalAdapter;
  vi.restoreAllMocks();
});

it('keeps the poll secret on this page and sends it only in the poll body together with the campaign', async () => {
  simulate('public-link', 202, 200);
  const issued = await authApi.requestDeepLinkToken();
  expect(Object.keys(issued).sort()).toEqual(['bot_username', 'expires_in', 'token']);
  expect(calls[0]).toMatchObject({ method: 'post', url: '/cabinet/auth/deeplink/request' });
  const controller = new AbortController();
  await expect(
    authApi.pollDeepLinkToken(issued.token, 'spring', controller.signal),
  ).rejects.toMatchObject({ response: { status: 202 } });
  await expect(
    authApi.pollDeepLinkToken(issued.token, 'spring', controller.signal),
  ).resolves.toEqual(pair);
  expect(calls).toHaveLength(3);
  for (const config of calls.slice(1)) {
    expect(config.url).toBe('/cabinet/auth/deeplink/poll');
    expect(config.method).toBe('post');
    expect(config.signal).toBe(controller.signal);
    expect(JSON.parse(config.data)).toEqual({
      token: 'public-link',
      campaign_slug: 'spring',
      poll_secret: 'private-public-link',
    });
  }
});

it('does not send a secret for a foreign token or after a successful poll', async () => {
  simulate('single-use');
  await authApi.requestDeepLinkToken();
  await authApi.pollDeepLinkToken('foreign');
  await authApi.pollDeepLinkToken('single-use');
  await authApi.pollDeepLinkToken('single-use');
  expect(calls.slice(1).map((config) => 'poll_secret' in JSON.parse(config.data))).toEqual([
    false,
    true,
    false,
  ]);
});

it('retains only the last eight requested links, keyed independently', async () => {
  const tokens = Array.from({ length: 9 }, (_, i) => `link-${i}`);
  for (const token of tokens) {
    simulate(token);
    await authApi.requestDeepLinkToken();
  }
  for (const token of tokens) await authApi.pollDeepLinkToken(token);
  const polls = calls.slice(9).map((config) => JSON.parse(config.data));
  expect(polls[0]).toEqual({ token: 'link-0' });
  for (const token of tokens.slice(1)) {
    expect(polls.find((body) => body.token === token)?.poll_secret).toBe(`private-${token}`);
  }
});

it.each([201, 202, 403, 410, 429])(
  'does not complete or consume a link on HTTP %i',
  async (status) => {
    const token = `status-${status}`;
    simulate(token, status, 200);
    await authApi.requestDeepLinkToken();
    await expect(authApi.pollDeepLinkToken(token)).rejects.toMatchObject({ response: { status } });
    await expect(authApi.pollDeepLinkToken(token)).resolves.toEqual(pair);
    expect(JSON.parse(calls[2].data).poll_secret).toBe(`private-${token}`);
  },
);

it('does not borrow a secret from a different page sharing browser storage', async () => {
  simulate('page-one');
  const link = await authApi.requestDeepLinkToken();
  vi.resetModules();
  const { authApi: otherPage } = await import('./auth');
  const { apiClient: otherClient } = await import('./client');
  otherClient.defaults.adapter = apiClient.defaults.adapter;
  await otherPage.pollDeepLinkToken(link.token);
  expect(JSON.parse(calls[1].data)).toEqual({ token: link.token });
  await authApi.pollDeepLinkToken(link.token);
  expect(JSON.parse(calls[2].data).poll_secret).toBe('private-page-one');
  for (const storage of [sessionStorage, localStorage]) {
    expect(JSON.stringify(storage)).not.toContain('private-page-one');
  }
});

it('discards a successful poll if another sign-in has already replaced the session', async () => {
  simulate('old-attempt');
  const link = await authApi.requestDeepLinkToken();
  apiClient.defaults.adapter = async (config) => {
    useAuthStore.getState().setTokens('different-access', 'different-refresh');
    return reply(config, 200, { ...pair, user: { id: 1 } });
  };
  await expect(useAuthStore.getState().loginWithDeepLink(link.token)).rejects.toMatchObject({
    code: 'ERR_CANCELED',
  });
  expect(localStorage.getItem('refresh_token')).toBe('different-refresh');
  expect(useAuthStore.getState().accessToken).toBe('different-access');
});
