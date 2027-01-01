// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { balanceApi } from '@/api/balance';
import type { PaymentMethod, SavedCard } from '@/types';
import { useSavedTopUp } from './useSavedTopUp';

vi.mock('@/api/balance', () => ({ balanceApi: { getSavedCards: vi.fn() } }));
vi.mock('@/config/upstreamBotContract', () => ({ hasBot54Contract: () => true }));
const get = vi.mocked(balanceApi.getSavedCards);
const card = (id: number, method_type = 'bank_card', date = '2026-03-01'): SavedCard => ({
  id,
  method_type,
  created_at: date,
  card_type: null,
  card_last4: null,
  title: null,
});
const list = (...cards: SavedCard[]) => ({ topup_enabled: true, recurrent_enabled: false, cards });
const method = (options = ['card', 'sbp', 'link_method'], id = 'yookassa'): PaymentMethod => ({
  id,
  name: id,
  is_available: true,
  description: null,
  min_amount_kopeks: 100,
  max_amount_kopeks: 100000,
  options: options.map((id) => ({ id, name: id })),
});
function mount(provider = method()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const hook = renderHook((owner: number) => useSavedTopUp(provider, owner), {
    initialProps: 7,
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  const refresh = async () =>
    act(async () => {
      await client.invalidateQueries({ queryKey: ['saved-cards'] });
    });
  return { ...hook, refresh };
}
afterEach(() => {
  cleanup();
  get.mockReset();
});

it('picks the newest eligible method, breaking ties by ID independently of recurring', async () => {
  get.mockResolvedValue(
    list(
      card(2),
      card(3, 'sbp'),
      card(4, 'bank_card', '2025-01-01'),
      card(9, 'unknown'),
      card(0),
      card(8.5),
    ),
  );
  const { result } = mount();
  await waitFor(() => expect(result.current.selected?.id).toBe(3));
  expect(result.current.cards.map((c) => c.id)).toEqual([3, 2, 4]);
});

it.each([true, false])(
  'requires explicit selection when an initially or manually selected card disappears (auto %s)',
  async (auto) => {
    get.mockResolvedValue(list(card(2), card(3)));
    const { result, refresh } = mount();
    await waitFor(() => expect(result.current.selected?.id).toBe(3));
    if (!auto) act(() => result.current.choose(2));
    get.mockResolvedValue(list(card(5), card(auto ? 2 : 3)));
    await refresh();
    await waitFor(() => expect(result.current.cards[0].id).toBe(5));
    expect(result.current.selected).toBeUndefined();
    expect(result.current.blocked).toBe(true);
    get.mockResolvedValue(list(card(2), card(3), card(5)));
    await refresh();
    await waitFor(() => expect(result.current.cards).toHaveLength(3));
    expect(result.current.blocked).toBe(true);
    act(() => result.current.choose(5));
    expect(result.current.selected?.id).toBe(5);
    expect(result.current.blocked).toBe(false);
  },
);

it.each([
  [['card'], true, [2]],
  [['sbp'], true, []],
  [['card', 'link_method'], true, [4, 2]],
  [['sbp', 'link_method'], true, [3]],
  [['sbp', 'card', 'link_method'], false, []],
] as const)('uses only allowed channels %j and topup_enabled=%s', async (options, enabled, ids) => {
  get.mockResolvedValue({
    ...list(card(4, 'alfa_pay'), card(3, 'sbp'), card(2)),
    topup_enabled: enabled,
    recurrent_enabled: !enabled,
  });
  const { result } = mount(method([...options]));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.cards.map((c) => c.id)).toEqual(ids);
});
it.each([method(['card'], 'cashera'), method(['link_method']), method([])])(
  'skips irrelevant method %j',
  (provider) => {
    mount(provider);
    expect(get).not.toHaveBeenCalled();
  },
);
it('does not show saved methods from another account during loading', async () => {
  get.mockResolvedValueOnce(list(card(1))).mockReturnValueOnce(new Promise(() => {}));
  const { result, rerender } = mount();
  await waitFor(() => expect(result.current.selected?.id).toBe(1));
  rerender(8);
  expect(result.current.cards).toEqual([]);
  expect(result.current.blocked).toBe(true);
});
