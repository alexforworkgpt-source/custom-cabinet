import { test, expect, type Page } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';

const prefix = '/api/cabinet/admin/users/41';
const subscription = {
  id: 71,
  tariff_name: 'Starter',
  status: 'active',
  is_active: true,
  tariff_id: 15,
};
const user = {
  id: 41,
  full_name: 'Demo User',
  first_name: 'Demo',
  email: 'demo@example.test',
  email_verified: true,
  email_proven: false,
  language: 'en',
  status: 'active',
  telegram_id: 101,
  created_at: '2026-03-01T00:00:00Z',
  referral: { referrals_count: 0, total_earnings_kopeks: 0 },
  purchase_count: 0,
  total_spent_kopeks: 0,
  subscription,
  subscriptions: [subscription, { ...subscription, id: 72, tariff_name: 'Another' }],
};
const status = {
  user_id: 41,
  subscription_id: 71,
  subscription_tariff_name: 'Starter',
  bot_subscription_status: 'active',
  panel_status: 'ACTIVE',
  bot_traffic_limit_gb: 1,
  panel_traffic_limit_gb: 1,
  bot_traffic_used_gb: 0,
  panel_traffic_used_gb: 0,
  bot_device_limit: 1,
  panel_device_limit: 1,
  panel_found: true,
  matched_by_unconfirmed_email: true,
};
async function setup(page: Page, proven = false, canSync = true) {
  return prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/auth/me/is-admin': { is_admin: true },
      '/api/cabinet/auth/me/permissions': {
        permissions: ['users:read', ...(canSync ? ['users:sync'] : [])],
        role_level: 100,
        roles: ['admin'],
      },
      '/api/cabinet/admin/tickets/notifications/unread-count': { unread_count: 0 },
      [prefix]: { ...user, email_proven: proven },
      [`${prefix}/referrals`]: { users: [], total: 0, offset: 0, limit: 50 },
      [`${prefix}/panel-info`]: { found: false },
      [`${prefix}/sync/status`]: { ...status, matched_by_unconfirmed_email: !proven },
    },
  });
}
for (const proven of [false, true]) {
  test(`email ownership uses proof, proven=${proven}`, async ({ page }) => {
    const { unexpectedApiRequests } = await setup(page, proven);
    await page.goto('/admin/users/41');
    await expect(page.getByText(user.email, { exact: true })).toBeVisible();
    await expect(
      page.getByText(proven ? 'Verified' : 'Not verified', { exact: true }),
    ).toBeVisible();
    expect([...unexpectedApiRequests]).toEqual([]);
  });
}

test('only explicit confirmation can bind a match and refreshing shows the new state', async ({
  page,
}) => {
  const { unexpectedApiRequests } = await setup(page);
  const writes: unknown[] = [];
  let refreshed = false;
  await page.route('**/api/cabinet/admin/users/41/sync/status**', async (route) => {
    const subscriptionId = Number(
      new URL(route.request().url()).searchParams.get('subscription_id') || 71,
    );
    await route.fulfill({
      json: {
        ...status,
        subscription_id: subscriptionId,
        matched_by_unconfirmed_email: !refreshed,
        remnawave_id: refreshed ? 601 : null,
      },
    });
  });
  await page.route('**/api/cabinet/admin/users/41/sync/from-panel**', async (route) => {
    const req = route.request();
    writes.push([req.method(), new URL(req.url()).search, req.postDataJSON()]);
    refreshed = true;
    await route.fulfill({ json: { success: true, changes: {}, errors: [] } });
  });
  await page.goto('/admin/users/41?tab=sync');
  const start = page.getByRole('button', { name: 'Bind anyway' });
  await start.click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await start.click();
  await page.getByRole('combobox').selectOption('72');
  const confirm = page.getByRole('button', { name: 'Confirm', exact: true });
  await expect(confirm).toHaveCount(0);
  expect(writes).toEqual([]);
  await start.click();
  await confirm.click();
  await expect(page.getByText('601', { exact: true })).toBeVisible();
  expect(writes).toEqual([
    [
      'POST',
      '?subscription_id=72',
      { update_subscription: true, update_traffic: true, allow_unconfirmed_email: true },
    ],
  ]);
  expect([...unexpectedApiRequests]).toEqual([]);
});
test('a sync deep link does not expose actions without users:sync', async ({ page }) => {
  const { apiRequests } = await setup(page, false, false);
  await page.goto('/admin/users/41?tab=sync');
  await expect(page.getByText('Demo User')).toBeVisible();
  await expect(page.getByText('From panel to bot')).toHaveCount(0);
  await expect(page.getByText('From bot to panel')).toHaveCount(0);
  expect(apiRequests.filter((request) => request.includes('/sync/'))).toEqual([]);
});

for (const fromPanel of [true, false]) {
  test(`rejected sync does not report success, fromPanel=${fromPanel}`, async ({ page }) => {
    const { unexpectedApiRequests } = await setup(page, true);
    const writes: unknown[] = [];
    let refreshed = false;
    await page.route('**/api/cabinet/admin/users/41/sync/status**', async (route) => {
      await route.fulfill({
        json: {
          ...status,
          matched_by_unconfirmed_email: false,
          remnawave_id: refreshed ? 502 : 501,
        },
      });
    });
    await page.route('**/api/cabinet/admin/users/41/sync/*-panel**', async (route) => {
      const req = route.request();
      writes.push([req.method(), req.url().split('/sync/')[1], req.postDataJSON()]);
      refreshed = true;
      await route.fulfill({
        status: fromPanel ? 200 : 503,
        json: { success: false, errors: ['private failure'] },
      });
    });
    await page.goto('/admin/users/41?tab=sync');
    await expect(page.getByText('501', { exact: true })).toBeVisible();
    await page
      .getByRole('button', { name: fromPanel ? 'From panel to bot' : 'From bot to panel' })
      .click();
    await expect(page.getByText('502', { exact: true })).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: 'Sync failed' })).toBeVisible();
    await expect(page.getByText('Synchronized', { exact: true })).toHaveCount(0);
    await expect(page.getByText('private failure')).toHaveCount(0);
    expect(writes).toEqual([
      [
        'POST',
        `${fromPanel ? 'from' : 'to'}-panel?subscription_id=71`,
        fromPanel
          ? { update_subscription: true, update_traffic: true }
          : { create_if_missing: true },
      ],
    ]);
    expect([...unexpectedApiRequests]).toEqual([]);
  });
}
