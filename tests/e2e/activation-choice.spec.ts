import { test, expect, type Page } from '@playwright/test';
import { prepareGuestPage, browserTestUser, prepareAuthenticatedPage } from './cabinetTestHarness';

const gift = {
  is_gift: true,
  is_claimable: true,
  status: 'paid',
  tariff_name: 'Base',
  period_days: 30,
};
const path = '/buy/gift/gift1';
async function guest(page: Page) {
  await prepareGuestPage(page);
  await page.route('**/api/cabinet/landing/gift/gift1', (route) => route.fulfill({ json: gift }));
}
const email = 'guest@example.test';
async function claim(page: Page) {
  await page.goto(path);
  await page.getByRole('button', { name: 'Activate by email' }).click({ timeout: 6000 });
  await page.getByRole('textbox').fill(email);
  await page.getByRole('button', { name: 'Get my gift' }).click();
}
test('guest cancels and then chooses a copy for the original email @critical-flow', async ({
  page,
}) => {
  await guest(page);
  const calls: unknown[] = [];
  await page.route('**/api/cabinet/landing/gift/gift1/claim', (route) => {
    expect(route.request().headers().authorization).toBeUndefined();
    calls.push(route.request().postDataJSON());
    return calls.length < 3
      ? route.fulfill({
          status: 409,
          json: { detail: { code: 'tariff_choice_required', subscriptions: [] } },
        })
      : route.fulfill({ json: { status: 'delivered' } });
  });
  await claim(page);
  await expect(page.getByText(/latest expiry date/)).toBeVisible();
  await expect(page.getByRole('textbox')).toBeDisabled();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('textbox')).toHaveValue(email);
  const first = { email, ask_tariff_choice: true };
  expect(calls).toEqual([first]);
  await page.getByRole('button', { name: 'Get my gift' }).click();
  await page.getByRole('button', { name: 'As a separate subscription' }).dblclick();
  await expect(page.getByRole('heading', { name: 'Gift activated!' })).toBeVisible();
  expect(calls).toEqual([first, first, { ...first, as_copy: true }]);
});

