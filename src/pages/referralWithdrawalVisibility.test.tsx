// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformProvider } from '@/platform/PlatformProvider';
import ruLocale from '@/locales/ru.json';

function resolveRu(key: string): string | undefined {
  const value = key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], ruLocale);
  return typeof value === 'string' ? value : undefined;
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      (resolveRu(key) ?? key).replace(/{{(\w+)}}/g, (_match, name) =>
        String(options?.[name] ?? ''),
      ),
    i18n: { language: 'ru', changeLanguage: () => Promise.resolve() },
  }),
  Trans: ({ children }: { children?: unknown }) => children ?? null,
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

const cancel = vi.fn().mockResolvedValue(undefined);
const disabledReason = 'Функция вывода реферального баланса отключена';
const state = {
  funds: {} as Record<string, number>,
  withdrawalEnabled: true,
  history: [] as Record<string, unknown>[],
  partnerStatus: 'none',
};

function balance() {
  return {
    total_earned: 0,
    referral_spent: 0,
    withdrawn: 0,
    pending: 0,
    available_referral: 0,
    available_total: 0,
    only_referral_mode: false,
    min_amount_kopeks: 100000,
    is_withdrawal_enabled: state.withdrawalEnabled,
    can_request: state.withdrawalEnabled,
    cannot_request_reason: state.withdrawalEnabled ? null : disabledReason,
    requisites_text: '',
    ...state.funds,
  };
}

vi.mock('@/api/referral', () => ({
  referralApi: {
    getReferralInfo: () =>
      Promise.resolve({
        referral_code: 'ABC',
        referral_link: 'https://example.test/r/ABC',
        bot_referral_link: '',
        total_referrals: 0,
        active_referrals: 0,
        total_earnings_kopeks: 0,
        total_earnings_rubles: 0,
        commission_percent: 0,
        available_balance_kopeks: 0,
        available_balance_rubles: 0,
        withdrawn_kopeks: 0,
      }),
    getReferralList: () =>
      Promise.resolve({ items: [], total: 0, page: 1, per_page: 20, pages: 1 }),
    getReferralEarnings: () =>
      Promise.resolve({
        items: [],
        total: 0,
        total_amount_kopeks: 0,
        total_amount_rubles: 0,
        total_days_granted: 0,
        page: 1,
        per_page: 20,
        pages: 1,
      }),
    getReferralTerms: () =>
      Promise.resolve({
        is_enabled: true,
        commission_percent: 0,
        minimum_topup_kopeks: 0,
        minimum_topup_rubles: 0,
        first_topup_bonus_kopeks: 0,
        first_topup_bonus_rubles: 0,
        inviter_bonus_kopeks: 0,
        inviter_bonus_rubles: 0,
        max_commission_payments: 0,
        partner_section_visible: true,
      }),
  },
}));

vi.mock('@/api/partners', () => ({
  partnerApi: { getStatus: () => Promise.resolve({ partner_status: state.partnerStatus }) },
}));

vi.mock('@/api/branding', () => ({
  brandingApi: { getBranding: () => Promise.resolve({}) },
}));

vi.mock('@/api/withdrawals', () => ({
  withdrawalApi: {
    getBalance: () => Promise.resolve(balance()),
    getHistory: () => Promise.resolve({ items: state.history, total: state.history.length }),
    cancel: (id: number) => cancel(id),
  },
}));

if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

(globalThis as Record<string, unknown>).__APP_VERSION__ ??= '0.0.0-test';

afterEach(() => {
  cleanup();
  state.withdrawalEnabled = true;
  state.history = [];
  cancel.mockClear();
  state.funds = {};
  state.partnerStatus = 'none';
});

async function renderReferral() {
  const Referral = (await import('./Referral')).default;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['exchange-rates'], { USD: 100, CNY: 14, IRR: 0.0024 });
  render(
    <QueryClientProvider client={client}>
      <PlatformProvider>
        <MemoryRouter initialEntries={['/referral']}>
          <Referral />
        </MemoryRouter>
      </PlatformProvider>
    </QueryClientProvider>,
  );
  return client;
}

