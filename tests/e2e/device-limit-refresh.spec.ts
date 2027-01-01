import { test, expect, type Page } from '@playwright/test';
import { responses, subscription } from './classicRenewalFixture';
import { prepareAuthenticatedPage } from './cabinetTestHarness';

const sub = {
  ...subscription,
  device_limit: 4,
  traffic_limit_gb: 110,
  tariff_id: 1,
  tariff_name: 'Base',
  end_date: '2027-01-30T00:00:00Z',
};
const tariff = {
  id: 2,
  name: 'Premium',
  tier_level: 2,
  description: 'Plan change',
  traffic_limit_gb: 100,
  traffic_limit_label: '100 GB',
  is_unlimited_traffic: false,
  device_limit: 3,
  extra_devices_count: 0,
  servers_count: 1,
  servers: [],
  periods: [
    {
      days: 30,
      months: 1,
      label: '30',
      price_kopeks: 100000,
      price_label: '1000 ₽',
      price_per_month_kopeks: 100000,
      price_per_month_label: '1000 ₽',
    },
  ],
  is_current: false,
  is_available: true,
  is_daily: false,
};
const price = {
  available: true,
  devices: 1,
  current_device_limit: 3,
  max_device_limit: 7,
  days_left: 30,
  total_price_kopeks: 10000,
  total_price_label: '100 ₽',
  price_per_device_kopeks: 10000,
  price_per_device_label: '100 ₽',
};
const reduction = {
  available: true,
  current_device_limit: 4,
  min_device_limit: 2,
  connected_devices_count: 1,
  can_reduce: 2,
};

async function prepare(page: Page, switching = false, copies = false) {
  const current = { ...sub };
  const { apiRequests, unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      ...responses,
      '/api/cabinet/balance': { balance_kopeks: 200000, balance_rubles: 2000 },
      '/api/cabinet/subscription/purchase-options': {
        ...responses['/api/cabinet/subscription/purchase-options'],
        sales_mode: switching ? 'tariffs' : 'classic',
        balance_kopeks: 200000,
        tariffs: [tariff],
        current_tariff_id: 1,
        subscription_status: 'active',
        subscription_is_expired: false,
      },
      '/api/cabinet/subscription/devices/reduction-info': reduction,
      '/api/cabinet/subscription/devices/price': price,
    },
  });
  const lists: number[] = [];
  const ids: string[] = [];
  await page.route(/\/api\/cabinet\/subscriptions?(?:\?|$)/, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/subscriptions')) {
      lists.push(current.device_limit);
      return route.fulfill({
        json: {
          subscriptions: copies ? [current, { ...sub, id: 43, status: 'expired' }] : [current],
          multi_tariff_enabled: copies,
        },
      });
    }
    ids.push(url.searchParams.get('subscription_id') ?? 'primary');
    return route.fulfill({ json: { has_subscription: true, subscription: current } });
  });
  const overview = page.locator('[data-subscription-overview]');
  return { apiRequests, unexpectedApiRequests, current, lists, ids, overview };
}
test('refreshes devices in management and list on reduction and purchase @critical-flow', async ({
  page,
}) => {
  const { apiRequests, current, lists, ids, overview } = await prepare(page);
  const writes: unknown[] = [];
  await page.route(
    /\/api\/cabinet\/subscription\/devices\/(reduce|purchase)(?:\?|$)/,
    async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      const action = url.pathname.split('/').pop();
      writes.push([req.method(), action, url.search, req.postDataJSON()]);
      if (writes.length === 1)
        return route.fulfill({ status: 400, json: { detail: 'Limit unchanged' } });
      current.device_limit = action === 'reduce' ? 3 : 4;
      return route.fulfill({ json: { success: true, new_device_limit: current.device_limit } });
    },
  );
  await page.goto('/subscriptions/42?section=additional-options');
  await expect(overview).toContainText('4 devices');
  const panel = page.locator('#subscription-additional-options-panel');
  await panel.getByRole('button', { name: 'Reduce devices' }).click();
  const reduce = panel.getByRole('button', { name: 'Reduce', exact: true });
  await reduce.click();
  await expect(panel.getByText('Limit unchanged')).toBeVisible();
  await expect(overview).toContainText('4 devices');
  await reduce.click();
  await expect(overview).toContainText('3 devices');
  await expect.poll(() => lists.at(-1)).toBe(3);
  await panel.getByRole('button', { name: 'Buy more devices' }).click();
  await panel.getByRole('button', { name: 'Buy for 100 ₽' }).click();
  await expect(overview).toContainText('4 devices');
  await expect.poll(() => lists.at(-1)).toBe(4);
  const post = ['POST', 'reduce', '?subscription_id=42', { new_device_limit: 3 }];
  expect(writes).toEqual([post, post, ['POST', 'purchase', '?subscription_id=42', { devices: 1 }]]);
  expect(ids.filter((id) => id === '42').length).toBeGreaterThanOrEqual(3);
  expect(apiRequests.filter((request) => /revoke|reissue/.test(request))).toEqual([]);
  await expect(page.getByText(/Reissue|Regenerate link/)).toHaveCount(0);
});

