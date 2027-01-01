// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import { useSuccessNotification } from '@/store/successNotification';
import { useCreatedTopUpStatus } from '@/hooks/useCreatedTopUpStatus';
import type { WSMessage } from '@/hooks/useWebSocket';
import { saveTopUpPendingInfo, loadTopUpPendingInfo } from '@/utils/topUpStorage';
import WebSocketNotifications from './WebSocketNotifications';

let receive: (m: WSMessage) => void;
const read = vi.fn();
const owner = { id: 1 };
const refreshUser = vi.fn();
vi.mock('../hooks/useWebSocket', () => ({
  useWebSocket: ({ onMessage }: { onMessage: typeof receive }) => {
    receive = onMessage;
  },
}));
const toast = vi.fn();
vi.mock('./Toast', () => ({ useToast: () => ({ showToast: toast }) }));
vi.mock('../platform', () => ({ usePlatform: () => ({ platform: 'web' }) }));
vi.mock('../api/subscription', () => ({
  subscriptionApi: {
    getCasheraRecurring: async () => ({ status: 'ACTIVE' }),
    cancelCasheraRecurring: async () => ({}),
  },
}));
vi.mock('../store/auth', () => ({
  useAuthStore: (select: (state: unknown) => unknown) => select({ user: owner, refreshUser }),
}));
vi.mock('../hooks/useCurrency', () => ({
  useCurrency: () => ({ formatAmount: String, currencySymbol: '₽' }),
}));
vi.mock('../api/balance', () => ({
  balanceApi: { getPendingPayment: (...args: unknown[]) => read(...args) },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: String }) }));
const ws = { type: 'balance.topup', amount_kopeks: 10000, new_balance_kopeks: 12000 };
const paid = {
  id: 42,
  method: 'yookassa',
  amount_kopeks: 10000,
  is_paid: true,
  status: 'succeeded',
};
let client: QueryClient;
beforeEach(() => {
  owner.id = 1;
  client = new QueryClient();
  useSuccessNotification.setState({ isOpen: false, data: null, closeOthersSignal: 0 });
  read.mockReset();
});
afterEach(() => {
  cleanup();
  client.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
});
function mount(method: string, id = '42') {
  const attempt = {
    owner_id: 1,
    method_id: method,
    method_name: method,
    amount_kopeks: 10000,
    payment_id: id,
    created_at: Date.now(),
  };
  saveTopUpPendingInfo(attempt);
  function Screen() {
    useCreatedTopUpStatus(method, id, attempt);
    return <WebSocketNotifications />;
  }
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <Screen />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}
const count = () => useSuccessNotification.getState().closeOthersSignal;

it('does not confirm YooKassa from a WS without a payment ID', async () => {
  read.mockResolvedValue({ ...paid, id: 43 });
  mount('yookassa');
  await waitFor(() => expect(client.isFetching()).toBe(0));
  act(() => receive(ws));
  expect(count()).toBe(0);
  expect(loadTopUpPendingInfo()?.payment_id).toBe('42');
  expect(refreshUser).toHaveBeenCalled();
});

it.each(['yookassa', 'test-card'])(
  'a late socket event cannot reopen the dismissed %s success',
  async (method) => {
    read.mockResolvedValue({ ...paid, method });
    mount(method);
    await waitFor(() => expect(count()).toBe(1));
    act(() => useSuccessNotification.getState().hide());
    act(() => {
      receive(ws);
      receive({ ...ws });
    });
    expect(count()).toBe(1);
    expect(useSuccessNotification.getState().isOpen).toBe(false);
    act(() => receive({ ...ws, new_balance_kopeks: 22000 }));
    expect(count()).toBe(2);
  },
);
it.each(['yookassa', 'test-card'])('socket first, one success after polling %s', async (method) => {
  let resolve!: (p: typeof paid) => void;
  read.mockReturnValue(
    new Promise<typeof paid>((done) => {
      resolve = done;
    }),
  );
  mount(method);
  act(() => {
    receive(ws);
    receive({ ...ws });
  });
  expect(count()).toBe(method === 'yookassa' ? 0 : 1);
  resolve({ ...paid, method });
  await waitFor(() => expect(client.isFetching()).toBe(0));
  await waitFor(() => expect(loadTopUpPendingInfo()).toBeNull());
  expect(count()).toBe(1);
});

it('shows a single cancellation for the local action and its Cashera event', async () => {
  const { useCasheraRecurring } = await import('../hooks/useCasheraRecurring');
  function Screen() {
    const recurring = useCasheraRecurring(7, true);
    return (
      <>
        <button type="button" onClick={recurring.cancel}>
          Cancel
        </button>
        <WebSocketNotifications />
      </>
    );
  }
  const page = render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <Screen />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  await waitFor(() => expect(client.isFetching()).toBe(0));
  act(() => page.getByText('Cancel').click());
  await waitFor(() => expect(toast).toHaveBeenCalledOnce());
  act(() => receive({ type: 'cashera_recurring.cancelled', subscription_id: 7 }));
  expect(toast).toHaveBeenCalledOnce();
});

function afterLeaving(id = '42') {
  saveTopUpPendingInfo({
    owner_id: 1,
    method_id: 'yookassa',
    method_name: 'YooKassa',
    payment_id: id,
    amount_kopeks: 10000,
    created_at: Date.now(),
  });
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <WebSocketNotifications />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

it('checks a pending payment after leaving the form on a matching socket event', async () => {
  read.mockResolvedValue(paid);
  afterLeaving();
  act(() => receive(ws));
  await waitFor(() => expect(count()).toBe(1));
  expect(read).toHaveBeenCalledWith('yookassa', 42);
  expect(read).toHaveBeenCalledTimes(1);
  expect(loadTopUpPendingInfo()).toBeNull();
});

it.each(['', '42'])('keeps an unrelated deposit separate from the pending attempt %s', (id) => {
  afterLeaving(id);
  act(() => receive({ ...ws, amount_kopeks: 50000 }));
  expect(count()).toBe(1);
  expect(read).not.toHaveBeenCalled();
  expect(loadTopUpPendingInfo()?.payment_id).toBe(id);
});

it('pairs two verified payments of equal amount with two different socket balances', async () => {
  read.mockResolvedValueOnce(paid).mockResolvedValueOnce({ ...paid, id: 43 });
  const first = mount('yookassa');
  await waitFor(() => expect(count()).toBe(1));
  first.unmount();
  mount('yookassa', '43');
  await waitFor(() => expect(count()).toBe(2));
  act(() => {
    receive(ws);
    receive({ ...ws, new_balance_kopeks: 22000 });
  });
  expect(count()).toBe(2);
});

it('does not erase a newer YooKassa payment on a late poll of another method', async () => {
  read.mockResolvedValue({ ...paid, method: 'test-card' });
  mount('test-card');
  saveTopUpPendingInfo({
    owner_id: 1,
    method_name: 'YooKassa',
    amount_kopeks: 10000,
    created_at: Date.now(),
    method_id: 'yookassa',
    payment_id: '43',
  });
  await waitFor(() => expect(count()).toBe(1));
  expect(loadTopUpPendingInfo()?.payment_id).toBe('43');
});
