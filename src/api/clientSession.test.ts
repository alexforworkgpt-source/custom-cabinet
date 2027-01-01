// @vitest-environment jsdom
import axios, { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { tokenStorage } from '../utils/token';
import { apiClient } from './client';

const adapter = apiClient.defaults.adapter;

function denial(config: InternalAxiosRequestConfig) {
  return new AxiosError('Expired', 'ERR_BAD_REQUEST', config, undefined, {
    status: 401,
    data: {},
    statusText: '',
    headers: new AxiosHeaders(),
    config,
  });
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  tokenStorage.setTokens(`masked.${btoa(JSON.stringify({ exp: 4102444800 }))}.test`, 'first');
});

afterEach(() => {
  apiClient.defaults.adapter = adapter;
  vi.restoreAllMocks();
});

it('does not refresh or replay a request rejected after the account changed', async () => {
  const post = vi.spyOn(axios, 'post').mockResolvedValue({ data: { access_token: 'unexpected' } });
  const send = vi.fn(async (config: InternalAxiosRequestConfig) => {
    tokenStorage.setTokens('second-access', 'second-refresh');
    throw denial(config);
  });
  apiClient.defaults.adapter = send;
  await expect(apiClient.get('/cabinet/auth/me')).rejects.toBeDefined();
  expect(post).not.toHaveBeenCalled();
  expect(send).toHaveBeenCalledTimes(1);
  expect(tokenStorage.getRefreshToken()).toBe('second-refresh');
});

it.each([true, false])(
  'drops the request if the account changes during refresh (expired=%s)',
  async (expired) => {
    if (expired) tokenStorage.setAccessToken('expired');
    const send = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw denial(config);
    });
    apiClient.defaults.adapter = send;
    const post = vi.spyOn(axios, 'post').mockImplementation(async () => {
      tokenStorage.setTokens('second-access', 'second-refresh');
      return { data: { access_token: 'late-access' } };
    });
    await expect(apiClient.get('/cabinet/auth/me')).rejects.toBeDefined();
    expect(tokenStorage.getRefreshToken()).toBe('second-refresh');
    expect(tokenStorage.getAccessToken()).toBe('second-access');
    expect(post).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(expired ? 0 : 1);
  },
);

it.each([401, 403])(
  'stops the outgoing request after refresh is refused with %i',
  async (status) => {
    window.history.replaceState({}, '', '/login');
    tokenStorage.setTokens('expired', 'refresh');
    const post = vi.spyOn(axios, 'post').mockRejectedValue({ response: { status } });
    const send = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw denial(config);
    });
    apiClient.defaults.adapter = send;
    await expect(apiClient.get('/cabinet/auth/me')).rejects.toBeDefined();
    expect(post).toHaveBeenCalledTimes(1);
    expect(tokenStorage.getRefreshToken()).toBeNull();
    expect(send).not.toHaveBeenCalled();
  },
);

it('includes the active session when opening an email proof link', async () => {
  const request = vi.fn(async (config: InternalAxiosRequestConfig) => {
    throw denial(config);
  });
  apiClient.defaults.adapter = request;
  const token = tokenStorage.getAccessToken();
  await expect(
    apiClient.post('/cabinet/auth/email/verify', { token: 'proof' }),
  ).rejects.toBeDefined();
  expect(request.mock.calls[0][0].headers.Authorization).toBe(`Bearer ${token}`);
  expect(tokenStorage.getAccessToken()).toBe(token);
});

it('allows a guest to verify email without refreshing or redirecting', async () => {
  tokenStorage.clearTokens();
  window.history.replaceState({}, '', '/verify-email?token=proof');
  const post = vi.spyOn(axios, 'post');
  apiClient.defaults.adapter = async (config) => ({
    data: config.headers.Authorization ?? 'guest',
    headers: {},
    status: 200,
    statusText: '',
    config,
  });
  const result = await apiClient.post('/cabinet/auth/email/verify', { token: 'proof' });
  expect(result.data).toBe('guest');
  expect(post).not.toHaveBeenCalled();
  expect(window.location.pathname).toBe('/verify-email');
});

it.each([
  ['get', 'purchases/pending?limit=1', true],
  ['post', 'purchase/tok%2Fen/activate?lang=ru', true],
  ['get', 'purchase/tok/activate', false],
  ['post', 'purchases/pending', false],
  ['get', 'purchases/pending/extra', false],
  ['post', 'purchase/a/b/activate', false],
  ['get', 'purchase/tok?redirect=/activate', false],
  ['post', 'activate/tok', false],
  ['post', 'gift/tok/claim', false],
  ['get', 'gift/tok', false],
])(
  'only owner requests authenticate and refresh for %s /landing/%s',
  async (method, path, owner) => {
    const valid = tokenStorage.getAccessToken();
    const renewed = valid + '2';
    const refresh = vi
      .spyOn(axios, 'post')
      .mockResolvedValue({ data: { access_token: renewed, refresh_token: 'next' } });
    const calls: unknown[] = [];
    apiClient.defaults.adapter = async (config) => {
      calls.push(config.headers.Authorization);
      throw denial(config);
    };
    await expect(
      apiClient.request({ method: String(method), url: '/cabinet/landing/' + path }),
    ).rejects.toBeDefined();
    expect(calls).toEqual(owner ? [`Bearer ${valid}`, `Bearer ${renewed}`] : [undefined]);
    expect(refresh).toHaveBeenCalledTimes(owner ? 1 : 0);
  },
);

it('omits credentials only on the public raffle prefix', async () => {
  const urls = [
    '/cabinet/raffles/public/7/numbers?lang=fa',
    '/cabinet/raffles/7/numbers',
    '/cabinet/raffles/profile',
    '/cabinet/raffles/publicity',
    '/cabinet/raffles/public',
  ];
  const authorized: boolean[] = [];
  apiClient.defaults.adapter = async (config) => {
    authorized.push(Boolean(config.headers.Authorization));
    return { data: {}, headers: {}, config, status: 200, statusText: 'OK' };
  };
  for (const path of urls) await apiClient.get(path);
  expect(authorized).toEqual([false, true, true, true, true]);
});
