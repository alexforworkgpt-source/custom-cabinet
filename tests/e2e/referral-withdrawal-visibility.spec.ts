import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';

const referralResponses = {
  '/api/cabinet/referral': {
    referral_code: 'ISSUE09',
    referral_link: 'https://example.test/r/ISSUE09',
    bot_referral_link: '',
    total_referrals: 1,
    active_referrals: 1,
    total_earnings_kopeks: 5000,
    total_earnings_rubles: 50,
    commission_percent: 10,
    available_balance_kopeks: 5000,
    available_balance_rubles: 50,
    withdrawn_kopeks: 0,
  },
  '/api/cabinet/referral/terms': {
    is_enabled: true,
    scheme: 'legacy',
    commission_percent: 10,
    minimum_topup_kopeks: 10000,
    minimum_topup_rubles: 100,
    first_topup_bonus_kopeks: 0,
    first_topup_bonus_rubles: 0,
    inviter_bonus_kopeks: 0,
    inviter_bonus_rubles: 0,
    max_commission_payments: 0,
    partner_section_visible: true,
  },
  '/api/cabinet/referral/list': { items: [], total: 0, page: 1, per_page: 10, pages: 1 },
  '/api/cabinet/referral/earnings': {
    items: [],
    total: 0,
    total_amount_kopeks: 0,
    total_amount_rubles: 0,
    total_days_granted: 0,
    page: 1,
    per_page: 10,
    pages: 1,
  },
  '/api/cabinet/referral/partner/status': { partner_status: 'none' },
  '/api/cabinet/referral/withdrawal/history': { items: [], total: 0 },
};

function mobileOnly(testInfo: TestInfo) {
  test.skip(
    !['mobile-320', 'mobile-375'].includes(testInfo.project.name),
    'Issue 09 verifies the requested 320px and 375px mobile widths',
  );
}

async function prepareReferral(page: Page, withdrawalEnabled: boolean) {
  return prepareAuthenticatedPage(page, {
    featureFlags: { referralEnabled: true },
    responses: {
      ...referralResponses,
      '/api/cabinet/referral/withdrawal/balance': {
        total_earned: 5000,
        referral_spent: 0,
        withdrawn: 0,
        pending: 0,
        earning_hold_days: 1,
        maturing_kopeks: 1000,
        available_referral: 5000,
        available_total: 5000,
        only_referral_mode: false,
        min_amount_kopeks: 100000,
        is_withdrawal_enabled: withdrawalEnabled,
        can_request: withdrawalEnabled,
        cannot_request_reason: withdrawalEnabled ? null : 'INTERNAL_WITHDRAWAL_DISABLED_DETAIL',
        requisites_text: '',
      },
    },
  });
}

async function expectNoHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
}

