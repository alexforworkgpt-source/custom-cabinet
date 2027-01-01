import { detail } from './raffleFixture';
import { test, expect } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
const root = '/api/cabinet/raffles';
const path = root + '/7';

test('single raffle opens terms, sanitized rules, limits and server totals', async ({ page }) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: { [root]: [detail], [path]: detail },
  });
  await page.goto('/raffles');
  await expect(page).toHaveURL(/\/raffles\/7$/);
  await expect(page.getByRole('heading', { name: detail.title })).toBeVisible();
  await expect(page.getByText('First place')).toBeVisible();
  await expect(page.getByText('Ticket limit per participant: 5')).toBeVisible();
  await expect(page.getByRole('cell', { name: /500.*₽/ })).toBeVisible();
  await expect(page.getByText('3 tickets', { exact: true })).toBeVisible();
  await expect(page.getByText(/1 ticket awaits/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Top up balance' })).toHaveAttribute(
    'href',
    '/balance/top-up',
  );
  await expect(page.locator('#rules img')).toHaveCount(0);
  await expect(page.locator('#rules a')).toHaveAttribute('rel', 'noopener noreferrer');
  expect(apiRequests.filter((v) => v.includes('accept-rules'))).toEqual([]);
});

test('accepting rules separately never sends profile or consent, frozen blocks top up', async ({
  page,
}) => {
  const current = { ...detail, status: 'frozen', profile: { ...detail.profile } };
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      [path]: current,
      [path + '/accept-rules']: { accepted_at: '2026-12-31T12:00:00Z' },
    },
  });
  await page.route('**/raffles/7/accept-rules', (route) => {
    current.profile.rules_accepted = true;
    return route.fallback();
  });
  await page.goto('/raffles/7');
  await expect(page.getByText('First place')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Top up balance' })).toHaveCount(0);
  const action = page.getByRole('button', { name: 'I accept the raffle rules' });
  await expect(action).toBeVisible();
  const refreshed = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === path && response.request().method() === 'GET',
  );
  await action.click();
  const response = await refreshed;
  expect((await response.json()).profile.rules_accepted).toBe(true);
  await expect(action).toBeDisabled();
  expect(apiRequests.filter((v) => v.includes('/raffles') && !v.startsWith('GET'))).toEqual([
    'POST ' + path + '/accept-rules',
  ]);
});

test('ticket history keeps refunds visible but excludes annulled from total across pages', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, { responses: { [path]: detail } });
  const statuses = ['active', 'pending_profile', 'won', 'burned', 'annulled', 'carried'];
  await page.route('**/raffles/7/tickets?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    const num = Number(params.get('page'));
    expect(params.get('limit')).toBe('20');
    const items = Array.from({ length: num === 1 ? 20 : 1 }, (_, i) => ({
      public_code: 'Ticket-' + num + '-' + i,
      issued_at: detail.accrual_starts_at,
      status: statuses[i] ?? 'active',
      live_number: i + 1,
      carry_over: false,
    }));
    return route.fulfill({
      json: {
        total: 21,
        by_status: { active: 16, pending_profile: 1, won: 1, burned: 1, annulled: 1, carried: 1 },
        page: num,
        limit: 20,
        items,
      },
    });
  });
  await page.goto('/raffles/7');
  const link = page.getByRole('link', { name: 'My tickets' });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.getByText('20 tickets', { exact: true })).toBeVisible();
  for (const status of statuses)
    await expect(page.locator('li [data-status="' + status + '"]').first()).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Ticket-2-0', { exact: true })).toBeVisible();
  await expect(page.getByText('Ticket-1-0', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
});

test('empty ticket history has no pager or invented tickets', async ({ page }) => {
  await prepareAuthenticatedPage(page, {
    responses: { [path + '/tickets']: { page: 1, limit: 20, total: 0, by_status: {}, items: [] } },
  });
  await page.goto('/raffles/7/tickets');
  await expect(page.getByText('No tickets yet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toHaveCount(0);
  await expect(page.getByText('0 tickets', { exact: true })).toBeVisible();
});
