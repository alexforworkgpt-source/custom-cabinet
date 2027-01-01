import { test, expect } from '@playwright/test';
import {
  adminUserId,
  makeSubscription,
  adminUserResponses,
  prepareAdminPage,
} from './adminUserFixture';

const path = `/api/cabinet/admin/users/${adminUserId}/transactions`;
function payment(id: number) {
  return {
    id,
    description: `Payment ${id}`,
    type: 'deposit',
    amount_rubles: 25,
    amount_kopeks: 2500,
    created_at: '2026-01-01T10:00:00Z',
    is_completed: true,
    payment_method: 'card',
  };
}
test('reads account history and retries a failed second page @critical-flow', async ({ page }) => {
  await prepareAdminPage(page, ['users:read'], adminUserResponses(makeSubscription()));
  const offsets: number[] = [];
  await page.route(`**${path}?*`, async (route) => {
    const params = new URL(route.request().url()).searchParams;
    expect(params.get('limit')).toBe('20');
    const offset = Number(params.get('offset'));
    offsets.push(offset);
    if (offsets.length === 2) return route.fulfill({ status: 500, json: { detail: 'offline' } });
    const transactions = Array.from({ length: Math.min(20, 21 - offset) }, (_, i) =>
      payment(offset + i + 1),
    );
    return route.fulfill({ json: { transactions, offset, limit: 20, total: 21 } });
  });
  await page.goto(`/admin/users/${adminUserId}`);
  await page.getByRole('button', { name: 'Balance', exact: true }).click();
  const more = page.getByRole('button', { name: 'Show more', exact: true });
  await more.click();
  const retry = page.getByRole('button', { name: 'Retry', exact: true });
  await expect(retry).toBeVisible();
  await expect(page.getByText('Payment 20', { exact: true })).toHaveCount(1);
  await retry.click();
  await expect(page.getByText('Payment 21', { exact: true })).toHaveCount(1);
  await expect(more).toHaveCount(0);
  expect(offsets).toEqual([0, 20, 20]);
});

test('confirms a dispute only on page two and refreshes the account and history @critical-flow', async ({
  page,
}) => {
  const sub = makeSubscription();
  const accountPath = `/api/cabinet/admin/users/${adminUserId}`;
  const responses = adminUserResponses(sub);
  await prepareAdminPage(page, ['users:read', 'users:balance'], responses);
  const requests: unknown[] = [];
  const offsets: number[] = [];
  let loads = 0;
  await page.route(`**${accountPath}`, (route) => {
    loads++;
    return route.fulfill({ json: responses[accountPath] });
  });
  await page.route(`**${path}?*`, (route) => {
    const offset = Number(new URL(route.request().url()).searchParams.get('offset'));
    offsets.push(offset);
    const transactions = Array.from({ length: Math.min(20, 21 - offset) }, (_, i) => ({
      ...payment(offset + i + 1),
      payment_method: offset ? 'card' : 'manual',
      disputed_at: offset && requests.length ? '2026-03-04' : null,
    }));
    return route.fulfill({ json: { transactions, offset, limit: 20, total: 21 } });
  });
  await page.route(`**${path}/21/dispute`, (route) => {
    expect(route.request().method()).toBe('POST');
    requests.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        success: true,
        transaction_id: 21,
        disputed_at: '2026-03-04',
        already_disputed: true,
        earnings_reversed: 2,
        reversed_kopeks: 3250,
        debited_kopeks: 2800,
        shortfall_kopeks: 450,
      },
    });
  });
  await page.goto(`/admin/users/${adminUserId}`);
  await page.getByRole('button', { name: 'Balance', exact: true }).click();
  await page.getByRole('button', { name: 'Show more', exact: true }).click();
  const action = page.getByRole('button', { name: 'Dispute payment', exact: true });
  await action.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('#21');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(action).toBeFocused();
  expect(requests).toEqual([]);
  await action.click();
  await dialog.getByLabel('Reason (optional)').fill('  review  ');
  await dialog.getByRole('button', { name: 'Dispute', exact: true }).click();
  await expect(dialog).toContainText('already disputed');
  await expect(dialog).toContainText('Earnings reversed: 2');
  await expect(dialog).toContainText('Not enough on the balance');
  await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
  await expect(action).toHaveCount(0);
  await expect(page.getByText(/^Disputed /)).toBeVisible();
  await expect(page.locator(':focus:not(body)')).toContainText('Payment 21');
  expect(requests).toEqual([{ reason: 'review' }]);
  expect(offsets).toEqual([0, 20, 0, 20]);
  expect(loads).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
});

for (const status of [500, 429]) {
  test(`keeps the dispute receipt on ${status} when refreshing account details fails @critical-flow`, async ({
    page,
  }) => {
    const responses = adminUserResponses(makeSubscription());
    const accountPath = `/api/cabinet/admin/users/${adminUserId}`;
    let posted = 0;
    let refreshes = 0;
    await prepareAdminPage(page, ['users:read', 'users:balance'], responses);
    await page.route(`**${accountPath}`, (route) => {
      if (!posted) return route.fulfill({ json: responses[accountPath] });
      refreshes++;
      return route.fulfill({ status, json: { detail: 'offline' } });
    });
    await page.route(`**${path}?*`, (route) =>
      route.fulfill({ json: { transactions: [payment(1)], offset: 0, limit: 20, total: 1 } }),
    );
    await page.route(`**${path}/1/dispute`, (route) => {
      posted++;
      expect(route.request().postDataJSON()).toEqual({});
      return route.fulfill({
        json: {
          success: true,
          transaction_id: 1,
          disputed_at: '2026-03-04',
          already_disputed: false,
          earnings_reversed: 1,
          reversed_kopeks: 3250,
          debited_kopeks: 3250,
          shortfall_kopeks: 0,
        },
      });
    });
    await page.goto(`/admin/users/${adminUserId}`);
    await page.getByRole('button', { name: 'Balance', exact: true }).click();
    await page.getByRole('button', { name: 'Dispute payment', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Dispute', exact: true }).click();
    await expect(dialog).toContainText('Earnings reversed: 1', { timeout: 5500 });
    await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
    await expect(page.getByText(/^Disputed /)).toBeVisible();
    expect(posted).toBe(1);
    expect(refreshes).toBeGreaterThan(0);
  });
}
