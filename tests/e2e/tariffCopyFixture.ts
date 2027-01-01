import type { Page } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
import { responses, subscription } from './classicRenewalFixture';

const plan = {
  id: 7,
  name: 'Standard',
  description: 'Original plan',
  tier_level: 1,
  traffic_limit_gb: 100,
  traffic_limit_label: '100 GB',
  is_unlimited_traffic: false,
  device_limit: 3,
  extra_devices_count: 0,
  servers_count: 0,
  servers: [],
  periods: [
    {
      days: 30,
      months: 1,
      label: '30 days',
      price_kopeks: 50000,
      price_label: '500 ₽',
      price_per_month_kopeks: 50000,
      price_per_month_label: '500 ₽',
    },
  ],
  is_current: true,
  is_purchased: true,
  is_available: true,
  is_daily: false,
  purchase_device_selection_supported: true,
};
const first = {
  ...subscription,
  tariff_id: 7,
  tariff_name: plan.name,
  end_date: '2027-01-30T00:00:00Z',
};
const second = { ...first, id: 43, status: 'limited', is_limited: true };
const inactive = [
  { ...first, id: 44, status: 'expired' },
  { ...first, id: 45, is_trial: true },
  { ...first, id: 46, tariff_id: 9 },
];
const items = [first, second, ...inactive];
async function prepare(page: Page, opts: Record<string, unknown> = {}, subs = items) {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      ...responses,
      '/api/cabinet/subscription': {
        has_subscription: true,
        subscription: subs.find((s) => s.id === 43) ?? first,
      },
      '/api/cabinet/subscriptions': { subscriptions: subs, multi_tariff_enabled: true },
      '/api/cabinet/subscription/purchase-options': {
        sales_mode: 'tariffs',
        balance_kopeks: 100000,
        tariffs: [plan],
        current_tariff_id: 7,
        tariff_copies_enabled: true,
        all_tariffs_purchased: true,
        ...opts,
      },
    },
  });
  return apiRequests;
}
const open = async (page: Page) => {
  await page.goto('/subscription/purchase');
  await page.getByRole('button', { name: 'Renew or buy more' }).click({ timeout: 5000 });
  return page.getByRole('dialog');
};
const quote = (amount = 35000) => ({
  quote_id: 'copy-quote',
  expires_at: new Date(Date.now() + 300000).toISOString(),
  purchase_kind: 'new',
  device_selection: {
    effective_limit: 3,
    included_limit: 3,
    selectable: false,
    min_limit: 3,
    max_limit: 3,
    reason: null,
  },
  tariff_cost_kopeks: amount,
  devices_cost_kopeks: 0,
  traffic_cost_kopeks: 0,
  discount_kopeks: 0,
  total_kopeks: amount,
  balance_kopeks: 100000,
  missing_kopeks: 0,
});

export { prepare, open, quote, inactive, plan };