test('removes a disabled withdrawal without leaving an action or service reason', async ({
  page,
}, testInfo) => {
  mobileOnly(testInfo);
  const { apiRequests, unexpectedApiRequests } = await prepareReferral(page, false);

  await page.goto('/referral');
  await expect(page.getByRole('heading', { name: 'Referral Program' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Withdrawal' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Request Withdrawal' })).toHaveCount(0);
  await expect(page.getByText('INTERNAL_WITHDRAWAL_DISABLED_DETAIL')).toHaveCount(0);

  await page.getByRole('button', { name: 'Partner' }).click();
  await expect(
    page.getByText('Apply for the partner program to get higher commission rates.'),
  ).toBeVisible();
  await expect(page.getByText(/ability to withdraw your earnings/)).toHaveCount(0);

  expect(apiRequests.filter((request) => request.includes('/withdrawal/'))).toEqual([
    'GET /api/cabinet/referral/withdrawal/balance',
    'GET /api/cabinet/referral/withdrawal/history',
  ]);
  expect(apiRequests).not.toContain('POST /api/cabinet/referral/withdrawal/create');
  await expectNoHorizontalOverflow(page);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('keeps the enabled withdrawal action available without performing it', async ({
  page,
}, testInfo) => {
  mobileOnly(testInfo);
  const { apiRequests, unexpectedApiRequests } = await prepareReferral(page, true);

  await page.goto('/referral');
  const withdrawal = page.getByRole('button', { name: 'Withdrawal' });
  await expect(withdrawal).toBeVisible();
  await withdrawal.click();
  await expect(page.getByText(/1 day after accrual/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Request Withdrawal' })).toBeVisible();

  expect(apiRequests).not.toContain('POST /api/cabinet/referral/withdrawal/create');
  await expectNoHorizontalOverflow(page);
  expect([...unexpectedApiRequests]).toEqual([]);
});

async function openRequest(page: Page) {
  const result = await prepareAuthenticatedPage(page, {
    featureFlags: { referralEnabled: true },
    responses: {
      ...referralResponses,
      '/api/cabinet/referral/withdrawal/balance': {
        total_earned: 90000,
        referral_spent: 0,
        withdrawn: 0,
        pending: 21000,
        pending_held: 17000,
        available_referral: 63325,
        available_total: 63325,
        only_referral_mode: true,
        min_amount_kopeks: 10010,
        is_withdrawal_enabled: true,
        can_request: true,
        cannot_request_reason: null,
        requisites_text: '',
      },
    },
  });
  await page.goto('/referral/withdrawal/request');
  await expect(page.getByText(/Available for withdrawal: 6\.33/)).toBeVisible();
  return result;
}

test('withdrawal uses the API amount in rubles down to the last kopeck', async ({ page }) => {
  await openRequest(page);
  const amount = page.locator('#rw-amount');
  await expect(amount).toHaveAttribute('max', '633.25', { timeout: 2000 });
  await expect(amount).toHaveAttribute('min', '100.1');
  await expect(amount).toHaveAttribute('placeholder', /₽/);
  await amount.fill('633.25');
  expect(await amount.evaluate((el) => (el as HTMLInputElement).validity.valid)).toBe(true);
  await expect(amount).toHaveAccessibleDescription(/100.1/, { timeout: 1500 });
  await amount.fill('100.101');
  await expect(amount).toHaveAttribute('aria-invalid', 'true', { timeout: 1500 });
  await amount.fill('633.26');
  await expect(amount).toHaveAttribute('aria-invalid', 'true');
  expect(await amount.evaluate((el) => (el as HTMLInputElement).validity.rangeOverflow)).toBe(true);
});

test('a submitted withdrawal puts the amount on hold and refreshes the profile @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await openRequest(page);
  const posts: unknown[] = [];
  await page.route('**/api/cabinet/referral/withdrawal/create', async (route) => {
    posts.push(route.request().postDataJSON());
    await route.fulfill({ json: { id: 42, status: 'pending', amount_kopeks: 63325 } });
  });
  const userReads = () => apiRequests.filter((r) => r === 'GET /api/cabinet/auth/me').length;
  const initial = userReads();
  await expect(page.getByText(/The amount will be held/)).toBeVisible({ timeout: 2000 });
  await page.locator('#rw-amount').fill('633.25');
  await page.locator('#rw-payment-details').fill('Synthetic request');
  await page.getByRole('button', { name: 'Submit Request' }).click();
  await expect(page).toHaveURL('/referral');
  await expect(page.getByText('The amount is held until the request is decided')).toBeVisible();
  await expect.poll(userReads).toBeGreaterThan(initial);
  expect(posts).toEqual([{ amount_kopeks: 63325, payment_details: 'Synthetic request' }]);
  await expectNoHorizontalOverflow(page);
});

test('a failed withdrawal preserves the entered data without showing a hold', async ({ page }) => {
  await openRequest(page);
  let count = 0;
  await page.route('**/api/cabinet/referral/withdrawal/create', async (route) => {
    count++;
    await route.fulfill({ status: 400, json: { detail: 'Synthetic rejection' } });
  });
  await page.locator('#rw-amount').fill('240');
  await page.locator('#rw-payment-details').fill('Synthetic request');
  await page.getByRole('button', { name: 'Submit Request' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Synthetic rejection' })).toBeVisible();
  await expect(page.locator('#rw-amount')).toHaveValue('240');
  await expect(page.getByText('The amount is held until the request is decided')).toHaveCount(0);
  expect(count).toBe(1);
});
