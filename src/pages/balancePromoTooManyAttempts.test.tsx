// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { PlatformProvider } from '@/platform/PlatformProvider';
import Balance from './Balance';

const state = vi.hoisted(() => ({ refreshUser: async () => {}, user: { id: 5 }, send: vi.fn() }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'ru' } }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
vi.mock('../store/auth', () => ({
  useAuthStore: (selector: (s: typeof state) => unknown) => selector(state),
}));
vi.mock('../hooks/useCurrency', () => ({
  useCurrency: () => ({ formatAmount: String, currencySymbol: 'RUB' }),
}));
vi.mock('../hooks/useTheme', () => ({ useTheme: () => ({ isDark: true }) }));
vi.mock('../api/balance', () => ({
  balanceApi: {
    getBalance: async () => ({ balance_kopeks: 0, balance_rubles: 0 }),
    getTransactions: async () => ({ items: [], total: 0, page: 1, per_page: 20, pages: 0 }),
    getPaymentMethods: async () => [],
    getSavedCards: async () => ({ cards: [], recurrent_enabled: false }),
    activatePromocode: async () => {
      state.send();
      throw {
        isAxiosError: true,
        response: {
          status: 429,
          headers: { 'retry-after': '1' },
          data: { detail: { code: 'too_many_attempts', message: 'Too many promo code attempts' } },
        },
      };
    },
  },
}));

afterEach(cleanup);

it('shows the attempt limit message when promo activation is throttled', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <PlatformProvider>
        <MemoryRouter>
          <Balance />
        </MemoryRouter>
      </PlatformProvider>
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByPlaceholderText('balance.promocode.placeholder'), {
    target: { value: 'GUESS1' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'balance.promocode.activate' }));
  expect(await screen.findByText('balance.promocode.errors.too_many_attempts')).toBeTruthy();
  const button = screen.getByRole<HTMLButtonElement>('button', {
    name: 'balance.promocode.activate',
  });
  expect(button.disabled).toBe(true);
  if (!button.form) throw new Error('Missing activation form');
  fireEvent.submit(button.form);
  expect(state.send).toHaveBeenCalledOnce();
  await waitFor(() => expect(button.disabled).toBe(false), { timeout: 2200 });
  expect(state.send).toHaveBeenCalledOnce();
  client.clear();
});
