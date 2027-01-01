import { test, expect } from '@playwright/test';
import { responses, subscription } from './classicRenewalFixture';
import { prepareAuthenticatedPage } from './cabinetTestHarness';

const base = {
  ...subscription,
  tariff_name: 'Standard',
  tariff_id: 7,
  end_date: '2027-01-30T00:00:00Z',
};
const second = { ...base, id: 43, device_limit: 5 };
const other = { ...base, id: 44, tariff_id: 9 };
const items = [base, second, other];

test('distinguishes copies by ID before filtering and opens the selected subscription @critical-flow', async ({
  page,
}) => {
  const reads: string[] = [];
  await prepareAuthenticatedPage(page, {
    responses: {
      ...responses,
      '/api/cabinet/subscriptions': { subscriptions: items, multi_tariff_enabled: true },
      '/api/cabinet/subscription/connection-link': {
        subscription_url: base.subscription_url,
        display_link: base.subscription_url,
        connect_mode: 'plain',
        hide_link: false,
      },
    },
  });
  await page.route(/\/api\/cabinet\/subscription(?:\?|$)/, (route) => {
    const id = new URL(route.request().url()).searchParams.get('subscription_id');
    reads.push(id ?? '');
    return route.fulfill({
      json: { has_subscription: true, subscription: items.find((item) => String(item.id) === id) },
    });
  });
  await page.goto('/?sub=42');
  const picker = page.getByRole('combobox');
  await expect(picker.locator('option')).toHaveText([
    'Standard · #42',
    'Standard · #43',
    'Standard',
  ]);
  const plan = page.locator('[data-subscription-plan]');
  await expect(plan).toHaveText('Standard · #42');
  // Dashboard reloads the same subscription once after refreshing traffic.
  await expect.poll(() => reads).toEqual(['42', '42']);
  reads.length = 0;
  await picker.selectOption('43');
  await expect(page).toHaveURL('/?sub=43');
  await expect(plan).toHaveText('Standard · #43');
  await expect.poll(() => reads).toEqual(['43', '43']);
});
test('keeps the number from the list to management and the device sheet @critical-flow', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, {
    responses: {
      ...responses,
      '/api/cabinet/subscriptions': { subscriptions: items, multi_tariff_enabled: true },
      '/api/cabinet/subscription': { has_subscription: true, subscription: second },
      '/api/cabinet/subscription/devices': { devices: [], total: 5, device_limit: 5 },
    },
  });
  await page.goto('/subscriptions');
  await expect(page.getByText('Standard', { exact: true }).first()).toBeVisible();
  await expect.soft(page.getByText('Standard · #43', { exact: true })).toBeVisible();
  const detail = page.waitForRequest(
    (r) => new URL(r.url()).pathname === '/api/cabinet/subscription',
  );
  await page.getByText('Standard · #43', { exact: true }).click();
  await expect(page).toHaveURL('/subscriptions/43');
  await expect
    .soft(page.locator('[data-subscription-overview] [data-subscription-plan]'))
    .toHaveText('Standard · #43');
  expect(new URL((await detail).url()).searchParams.get('subscription_id')).toBe('43');
  await page.goto('/subscriptions/43?overlay=devices');
  await expect(page.getByRole('dialog')).toContainText('Standard · #43');
});
test('long duplicate names keep their ID visible at narrow widths', async ({ page }) => {
  const name = 'Standard extended international subscription with streaming and music and more';
  await prepareAuthenticatedPage(page, {
    responses: {
      ...responses,
      '/api/cabinet/subscriptions': {
        subscriptions: [base, second].map((s) => ({ ...s, tariff_name: name })),
        multi_tariff_enabled: true,
      },
    },
  });
  await page.goto('/subscriptions');
  const label = page.getByText(`${name} · #43`, { exact: true });
  await expect(label).toBeVisible();
  expect(await label.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});
