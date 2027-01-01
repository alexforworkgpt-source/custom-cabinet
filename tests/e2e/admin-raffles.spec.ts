import { expect, test } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
import { adminRaffle } from './adminRaffleFixture';

const base = '/api/cabinet/admin/raffles';
const raffle = {
  id: 8,
  title: 'Winter raffle',
  status: 'draft',
  is_published: false,
  timezone: 'Europe/Moscow',
  accrual_starts_at: '2027-01-01T10:00:00Z',
  accrual_ends_at: '2027-01-03T10:00:00Z',
  draw_at: '2027-01-04T10:00:00Z',
};

test('read-only staff can open list and card without writes', async ({ page }) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/auth/me/is-admin': { is_admin: true },
      '/api/cabinet/auth/me/permissions': {
        permissions: ['raffle:read'],
        roles: ['staff'],
        role_level: 10,
      },
      [base]: { items: [raffle], total: 1, page: 1, limit: 50 },
      [base + '/8']: adminRaffle,
      [base + '/history']: { items: [], total: 0, page: 1, limit: 20 },
    },
  });
  await page.goto('/admin/raffles');
  await expect(page.getByText('Winter raffle', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /create/i })).toHaveCount(0);
  await page.getByText('Winter raffle', { exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/raffles\/8$/);
  await expect(page.getByRole('heading', { name: 'Winter raffle' })).toBeVisible();
  await expect(page.getByRole('button', { name: /save/i })).toHaveCount(0);
  await page.goto('/admin/raffles/create');
  await expect(page).toHaveURL(/\/admin$/);
  expect(apiRequests.filter((request) => request.includes(base))).toEqual([
    'GET ' + base,
    'GET ' + base + '/8',
  ]);
});

test('list exposes five statuses, editor entry and empty history', async ({ page }) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/auth/me/is-admin': { is_admin: true },
      '/api/cabinet/auth/me/permissions': {
        permissions: ['raffle:read', 'raffle:edit'],
        roles: ['staff'],
        role_level: 10,
      },
      [base]: {
        items: ['draft', 'active', 'frozen', 'completed', 'cancelled'].map((status, index) => ({
          ...raffle,
          title: 'Raffle ' + status,
          status,
          id: index + 1,
        })),
        total: 5,
        page: 1,
        limit: 50,
      },
      [base + '/history']: { items: [], total: 0, page: 1, limit: 20 },
    },
  });
  await page.goto('/admin/raffles');
  for (const status of ['draft', 'active', 'frozen', 'completed', 'cancelled']) {
    await expect(page.getByText('Raffle ' + status, { exact: true })).toBeVisible();
  }
  await expect(page.getByRole('link', { name: /create/i })).toBeVisible();
  await page.getByRole('link', { name: 'History' }).click();
  await expect(page.getByText('No completed raffles yet')).toBeVisible();
  await expect(page.getByRole('link', { name: /create/i })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/admin\/raffles$/);
  await page.getByRole('link', { name: /create/i }).click();
  await expect(page).toHaveURL(/\/admin\/raffles\/create$/);
  expect(
    apiRequests.every((request) => !request.includes(base) || request.startsWith('GET ')),
  ).toBe(true);
});

test('missing read permission denies direct list, history and card before requests', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/auth/me/is-admin': { is_admin: true },
      '/api/cabinet/auth/me/permissions': {
        permissions: ['stats:read'],
        roles: ['staff'],
        role_level: 10,
      },
    },
  });
  for (const path of ['/admin/raffles', '/admin/raffles/history', '/admin/raffles/8']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/admin$/);
  }
  expect(apiRequests.filter((request) => request.includes(base))).toEqual([]);
});