for (const copies of [false, true])
  for (const switching of [false, true]) {
    test(`keeps extra devices and traffic after ${switching ? 'switching' : 'renewal'} ${copies ? 'copies' : 'single'} @critical-flow`, async ({
      page,
    }) => {
      const { current, overview, lists } = await prepare(page, switching, copies);
      const writes: unknown[] = [];
      await page.route(/\/api\/cabinet\/subscription\/(renew|tariff\/switch)(?:\?|$)/, (route) => {
        const req = route.request(),
          url = new URL(req.url());
        const body = req.postDataJSON();
        writes.push([req.method(), url.search, body]);
        if (switching) {
          current.tariff_id = 2;
          current.tariff_name = 'Premium';
          current.device_limit = 5;
        } else current.end_date = '2027-03-01T00:00:00Z';
        return route.fulfill({
          json: {
            success: true,
            subscription: current,
            new_end_date: current.end_date,
            amount_paid_kopeks: 50000,
            message: 'Done',
          },
        });
      });
      if (switching) {
        await page.route('**/api/cabinet/subscription/tariff/switch/preview**', (route) =>
          route.fulfill({
            json: {
              can_switch: true,
              current_tariff_id: 1,
              current_tariff_name: 'Base',
              new_tariff_id: 2,
              new_tariff_name: 'Premium',
              remaining_days: 4,
              has_enough_balance: true,
              upgrade_cost_kopeks: 0,
              upgrade_cost_label: '0 ₽',
              new_traffic_limit_gb: 110,
              kept_traffic_gb: 10,
              current_device_limit: 4,
              new_device_limit: 5,
              extra_devices: 2,
              extra_devices_cost_kopeks: 0,
            },
          }),
        );
        await page.goto('/subscription/purchase?subscriptionId=42&mode=switch');
        const send = page.getByRole('button', { name: 'Switch', exact: true });
        await send.click();
        await expect(page.getByText('0 $', { exact: true })).toBeVisible();
        if (copies) await expect(page.getByText('Base · #42', { exact: true })).toHaveCount(2);
        else await expect(page.getByText('Base', { exact: true }).first()).toBeVisible();
        await send.click();
      } else {
        await page.goto('/subscriptions/42/renew');
        await page.getByRole('button', { name: /^30 days/ }).click();
        await expect(page.getByText('Base · #42', { exact: true })).toHaveCount(copies ? 1 : 0);
        await page.getByRole('button', { name: 'Pay', exact: true }).click();
      }
      if (switching && copies) {
        await expect(page).toHaveURL('/subscriptions');
        await expect(page.getByText('Base', { exact: true })).toBeVisible();
        await page.getByText('Premium', { exact: true }).click();
      }
      await expect(page).toHaveURL('/subscriptions/42');
      await expect(overview).toContainText(switching ? '5 devices' : '4 devices');
      await expect(overview).toContainText(/110[.,]0\s*GB/);
      await expect.poll(() => lists.at(-1)).toBe(switching ? 5 : 4);
      expect(writes).toEqual([
        [
          'POST',
          '?subscription_id=42',
          switching
            ? {
                tariff_id: 2,
                period_days: 30,
                expected_upgrade_cost_kopeks: 0,
                expected_device_limit: 5,
              }
            : expect.objectContaining({
                period_days: 30,
                subscription_id: 42,
                expected_end_date: sub.end_date,
              }),
        ],
      ]);
    });
  }

test('keeps the device limit of each dashboard selection separate @critical-flow', async ({
  page,
}) => {
  const first = { ...sub };
  const second = { ...sub, id: 43, device_limit: 2, tariff_name: 'Second' };
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      ...responses,
      '/api/cabinet/subscription/devices/reduction-info': reduction,
      '/api/cabinet/subscription/connection-link': {
        subscription_url: sub.subscription_url,
        display_link: sub.subscription_url,
        connect_mode: 'plain',
        hide_link: false,
      },
    },
  });
  const writes: unknown[] = [];
  await page.route(/\/api\/cabinet\/subscription(s|\/devices)?(?:\?|$)/, (route) => {
    const url = new URL(route.request().url());
    const item = url.searchParams.get('subscription_id') === '43' ? second : first;
    if (url.pathname.endsWith('/subscriptions'))
      return route.fulfill({
        json: { subscriptions: [first, second], multi_tariff_enabled: true },
      });
    if (url.pathname.endsWith('/devices'))
      return route.fulfill({
        json: { devices: [], total: item.device_limit, device_limit: item.device_limit },
      });
    return route.fulfill({ json: { has_subscription: true, subscription: item } });
  });
  await page.route('**/api/cabinet/subscription/devices/reduce**', (route) => {
    writes.push([new URL(route.request().url()).search, route.request().postDataJSON()]);
    first.device_limit = 3;
    return route.fulfill({ json: { success: true, new_device_limit: 3 } });
  });
  await page.goto('/?sub=42');
  const open = () => page.getByRole('button', { name: /Set Up VPN/ }).click();
  await open();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Base · #42: 4 / 4');
  await dialog.getByRole('button', { name: 'Buy more devices' }).click();
  const panel = page.locator('#subscription-additional-options-panel');
  await panel.getByRole('button', { name: 'Reduce devices' }).click();
  await panel.getByRole('button', { name: 'Reduce', exact: true }).click();
  await expect(page.locator('[data-subscription-overview]')).toContainText('3 devices');
  await page.goBack();
  await expect(page).toHaveURL('/?sub=42');
  await open();
  await expect(dialog).toContainText('Base · #42: 3 / 3');
  await page.keyboard.press('Escape');
  await page.getByRole('combobox').selectOption('43');
  await expect(page).toHaveURL('/?sub=43');
  await open();
  await expect(dialog).toContainText('Second · #43: 2 / 2');
  expect(writes).toEqual([['?subscription_id=42', { new_device_limit: 3 }]]);
  expect(apiRequests.filter((request) => /revoke|reissue/.test(request))).toEqual([]);
});
