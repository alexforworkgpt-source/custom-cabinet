// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/auth';
import { useAuthStore } from '../store/auth';
import { tokenRefreshManager, tokenStorage } from '../utils/token';
import { WebSocketProvider } from './WebSocketProvider';

class FakeWS {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWS[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onclose: ((e: { code: number; reason: string }) => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  readonly url: string;
  constructor(url: string) {
    this.url = url;
    FakeWS.instances.push(this);
  }
  send() {}
  close() {
    this.readyState = 3;
  }
  serverOpen() {
    this.readyState = 1;
    this.onopen?.();
  }
  serverAccept() {
    this.serverOpen();
    this.onmessage?.({ data: JSON.stringify({ type: 'connected', user_id: 1 }) });
  }
  // The backend accepts the socket first and then closes it with 1008.
  serverReject() {
    this.serverOpen();
    this.serverClose(1008);
  }
  serverClose(code: number) {
    this.readyState = 3;
    this.onclose?.({ code, reason: '' });
  }
}

function jwt(name: string, ttlSeconds = 900): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = btoa(JSON.stringify({ sub: '1', exp, name }))
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `e30.${payload}.sig`;
}

const tokenName = (ws: FakeWS) => {
  const token = new URL(ws.url).searchParams.get('token') ?? '';
  return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).name;
};
const last = () => FakeWS.instances[FakeWS.instances.length - 1];
const flush = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

function axiosError(status?: number) {
  return Object.assign(new Error(String(status ?? 'Network Error')), {
    isAxiosError: true,
    ...(status ? { response: { status } } : {}),
  });
}

function mount(initial: string) {
  tokenStorage.setTokens(initial, 'REFRESH');
  useAuthStore.setState({ accessToken: initial, isAuthenticated: true });
  render(
    <WebSocketProvider>
      <div />
    </WebSocketProvider>,
  );
}

