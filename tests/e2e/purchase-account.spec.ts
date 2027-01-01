import { test, expect, type Page } from '@playwright/test';
import { prepareGuestPage, browserTestUser, prepareAuthenticatedPage } from './cabinetTestHarness';

const purchase = {
  status: 'delivered',
  is_gift: false,
  tariff_name: 'Separate plan',
  period_days: 30,
  separate_account: true,
  auto_login_token: 'once',
};
const statusPath = '/api/cabinet/landing/purchase/order1';
const loginPath = '/api/cabinet/auth/login/auto';

test('lets the signed-in buyer stay without spending a one-time token @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      [statusPath]: {
        ...purchase,
        cabinet_email: 'private@example.test',
        subscription_url: 'https://example.test/secret',
      },
    },
  });
  await page.goto('/buy/success/order1');
  const stay = page.getByRole('button', { name: 'Stay', exact: true });
  await expect(stay).toBeVisible();
  await expect(page.getByText('private@example.test')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Copy link/i })).toHaveCount(0);
  await stay.click();
  await expect(page).toHaveURL('/');
  expect(apiRequests.filter((v) => v.includes(loginPath) || v.includes('/logout'))).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('refresh_token'))).toBe(
    'browser-test-refresh-token',
  );
});

const session = {
  access_token: 'test.eyJleHAiOjQxMDI0NDQ4MDB9.owner',
  refresh_token: 'new-refresh',
  user: { ...browserTestUser, id: 22, email: 'next@example.test' },
};
test('switches only after success, retains a one-time token across polls and retries a temporary failure @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page);
  let ownerReads = 0;
  await page.route('**/api/cabinet/auth/me', (route) => {
    if (route.request().headers().authorization !== `Bearer ${session.access_token}`) {
      return route.fallback();
    }
    ownerReads++;
    return route.fulfill({ json: session.user });
  });
  let reads = 0;
  const closed: number[] = [];
  let sockets = 0;
  await page.routeWebSocket('**/api/cabinet/ws**', (ws) => {
    sockets++;
    const index = sockets;
    ws.onClose(() => {
      closed.push(index);
    });
  });
  await page.route('**' + statusPath, (route) => {
    reads++;
    return route.fulfill({
      json: reads === 1 ? { ...purchase, status: 'paid' } : { ...purchase, auto_login_token: null },
    });
  });
  const calls: unknown[] = [];
  await page.route('**' + loginPath, (route) => {
    expect(route.request().headers().authorization).toBeUndefined();
    calls.push(route.request().postDataJSON());
    return calls.length === 1
      ? route.fulfill({ status: 503, json: { detail: 'Unavailable' } })
      : route.fulfill({ json: session });
  });
  await page.goto('/buy/success/order1');
  const move = page.getByRole('button', { name: 'Switch', exact: true });
  await expect(move).toBeEnabled({ timeout: 10000 });
  expect(reads).toBe(2);
  await expect.poll(() => sockets).toBeGreaterThan(0);
  const old = sockets;
  expect(closed).not.toContain(old);
  expect(calls).toHaveLength(0);
  await move.click();
  await expect(page.getByRole('alert')).toContainText('Auto-login failed');
  expect(await page.evaluate(() => localStorage.getItem('refresh_token'))).toBe(
    'browser-test-refresh-token',
  );
  expect(closed).not.toContain(old);
  const adminReads = () => apiRequests.filter((r) => r.endsWith('auth/me/is-admin')).length;
  const before = adminReads();
  await move.click();
  await expect(page).toHaveURL('/');
  await expect.poll(() => closed).toContain(old);
  await expect.poll(() => sockets).toBeGreaterThan(old);
  await expect.poll(() => ownerReads).toBeGreaterThan(0);
  expect(adminReads()).toBeGreaterThan(before);
  expect(calls).toEqual([{ token: 'once' }, { token: 'once' }]);
  expect(await page.evaluate(() => localStorage.getItem('refresh_token'))).toBe(
    session.refresh_token,
  );
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('cabinet-auth') ?? '{}').state.user.id,
    ),
  ).toBe(22);
  expect(apiRequests.filter((v) => v.includes('logout') || v.includes('merge'))).toEqual([]);
});

test('offers manual login after a guest token is refused, never replaying it @critical-flow', async ({
  page,
}) => {
  await prepareGuestPage(page);
  await page.route('**' + statusPath, (route) => route.fulfill({ json: purchase }));
  const calls: unknown[] = [];
  await page.route('**' + loginPath, (route) => {
    calls.push(route.request().postDataJSON());
    return route.fulfill({ status: 401, json: { detail: 'Expired' } });
  });
  await page.goto('/buy/success/order1');
  const go = page.getByRole('button', { name: 'Go to Cabinet' });
  await expect(go).toBeVisible();
  expect(calls).toHaveLength(0);
  await go.click();
  const signIn = page.getByRole('button', { name: 'Sign in', exact: true });
  await expect(signIn).toBeVisible();
  await signIn.click();
  await expect(page).toHaveURL('/login');
  expect(calls).toEqual([{ token: 'once' }]);
});

