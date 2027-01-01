// @vitest-environment jsdom
import { act, fireEvent, cleanup, render, screen } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Routes, Route } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { apiClient } from '../api/client';
import en from '../locales/en.json';
import { PlatformProvider } from '../platform/PlatformProvider';
import ConnectedAccounts from './ConnectedAccounts';
import { createWebAdapter } from '../platform/adapters/WebAdapter';
import { PlatformContext } from '../platform/PlatformContext';
import { ToastProvider } from '../components/Toast';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '../store/auth';
import OAuthCallback from './OAuthCallback';

const adapter = apiClient.defaults.adapter;
const i18n = createInstance();
beforeEach(async () => {
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useAuthStore.setState({ accessToken: null, refreshToken: null, isAuthenticated: false });
  apiClient.defaults.adapter = adapter;
});

async function callback(data: unknown) {
  const calls: unknown[] = [];
  apiClient.defaults.adapter = async (config) => {
    calls.push([config.method, config.url, JSON.parse(config.data)]);
    return { data, status: 200, statusText: '', headers: new AxiosHeaders(), config };
  };
  const path = '/auth/oauth/callback?code=provider-code&state=original&device_id=device';
  history.replaceState({}, '', path);
  await act(async () => {
    render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter initialEntries={[path]}>
          <PlatformProvider>
            <OAuthCallback />
          </PlatformProvider>
        </MemoryRouter>
      </I18nextProvider>,
    );
  });
  expect(location.search).toBe('');
  return calls;
}

it('shows the pending code and provider email in the external browser without completing the link', async () => {
  const calls = await callback({
    success: false,
    confirmation_required: true,
    confirmation_code: 'ABCD-2345',
    provider_email: 'owner@example.test',
  });
  expect(screen.getByText('ABCD-2345')).toBeTruthy();
  expect(screen.getByText(/owner@example.test/)).toBeTruthy();
  expect(screen.queryByText(en.profile.accounts.linkSuccess)).toBeNull();
  expect(calls).toEqual([
    [
      'post',
      '/cabinet/auth/account/link/server-complete',
      { code: 'provider-code', state: 'original', device_id: 'device' },
    ],
  ]);
});

it('stops loading on rejection without showing a stale code or claiming success', async () => {
  await callback({ success: false, confirmation_required: false, confirmation_code: 'OLD' });
  expect(screen.getByText(en.profile.accounts.linkError)).toBeTruthy();
  expect(screen.queryByText('OLD')).toBeNull();
});

it('preserves a completed link without a code', async () => {
  await callback({ success: true });
  expect(screen.getByText(en.profile.accounts.linkSuccess)).toBeTruthy();
});

const advance = (ms = 0) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const link = () => screen.getByRole('button', { name: en.profile.accounts.link });
const input = () => screen.getByRole('textbox');
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

async function begin(...results: { status: number; data?: unknown }[]) {
  vi.useFakeTimers();
  useAuthStore.getState().setTokens('test.eyJleHAiOjQxMDI0NDQ4MDB9.owner', 'owner-refresh');
  const openLink = vi.fn();
  const client = new QueryClient();
  const linked = { providers: [{ provider: 'google', linked: false }] };
  client.setQueryData(['linked-providers'], linked);
  const confirms: unknown[] = [];
  let attempts = 0;
  let reads = 0;
  apiClient.defaults.adapter = async (config) => {
    let status = 200;
    let data: unknown = { enabled: true };
    if (config.url === '/cabinet/auth/account/linked-providers') {
      reads++;
      data = linked;
    }
    if (config.url === '/cabinet/auth/account/link/google/init') {
      attempts++;
      data = { authorize_url: 'https://example.test/authorize', state: `original-${attempts}` };
    }
    if (config.url === '/cabinet/auth/account/link/server-confirm') {
      confirms.push([config.method, config.headers.get('Authorization'), JSON.parse(config.data)]);
      const next = results.shift();
      status = next?.status ?? 200;
      data = next?.data ?? { success: true };
    }
    const response = { data, status, statusText: '', headers: new AxiosHeaders(), config };
    if (status >= 400)
      throw new AxiosError('Test response', undefined, config, undefined, response);
    return response;
  };
  render(
    <I18nextProvider i18n={i18n}>
      <PlatformContext.Provider value={{ ...createWebAdapter(), platform: 'telegram', openLink }}>
        <QueryClientProvider client={client}>
          <MemoryRouter>
            <ToastProvider>
              <Routes>
                <Route path="/" element={<ConnectedAccounts />} />
                <Route path="/merge/joint" element={<div>Merge accounts now</div>} />
              </Routes>
            </ToastProvider>
          </MemoryRouter>
        </QueryClientProvider>
      </PlatformContext.Provider>
    </I18nextProvider>,
  );
  await advance();
  fireEvent.click(link());
  await advance();
  return { confirms, openLink, reads: () => reads };
}

