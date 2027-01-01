import { test, expect } from '@playwright/test';
import { baseApiResponses, browserTestUser, prepareAuthenticatedPage } from './cabinetTestHarness';

const first = { token: 'first/x', tariff_name: 'First plan', period_days: 30, paid_at: null };
const second = { token: 'second', tariff_name: 'Second plan', period_days: 1, paid_at: null };
const pending = '/api/cabinet/landing/purchases/pending';
const activation = '/api/cabinet/landing/purchase/first%2Fx/activate';

test('shows two waiting purchases without a subscription and removes only the delivered one @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/subscription': { has_subscription: false, subscription: null },
      '/api/cabinet/subscriptions': { subscriptions: [], multi_tariff_enabled: true },
    },
  });
  let reads = 0;
  let delivered = false;
  await page.route('**' + pending, (route) => {
    expect(route.request().headers().authorization).toMatch(/^Bearer /);
    reads++;
    return route.fulfill({ json: delivered ? [second] : [first, second] });
  });
  const calls: unknown[] = [];
  await page.route('**' + activation, (route) => {
    const req = route.request();
    expect(req.method()).toBe('POST');
    expect(req.headers().authorization).toMatch(/^Bearer /);
    calls.push(req.postDataJSON());
    delivered = true;
    return route.fulfill({ json: { status: 'delivered' } });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Purchases waiting for activation' })).toHaveCount(
    1,
  );
  const a = page.getByRole('listitem').filter({ hasText: 'First plan' });
  const b = page.getByRole('listitem').filter({ hasText: 'Second plan' });
  await expect(a).toContainText('Period: 30 days');
  await expect(b.getByText('Period: 1 day', { exact: true })).toBeVisible();
  const before = apiRequests.filter((r) => r.startsWith('GET /api/cabinet/subscription')).length;
  expect(calls).toEqual([]);
  await a.getByRole('button', { name: 'Activate' }).click();
  await expect(a).toHaveCount(0);
  await expect(b.getByRole('button', { name: 'Activate' })).toBeEnabled();
  await expect.poll(() => reads).toBe(2);
  await expect
    .poll(() => apiRequests.filter((r) => r.startsWith('GET /api/cabinet/subscription')).length)
    .toBeGreaterThan(before);
  expect(calls).toEqual([{ ask_tariff_choice: true }]);
});

test('confirms a copy by its offered ID, preserving the token on cancel and retry @critical-flow', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, { responses: { [pending]: [first] } });
  const calls: unknown[] = [];
  await page.route('**' + activation, (route) => {
    calls.push(route.request().postDataJSON());
    if (calls.length <= 2)
      return route.fulfill({
        status: 409,
        json: {
          detail: {
            code: 'tariff_choice_required',
            subscriptions: [17, 18].map((id) => ({ id, end_date: '2027-03-01T00:00:00Z' })),
          },
        },
      });
    return route.fulfill({ status: 409, json: { detail: 'Selected subscription is unavailable' } });
  });
  await page.goto('/');
  const row = page.getByRole('listitem').filter({ hasText: 'First plan' });
  const start = row.getByRole('button', { name: 'Activate', exact: true });
  await start.click();
  const choice = row.getByRole('button', { name: /First plan · #18/ });
  await expect(choice).toBeVisible();
  await expect(row.getByRole('button', { name: /First plan · #17/ })).toBeVisible();
  await row.getByRole('button', { name: 'Cancel' }).click();
  await expect(choice).toHaveCount(0);
  expect(calls).toHaveLength(1);
  await start.click();
  await choice.click();
  await expect(row.getByRole('alert')).toContainText('no longer available');
  await expect(start).toBeEnabled();
  expect(calls).toEqual([
    { ask_tariff_choice: true },
    { ask_tariff_choice: true },
    { ask_tariff_choice: true, target_subscription_id: 18 },
  ]);
});

const waiting = {
  status: 'pending_activation',
  tariff_name: 'First plan',
  period_days: 30,
  is_gift: false,
  account_login_required: true,
};
test('returns to the exact purchase after login and activates only by click @critical-flow', async ({
  page,
}) => {
  const session = {
    user: browserTestUser,
    access_token: 'test.eyJleHAiOjQxMDI0NDQ4MDB9.owner',
    refresh_token: 'mock-refresh',
  };
  await page.addInitScript(() => localStorage.setItem('cabinet_language', 'en'));
  await page.route('**/health/unified', (route) => route.fulfill({ json: { status: 'ok' } }));
  await page.route('**/api/cabinet/**', (route) =>
    route.fulfill({ json: baseApiResponses[new URL(route.request().url()).pathname] ?? {} }),
  );
  await page.route('**/auth/email/login', (route) => route.fulfill({ json: session }));
  let reads = 0;
  let orders = 0;
  await page.route('**/api/cabinet/landing/purchase/order123', (route) => {
    expect(route.request().headers().authorization).toBeUndefined();
    reads++;
    return route.fulfill({ json: { ...waiting, is_gift: true } });
  });
  await page.route('**/api/cabinet/landing/purchase/order123/activate', (route) => {
    orders++;
    expect(route.request().headers().authorization).toMatch(/^Bearer /);
    expect(route.request().postDataJSON()).toEqual({ ask_tariff_choice: true });
    return route.fulfill({
      json: {
        ...waiting,
        account_login_required: false,
        status: 'delivered',
        subscription_url: 'https://example.test/only-owner',
      },
    });
  });
  const url = '/buy/success/order123?activate=1';
  await page.goto(url + '&next=https://example.test');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click({ timeout: 6000 });
  await page
    .getByRole('textbox', { name: 'Email', exact: true })
    .fill('buyer@example.test', { timeout: 6000 });
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('test-password');
  await page.locator('form').getByRole('button', { name: 'Login', exact: true }).click();
  await expect(page).toHaveURL(url);
  const activate = page.getByRole('button', { name: 'Activate the purchase' });
  await expect(activate).toBeEnabled();
  expect(reads).toBeGreaterThanOrEqual(2);
  expect(orders).toBe(0);
  await activate.click();
  await expect(page.getByRole('button', { name: /Copy link/i })).toBeVisible();
  expect(orders).toBe(1);
  await expect(activate).toHaveCount(0);
});

test('rejects a foreign owner without exposing a link or activating again @critical-flow', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page);
  let orders = 0;
  await page.route('**/api/cabinet/landing/purchase/foreign', (route) =>
    route.fulfill({ json: waiting }),
  );
  await page.route('**/api/cabinet/landing/purchase/foreign/activate', (route) => {
    orders++;
    return route.fulfill({
      status: 403,
      json: {
        detail: { code: 'account_login_required', message: 'private detail' },
        subscription_url: 'https://example.test/foreign',
      },
    });
  });
  await page.goto('/buy/success/foreign?activate=1');
  const activate = page.getByRole('button', { name: 'Activate the purchase' });
  await expect(activate).toBeEnabled();
  expect(orders).toBe(0);
  await activate.click();
  await expect(page.getByRole('alert')).toContainText('existing account');
  await expect(page.getByText('private detail')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Copy link/i })).toHaveCount(0);
  expect(orders).toBe(1);
});