async function claim(page: Page) {
  const paths: string[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) paths.push(frame.url());
  });
  await page.route('**/api/cabinet/landing/gift/gift1', (route) =>
    route.fulfill({
      json: { is_gift: true, is_claimable: true, status: 'paid', tariff_name: 'Gift plan' },
    }),
  );
  await page.route('**/api/cabinet/landing/gift/gift1/claim', (route) =>
    route.fulfill({
      json: {
        status: 'delivered',
        auto_login_token: 'gift-once',
        subscription_url: 'https://example.test/hidden-gift',
      },
    }),
  );
  await page.goto('/buy/gift/gift1');
  await page.getByRole('button', { name: 'Activate by email' }).click({ timeout: 6000 });
  await page.locator('#claim-email').fill('recipient@example.test');
  await page.getByRole('button', { name: 'Get my gift' }).click();
  return paths;
}
test('never consumes a gift login for a signed-in recipient who stays @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page);
  const paths = await claim(page);
  const stay = page.getByRole('button', { name: 'Stay', exact: true });
  await expect(stay).toBeVisible();
  await expect(page.getByText('https://example.test/hidden-gift')).toHaveCount(0);
  await stay.click();
  await expect(page).toHaveURL('/');
  expect(apiRequests.filter((v) => v.includes(loginPath))).toEqual([]);
  expect(paths.join(' ')).not.toContain('gift-once');
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
    'gift-once',
  );
});

test('preserves automatic sign-in after a guest claims a gift @critical-flow', async ({ page }) => {
  await prepareGuestPage(page);
  const calls: unknown[] = [];
  await page.route('**' + loginPath, (route) => {
    calls.push(route.request().postDataJSON());
    return route.fulfill({ json: session });
  });
  const paths = await claim(page);
  await expect(page).toHaveURL('/');
  expect(paths.join(' ')).not.toContain('gift-once');
  expect(calls).toEqual([{ token: 'gift-once' }]);
});

test('a change of purchase cannot spend the first token or revive a refund @critical-flow', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, {
    responses: {
      [statusPath]: purchase,
      '/api/cabinet/landing/purchase/order2': { ...purchase, auto_login_token: 'second' },
      '/api/cabinet/landing/purchase/refunded': { ...purchase, refunded: true, status: 'failed' },
    },
  });
  const calls: unknown[] = [];
  await page.route('**' + loginPath, (route) => {
    calls.push(route.request().postDataJSON());
    return route.fulfill({ status: 401, json: {} });
  });
  const switchOrder = async (token: string) =>
    page.evaluate((value) => {
      history.pushState(null, '', '/buy/success/' + value);
      dispatchEvent(new PopStateEvent('popstate'));
    }, token);
  await page.goto('/buy/success/order1');
  const move = page.getByRole('button', { name: 'Switch', exact: true });
  await expect(move).toBeVisible();
  await Promise.all([
    page.waitForResponse('**/api/cabinet/landing/purchase/order2'),
    switchOrder('order2'),
  ]);
  await move.click();
  await expect(page.getByRole('alert')).toContainText('One-time sign-in');
  expect(calls).toEqual([{ token: 'second' }]);
  await expect(move).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('refresh_token'))).toBe(
    'browser-test-refresh-token',
  );
  await switchOrder('refunded');
  await expect(page.getByRole('heading', { name: 'Payment refunded' })).toBeVisible();
  await expect(move).toHaveCount(0);
  expect(calls).toHaveLength(1);
});

test('a direct auto-login link also waits for consent and drops the token from the URL @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page);
  await page.goto('/auto-login?token=direct-once');
  const stay = page.getByRole('button', { name: 'Stay', exact: true });
  await expect(stay).toBeVisible();
  expect(page.url()).not.toContain('direct-once');
  await stay.click();
  await expect(page).toHaveURL('/');
  expect(apiRequests.filter((v) => v.includes(loginPath))).toEqual([]);
});

test('a guest follows a direct login link once @critical-flow', async ({ page }) => {
  await prepareGuestPage(page);
  const calls: unknown[] = [];
  await page.route('**' + loginPath, (route) => {
    calls.push(route.request().postDataJSON());
    return route.fulfill({ json: session });
  });
  await page.goto('/auto-login?token=direct-guest');
  await expect(page).toHaveURL('/');
  expect(calls).toEqual([{ token: 'direct-guest' }]);
});

test('holds the first token during a delayed profile restore without a cached user @critical-flow', async ({
  page,
}) => {
  await prepareGuestPage(page);
  await page.addInitScript(() => {
    sessionStorage.setItem('access_token', 'test.eyJleHAiOjQxMDI0NDQ4MDB9.owner');
    localStorage.setItem('refresh_token', 'mock-refresh');
  });
  let reads = 0;
  let automatic = 0;
  await page.route('**/api/cabinet/auth/me', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1300));
    return route.fulfill({ json: browserTestUser });
  });
  await page.route(`**${statusPath}`, (route) =>
    route.fulfill({ json: { ...purchase, auto_login_token: ++reads === 1 ? 'once' : null } }),
  );
  await page.route(`**${loginPath}`, (route) => {
    automatic++;
    return route.fulfill({ status: 401, json: {} });
  });
  await page.goto('/buy/success/order1');
  await expect(page.getByRole('button', { name: 'Switch', exact: true })).toBeVisible({
    timeout: 7000,
  });
  expect(automatic).toBe(0);
  expect(reads).toBe(1);
});