async function login(page: Page) {
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email, { timeout: 6000 });
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('test-password');
  await page.locator('form').getByRole('button', { name: 'Login', exact: true }).click();
  await expect(page).toHaveURL(path);
}
const subscriptions = [21, 22].map((id) => ({ id, end_date: '2027-03-01T00:00:00Z' }));
test('required sign-in returns to this gift without activating and allows an exact choice @critical-flow', async ({
  page,
}) => {
  await guest(page);
  await page.route('**/auth/email/login', (route) =>
    route.fulfill({
      json: {
        user: browserTestUser,
        access_token: 'test.eyJleHAiOjQxMDI0NDQ4MDB9.owner',
        refresh_token: 'mock-refresh',
      },
    }),
  );
  await page.route('**/api/cabinet/landing/gift/gift1/claim', (route) =>
    route.fulfill({
      json: {
        account_login_required: true,
        auto_login_token: 'unexpected',
        subscription_url: 'hidden',
      },
    }),
  );
  const calls: unknown[] = [];
  await page.route('**/api/cabinet/gift/activate', (route) => {
    expect(route.request().headers().authorization).toMatch(/^Bearer /);
    calls.push(route.request().postDataJSON());
    return calls.length === 1
      ? route.fulfill({
          status: 409,
          json: { detail: { code: 'tariff_choice_required', subscriptions } },
        })
      : route.fulfill({ json: { tariff_name: 'Base', period_days: 30 } });
  });
  await claim(page);
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByText('hidden')).toHaveCount(0);
  await login(page);
  const activate = page.getByRole('button', { name: 'Activate the gift', exact: true });
  await expect(activate).toBeVisible();
  expect(calls).toEqual([]);
  await activate.click();
  await expect(page.getByRole('button', { name: /#21/ })).toBeVisible();
  await page.getByRole('button', { name: /#22/ }).dblclick();
  await expect(page.getByRole('heading', { name: 'Gift activated!' })).toBeVisible();
  const first = { ask_tariff_choice: true, code: 'gift1' };
  expect(calls).toEqual([first, { ...first, target_subscription_id: 22 }]);
});

test('guest may sign in for an exact choice and return through a social callback @critical-flow', async ({
  page,
}) => {
  await guest(page);
  await page.route('**/auth/oauth/google/callback', (route) =>
    route.fulfill({
      json: {
        user: browserTestUser,
        access_token: 'test.eyJleHAiOjQxMDI0NDQ4MDB9.owner',
        refresh_token: 'mock-refresh',
      },
    }),
  );
  await page.route('**/api/cabinet/landing/gift/gift1/claim', (route) =>
    route.fulfill({
      status: 409,
      json: { detail: { code: 'tariff_choice_required', subscriptions } },
    }),
  );
  await claim(page);
  await expect(page.getByText(/latest expiry date/)).toBeVisible();
  await expect(page.getByText(/#2[12]/)).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Sign in to choose a subscription' })
    .click({ timeout: 3000 });
  await expect(page).toHaveURL('/login');
  await page.evaluate(() => {
    sessionStorage.setItem('oauth_state', 'synthetic');
    sessionStorage.setItem('oauth_provider', 'google');
  });
  await page.goto('/auth/oauth/callback?code=mock&state=synthetic');
  await expect(page).toHaveURL(path);
  await expect(page.getByRole('button', { name: 'Activate the gift', exact: true })).toBeEnabled();
});

test('gift code keeps its value through cancel, then activates a copy once @critical-flow', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, {
    featureFlags: { giftEnabled: true },
    responses: {
      '/api/cabinet/branding/gift-enabled': { enabled: true },
      '/api/cabinet/gift/config': { is_enabled: true, tariffs: [] },
    },
  });
  const calls: unknown[] = [];
  await page.route('**/api/cabinet/gift/activate', (route) => {
    calls.push(route.request().postDataJSON());
    return calls.length < 3
      ? route.fulfill({
          status: 409,
          json: { detail: { code: 'tariff_choice_required', subscriptions } },
        })
      : route.fulfill({ json: { tariff_name: 'Base', period_days: 30 } });
  });
  await page.goto('/gift?tab=activate&code=GIFT-xyz');
  const submit = page.getByRole('button', { name: 'Activate gift', exact: true });
  await submit.click({ timeout: 6000 });
  await expect(page.getByRole('button', { name: /#21/ })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Enter gift code' })).toHaveValue('xyz');
  expect(calls).toHaveLength(1);
  await submit.click();
  await page.getByRole('button', { name: 'As a separate subscription' }).dblclick();
  await expect(page.getByRole('heading', { name: 'Gift activated!' })).toBeVisible();
  const first = { ask_tariff_choice: true, code: 'xyz' };
  expect(calls).toEqual([first, first, { ...first, as_copy: true }]);
});

test('refunded gift is never claimable even if an old claim flag remains @critical-flow', async ({
  page,
}) => {
  await guest(page);
  await page.route('**/api/cabinet/landing/gift/gift1', (route) =>
    route.fulfill({ json: { ...gift, refunded: true, status: 'failed' } }),
  );
  await page.goto(path);
  await expect(page.getByText('Payment refunded', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Activate by email' })).toHaveCount(0);
});

test('claim post reports refund while the page is open @critical-flow', async ({ page }) => {
  await guest(page);
  await page.route('**/api/cabinet/landing/gift/gift1/claim', (route) =>
    route.fulfill({ status: 409, json: { detail: { code: 'purchase_refunded' } } }),
  );
  await claim(page);
  await expect(page.getByText('Payment refunded', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Get my gift' })).toHaveCount(0);
});

test('signed recipient cannot retry after refund @critical-flow', async ({ page }) => {
  await prepareAuthenticatedPage(page, { responses: { '/api/cabinet/landing/gift/gift1': gift } });
  await page.route('**/api/cabinet/gift/activate', (route) =>
    route.fulfill({ status: 409, json: { detail: { code: 'purchase_refunded' } } }),
  );
  await page.goto(path);
  const activate = page.getByRole('button', { name: 'Activate the gift', exact: true });
  await activate.click();
  await expect(page.getByText('Payment refunded', { exact: true })).toBeVisible();
  await expect(activate).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Activate by email' })).toHaveCount(0);
});

test('login refusal takes priority over an open public choice @critical-flow', async ({ page }) => {
  await guest(page);
  let sent = 0;
  await page.route('**/api/cabinet/landing/gift/gift1/claim', (route) =>
    ++sent === 1
      ? route.fulfill({
          status: 409,
          json: { detail: { code: 'tariff_choice_required', subscriptions: [] } },
        })
      : route.fulfill({ status: 403, json: { detail: { code: 'account_login_required' } } }),
  );
  await claim(page);
  await page.getByRole('button', { name: 'Add to the existing subscription' }).click();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Get my gift' })).toHaveCount(0);
  expect(sent).toBe(2);
});

test('switching gift tabs keeps an in-flight activation and the terminal refund @critical-flow', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, {
    featureFlags: { giftEnabled: true },
    responses: {
      '/api/cabinet/branding/gift-enabled': { enabled: true },
      '/api/cabinet/gift/config': { is_enabled: true, tariffs: [] },
      '/api/cabinet/gift/received': [],
      '/api/cabinet/gift/sent': [],
    },
  });
  let calls = 0;
  const { promise: pending, resolve: release } = Promise.withResolvers<void>();
  await page.route('**/api/cabinet/gift/activate', async (route) => {
    calls++;
    await pending;
    return route.fulfill({ status: 409, json: { detail: { code: 'purchase_refunded' } } });
  });
  await page.goto('/gift?tab=activate&code=GIFT-xyz');
  const submit = page.getByRole('button', { name: 'Activate gift', exact: true });
  const back = async () => {
    await page.getByRole('tab', { name: 'My Gifts' }).click();
    await expect(page.locator('#tabpanel-myGifts')).toBeVisible();
    await page.getByRole('tab', { name: 'Activate', exact: true }).click();
    await expect(page.locator('#tabpanel-activate')).toBeVisible();
  };
  await submit.click();
  await expect.poll(() => calls).toBe(1);
  try {
    await back();
    await expect(page.getByRole('textbox', { name: 'Enter gift code' })).toBeDisabled({
      timeout: 2000,
    });
  } finally {
    release();
  }
  await expect(page.getByText(/payment was refunded/i)).toBeVisible();
  await back();
  await expect(submit).toBeDisabled();
  expect(calls).toBe(1);
});

test('gift account actions keep mobile touch targets @critical-flow', async ({ page }) => {
  await prepareAuthenticatedPage(page, { responses: { '/api/cabinet/landing/gift/gift1': gift } });
  await page.route('**/api/cabinet/gift/activate', (route) =>
    route.fulfill({ json: { status: 'delivered' } }),
  );
  await page.goto(path);
  const activate = page.getByRole('button', { name: 'Activate the gift', exact: true });
  await expect(activate).toBeVisible();
  expect(await activate.evaluate((el) => el.offsetHeight)).toBeGreaterThanOrEqual(44);
  await activate.click();
  const done = page.getByRole('button', { name: 'Go to Cabinet', exact: true });
  await expect(done).toBeVisible();
  expect(await done.evaluate((el) => el.offsetHeight)).toBeGreaterThanOrEqual(44);
});

test('completing a gift keeps the form available for another code after switching tabs @critical-flow', async ({
  page,
}) => {
  const codes: string[] = [];
  await prepareAuthenticatedPage(page, {
    featureFlags: { giftEnabled: true },
    responses: {
      '/api/cabinet/branding/gift-enabled': { enabled: true },
      '/api/cabinet/gift/config': { is_enabled: true, tariffs: [] },
      '/api/cabinet/gift/received': [],
      '/api/cabinet/gift/sent': [],
    },
  });
  await page.route('**/api/cabinet/gift/activate', (route) => {
    codes.push(route.request().postDataJSON().code);
    return route.fulfill({ json: { status: 'delivered', tariff_name: 'Base', period_days: 30 } });
  });
  await page.goto('/gift?tab=activate&code=GIFT-first');
  const activate = page.getByRole('button', { name: 'Activate gift', exact: true });
  const success = page.getByRole('heading', { name: 'Gift activated!' });
  await activate.click();
  await expect(success).toBeVisible();
  await page.getByRole('tab', { name: 'My Gifts' }).click();
  await expect(page.locator('#tabpanel-myGifts')).toBeVisible();
  await page.getByRole('tab', { name: 'Activate', exact: true }).click();
  const input = page.getByRole('textbox', { name: 'Enter gift code' });
  await expect(input).toHaveValue('');
  await input.fill('first');
  await expect(activate).toBeDisabled();
  await input.fill('second');
  await activate.click();
  await expect(success).toBeVisible();
  expect(codes).toEqual(['first', 'second']);
});
