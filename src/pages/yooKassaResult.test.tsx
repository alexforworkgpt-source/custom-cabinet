// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useSuccessNotification } from '../store/successNotification';
import TopUpResult from './TopUpResult';

const paid = {
  id: 42,
  method: 'yookassa',
  amount_kopeks: 10000,
  is_paid: true,
  status: 'succeeded',
};
const latest = vi.fn(async () => ({ ...paid, id: 43 }));
const read = vi.fn();
const auth = { user: { id: 7 }, refreshUser: vi.fn() };
vi.mock('../api/balance', () => ({
  balanceApi: {
    getLatestPayment: () => latest(),
    getPendingPayment: (...args: unknown[]) => read(...args),
  },
}));
vi.mock('../store/auth', () => ({
  useAuthStore: (select: (s: typeof auth) => unknown) => select(auth),
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../hooks/useCurrency', () => ({
  useCurrency: () => ({ formatAmount: String, currencySymbol: '₽' }),
}));
vi.mock('@/platform', () => ({
  useHaptic: () => ({ notification: vi.fn() }),
  usePlatform: () => ({ haptic: { impact: vi.fn() } }),
}));

let client: QueryClient;
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  read.mockReset();
  auth.user.id = 7;
  useSuccessNotification.setState({ isOpen: false, data: null, closeOthersSignal: 0 });
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.clearAllMocks();
  sessionStorage.clear();
});
function delayedPayment() {
  let resolve!: (payment: typeof paid) => void;
  const promise = new Promise<typeof paid>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function openResult(hint = 'success=true', path = `?method=yookassa&${hint}`) {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/balance/top-up/result${path}`]}>
        <Routes>
          <Route path="/balance/top-up/result/:method?" element={<TopUpResult />} />
          <Route path="/profile" element={<p>Profile</p>} />
          <Route path="/subscriptions/42" element={<p>Subscription</p>} />
          <Route path="/" element={<p>Home</p>} />
          <Route path="/balance" element={<p>History</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it.each(['success=true', 'status=failed', 'payment=success', ''])(
  'does not infer a payment from %s or the latest operation',
  async (hint) => {
    openResult(hint);
    expect(screen.queryByText('balance.topUpResult.success')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('balance.topUpResult.unknown');
    expect(latest).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('balance.topUpResult.history'));
    expect(await screen.findByText('History')).toBeTruthy();
    expect(useSuccessNotification.getState().isOpen).toBe(false);
  },
);

const key = 'topup_pending_payment';
function save(extra: Record<string, unknown> = {}) {
  sessionStorage.setItem(
    key,
    JSON.stringify({
      method_id: 'yookassa',
      method_name: 'YooKassa',
      owner_id: 7,
      amount_kopeks: 10000,
      payment_id: '42',
      created_at: Date.now(),
      ...extra,
    }),
  );
}

it('reads only the current payment and opens one success modal after verification', async () => {
  save();
  const response = delayedPayment();
  read.mockReturnValue(response.promise);
  client.setQueryData(['topup-status', 'yookassa', 42], paid);
  openResult('payment=failed');
  await waitFor(() => expect(read).toHaveBeenCalledWith('yookassa', 42));
  expect(useSuccessNotification.getState().isOpen).toBe(false);
  response.resolve(paid);
  expect(await screen.findByText('History')).toBeTruthy();
  expect(useSuccessNotification.getState()).toMatchObject({
    closeOthersSignal: 1,
    data: { type: 'balance_topup', amountKopeks: 10000 },
  });
  expect(auth.refreshUser).toHaveBeenCalledOnce();
  expect(sessionStorage.getItem(key)).toBeNull();
  expect(latest).not.toHaveBeenCalled();
});

it.each([
  { id: 43 },
  { method: 'lava' },
  { source: 'landing' },
  { user_id: 8 },
  { amount_kopeks: 9000 },
  { status: 'review' },
  { status: null },
  { is_paid: false },
])('cannot substitute payment %j even on a successful return', async (delta) => {
  save();
  read.mockResolvedValue({ ...paid, ...delta });
  openResult();
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(read).toHaveBeenCalledOnce();
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(useSuccessNotification.getState().isOpen).toBe(false);
  expect(sessionStorage.getItem(key)).toBeTruthy();
});

it('keeps the attempt on disconnect, permits a read and only offers a new choice after a verified refusal', async () => {
  save();
  read
    .mockRejectedValueOnce(new Error('timeout'))
    .mockResolvedValueOnce({ ...paid, status: 'canceled', is_paid: false });
  openResult();
  const check = await screen.findByText('balance.topUpResult.check');
  expect(sessionStorage.getItem(key)).toBeTruthy();
  expect(screen.queryByText('balance.topUpResult.tryAgain')).toBeNull();
  fireEvent.click(check);
  expect(await screen.findByText('balance.topUpResult.failed')).toBeTruthy();
  expect(screen.getByText('balance.topUpResult.tryAgain')).toBeTruthy();
  expect(read.mock.calls).toEqual([
    ['yookassa', 42],
    ['yookassa', 42],
  ]);
  expect(sessionStorage.getItem(key)).toBeNull();
  expect(useSuccessNotification.getState().isOpen).toBe(false);
});

it('does not navigate on a late response or clear a newer attempt', async () => {
  save();
  const response = delayedPayment();
  read.mockReturnValue(response.promise);
  openResult();
  await waitFor(() => expect(read).toHaveBeenCalledOnce());
  save({ payment_id: '43' });
  response.resolve(paid);
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText('balance.topUpResult.check')).toBeNull();
  expect(useSuccessNotification.getState().isOpen).toBe(false);
  expect(JSON.parse(sessionStorage.getItem(key) ?? '{}').payment_id).toBe('43');
});

it('polls a pending payment but switches to manual checks on timeout', async () => {
  save({ created_at: Date.now() - 599000 });
  read.mockResolvedValue({ ...paid, status: 'pending', is_paid: false });
  openResult();
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(screen.getByText('balance.topUpResult.awaitingPayment')).toBeTruthy();
  expect(await screen.findByText('balance.topUpResult.check', {}, { timeout: 4200 })).toBeTruthy();
  expect(read).toHaveBeenCalledTimes(2);
  expect(sessionStorage.getItem(key)).toBeTruthy();
});

it.each([
  { owner_id: 8 },
  { owner_id: undefined },
  { payment_id: '42junk' },
  { payment_id: '9007199254740992' },
  { payment_id: '0' },
  { payment_id: '', checkout_id: '42' },
  { payment_id: '24ea5627-9e92-40cf-99bc-769b3f049031' },
  { created_at: Date.now() - 1900000 },
  { created_at: Date.now() + 3600000 },
])('cannot read an untrusted ID or owner %j', (patch) => {
  save(patch);
  openResult();
  expect(read).not.toHaveBeenCalled();
  expect(latest).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(screen.queryByText('balance.topUpResult.check')).toBeNull();
});

it.each(['/yookassa?method=lava&status=success', '?method=lava&method=yookassa&success=true'])(
  'does not trust conflicting return hints %s',
  (path) => {
    openResult('', path);
    expect(screen.queryByText('balance.topUpResult.success')).toBeNull();
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(latest).not.toHaveBeenCalled();
  },
);

it('preserves a pending YooKassa payment on a different provider return', () => {
  save();
  const original = sessionStorage.getItem(key);
  openResult('', '?method=lava&status=success');
  expect(screen.getByText('balance.topUpResult.success')).toBeTruthy();
  expect(sessionStorage.getItem(key)).toBe(original);
});

it.each([
  [7, '/profile', 'Profile'],
  [8, '/profile', 'Home'],
  [7, '/subscriptions/42/renew', 'Subscription'],
  [7, '/subscriptions/43/renew', 'Home'],
] as const)(
  'closes the notice for owner %s using the safe source %s',
  (owner_id, returnTo, expected) => {
    client.setQueryData(['subscriptions-list'], { subscriptions: [{ id: 42 }] });
    save({ returnTo, owner_id, payment_id: '' });
    openResult();
    fireEvent.click(screen.getByText('common.close'));
    expect(screen.getByText(expected)).toBeTruthy();
    expect(sessionStorage.getItem(key)).toBeTruthy();
  },
);
