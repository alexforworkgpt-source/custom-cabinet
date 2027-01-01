// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { AxiosError, type AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const autoLogin = vi.hoisted(() => vi.fn());
const store = vi.hoisted(() => ({
  acceptPurchaseSession: vi.fn(),
  checkAdminStatus: vi.fn(async () => {}),
}));
vi.mock('../api/auth', () => ({ authApi: { autoLogin } }));
vi.mock('../store/auth', () => ({
  useAuthStore: (select: (s: typeof store) => unknown) => select(store),
}));

const { useAutoLogin, useRetainedAutoLoginToken } = await import('./useAutoLogin');

beforeEach(() => {
  autoLogin.mockReset();
  store.acceptPurchaseSession.mockReset();
});

describe('useRetainedAutoLoginToken', () => {
  it('keeps the first token after later responses drop it', () => {
    const { result, rerender } = renderHook(({ value }) => useRetainedAutoLoginToken(value), {
      initialProps: { value: null as string | null },
    });
    expect(result.current).toBeNull();
    rerender({ value: '   ' });
    expect(result.current).toBeNull();
    rerender({ value: 'first' });
    expect(result.current).toBe('first');
    rerender({ value: null });
    expect(result.current).toBe('first');
    rerender({ value: 'second' });
    expect(result.current).toBe('first');
  });
});

describe('useAutoLogin', () => {
  it('signs in with the returned tokens', async () => {
    autoLogin.mockResolvedValueOnce({
      access_token: 'test.eyJleHAiOjQxMDI0NDQ4MDB9.owner',
      refresh_token: 'r',
      user: { id: 1 },
    });
    const { result } = renderHook(() => useAutoLogin());
    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current('token');
    });
    expect(outcome).toBe('signed-in');
    expect(store.acceptPurchaseSession).toHaveBeenCalledWith({
      access_token: 'test.eyJleHAiOjQxMDI0NDQ4MDB9.owner',
      refresh_token: 'r',
      user: { id: 1 },
    });
  });

  it('reports a refused token as expired so the page falls back to password login', async () => {
    autoLogin.mockRejectedValueOnce(
      new AxiosError('x', 'ERR', undefined, undefined, { status: 401, data: {} } as AxiosResponse),
    );
    const { result } = renderHook(() => useAutoLogin());
    await expect(result.current('token')).resolves.toBe('expired');
    expect(store.acceptPurchaseSession).not.toHaveBeenCalled();
  });

  it('reports other failures as retryable', async () => {
    autoLogin.mockRejectedValueOnce(new Error('network'));
    const { result } = renderHook(() => useAutoLogin());
    await expect(result.current('token')).resolves.toBe('failed');
  });
});

it('does not replace a session on a partial success without a valid user', async () => {
  autoLogin.mockResolvedValueOnce({
    access_token: 'test.eyJleHAiOjQxMDI0NDQ4MDB9.owner',
    refresh_token: 'r',
    user: null,
  });
  const { result } = renderHook(() => useAutoLogin());
  await expect(result.current('once')).resolves.toBe('failed');
  expect(store.acceptPurchaseSession).not.toHaveBeenCalled();
});

it('spends a successful token only once even on a double click', async () => {
  autoLogin.mockResolvedValue({
    access_token: 'test.eyJleHAiOjQxMDI0NDQ4MDB9.owner',
    refresh_token: 'r',
    user: { id: 2 },
  });
  const { result } = renderHook(() => useAutoLogin());
  const first = result.current('once');
  void result.current('once');
  await expect(first).resolves.toBe('signed-in');
  await result.current('once');
  expect(autoLogin).toHaveBeenCalledTimes(1);
});
