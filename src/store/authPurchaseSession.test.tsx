// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useAuthStore } from './auth';
import { usePermissionStore } from './permissions';
import { tokenStorage } from '@/utils/token';
import { useAutoLogin } from '@/hooks/useAutoLogin';
import { authApi } from '@/api/auth';
import apiClient from '@/api/client';
import type { AuthResponse } from '@/types';

const session = (id: number) =>
  ({
    access_token: `test.${btoa(JSON.stringify({ exp: 4102444800, sub: String(id) }))}.test`,
    refresh_token: 'refresh-' + id,
    user: { id },
  }) as AuthResponse;
function current() {
  const first = session(1);
  useAuthStore.getState().setTokens(first.access_token, first.refresh_token);
  useAuthStore.getState().setUser(first.user);
  useAuthStore.getState().setIsAdmin(true);
  usePermissionStore.setState({ permissions: ['*:*'], isLoaded: true });
  return tokenStorage.sessionSignal;
}
afterEach(() => {
  vi.restoreAllMocks();
  useAuthStore.getState().logout({ skipServer: true });
});

it('switches in one update without carrying old admin data while refreshing access', async () => {
  const signal = current();
  const next = session(2);
  vi.spyOn(authApi, 'autoLogin').mockResolvedValue(next);
  const reads = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { is_admin: false } });
  const states: unknown[] = [];
  const stop = useAuthStore.subscribe((s) =>
    states.push([
      s.user?.id,
      s.accessToken === next.access_token,
      s.isAdmin,
      usePermissionStore.getState().hasPermission('users:edit'),
    ]),
  );
  const { result } = renderHook(() => useAutoLogin());
  try {
    await act(async () => {
      expect(await result.current('once')).toBe('signed-in');
    });
    expect(states[0]).toEqual([2, true, false, false]);
    expect(signal.aborted).toBe(true);
    expect(reads).toHaveBeenCalledWith('/cabinet/auth/me/is-admin');
    expect(tokenStorage.getRefreshToken()).toBe(next.refresh_token);
  } finally {
    stop();
  }
});

it('keeps the active account and permissions on a malformed successful response', async () => {
  const signal = current();
  vi.spyOn(authApi, 'autoLogin').mockResolvedValue({ ...session(2), access_token: 'broken' });
  const { result } = renderHook(() => useAutoLogin());
  await expect(result.current('once')).resolves.toBe('failed');
  expect(signal.aborted).toBe(false);
  expect(useAuthStore.getState().user?.id).toBe(1);
  expect(usePermissionStore.getState().hasPermission('users:edit')).toBe(true);
});

it.each(['account', 'page'])('drops late auto-login when the %s changed', async (change) => {
  current();
  vi.spyOn(authApi, 'autoLogin').mockResolvedValue(session(2));
  const { result, unmount } = renderHook(() => useAutoLogin());
  const request = result.current('once');
  if (change === 'account') current();
  else unmount();
  await expect(request).resolves.toBe('failed');
  expect(useAuthStore.getState().user?.id).toBe(1);
  expect(tokenStorage.getRefreshToken()).toBe('refresh-1');
});
