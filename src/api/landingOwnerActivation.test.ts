import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { landingApi } from './landings';
import apiClient from './client';

vi.mock('./client', () => ({
  default: {
    get: vi.fn(async () => ({ data: [] })),
    post: vi.fn(async () => ({ data: {} })),
  },
}));
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

it.each(['64beb370e6d69b23d3b651f91033f3b72e9e1f56', 'unknown'])(
  'does not request new owner endpoints for %s',
  async (sha) => {
    vi.stubEnv('VITE_UPSTREAM_BOT_SHA', sha);
    expect(await landingApi.getMyPendingPurchases()).toEqual([]);
    await expect(landingApi.activateMyPurchase('first')).rejects.toThrow();
    expect(apiClient.get).not.toHaveBeenCalled();
    expect(apiClient.post).not.toHaveBeenCalled();
  },
);

describe('owner landing purchase routes', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_UPSTREAM_BOT_SHA', 'bbcdac1cd47729b848e125e47917fb25e36794bd');
  });
  it('asks for the tariff choice on the first activation', async () => {
    await landingApi.activateMyPurchase('tok/en');
    expect(apiClient.post).toHaveBeenCalledWith('/cabinet/landing/purchase/tok%2Fen/activate', {
      ask_tariff_choice: true,
    });
  });

  it('repeats the activation with the chosen subscription or a copy', async () => {
    await landingApi.activateMyPurchase('tok', { target_subscription_id: 5 });
    expect(apiClient.post).toHaveBeenLastCalledWith('/cabinet/landing/purchase/tok/activate', {
      ask_tariff_choice: true,
      target_subscription_id: 5,
    });
    await landingApi.activateMyPurchase('tok', { as_copy: true });
    expect(apiClient.post).toHaveBeenLastCalledWith('/cabinet/landing/purchase/tok/activate', {
      ask_tariff_choice: true,
      as_copy: true,
    });
  });

  it('lists pending purchases of the signed-in owner', async () => {
    await landingApi.getMyPendingPurchases();
    expect(apiClient.get).toHaveBeenCalledWith('/cabinet/landing/purchases/pending');
  });
});

it('keeps special characters inside a single public status path segment', async () => {
  await landingApi.getPurchaseStatus('tok/en?x');
  expect(apiClient.get).toHaveBeenLastCalledWith('/cabinet/landing/purchase/tok%2Fen%3Fx');
});
