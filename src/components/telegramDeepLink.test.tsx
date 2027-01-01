// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, AxiosHeaders } from 'axios';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { apiClient } from '../api/client';
import en from '../locales/en.json';
import { PlatformProvider } from '../platform/PlatformProvider';
import { useAuthStore } from '../store/auth';
import TelegramLoginButton from './TelegramLoginButton';

const adapter = apiClient.defaults.adapter;
const i18n = createInstance();
const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const resume = () => fireEvent(document, new Event('visibilitychange'));

beforeEach(async () => {
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
});

afterEach(() => {
  cleanup();
  apiClient.defaults.adapter = adapter;
  useAuthStore.setState({
    accessToken: null,
    refreshToken: null,
    isAuthenticated: false,
    user: null,
  });
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function start(
  statuses: number[],
  detail = 'test',
  requests = [200],
  onRequest?: (signal: unknown) => Promise<void>,
) {
  const polls: { token: string; campaign_slug?: string; poll_secret?: string }[] = [];
  let issued = 0;
  apiClient.defaults.adapter = async (config) => {
    const isPoll = config.url === '/cabinet/auth/deeplink/poll';
    if (isPoll) polls.push(JSON.parse(config.data));
    else {
      issued++;
      if (onRequest) await onRequest(config.signal);
    }
    const status = isPoll ? (statuses.shift() ?? 202) : (requests.shift() ?? 200);
    const data = isPoll
      ? { access_token: 'confirmed', refresh_token: 'refresh', user: { id: 1 } }
      : {
          token: `link-${issued}`,
          poll_secret: `test-secret-${issued}`,
          bot_username: 'test_bot',
          expires_in: 300,
        };
    const response = {
      config,
      status,
      statusText: '',
      headers: new AxiosHeaders({ 'Retry-After': '8' }),
      data,
    };
    if (!config.validateStatus?.(status)) {
      throw new AxiosError('Test response', undefined, config, undefined, {
        ...response,
        data: { detail },
      });
    }
    return response;
  };
  const client = new QueryClient();
  client.setQueryData(['telegram-widget-config'], {
    bot_username: 'test_bot',
    oidc_enabled: false,
  });
  render(
    <I18nextProvider i18n={i18n}>
      <PlatformProvider>
        <QueryClientProvider client={client}>
          <MemoryRouter>
            <TelegramLoginButton />
          </MemoryRouter>
        </QueryClientProvider>
      </PlatformProvider>
    </I18nextProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Login via bot' }));
  await advance(0);
  return { polls, issued: () => issued };
}

it('honors Retry-After even when the page becomes visible and resumes the same poll', async () => {
  const { polls, issued } = await start([429, 202]);
  await advance(2500);
  resume();
  await advance(7999);
  expect(polls).toHaveLength(1);
  await advance(1);
  expect(polls).toHaveLength(2);
  expect(polls[1]).toEqual(polls[0]);
  expect(issued()).toBe(1);
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
});

it('prevents a new link request during the server cooldown', async () => {
  const { issued } = await start([], 'rate limited', [429, 200]);
  const retry = screen.getByRole('button', { name: 'Try Again' });
  fireEvent.click(retry);
  await advance(7999);
  expect(issued()).toBe(1);
  await advance(1);
  fireEvent.click(retry);
  await advance(0);
  expect(issued()).toBe(2);
});

it('explains the administrator restriction and offers Telegram sign-in instead of another link', async () => {
  const { issued } = await start(
    [403],
    'Administrator accounts cannot sign in via a bot link. Please sign in via Telegram.',
  );
  await advance(2500);
  expect(
    screen.getByText('Administrators must sign in through Telegram. Bot links cannot be used.'),
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Try Again' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Login with Telegram' }));
  expect(document.querySelector('script[data-telegram-login]')).toBeTruthy();
  expect(issued()).toBe(1);
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
});

it('does not render a raw forbidden response or offer a second bot link', async () => {
  await start([403], 'unexpected test-secret-1');
  await advance(2500);
  expect(screen.getByRole('alert').textContent).toBe(
    'Bot link sign-in is unavailable. Sign in through Telegram.',
  );
  expect(document.body.textContent).not.toContain('test-secret-1');
  expect(screen.getByRole('button', { name: 'Login with Telegram' })).toBeTruthy();
});

it('cancels the pending link request when returning to the widget and ignores its late answer', async () => {
  let signal: unknown;
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const { polls } = await start([], 'test', [200], async (current) => {
    signal = current;
    await gate;
  });
  fireEvent.click(screen.getByRole('button', { name: 'Back to widget login' }));
  document
    .querySelector('script[data-telegram-login]')
    ?.parentElement?.append(document.createElement('iframe'));
  finish();
  await advance(3000);
  expect(signal).toMatchObject({ aborted: true });
  expect(polls).toHaveLength(0);
  expect(screen.queryByRole('link', { name: 'Login via bot' })).toBeNull();
});

it('resumes pending confirmation once and retries an expired link with the original campaign', async () => {
  localStorage.setItem('campaign_slug', 'winter');
  localStorage.setItem('campaign_slug_ttl', String(Date.now() + 60_000));
  const { polls, issued } = await start([202, 410, 200]);
  await advance(2500);
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
  await act(async () => {
    resume();
    resume();
  });
  expect(screen.getByText('Link expired. Please try again.')).toBeTruthy();
  expect(polls).toHaveLength(2);
  localStorage.removeItem('campaign_slug');
  fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
  await advance(0);
  await advance(2500);
  const first = { token: 'link-1', poll_secret: 'test-secret-1', campaign_slug: 'winter' };
  expect(polls).toEqual([
    first,
    first,
    { token: 'link-2', poll_secret: 'test-secret-2', campaign_slug: 'winter' },
  ]);
  expect(issued()).toBe(2);
  expect(useAuthStore.getState().isAuthenticated).toBe(true);
});
