// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import type { UserDetailResponse, UserTransactionItem } from '@/api/adminUsers';
import { BalanceTab } from './BalanceTab';

const disputeTransaction = vi.hoisted(() => vi.fn());
vi.stubGlobal('matchMedia', () => ({
  matches: true,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}));
const getTransactions = vi.hoisted(() => vi.fn());
vi.mock('@/api/adminUsers', () => ({
  adminUsersApi: { disputeTransaction, getTransactions, updateBalance: vi.fn() },
}));
vi.mock('@/api/promocodes', () => ({ promocodesApi: {} }));
vi.mock('@/api/promoOffers', () => ({ promoOffersApi: {} }));
vi.mock('@/platform/hooks/useNotify', () => ({ useNotify: () => ({}) }));
vi.mock('@/hooks/useCurrency', () => ({ useCurrency: () => ({ formatWithCurrency: String }) }));
vi.mock('@/platform', () => ({ usePlatform: () => ({ haptic: { impact: vi.fn() } }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function page(total: number, offset = 0) {
  const transactions = Array.from({ length: Math.min(20, total - offset) }, (_, i) => ({
    id: offset + i + 1,
    description: `Payment ${offset + i + 1}`,
    type: 'deposit',
    amount_rubles: 25,
    amount_kopeks: 2500,
    created_at: '2026-01-01',
    is_completed: true,
    payment_method: 'card',
  }));
  return { total, transactions, limit: 20, offset };
}
function view(
  client = new QueryClient(),
  userId = 12,
  recent: UserTransactionItem[] = [],
  { read = true, balance = false }: { read?: boolean; balance?: boolean } = {},
) {
  const user = {
    id: userId,
    recent_transactions: recent,
    balance_rubles: 300,
  } as UserDetailResponse;
  return (
    <QueryClientProvider client={client}>
      <BalanceTab
        user={user}
        userId={userId}
        formatDate={String}
        hasPermission={(perm) =>
          (read && perm === 'users:read') || (balance && perm === 'users:balance')
        }
        onUserRefresh={vi.fn()}
      />
    </QueryClientProvider>
  );
}
it('loads the first twenty operations without a recent preview', async () => {
  getTransactions.mockResolvedValue(page(20));
  render(view());
  expect(await screen.findByText('Payment 20')).toBeTruthy();
  expect(getTransactions).toHaveBeenCalledWith(12, { offset: 0, limit: 20 });
  expect(screen.queryByText('admin.users.detail.loadMore')).toBeNull();
});

const more = 'admin.users.detail.loadMore';
it.each([0, 21, 41])('paginates %i payments exactly once per offset', async (total) => {
  getTransactions.mockImplementation((_id, { offset }) => Promise.resolve(page(total, offset)));
  render(view());
  await waitFor(() => expect(getTransactions).toHaveBeenCalledTimes(1));
  for (let offset = 20; offset < total; offset += 20) {
    const button = await screen.findByText(more);
    fireEvent.click(button);
    fireEvent.click(button);
    await screen.findByText(`Payment ${offset + 1}`);
  }
  expect(getTransactions.mock.calls.map((arg) => arg[1].offset)).toEqual(
    [0, 20, 40].filter((n) => n === 0 || n < total),
  );
  expect(screen.queryAllByText(/^Payment /)).toHaveLength(total);
  expect(screen.queryByText(more)).toBeNull();
});

it('replaces the preview and merges repeated operations by id', async () => {
  const last = page(22, 20);
  last.transactions[0] = { ...page(20).transactions[19], description: 'Updated' };
  getTransactions.mockResolvedValueOnce(page(22)).mockResolvedValueOnce(last);
  render(view(undefined, 12, page(3).transactions));
  fireEvent.click(await screen.findByText(more));
  await screen.findByText('Updated');
  expect(screen.queryByText('Payment 20')).toBeNull();
  expect(screen.getAllByText('Payment 1')).toHaveLength(1);
  expect(screen.getByText('Payment 22')).toBeTruthy();
});

it('retains the page after an error and retries the failed offset', async () => {
  getTransactions
    .mockResolvedValueOnce(page(21))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(page(21, 20));
  render(view());
  fireEvent.click(await screen.findByText(more));
  const retry = await screen.findByText('common.retry');
  expect(screen.getByText('Payment 20')).toBeTruthy();
  fireEvent.click(retry);
  await screen.findByText('Payment 21');
  expect(getTransactions.mock.calls.map((args) => args[1].offset)).toEqual([0, 20, 20]);
});

it('does not request or expose the preview without read access', () => {
  getTransactions.mockResolvedValue(page(20));
  render(view(undefined, 12, page(1).transactions, { read: false }));
  expect(getTransactions).not.toHaveBeenCalled();
  expect(screen.queryByText('Payment 1')).toBeNull();
});

it('reloads history after the administrator updates the balance', async () => {
  getTransactions.mockResolvedValueOnce(page(1)).mockResolvedValueOnce(page(2));
  render(view(undefined, 12, [], { balance: true }));
  await screen.findByText('Payment 1');
  fireEvent.change(screen.getByPlaceholderText('admin.users.detail.balance.amountPlaceholder'), {
    target: { value: '15' },
  });
  fireEvent.click(screen.getByText('admin.users.detail.balance.add'));
  await screen.findByText('Payment 2');
});

it('hides the preview on an explicit read denial', async () => {
  getTransactions.mockRejectedValueOnce({ response: { status: 403 } });
  render(view(undefined, 12, page(1).transactions));
  await screen.findByText('admin.users.detail.balance.historyDenied');
  expect(screen.queryByText('Payment 1')).toBeNull();
  expect(screen.queryByText('common.retry')).toBeNull();
});

it('isolates a late response from the newly selected account', async () => {
  const client = new QueryClient();
  let finish!: (result: ReturnType<typeof page>) => void;
  getTransactions
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce(page(1));
  const { rerender } = render(view(client, 12, page(2).transactions));
  expect(screen.getByText('Payment 2')).toBeTruthy();
  rerender(view(client, 13));
  await screen.findByText('Payment 1');
  finish(page(20));
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(screen.queryByText('Payment 2')).toBeNull();
  expect(screen.queryByText('Payment 20')).toBeNull();
  expect(getTransactions.mock.calls.map((args) => args[0])).toEqual([12, 13]);
});

const dispute = 'admin.users.detail.balance.dispute';
it('offers a dispute only for completed external payments with balance access', async () => {
  const sample = page(11);
  const rows: UserTransactionItem[] = sample.transactions;
  rows[1].type = 'subscription_payment';
  rows[2].is_completed = false;
  rows[3].disputed_at = '2026-03-04';
  rows[4].payment_method = null;
  rows[5].payment_method = 'manual';
  rows[6].payment_method = 'balance';
  rows[7].type = 'withdrawal';
  rows[8].payment_method = ' ';
  rows[9].type = 'subscription_payment';
  rows[9].payment_method = 'balance';
  rows[10].type = 'subscription_payment';
  rows[10].is_completed = false;
  getTransactions.mockResolvedValue(sample);
  const client = new QueryClient();
  const { rerender } = render(view(client));
  await screen.findByText('Payment 11');
  expect(screen.queryByText(`${dispute}.action`)).toBeNull();
  rerender(view(client, 12, [], { balance: true }));
  expect(screen.getAllByText(`${dispute}.action`)).toHaveLength(2);
  expect(screen.getByText(`${dispute}.badge`)).toBeTruthy();
});

it('explains the selected transaction and lets the operator cancel without posting', async () => {
  getTransactions.mockResolvedValue(page(1));
  render(view(undefined, 12, [], { balance: true }));
  fireEvent.click(await screen.findByText(`${dispute}.action`));
  await screen.findByText(`${dispute}.warning`);
  expect(screen.getByRole('dialog').textContent).toContain('#1');
  expect(screen.getByLabelText(`${dispute}.reason`).getAttribute('maxlength')).toBe('500');
  fireEvent.click(screen.getByText('common.cancel'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(disputeTransaction).not.toHaveBeenCalled();
});

const result = {
  success: true,
  transaction_id: 1,
  disputed_at: '2026-03-04',
  already_disputed: false,
  earnings_reversed: 2,
  reversed_kopeks: 3250,
  debited_kopeks: 2800,
  shortfall_kopeks: 450,
};
it.each([false, true])(
  'shows the confirmed breakdown once, already disputed %s',
  async (already_disputed) => {
    getTransactions.mockResolvedValue(page(1));
    disputeTransaction.mockResolvedValue({ ...result, already_disputed });
    render(view(undefined, 12, [], { balance: true }));
    fireEvent.click(await screen.findByText(`${dispute}.action`));
    fireEvent.change(screen.getByLabelText(`${dispute}.reason`), { target: { value: 'review' } });
    const confirm = screen.getByText(`${dispute}.confirm`);
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await screen.findByText(`${dispute}.result`);
    expect(screen.getByText(`${dispute}.shortfall`)).toBeTruthy();
    expect(!!screen.queryByText(`${dispute}.already`)).toBe(already_disputed);
    expect(disputeTransaction).toHaveBeenCalledTimes(1);
    expect(disputeTransaction).toHaveBeenCalledWith(12, 1, 'review');
    expect(screen.queryByText(`${dispute}.confirm`)).toBeNull();
  },
);

it('reloads both pages and prevents a repeat if refreshed data still lacks a dispute flag', async () => {
  getTransactions.mockImplementation((_id, { offset }) => Promise.resolve(page(21, offset)));
  disputeTransaction.mockResolvedValue({ ...result, transaction_id: 21 });
  render(view(undefined, 12, [], { balance: true }));
  fireEvent.click(await screen.findByText(more));
  await screen.findByText('Payment 21');
  fireEvent.click(screen.getAllByText(`${dispute}.action`)[20]);
  fireEvent.click(screen.getByText(`${dispute}.confirm`));
  await screen.findByText(`${dispute}.result`);
  fireEvent.click(screen.getByText('common.close'));
  await waitFor(() =>
    expect(getTransactions.mock.calls.map((args) => args[1].offset)).toEqual([0, 20, 0, 20]),
  );
  expect(screen.getAllByText(`${dispute}.action`)).toHaveLength(20);
  expect(screen.getByText(`${dispute}.badge`)).toBeTruthy();
});

it.each([
  ['not_disputable', 'unavailable'],
  ['other', 'failed'],
])('reports %s and does not repeat the write', async (code, key) => {
  getTransactions.mockResolvedValue(page(1));
  disputeTransaction.mockRejectedValueOnce({
    isAxiosError: true,
    response: { status: 400, data: { detail: { code } } },
  });
  render(view(undefined, 12, [], { balance: true }));
  fireEvent.click(await screen.findByText(`${dispute}.action`));
  fireEvent.click(screen.getByText(`${dispute}.confirm`));
  await screen.findByText(`${dispute}.${key}`);
  expect(screen.queryByText(`${dispute}.confirm`)).toBeNull();
  fireEvent.click(screen.getByText('common.close'));
  expect(screen.queryByText(`${dispute}.action`)).toBeNull();
  expect(disputeTransaction).toHaveBeenCalledTimes(1);
});

it('blocks confirmation when the selected payment changes before confirmation', async () => {
  getTransactions.mockResolvedValue(page(1));
  const client = new QueryClient();
  render(view(client, 12, [], { balance: true }));
  fireEvent.click(await screen.findByText(`${dispute}.action`));
  const changed = page(1);
  changed.transactions[0].payment_method = 'manual';
  getTransactions.mockResolvedValue(changed);
  await client.invalidateQueries();
  await screen.findByText(`${dispute}.unavailable`);
  expect(screen.queryByText(`${dispute}.confirm`)).toBeNull();
  expect(disputeTransaction).not.toHaveBeenCalled();
});

it('discards a pending choice when balance permission is revoked then restored', async () => {
  getTransactions.mockResolvedValue(page(1));
  const client = new QueryClient();
  const { rerender } = render(view(client, 12, [], { balance: true }));
  fireEvent.click(await screen.findByText(`${dispute}.action`));
  rerender(view(client));
  expect(screen.queryByRole('dialog')).toBeNull();
  rerender(view(client, 12, [], { balance: true }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(disputeTransaction).not.toHaveBeenCalled();
});

it('shows only the confirmed result if reading history is then denied', async () => {
  getTransactions
    .mockResolvedValueOnce(page(1))
    .mockRejectedValueOnce({ response: { status: 403 } });
  disputeTransaction.mockResolvedValueOnce(result);
  render(view(undefined, 12, [], { balance: true }));
  fireEvent.click(await screen.findByText(`${dispute}.action`));
  fireEvent.click(screen.getByText(`${dispute}.confirm`));
  await screen.findByText(`${dispute}.result`);
  expect(screen.queryByText(/Payment 1/)).toBeNull();
  expect(screen.queryByText(`${dispute}.action`)).toBeNull();
});
