import { expect, test, type Page } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';

async function setup(page: Page, permissions: string[]) {
  const campaign = {
    id: 1,
    name: 'Autumn',
    start_parameter: 'fall',
    bonus_type: 'balance',
    registrations_count: 3,
    is_active: true,
    total_revenue_kopeks: 0,
    conversion_rate: 0,
  };
  return prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/auth/me/is-admin': { is_admin: true },
      '/api/cabinet/auth/me/permissions': { permissions, roles: ['admin'], role_level: 100 },
      '/api/cabinet/admin/tickets/notifications/unread-count': { unread_count: 0 },
      '/api/cabinet/admin/campaigns': { campaigns: [campaign], total: 1 },
      '/api/cabinet/admin/campaigns/overview': {
        total: 1,
        active: 1,
        total_registrations: 3,
        total_balance_issued_kopeks: 0,
      },
    },
  });
}

test('campaign read access permits the list but no writes', async ({ page }) => {
  const { apiRequests } = await setup(page, ['campaigns:read']);
  await page.goto('/admin/campaigns');
  await expect(page.getByText('Autumn')).toBeVisible();
  for (const label of ['Delete', 'Edit', 'Deactivate', 'Statistics'])
    await expect(page.getByTitle(label, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Create', exact: true })).toHaveCount(0);
  await page.goto('/admin/campaigns/1/edit');
  await expect(page).toHaveURL('/admin');
  expect(apiRequests.filter((request) => request.includes('/admin/campaigns/1'))).toEqual([]);
});

test('campaign with registrations offers a retry without deleting', async ({ page }) => {
  const { apiRequests, unexpectedApiRequests } = await setup(page, [
    'campaigns:read',
    'campaigns:edit',
    'campaigns:delete',
  ]);
  let calls = 0;
  await page.route('**/api/cabinet/admin/campaigns/1/toggle', async (route) => {
    expect(route.request().method()).toBe('POST');
    calls++;
    if (calls === 1)
      await route.fulfill({
        status: 400,
        json: { detail: 'Cannot delete campaign with 3 registrations. Deactivate it instead.' },
      });
    else await route.fulfill({ json: { id: 1, is_active: false, message: 'ok' } });
  });
  await page.goto('/admin/campaigns');
  const remove = page.getByTitle('Delete', { exact: true });
  await remove.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('This campaign cannot be deleted')).toBeVisible();
  const deactivate = dialog.getByRole('button', { name: 'Deactivate' });
  await deactivate.click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await remove.click();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await deactivate.click();
  await expect(dialog).toHaveCount(0);
  for (const path of ['campaigns', 'campaigns/overview']) {
    await expect
      .poll(() => apiRequests.filter((r) => r === `GET /api/cabinet/admin/${path}`).length)
      .toBe(2);
  }
  expect(calls).toBe(2);
  expect(apiRequests.filter((r) => r.startsWith('DELETE'))).toEqual([]);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('legacy broadcast creation rights alone cannot open the combined sender', async ({ page }) => {
  const { apiRequests } = await setup(page, ['broadcasts:read', 'broadcasts:create']);
  await page.goto('/admin/broadcasts/create');
  await expect(page).toHaveURL('/admin');
  expect(apiRequests.filter((request) => request.includes('/admin/broadcasts'))).toEqual([]);
});

test('Telegram Back closes the campaign dialog on a short screen without writing', async ({
  page,
}) => {
  const { apiRequests } = await setup(page, [
    'campaigns:read',
    'campaigns:edit',
    'campaigns:delete',
  ]);
  const params = new URLSearchParams({
    tgWebAppVersion: '8.0',
    tgWebAppPlatform: 'android',
    tgWebAppThemeParams: '{}',
  });
  await page.setViewportSize({ width: 375, height: 320 });
  await page.goto('/admin/campaigns?' + params);
  const remove = page.getByTitle('Delete', { exact: true });
  await remove.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('This campaign cannot be deleted')).toBeVisible();
  const action = dialog.getByRole('button', { name: 'Deactivate' });
  await action.scrollIntoViewIfNeeded();
  await expect(action).toBeInViewport();
  await page.evaluate(() => {
    const host = window as typeof window & {
      Telegram?: { WebView?: { receiveEvent: (name: string) => void } };
    };
    host.Telegram?.WebView?.receiveEvent('back_button_pressed');
  });
  await expect(dialog).toHaveCount(0, { timeout: 2000 });
  await expect(page).toHaveURL(/\/admin\/campaigns(?:\?|#|$)/);
  await expect(remove).toBeFocused();
  expect(apiRequests.filter((v) => v.includes('campaigns/1'))).toEqual([]);
});
