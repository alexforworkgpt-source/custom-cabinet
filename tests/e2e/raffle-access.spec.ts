import { expect, test } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';

const summary = '/api/cabinet/raffles/summary';
test('profile requests the authenticated summary once without persisting it', async ({ page }) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: { [summary]: { enabled: true, has_visible: true, active_id: 2 } },
  });
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'Profile', exact: true })).toBeVisible();
  await expect
    .poll(() => apiRequests.filter((r) => r.endsWith(summary)))
    .toEqual(['GET ' + summary]);
  expect(await page.evaluate(() => localStorage.getItem('cabinet-feature-flags'))).not.toContain(
    'hasRaffles',
  );
});

test('direct list reads only the signed-in user raffles', async ({ page }) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/raffles': [1, 2].map((id) => ({
        id,
        title: 'Winter ' + id,
        status: 'active',
        draw_at: '2027-01-03T10:00:00Z',
        my_tickets: { total: id },
      })),
    },
  });
  await page.goto('/raffles');
  await expect(page.getByText('Winter 1', { exact: true })).toBeVisible();
  await expect(page.getByText('2 tickets', { exact: true })).toBeVisible();
  expect(apiRequests.filter((r) => r.includes('/raffles'))).toEqual(['GET /api/cabinet/raffles']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('guest list entry returns to login without raffle requests', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (req) => {
    if (new URL(req.url()).pathname.startsWith('/api/cabinet/raffles')) requests.push(req.url());
  });
  await page.route('**/api/cabinet/**', (route) => route.fulfill({ json: {} }));
  await page.route('**/health/unified', (route) => route.fulfill({ json: { status: 'ok' } }));
  await page.goto('/raffles');
  await expect(page).toHaveURL(/\/login(?:[?#]|$)/);
  expect(requests).toEqual([]);
});
