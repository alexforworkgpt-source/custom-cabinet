// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import { balanceApi } from './balance';

const post = vi.hoisted(() => vi.fn());
vi.mock('./client', () => ({ default: { post } }));

beforeEach(() => {
  sessionStorage.clear();
  post.mockReset();
});

it('reuses the submitted checkout after an uncertain response and starts a new one after completion', async () => {
  post
    .mockRejectedValueOnce(new Error('timeout'))
    .mockResolvedValue({ data: { payment_id: '18', amount_kopeks: 63100 } });
  await expect(balanceApi.createSavedCardTopUp(63100, 7, 12)).rejects.toThrow('timeout');
  await balanceApi.createSavedCardTopUp(63100, 7, 12);
  const [first, retry] = post.mock.calls;
  expect(first).toEqual([
    '/cabinet/balance/topup/saved-card',
    {
      payment_method: 'yookassa',
      payment_option: 'saved_card',
      amount_kopeks: 63100,
      saved_card_id: 7,
      checkout_id: expect.any(String),
    },
  ]);
  expect(retry).toEqual(first);
  await balanceApi.createSavedCardTopUp(63100, 7, 12);
  expect(post.mock.calls[2][1].checkout_id).not.toBe(first[1].checkout_id);
});

it('keeps an uncertain UUID scoped to owner, card and amount for 23 hours', async () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(10000000);
  try {
    post.mockResolvedValue({ data: { payment_id: '' } });
    for (const [amount, card, owner] of [
      [10000, 7, 1],
      [10000, 7, 2],
      [10000, 9, 1],
      [20000, 7, 1],
    ]) {
      await balanceApi.createSavedCardTopUp(amount, card, owner);
    }
    const first = post.mock.calls[0][1].checkout_id;
    expect(new Set(post.mock.calls.map(([, body]) => body.checkout_id)).size).toBe(4);
    now.mockReturnValue(10000000 + 23 * 3600000 - 1);
    await balanceApi.createSavedCardTopUp(10000, 7, 1);
    expect(post.mock.calls[4][1].checkout_id).toBe(first);
    now.mockReturnValue(10000000 + 23 * 3600000);
    await balanceApi.createSavedCardTopUp(10000, 7, 1);
    expect(post.mock.calls[5][1].checkout_id).not.toBe(first);
  } finally {
    now.mockRestore();
  }
});

it('does not send a saved charge if the checkout cannot survive reload', async () => {
  const store = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });
  try {
    await expect(balanceApi.createSavedCardTopUp(11000, 8, 7)).rejects.toThrow();
    expect(post).not.toHaveBeenCalled();
  } finally {
    store.mockRestore();
  }
});

it.each([20000, undefined])(
  'keeps the checkout if the returned amount is %s instead of 30000',
  async (amount_kopeks) => {
    post.mockResolvedValue({ data: { payment_id: '42', amount_kopeks } });
    await balanceApi.createSavedCardTopUp(30000, 3, 7);
    await balanceApi.createSavedCardTopUp(30000, 3, 7);
    expect(post.mock.calls[1]).toEqual(post.mock.calls[0]);
  },
);

it('retains the checkout after a retry times out before a late original success', async () => {
  let finish!: (value: { data: { payment_id: string; amount_kopeks: number } }) => void;
  post
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    )
    .mockRejectedValueOnce(new Error('timeout'))
    .mockResolvedValueOnce({ data: { payment_id: '42', amount_kopeks: 30000 } });
  const first = balanceApi.createSavedCardTopUp(30000, 3, 7);
  await expect(balanceApi.createSavedCardTopUp(30000, 3, 7)).rejects.toThrow('timeout');
  finish({ data: { payment_id: '42', amount_kopeks: 30000 } });
  await first;
  await balanceApi.createSavedCardTopUp(30000, 3, 7);
  expect(post.mock.calls[1]).toEqual(post.mock.calls[0]);
  expect(post.mock.calls[2]).toEqual(post.mock.calls[0]);
});
