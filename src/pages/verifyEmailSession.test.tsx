// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { authApi } from '../api/auth';
import { useAuthStore } from '../store/auth';
import { tokenStorage } from '../utils/token';
import type { AuthResponse } from '../types';
import VerifyEmail from './VerifyEmail';

vi.mock('../components/LanguageSwitcher', () => ({ default: () => null }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useAuthStore.getState().logout({ skipServer: true });
});

it.each(['new login', 'leaving the page', 'different tab'])(
  'ignores a late email confirmation after %s',
  async (reason) => {
    let complete!: (result: AuthResponse) => void;
    const verify = vi.spyOn(authApi, 'verifyEmail').mockReturnValue(
      new Promise((resolve) => {
        complete = resolve;
      }),
    );
    useAuthStore.getState().setTokens('first-access', 'first-refresh');
    const view = render(
      <MemoryRouter initialEntries={['/verify-email?token=proof']}>
        <VerifyEmail />
      </MemoryRouter>,
    );
    expect(verify).toHaveBeenCalledTimes(1);
    await act(async () => {
      if (reason === 'new login')
        useAuthStore.getState().setTokens('second-access', 'second-refresh');
      else if (reason === 'different tab') {
        localStorage.setItem('cabinet_session_id', 'other-login');
        localStorage.setItem('refresh_token', 'other-refresh');
      } else view.unmount();
      complete({
        access_token: 'late-access',
        refresh_token: 'late-refresh',
        user: { id: 1 },
      } as AuthResponse);
    });
    if (reason === 'different tab') {
      expect(localStorage.getItem('refresh_token')).toBe('other-refresh');
    } else {
      expect(tokenStorage.getRefreshToken()).toBe(
        reason === 'new login' ? 'second-refresh' : 'first-refresh',
      );
    }
    expect(useAuthStore.getState().user?.id).not.toBe(1);
  },
);
