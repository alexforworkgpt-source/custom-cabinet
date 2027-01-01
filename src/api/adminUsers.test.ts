import { beforeEach, describe, expect, it, vi } from 'vitest';

const clientMocks = vi.hoisted(() => ({
  delete: vi.fn(),
  post: vi.fn(),
  get: vi.fn(),
}));

vi.mock('./client', () => ({
  default: clientMocks,
}));

import { adminUsersApi } from './adminUsers';

describe('adminUsersApi v1.66 contracts', () => {
  beforeEach(() => {
    clientMocks.delete.mockReset().mockResolvedValue({ data: { status: 'ok' } });
    clientMocks.get.mockReset().mockResolvedValue({
      data: { users: [], total: 0, offset: 0, limit: 20 },
    });
  });

  it('forwards subscription_end_date as the users sort query', async () => {
    await adminUsersApi.getUsers({
      offset: 0,
      limit: 20,
      sort_by: 'subscription_end_date',
    });

    expect(clientMocks.get).toHaveBeenCalledWith('/cabinet/admin/users', {
      params: { offset: 0, limit: 20, sort_by: 'subscription_end_date' },
    });
  });

  it('forwards Bot v4.15 list filters and sort direction unchanged', async () => {
    await adminUsersApi.getUsers({
      expires_within_days: 7,
      active_within_minutes: 15,
      online: true,
      has_restrictions: true,
      has_subscription: false,
      traffic_used_percent_min: 80,
      purchase_count: 0,
      in_grace: true,
      sort_by: 'grace_until',
      sort_order: 'asc',
    });

    expect(clientMocks.get).toHaveBeenCalledWith('/cabinet/admin/users', {
      params: {
        expires_within_days: 7,
        active_within_minutes: 15,
        online: true,
        has_restrictions: true,
        has_subscription: false,
        traffic_used_percent_min: 80,
        purchase_count: 0,
        in_grace: true,
        sort_by: 'grace_until',
        sort_order: 'asc',
      },
    });
  });

  it('deletes a subscription without force after an ordinary confirmation', async () => {
    await adminUsersApi.deleteSubscription(42, 7);

    expect(clientMocks.delete).toHaveBeenCalledWith('/cabinet/admin/users/42/subscriptions/7');
  });

  it('adds force=true only after the destructive confirmation path', async () => {
    await adminUsersApi.deleteSubscription(42, 7, true);

    expect(clientMocks.delete).toHaveBeenCalledWith('/cabinet/admin/users/42/subscriptions/7', {
      params: { force: true },
    });
  });
});

it('sends an optional trimmed reason only for the selected account and payment', async () => {
  const data = {
    success: true,
    transaction_id: 21,
    disputed_at: '2026-01-01',
    already_disputed: false,
    earnings_reversed: 1,
    reversed_kopeks: 200,
    debited_kopeks: 100,
    shortfall_kopeks: 100,
  };
  clientMocks.post.mockResolvedValue({ data });
  expect(await adminUsersApi.disputeTransaction(12, 21, '  review  ')).toEqual(data);
  expect(clientMocks.post).toHaveBeenLastCalledWith(
    '/cabinet/admin/users/12/transactions/21/dispute',
    { reason: 'review' },
  );
  await adminUsersApi.disputeTransaction(12, 21, '  ');
  expect(clientMocks.post).toHaveBeenLastCalledWith(
    '/cabinet/admin/users/12/transactions/21/dispute',
    {},
  );
});

it('accepts 500 characters but refuses longer reasons before sending', async () => {
  clientMocks.post.mockClear().mockResolvedValue({ data: { success: true, transaction_id: 21 } });
  const reason = 'x'.repeat(500);
  await adminUsersApi.disputeTransaction(12, 21, reason);
  await expect(adminUsersApi.disputeTransaction(12, 21, `${reason}x`)).rejects.toThrow();
  expect(clientMocks.post).toHaveBeenCalledTimes(1);
});

it('does not present an unconfirmed or unrelated payment as disputed', async () => {
  for (const data of [
    { success: false, transaction_id: 21 },
    { success: true, transaction_id: 22 },
  ]) {
    clientMocks.post.mockResolvedValueOnce({ data });
    await expect(adminUsersApi.disputeTransaction(12, 21)).rejects.toThrow();
  }
});