test('preserves the purchase through a social callback and drops unrelated parameters @critical-flow', async ({
  page,
}) => {
  const session = {
    user: browserTestUser,
    access_token: 'test.eyJleHAiOjQxMDI0NDQ4MDB9.owner',
    refresh_token: 'mock-refresh',
  };
  await page.addInitScript(() => localStorage.setItem('cabinet_language', 'en'));
  await page.route('**/health/unified', (route) => route.fulfill({ json: { status: 'ok' } }));
  await page.route('**/api/cabinet/**', (route) =>
    route.fulfill({ json: baseApiResponses[new URL(route.request().url()).pathname] ?? {} }),
  );
  await page.route('**/auth/oauth/google/callback', (route) => route.fulfill({ json: session }));
  await page.route('**/api/cabinet/landing/purchase/order123', (route) =>
    route.fulfill({ json: waiting }),
  );
  const url = '/buy/success/order123?activate=1';
  await page.goto(url + '&next=https://example.test');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/login');
  await page.evaluate(() => {
    sessionStorage.setItem('oauth_state', 'synthetic');
    sessionStorage.setItem('oauth_provider', 'google');
  });
  await page.goto('/auth/oauth/callback?code=mock&state=synthetic');
  await expect(page).toHaveURL(url);
  await expect(page.getByRole('button', { name: 'Activate the purchase' })).toBeEnabled();
});

test('stale list after refund keeps a reason instead of a dead action @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: { [pending]: [first, second] },
  });
  await page.route(`**${activation}`, (route) =>
    route.fulfill({ status: 409, json: { detail: { code: 'purchase_refunded' } } }),
  );
  await page.goto('/');
  const row = page.getByRole('listitem').filter({ hasText: 'First plan' });
  const start = row.getByRole('button', { name: 'Activate', exact: true });
  await start.click();
  await expect.poll(() => apiRequests.filter((r) => r.endsWith(pending)).length).toBe(2);
  await expect(row.getByRole('alert')).toContainText(/refunded/i);
  await expect(start).toHaveCount(0);
  await expect(
    page
      .getByRole('listitem')
      .filter({ hasText: 'Second plan' })
      .getByRole('button', { name: 'Activate', exact: true }),
  ).toBeEnabled();
});

test('owner action stays named while waiting @critical-flow', async ({ page }) => {
  await prepareAuthenticatedPage(page, { responses: { [pending]: [first] } });
  const { promise: pendingResult, resolve: release } = Promise.withResolvers<void>();
  await page.route(`**${activation}`, async (route) => {
    await pendingResult;
    return route.fulfill({ json: { status: 'delivered' } });
  });
  await page.goto('/');
  const button = page
    .getByRole('listitem')
    .filter({ hasText: 'First plan' })
    .getByRole('button', { name: 'Activate', exact: true });
  await button.click();
  try {
    await expect(button).toBeDisabled({ timeout: 1800 });
  } finally {
    release();
  }
});
