// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PurchaseStatus } from '../api/landings';
import PurchaseSuccess from './PurchaseSuccess';

const api = vi.hoisted(() => ({
  getPurchaseStatus: vi.fn(),
  activatePurchase: vi.fn(),
  activateMyPurchase: vi.fn(),
}));
const auth = vi.hoisted(() => ({ isAuthenticated: false }));
vi.mock('@/platform', () => ({ usePlatform: () => ({ haptic: { impact: vi.fn() } }) }));
vi.mock('../api/landings', () => ({ landingApi: api }));
vi.mock('../store/auth', () => ({
  useAuthStore: (select?: (state: typeof auth) => unknown) => (select ? select(auth) : auth),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

function purchase(overrides: Partial<PurchaseStatus> = {}): PurchaseStatus {
  return {
    status: 'pending_activation',
    subscription_url: null,
    subscription_crypto_link: null,
    is_gift: false,
    contact_value: 'ow***@example.com',
    recipient_contact_value: null,
    period_days: 30,
    tariff_name: 'Base',
    gift_message: null,
    contact_type: 'email',
    cabinet_email: null,
    cabinet_password: null,
    auto_login_token: null,
    recipient_in_bot: null,
    bot_link: 'https://t.me/bot',
    is_claimable: false,
    claim_url: null,
    bot_claim_link: null,
    account_login_required: true,
    separate_account: false,
    ...overrides,
  };
}

function axiosError(status: number, detail: unknown): AxiosError {
  const headers = new AxiosHeaders();
  const config = { headers };
  return new AxiosError(
    'Request failed',
    'ERR_BAD_REQUEST',
    config,
    {},
    {
      status,
      statusText: '',
      headers,
      config,
      data: { detail },
    },
  );
}

function LoginProbe() {
  const location = useLocation();
  return <h1>Login from {(location.state as { from?: string } | null)?.from}</h1>;
}

let client: QueryClient;
function mount() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/buy/success/tok']}>
        <Routes>
          <Route path="/buy/success/:token" element={<PurchaseSuccess />} />
          <Route path="/login" element={<LoginProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubEnv('VITE_UPSTREAM_BOT_SHA', 'bbcdac1cd47729b848e125e47917fb25e36794bd');
  auth.isAuthenticated = false;
  for (const fn of Object.values(api)) fn.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  cleanup();
  client.clear();
});

it('asks a signed-out visitor to sign in and hides the bot for a waiting purchase', async () => {
  api.getPurchaseStatus.mockResolvedValue(purchase());
  mount();
  expect(
    await screen.findByRole('heading', { name: 'landing.accountLoginRequiredTitle' }),
  ).toBeTruthy();
  expect(screen.getByText('landing.accountLoginRequiredPendingText')).toBeTruthy();
  expect(screen.queryByText('landing.openBot')).toBeNull();
  expect(screen.queryByRole('button', { name: 'landing.activateNow' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'landing.signIn' }));
  expect(await screen.findByRole('heading', { name: 'Login from /buy/success/tok' })).toBeTruthy();
});

it('offers the bot for a delivered purchase', async () => {
  api.getPurchaseStatus.mockResolvedValue(purchase({ status: 'delivered' }));
  mount();
  expect(await screen.findByText('landing.accountLoginRequiredText')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'landing.openBot' }).getAttribute('href')).toBe(
    'https://t.me/bot',
  );
});

it('lets the signed-in owner pick a subscription after 409 tariff_choice_required', async () => {
  auth.isAuthenticated = true;
  api.getPurchaseStatus.mockResolvedValue(purchase());
  api.activateMyPurchase.mockRejectedValueOnce(
    axiosError(409, {
      code: 'tariff_choice_required',
      message: 'Tariff is already active',
      subscriptions: [{ id: 42, end_date: '2027-03-01T00:00:00+00:00' }],
    }),
  );
  api.activateMyPurchase.mockResolvedValueOnce(
    purchase({
      status: 'delivered',
      account_login_required: false,
      subscription_url: 'https://vpn.example/sub/owner',
    }),
  );
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'landing.signInToActivate' }));
  expect(await screen.findByText('subscription.copies.activationQuestion')).toBeTruthy();
  expect(api.activateMyPurchase).toHaveBeenCalledWith('tok', undefined);

  fireEvent.click(
    screen.getByRole('button', { name: /Base · #42.*subscription.copies.addToUntil/ }),
  );
  expect(await screen.findByRole('heading', { name: 'landing.purchaseSuccess' })).toBeTruthy();
  expect(api.activateMyPurchase).toHaveBeenLastCalledWith('tok', { target_subscription_id: 42 });
  expect(screen.getByRole('button', { name: 'landing.copyLink' })).toBeTruthy();
  expect(api.activatePurchase).not.toHaveBeenCalled();
});

it('activates a separate copy when the owner chooses it', async () => {
  auth.isAuthenticated = true;
  api.getPurchaseStatus.mockResolvedValue(purchase());
  api.activateMyPurchase
    .mockRejectedValueOnce(
      axiosError(409, {
        code: 'tariff_choice_required',
        subscriptions: [{ id: 42, end_date: '2027-03-01T00:00:00+00:00' }],
      }),
    )
    .mockResolvedValueOnce(purchase({ status: 'delivered', account_login_required: false }));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'landing.signInToActivate' }));
  fireEvent.click(await screen.findByRole('button', { name: 'subscription.copies.separate' }));
  expect(await screen.findByRole('heading', { name: 'landing.purchaseSuccess' })).toBeTruthy();
  expect(api.activateMyPurchase).toHaveBeenLastCalledWith('tok', { as_copy: true });
});