it('keeps the original Mini App attempt across return and submits its state and pasted code once', async () => {
  const { openLink, confirms, reads } = await begin();
  expect(screen.getByRole('dialog')).toBeTruthy();
  const initial = reads();
  fireEvent.change(input(), { target: { value: ' abcd-2345 ' } });
  await advance(95000);
  fireEvent(document, new Event('visibilitychange'));
  expect(reads()).toBe(initial);
  expect(openLink).toHaveBeenCalledTimes(1);
  submit();
  await advance();
  expect(confirms).toEqual([
    [
      'post',
      'Bearer test.eyJleHAiOjQxMDI0NDQ4MDB9.owner',
      { state: 'original-1', code: 'ABCD-2345' },
    ],
  ]);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText(en.profile.accounts.linkSuccess)).toBeTruthy();
});

it('opens merge only with the merge token even when success is false', async () => {
  await begin({
    status: 200,
    data: { success: false, merge_required: true, merge_token: 'joint' },
  });
  fireEvent.change(input(), { target: { value: 'ABCD-2345' } });
  submit();
  await advance();
  expect(screen.getByText('Merge accounts now')).toBeTruthy();
});

it('retains the dialog on a rejected confirmation without a merge token', async () => {
  await begin({ status: 200, data: { success: false } });
  fireEvent.change(input(), { target: { value: 'ABCD-2345' } });
  submit();
  await advance(5);
  expect(screen.getByRole('alert').textContent).toBe(en.profile.accounts.linkError);
});

it('allows correcting a wrong code after HTTP 400 without restarting', async () => {
  const { openLink, confirms } = await begin({
    status: 400,
    data: { detail: 'Invalid or expired link confirmation' },
  });
  fireEvent.change(input(), { target: { value: 'ABCD-2346' } });
  submit();
  await advance(5);
  expect(screen.getByRole('alert').textContent).toMatch(/wrong or expired/i);
  fireEvent.change(input(), { target: { value: 'ABCD-2345' } });
  submit();
  await advance(5);
  expect(confirms).toHaveLength(2);
  expect(openLink).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('distinguishes a rate limit and keeps the code available for a later retry', async () => {
  await begin({ status: 429, data: { detail: 'Too many requests' } });
  fireEvent.change(input(), { target: { value: 'ABCD-2345' } });
  submit();
  await advance(5);
  expect(screen.getByRole('alert').textContent).toBe(en.apiErrors.tooManyRequests);
  expect((input() as HTMLInputElement).value).toBe('ABCD-2345');
});

it('expires at ten minutes even after returning and starts again with a fresh state', async () => {
  const { openLink, confirms } = await begin();
  await advance(599999);
  fireEvent(document, new Event('visibilitychange'));
  expect(screen.getByRole('dialog')).toBeTruthy();
  await advance(1);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText(/time to confirm the link has run out/)).toBeTruthy();
  expect(confirms).toHaveLength(0);
  fireEvent.click(link());
  await advance();
  expect(openLink).toHaveBeenCalledTimes(2);
  fireEvent.change(input(), { target: { value: 'ABCD-2345' } });
  submit();
  await advance();
  expect(confirms[0]).toContainEqual({ state: 'original-2', code: 'ABCD-2345' });
});

it('closes on a session replacement and never submits a code from a different account', async () => {
  const { confirms } = await begin();
  fireEvent.change(input(), { target: { value: 'ABCD-2345' } });
  act(() => useAuthStore.getState().setTokens('different-access', 'different-refresh'));
  await advance();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(confirms).toHaveLength(0);
});

it('removes callback parameters even when the provider did not return a state', async () => {
  const path = '/auth/oauth/callback?code=unused';
  history.replaceState({}, '', path);
  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>
        <PlatformProvider>
          <OAuthCallback />
        </PlatformProvider>
      </MemoryRouter>
    </I18nextProvider>,
  );
  expect(location.search).toBe('');
});

it('includes time suspended while opening the browser in the ten-minute limit', async () => {
  const { openLink, confirms } = await begin();
  fireEvent.keyDown(input(), { key: 'Escape' });
  await advance();
  openLink.mockImplementationOnce(() => vi.setSystemTime(Date.now() + 600001));
  fireEvent.click(link());
  await advance(5);
  expect(openLink).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText(en.profile.accounts.pollingTimeout)).toBeTruthy();
  expect(confirms).toHaveLength(0);
});
