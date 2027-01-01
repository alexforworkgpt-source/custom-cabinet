import { expect, it, vi } from 'vitest';
import { giftApi } from './gift';
import { landingApi } from './landings';
import apiClient from './client';

vi.mock('./client', () => ({ default: { post: vi.fn().mockResolvedValue({ data: {} }) } }));

it('asks before public activation and reuses the same purchase to extend', async () => {
  await landingApi.activatePurchase('a/b');
  await landingApi.activatePurchase('a/b', { extend_existing: true });
  expect(vi.mocked(apiClient.post).mock.calls).toEqual([
    ['/cabinet/landing/activate/a%2Fb', { ask_tariff_choice: true }],
    ['/cabinet/landing/activate/a%2Fb', { ask_tariff_choice: true, extend_existing: true }],
  ]);
});

it('keeps the original email and gift when claiming a copy', async () => {
  const email = 'gift@example.test';
  await landingApi.claimGift('a/b', email);
  await landingApi.claimGift('a/b', email, { as_copy: true });
  expect(vi.mocked(apiClient.post).mock.calls.slice(-2)).toEqual([
    ['/cabinet/landing/gift/a%2Fb/claim', { email, ask_tariff_choice: true }],
    ['/cabinet/landing/gift/a%2Fb/claim', { email, ask_tariff_choice: true, as_copy: true }],
  ]);
});

it('activates the original gift code for a selected subscription', async () => {
  await giftApi.activateGiftCode('GIFT');
  await giftApi.activateGiftCode('GIFT', { target_subscription_id: 25 });
  expect(vi.mocked(apiClient.post).mock.calls.slice(-2)).toEqual([
    ['/cabinet/gift/activate', { code: 'GIFT', ask_tariff_choice: true }],
    [
      '/cabinet/gift/activate',
      { code: 'GIFT', ask_tariff_choice: true, target_subscription_id: 25 },
    ],
  ]);
});
