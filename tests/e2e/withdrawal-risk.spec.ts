import { test, expect, type Page } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';

const item = {
  id: 42,
  user_id: 18,
  username: 'synthetic',
  amount_kopeks: 63325,
  amount_rubles: 633.25,
  status: 'pending',
  is_amount_held: true,
  requires_risk_confirmation: true,
  risk_score: 88,
  risk_confirm_threshold: 72,
  risk_level: 'high',
  risk_analysis: { details: { balance_stats: { total_earned: 123456 } } },
  balance_kopeks: 3500,
  total_referrals: 4,
  total_earnings_kopeks: 123456,
  created_at: '2026-04-04T00:00:00Z',
};
const prefix = '/api/cabinet/admin/withdrawals';
async function prepare(
  page: Page,
  detail = item,
  permissions = ['withdrawals:read', 'withdrawals:approve'],
) {
  return prepareAuthenticatedPage(page, {
    language: 'ru',
    responses: {
      '/api/cabinet/auth/me/is-admin': { is_admin: true },
      '/api/cabinet/auth/me/permissions': {
        permissions,
        roles: ['browser_test_admin'],
        role_level: 100,
      },
      '/api/cabinet/admin/tickets/notifications/unread-count': { unread_count: 0 },
      [prefix]: {
        items: [
          detail,
          { ...detail, id: 43, is_amount_held: false, requires_risk_confirmation: false },
          { ...detail, id: 44, is_amount_held: undefined, requires_risk_confirmation: false },
        ],
        total: 3,
        pending_count: 3,
        pending_total_kopeks: 189975,
      },
      [`${prefix}/42`]: detail,
    },
  });
}

test('distinguishes held and legacy amounts and reads nested risk details @critical-flow', async ({
  page,
}) => {
  await prepare(page);
  await page.goto('/admin/withdrawals');
  await expect(page.getByText('Сумма удержана', { exact: true })).toHaveCount(1, { timeout: 3500 });
  await expect(page.getByText(/Без удержания/)).toHaveCount(1);
  await page.getByText('Нужно подтвердить риск', { exact: true }).click();
  await expect(page.getByText('Сумма удержана', { exact: true })).toBeVisible();
  await expect(page.getByText(/Выплачивайте только после одобрения/)).toBeVisible({
    timeout: 1500,
  });
  await expect(page.getByText('Заработано с рефералов', { exact: true })).toBeVisible();
  await expect(page.getByText(/1234\.56/).first()).toBeVisible();
  await expect(page.getByText(/633\.25/).first()).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
});

const approve = (page: Page) => page.getByRole('button', { name: 'Одобрить', exact: true });
test('a high risk payment requires separate current consent including the amount @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepare(page);
  const sent: unknown[] = [];
  const prompts: string[] = [];
  await page.route('**/api/cabinet/admin/withdrawals/42/approve', (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: {} });
  });
  page.on('dialog', async (dialog) => {
    prompts.push(dialog.message());
    if (prompts.length === 1) await dialog.dismiss();
    else await dialog.accept();
  });
  await page.goto('/admin/withdrawals/42');
  await expect(page.getByText(/Риск 88.*порог.*72/i)).toBeVisible({ timeout: 3000 });
  await approve(page).click();
  expect(prompts[0]).toMatch(/633\.25.*88.*72/);
  expect(sent).toEqual([]);
  await approve(page).click();
  await expect.poll(() => sent).toEqual([{ confirm_risk: true }]);
  await expect.poll(() => apiRequests.filter((r) => r === `GET ${prefix}/42`).length).toBe(2);
  expect(prompts).toHaveLength(2);
});

test('a changed risk requires new consent and a second conflict only refreshes the request @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepare(page, {
    ...item,
    risk_score: 32,
    requires_risk_confirmation: false,
  });
  const sent: unknown[] = [];
  const prompts: string[] = [];
  await page.route('**/api/cabinet/admin/withdrawals/42/approve', (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({
      status: 409,
      json: {
        detail: {
          code: 'risk_confirmation_required',
          risk_score: sent.length === 1 ? 79 : 92,
          threshold: 61,
        },
      },
    });
  });
  page.on('dialog', async (dialog) => {
    prompts.push(dialog.message());
    await dialog.accept();
  });
  await page.goto('/admin/withdrawals/42');
  await approve(page).click();
  await expect(page.getByText(/Риск 79.*порог.*61/i)).toBeVisible({ timeout: 3000 });
  expect(prompts).toEqual([]);
  expect(sent).toEqual([{}]);
  await approve(page).click();
  await expect
    .poll(() => apiRequests.filter((r) => r === `GET ${prefix}/42`).length)
    .toBeGreaterThan(1);
  await expect(page.getByText(/Риск 92.*порог.*61/i)).toBeVisible();
  expect(prompts).toHaveLength(1);
  expect(prompts[0]).toMatch(/633\.25.*79.*61/);
  expect(sent).toEqual([{}, { confirm_risk: true }]);
});

test('ordinary approval omits confirm_risk with one click and rereads the list @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepare(page, {
    ...item,
    requires_risk_confirmation: false,
    risk_score: 32,
  });
  const prompts: string[] = [];
  page.on('dialog', async (dialog) => {
    prompts.push(dialog.message());
    await dialog.dismiss();
  });
  const requests: unknown[] = [];
  await page.route('**/api/cabinet/admin/withdrawals/42/approve', (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: {} });
  });
  await page.goto('/admin/withdrawals');
  await page.getByText('Сумма удержана', { exact: true }).click();
  await approve(page).click();
  await expect.poll(() => apiRequests.filter((r) => r === `GET ${prefix}/42`).length).toBe(2);
  await page.getByRole('link', { name: 'Назад' }).click();
  await expect.poll(() => apiRequests.filter((r) => r === `GET ${prefix}`).length).toBe(2);
  expect(requests).toEqual([{}]);
  expect(prompts).toEqual([]);
});

test('read-only staff can see high risk without approving @critical-flow', async ({ page }) => {
  const { apiRequests } = await prepare(page, item, ['withdrawals:read']);
  await page.goto('/admin/withdrawals/42');
  await expect(page.getByText(/Риск 88.*порог.*72/i)).toBeVisible();
  await expect(approve(page)).toHaveCount(0);
  expect(apiRequests.filter((r) => r.endsWith('/approve'))).toEqual([]);
});
