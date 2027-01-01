import { test, expect } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
const tariffForEdit = {
  id: 7,
  name: 'Base',
  description: '',
  is_active: true,
  is_highlighted: false,
  is_daily: false,
  traffic_limit_gb: 100,
  device_limit: 1,
  device_price_kopeks: 0,
  max_device_limit: 0,
  tier_level: 1,
  period_prices: [{ days: 30, price_kopeks: 39900 }],
  highlight_period_days: null,
  allowed_squads: [],
  external_squad_uuid: null,
  promo_groups: [],
  daily_price_kopeks: 0,
  allow_traffic_topup: false,
  traffic_topup_enabled: true,
  max_topup_traffic_gb: 0,
  traffic_topup_packages: { '10': 10000 },
  traffic_reset_mode: 'MONTH_PAID_PERIOD',
  show_in_gift: true,
};
const tariffResponses = {
  '/api/cabinet/admin/tariffs/available-servers': [],
  '/api/cabinet/admin/payment-methods/promo-groups': [],
  '/api/cabinet/admin/tariffs/available-external-squads': [],
  '/api/cabinet/admin/tariffs/7': tariffForEdit,
};
test('saves tariff packages independently from shared traffic and resets to inherited mode @critical-flow', async ({
  page,
}) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      ...tariffResponses,
      '/api/cabinet/auth/me/is-admin': { is_admin: true },
      '/api/cabinet/auth/me/permissions': {
        permissions: ['tariffs:edit', 'tariffs:read'],
        roles: ['admin'],
        role_level: 100,
      },
      '/api/cabinet/admin/tickets/notifications/unread-count': { unread_count: 0 },
    },
  });
  const writes: unknown[] = [];
  await page.route('**/api/cabinet/admin/tariffs/7', async (route) => {
    if (route.request().method() === 'GET') return route.fallback();
    writes.push([route.request().method(), route.request().postDataJSON()]);
    return route.fulfill({ status: 400, json: { detail: 'Test rejection' } });
  });
  await page.goto('/admin/tariffs/7/edit');
  await page.getByText('Additional', { exact: true }).click();
  await expect(page.getByRole('button', { name: /Paid period month/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: /Global setting/ }).click();
  const toggle = page.getByRole('switch', { name: 'Top-up from shared packages' });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes).toEqual([
    [
      'PUT',
      expect.objectContaining({
        traffic_reset_mode: null,
        allow_traffic_topup: true,
        traffic_topup_enabled: true,
        traffic_topup_packages: { '10': 10000 },
      }),
    ],
  ]);
  expect([...unexpectedApiRequests]).toEqual([]);
});