describe('WebSocketProvider token handling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeWS.instances = [];
    vi.stubGlobal('WebSocket', FakeWS);
  });
  afterEach(() => {
    cleanup();
    useAuthStore.setState({ accessToken: null, isAuthenticated: false });
    tokenStorage.clearTokens();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reconnects with the token refreshed by the HTTP layer', async () => {
    mount(jwt('old'));
    expect(FakeWS.instances).toHaveLength(1);
    act(() => FakeWS.instances[0].serverAccept());

    vi.spyOn(axios, 'post').mockResolvedValue({ data: { access_token: jwt('new') } });
    await act(async () => {
      await tokenRefreshManager.refreshAccessToken();
    });

    act(() => FakeWS.instances[0].serverClose(1006));
    await advance(1000);

    expect(FakeWS.instances).toHaveLength(2);
    expect(tokenName(FakeWS.instances[1])).toBe('new');
  });

  it('refreshes the token on an expired-token reconnect instead of reusing it', async () => {
    const post = vi.spyOn(axios, 'post').mockResolvedValue({ data: { access_token: jwt('new') } });
    mount(jwt('old', -60));
    await flush();

    expect(post).toHaveBeenCalledTimes(1);
    expect(FakeWS.instances).toHaveLength(1);
    expect(tokenName(FakeWS.instances[0])).toBe('new');
  });

  it('refreshes once on 1008 and reconnects with the new token', async () => {
    mount(jwt('old'));
    act(() => FakeWS.instances[0].serverAccept());

    const post = vi.spyOn(axios, 'post').mockResolvedValue({ data: { access_token: jwt('new') } });
    act(() => FakeWS.instances[0].serverReject());
    await flush();

    expect(post).toHaveBeenCalledTimes(1);
    expect(FakeWS.instances).toHaveLength(2);
    expect(tokenName(FakeWS.instances[1])).toBe('new');
  });

  it('stops after a bounded number of attempts when every connect is rejected', async () => {
    mount(jwt('old'));
    const post = vi
      .spyOn(axios, 'post')
      .mockImplementation(async () => ({ data: { access_token: jwt('fresh') } }));

    for (let i = 0; i < 20; i++) {
      act(() => last().serverReject());
      await advance(60_000);
    }

    expect(post).toHaveBeenCalledTimes(1);
    // initial + one refresh retry + WS.MAX_RECONNECT_ATTEMPTS backoff attempts
    expect(FakeWS.instances).toHaveLength(7);
  });

  it('recovers when 1008 is caused by a short backend outage', async () => {
    // Valid now, expires (with the 30s buffer) during the outage.
    mount(jwt('old', 40));
    act(() => FakeWS.instances[0].serverAccept());
    await advance(15_000);

    // While the database is down the socket is refused with 1008 and the
    // refresh endpoint answers 500.
    const post = vi.spyOn(axios, 'post').mockRejectedValueOnce(axiosError(500));
    act(() => FakeWS.instances[0].serverReject());
    await flush();
    expect(post).toHaveBeenCalledTimes(1);
    expect(FakeWS.instances).toHaveLength(1);

    // The backend is back: the next backoff attempt refreshes and reconnects.
    post.mockResolvedValue({ data: { access_token: jwt('fresh') } });
    await advance(1000);
    expect(post).toHaveBeenCalledTimes(2);
    expect(FakeWS.instances).toHaveLength(2);
    expect(tokenName(last())).toBe('fresh');
    act(() => last().serverAccept());

    // After a confirmed session the refresh budget is available again.
    act(() => last().serverReject());
    await flush();
    expect(post).toHaveBeenCalledTimes(3);
    expect(FakeWS.instances).toHaveLength(3);
  });

  it('keeps retrying with backoff when refresh fails at the network level', async () => {
    mount(jwt('old'));
    act(() => FakeWS.instances[0].serverAccept());
    const post = vi.spyOn(axios, 'post').mockRejectedValueOnce(axiosError());

    act(() => FakeWS.instances[0].serverReject());
    await flush();
    expect(tokenRefreshManager.lastFailureWasTransport).toBe(true);
    expect(FakeWS.instances).toHaveLength(1);

    await advance(1000);
    expect(post).toHaveBeenCalledTimes(1);
    expect(FakeWS.instances).toHaveLength(2);
  });

  it('keeps retrying with backoff when the refresh call itself throws', async () => {
    mount(jwt('old'));
    act(() => FakeWS.instances[0].serverAccept());
    vi.spyOn(axios, 'post').mockResolvedValueOnce({ data: { access_token: jwt('fresh') } });
    const unsubscribe = tokenRefreshManager.subscribe(() => {
      throw new Error('Refresh listener failed');
    });

    act(() => FakeWS.instances[0].serverReject());
    await flush();
    unsubscribe();
    expect(FakeWS.instances).toHaveLength(1);

    await advance(1000);
    expect(FakeWS.instances).toHaveLength(2);
  });

  it('reconnects when a new session replaces the stored token', async () => {
    mount(jwt('old'));
    act(() => FakeWS.instances[0].serverAccept());

    act(() => {
      tokenStorage.setTokens(jwt('other'), 'REFRESH2');
      useAuthStore.setState({ accessToken: jwt('other') });
    });

    expect(FakeWS.instances).toHaveLength(2);
    expect(tokenName(FakeWS.instances[1])).toBe('other');
  });

  it.each([401, 403])('stops reconnecting when refresh is refused with %i', async (status) => {
    mount(jwt('old'));
    act(() => FakeWS.instances[0].serverAccept());
    const post = vi.spyOn(axios, 'post').mockRejectedValue(axiosError(status));

    act(() => FakeWS.instances[0].serverReject());
    await flush();
    await advance(120_000);

    expect(post).toHaveBeenCalledTimes(1);
    expect(FakeWS.instances).toHaveLength(1);
  });

  it('discards the pending connection after its provider unmounts', async () => {
    const post = vi.spyOn(axios, 'post').mockResolvedValue({ data: { access_token: jwt('late') } });
    mount(jwt('old', -60));
    expect(post).toHaveBeenCalledTimes(1);
    cleanup();
    await advance(120_000);
    expect(FakeWS.instances).toHaveLength(0);
  });

  it('resets the 1008 allowance for a new account and ignores late events from the previous one', async () => {
    mount(jwt('first'));
    const post = vi
      .spyOn(axios, 'post')
      .mockResolvedValue({ data: { access_token: jwt('renewed') } });
    act(() => last().serverReject());
    await flush();
    const previous = last();
    act(() => useAuthStore.getState().setTokens(jwt('second'), 'second-refresh'));
    expect(tokenName(last())).toBe('second');
    act(() => last().serverReject());
    await flush();
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[1][1]).toMatchObject({ refresh_token: 'second-refresh' });

    act(() => previous.serverAccept());
    act(() => last().serverReject());
    await advance(1000);
    expect(post).toHaveBeenCalledTimes(2);
    expect(FakeWS.instances).toHaveLength(5);
  });

  it('keeps invalid messages, socket details and close reasons out of diagnostic logs', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    mount(jwt('first'));
    const socket = last();
    const marker = 'private-test-content';
    act(() => {
      socket.serverAccept();
      socket.onmessage?.({ data: JSON.stringify({ invalid: marker }) });
      socket.onmessage?.({ data: marker });
      socket.onerror?.({ detail: marker });
      socket.onclose?.({ code: 1000, reason: marker });
    });
    const output = [...log.mock.calls, ...warn.mock.calls, ...error.mock.calls].flat();
    expect(
      output
        .map((value) => (value instanceof Error ? value.message : JSON.stringify(value)))
        .join(' '),
    ).not.toContain(marker);
  });

  it('cancels a scheduled reconnect when HTTP clears the session before navigation', async () => {
    mount(jwt('first'));
    act(() => last().serverClose(1006));
    act(() => tokenStorage.clearTokens());
    await advance(120_000);
    expect(FakeWS.instances).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('joins a pending HTTP rotation instead of opening with a rejected but unexpired token', async () => {
    mount(jwt('first'));
    act(() => last().serverClose(1006));
    let finish!: (result: { data: { access_token: string } }) => void;
    const post = vi.spyOn(axios, 'post').mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const refresh = tokenRefreshManager.refreshAccessToken();
    await advance(1000);
    const openedBeforeReply = FakeWS.instances.length;
    finish({ data: { access_token: jwt('current') } });
    await refresh;
    await flush();
    expect(openedBeforeReply).toBe(1);
    expect(post).toHaveBeenCalledTimes(1);
    expect(FakeWS.instances).toHaveLength(2);
    expect(tokenName(last())).toBe('current');
  });

  it('does not reopen notifications after logout while the forced refresh is pending', async () => {
    mount(jwt('first'));
    const logout = vi.spyOn(authApi, 'logout').mockResolvedValue();
    const post = vi.spyOn(axios, 'post').mockResolvedValue({
      data: { access_token: jwt('late'), refresh_token: 'late-refresh' },
    });
    act(() => {
      last().serverReject();
      useAuthStore.getState().logout();
    });
    await advance(120_000);
    expect(logout).toHaveBeenCalledExactlyOnceWith('REFRESH');
    expect(post).toHaveBeenCalledTimes(1);
    expect(FakeWS.instances).toHaveLength(1);
    expect(tokenStorage.getRefreshToken()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