describe('видимость вывода реферального баланса', () => {
  it('не оставляет пустой раздел и недоступное действие, когда вывод выключен', async () => {
    state.withdrawalEnabled = false;
    await renderReferral();

    await screen.findByText(resolveRu('referral.yourLink') ?? 'referral.yourLink');
    await waitFor(() => expect(screen.queryByText(disabledReason)).toBeNull());
    expect(screen.queryByText(resolveRu('referral.withdrawal.title') as string)).toBeNull();
    expect(screen.queryByText(resolveRu('referral.withdrawal.requestButton') as string)).toBeNull();
    expect(screen.queryByText(resolveRu('referral.withdrawal.history') as string)).toBeNull();
  });

  it('сохраняет историю заявок, поданных до отключения вывода', async () => {
    state.withdrawalEnabled = false;
    state.history = [
      {
        id: 1,
        amount_kopeks: 150000,
        amount_rubles: 1500,
        status: 'pending',
        payment_details: null,
        admin_comment: null,
        created_at: '2026-01-01T00:00:00Z',
        processed_at: null,
      },
    ];
    await renderReferral();

    expect(
      await screen.findByText(resolveRu('referral.withdrawal.history') as string),
    ).toBeTruthy();
    expect(screen.queryByText(resolveRu('referral.withdrawal.available') as string)).toBeNull();
  });

  it('убирает ссылку на недоступный вывод из карточки партнёра', async () => {
    state.withdrawalEnabled = false;
    state.partnerStatus = 'approved';
    await renderReferral();

    await screen.findAllByText(resolveRu('referral.partner.partnerStatus') as string);
    await waitFor(() =>
      expect(
        screen.queryByText(resolveRu('referral.withdrawal.goToWithdrawal') as string),
      ).toBeNull(),
    );
  });

  it('не обещает вывод в приглашении стать партнёром, когда вывод выключен', async () => {
    state.withdrawalEnabled = false;
    await renderReferral();

    expect(
      await screen.findByText(
        'Подайте заявку на партнерскую программу, чтобы получить повышенную комиссию.',
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText(resolveRu('referral.partner.becomePartnerDesc') as string),
    ).toBeNull();
  });

  it('оставляет прежний доступный сценарий, когда вывод включён', async () => {
    await renderReferral();

    expect(
      await screen.findAllByText(resolveRu('referral.withdrawal.title') as string),
    ).toHaveLength(2);
    expect(screen.getByText(resolveRu('referral.withdrawal.requestButton') as string)).toBeTruthy();
    expect(screen.getByText(resolveRu('referral.withdrawal.history') as string)).toBeTruthy();
  });
});

it('shows available funds without subtracting held funds twice and explains the actual waiting period', async () => {
  state.funds = {
    available_total: 63325,
    pending: 21000,
    pending_held: 17000,
    maturing_kopeks: 11000,
    earning_hold_days: 7,
  };
  await renderReferral();
  expect(await screen.findByText(/633\.25/)).toBeTruthy();
  expect(screen.getByText(/Удержано.*170\.00/)).toBeTruthy();
  expect(screen.getByText(/110\.00.*7 дн/)).toBeTruthy();
});

it('distinguishes held, legacy, missing and released flags in history', async () => {
  const base = { amount_rubles: 240, created_at: '2026-01-01', status: 'pending' };
  state.history = [
    {},
    { is_amount_held: false },
    { is_amount_held: true },
    { status: 'cancelled', is_hold_released: true },
    { status: 'rejected', is_hold_released: true },
    { status: 'rejected' },
  ].map((row, id) => ({ ...base, ...row, id }));
  await renderReferral();
  expect(await screen.findAllByText('сумма удержана')).toHaveLength(1);
  expect(screen.getAllByText('Списание при одобрении')).toHaveLength(1);
  expect(screen.getAllByText('сумма возвращена на баланс')).toHaveLength(2);
});

const pending = {
  id: 71,
  amount_rubles: 240,
  created_at: '2026-01-01',
  status: 'pending',
  is_amount_held: true,
};
it('keeps the cancellation error next to the pending request', async () => {
  state.history = [pending];
  cancel.mockRejectedValueOnce(new Error('offline'));
  await renderReferral();
  fireEvent.click(await screen.findByText(ruLocale.common.cancel));
  expect((await screen.findByRole('alert')).textContent).toContain('Не удалось отменить заявку');
  expect(screen.getByText('сумма удержана')).toBeTruthy();
  expect(cancel.mock.calls[0][0]).toBe(71);
});

it('refreshes referral figures, history, wallet and profile after a cancellation', async () => {
  state.history = [pending];
  const { useAuthStore } = await import('../store/auth');
  const refresh = vi.spyOn(useAuthStore.getState(), 'refreshUser').mockResolvedValue();
  try {
    const client = await renderReferral();
    await screen.findByText('сумма удержана');
    await waitFor(() => expect(client.isFetching()).toBe(0));
    client.setQueryData(['balance'], { balance_kopeks: 17000 });
    cancel.mockImplementationOnce(async () => {
      state.history = [];
      state.funds = { available_total: 41000 };
    });
    fireEvent.click(screen.getByText(ruLocale.common.cancel));
    await waitFor(() => expect(client.getQueryState(['balance'])?.isInvalidated).toBe(true));
    expect(refresh).toHaveBeenCalledOnce();
    expect(await screen.findByText(/410\.00/)).toBeTruthy();
    expect(screen.queryByText('сумма удержана')).toBeNull();
    expect(client.getQueryState(['referral-info'])?.dataUpdateCount).toBeGreaterThan(1);
  } finally {
    refresh.mockRestore();
  }
});

it.each([
  [0, 500, 0],
  [7, 0, 0],
  [0, 0, -1],
])(
  'hides non-applicable withdrawal amounts (%d days, %d maturing, %d held)',
  async (earning_hold_days, maturing_kopeks, pending_held) => {
    state.funds = { earning_hold_days, maturing_kopeks, pending_held, available_total: 63325 };
    await renderReferral();
    await screen.findByText(/633\.25/);
    expect(screen.queryByText(/Созревает|Удержано под заявку/)).toBeNull();
  },
);

it('blocks repeat cancellation when refreshed history is still pending', async () => {
  state.history = [pending];
  const { useAuthStore } = await import('../store/auth');
  const refresh = vi.spyOn(useAuthStore.getState(), 'refreshUser').mockResolvedValue();
  try {
    const client = await renderReferral();
    fireEvent.click(await screen.findByText(ruLocale.common.cancel));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    await waitFor(() => expect(client.isMutating()).toBe(0));
    const button = screen.queryByText(ruLocale.common.cancel);
    if (button) fireEvent.click(button);
    await Promise.resolve();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(ruLocale.common.cancel)).toBeNull();
  } finally {
    refresh.mockRestore();
  }
});