it('switches to the sign-in screen when public activation answers 403 account_login_required', async () => {
  api.getPurchaseStatus
    .mockResolvedValueOnce(purchase({ account_login_required: false }))
    .mockResolvedValue(purchase());
  api.activatePurchase.mockRejectedValueOnce(
    axiosError(403, {
      code: 'account_login_required',
      message: 'This purchase is credited to an existing account.',
    }),
  );
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'landing.activateNow' }));
  expect(
    await screen.findByRole('heading', { name: 'landing.accountLoginRequiredTitle' }),
  ).toBeTruthy();
  expect(api.getPurchaseStatus).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('button', { name: 'landing.signIn' })).toBeTruthy();
});

it('refreshes a refunded owner purchase and never offers to activate it again', async () => {
  auth.isAuthenticated = true;
  api.getPurchaseStatus
    .mockResolvedValueOnce(purchase())
    .mockResolvedValue(purchase({ status: 'failed', refunded: true }));
  api.activateMyPurchase.mockRejectedValueOnce(axiosError(409, { code: 'purchase_refunded' }));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'landing.signInToActivate' }));
  expect(await screen.findByText('landing.purchaseRefunded')).toBeTruthy();
  expect(api.getPurchaseStatus).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('button', { name: 'landing.signInToActivate' })).toBeNull();
  expect(screen.queryByText('landing.copyLink')).toBeNull();
});

it('shows delivery without asking an authenticated visitor to sign in or exposing owner-only credentials', async () => {
  auth.isAuthenticated = true;
  api.getPurchaseStatus.mockResolvedValue(
    purchase({
      status: 'delivered',
      subscription_url: 'https://example.test/hidden',
      cabinet_email: 'private@example.test',
    }),
  );
  mount();
  expect(await screen.findByRole('heading', { name: 'landing.purchaseActivated' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'landing.goToCabinet' })).toBeTruthy();
  expect(screen.queryByText('landing.copyLink')).toBeNull();
  expect(screen.queryByText('private@example.test')).toBeNull();
  expect(api.activateMyPurchase).not.toHaveBeenCalled();
});

it.each([[], [{ id: 71234, end_date: '2027-03-01' }]].map((subscriptions) => ({ subscriptions })))(
  'offers only public answers, explains the latest expiry and allows cancellation with $subscriptions',
  async ({ subscriptions }) => {
    const status = purchase({ account_login_required: false });
    api.getPurchaseStatus.mockResolvedValue(status);
    const conflict = axiosError(409, { code: 'tariff_choice_required', subscriptions });
    api.activatePurchase
      .mockRejectedValueOnce(conflict)
      .mockRejectedValueOnce(conflict)
      .mockResolvedValueOnce({ ...status, status: 'delivered' });
    mount();
    const start = async () =>
      fireEvent.click(await screen.findByRole('button', { name: 'landing.activateNow' }));
    await start();
    expect(await screen.findByText('subscription.copies.latestEnd')).toBeTruthy();
    expect(screen.queryByText(/71234/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));
    expect(api.activatePurchase).toHaveBeenCalledTimes(1);
    await start();
    fireEvent.click(
      await screen.findByRole('button', { name: 'subscription.copies.addToExisting' }),
    );
    expect(await screen.findByRole('heading', { name: 'landing.purchaseSuccess' })).toBeTruthy();
    expect(api.activatePurchase.mock.calls).toEqual([
      ['tok', undefined],
      ['tok', undefined],
      ['tok', { extend_existing: true }],
    ]);
  },
);

it('blocks public activation immediately on refund even before status catches up', async () => {
  api.getPurchaseStatus.mockResolvedValue(purchase({ account_login_required: false }));
  api.activatePurchase.mockRejectedValueOnce(axiosError(409, { code: 'purchase_refunded' }));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'landing.activateNow' }));
  expect(await screen.findByText('landing.purchaseRefunded')).toBeTruthy();
  expect(api.getPurchaseStatus).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('button', { name: 'landing.activateNow' })).toBeNull();
});

it('requires login after a public refusal even if the status still looks public', async () => {
  api.getPurchaseStatus.mockResolvedValue(purchase({ account_login_required: false }));
  api.activatePurchase.mockRejectedValueOnce(axiosError(403, { code: 'account_login_required' }));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'landing.activateNow' }));
  expect(await screen.findByRole('button', { name: 'landing.signIn' })).toBeTruthy();
  expect(api.getPurchaseStatus).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('button', { name: 'landing.activateNow' })).toBeNull();
});

it('keeps the restricted status but not a new owner activation on an older contract', async () => {
  vi.stubEnv('VITE_UPSTREAM_BOT_SHA', '64beb370e6d69b23d3b651f91033f3b72e9e1f56');
  auth.isAuthenticated = true;
  api.getPurchaseStatus.mockResolvedValue(purchase());
  mount();
  expect(await screen.findByText('landing.pendingActivation')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'landing.signInToActivate' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'landing.activateNow' })).toBeNull();
  expect(screen.getByRole('button', { name: 'landing.goToCabinet' })).toBeTruthy();
});

it('shows an owner refund instead of activation when the public status has not caught up', async () => {
  auth.isAuthenticated = true;
  api.getPurchaseStatus.mockResolvedValue(purchase());
  api.activateMyPurchase.mockRejectedValueOnce(axiosError(409, { code: 'purchase_refunded' }));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'landing.signInToActivate' }));
  expect(await screen.findByText('landing.purchaseRefunded')).toBeTruthy();
  expect(api.getPurchaseStatus).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('button', { name: 'landing.signInToActivate' })).toBeNull();
});
