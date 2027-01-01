import { expect, test } from '@playwright/test';
import type { AdminAward } from '../../src/api/raffles';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
import { adminRaffleResponses } from './adminRaffleFixture';

const base = '/api/cabinet/admin/raffles/8';
const participant = {
  user_id: 45,
  display_name: 'Private test name',
  username: 'private_test_user',
  tickets_total: 3,
  tickets_by_status: { active: 3 },
  awarded_amount_kopeks: 10000,
  has_profile: true,
  profile_url: '/admin/users/45',
  profile: {
    first_name: 'Private test',
    last_name: 'Person',
    middle_name: null,
    phone: '+10000000000',
    telegram_username: null,
    whatsapp: null,
    preferred_contact: 'phone',
    pd_consent_at: null,
  },
  contact_links: { phone: 'tel:+10000000000' },
};

test('read-only staff can see participant tickets without personal data or export', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      ...adminRaffleResponses(['raffle:read']),
      [base + '/participants']: {
        items: [participant],
        total: 1,
        page: 1,
        limit: 50,
        include_pii: true,
      },
    },
  });
  await page.goto('/admin/raffles/8/participants');
  await expect(page.getByText('#45', { exact: true })).toBeVisible();
  expect(await page.locator('main').innerText()).not.toContain('Private test');
  expect(await page.locator('main').innerText()).not.toContain('+10000000000');
  await expect(page.getByRole('link', { name: /#45/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /CSV|XLSX/i })).toHaveCount(0);
  expect(apiRequests.filter((request) => request.includes('/export'))).toEqual([]);
});

test('PII staff can download API CSV and XLSX, and pagination belongs to this raffle', async ({
  page,
}) => {
  const exported: string[] = [];
  const pages: string[] = [];
  await prepareAuthenticatedPage(page, {
    responses: adminRaffleResponses(['raffle:read', 'raffle:pii', 'users:read']),
  });
  await page.route('**/api/cabinet/admin/raffles/8/participants**', (route) => {
    const url = new URL(route.request().url());
    const pageNo = url.searchParams.get('page') ?? '1';
    pages.push(pageNo);
    return route.fulfill({
      json: {
        items: pageNo === '1' ? [participant] : [],
        total: 51,
        page: Number(pageNo),
        limit: 50,
        include_pii: true,
      },
    });
  });
  await page.route('**/api/cabinet/admin/raffles/8/export**', (route) => {
    const url = new URL(route.request().url());
    exported.push(url.searchParams.get('kind') + ':' + url.searchParams.get('format'));
    return route.fulfill({ body: 'synthetic API file', contentType: 'application/octet-stream' });
  });
  await page.goto('/admin/raffles/8/participants');
  await expect(page.getByText('+10000000000', { exact: true })).toBeVisible();
  for (const format of ['CSV', 'XLSX']) {
    const downloaded = page.waitForEvent('download');
    await page.getByRole('button', { name: format + ': participants', exact: true }).click();
    const file = await downloaded;
    expect(file.suggestedFilename()).toMatch(
      new RegExp('^raffle-8-participants-.*\\.' + format.toLowerCase() + '$'),
    );
    expect(await file.failure()).toBeNull();
  }
  expect(exported).toEqual(['participants:csv', 'participants:xlsx']);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('No participants')).toBeVisible();
  expect(pages).toEqual(['1', '2']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('accrual annulment requires confirmation and reports the server result', async ({ page }) => {
  const award: AdminAward = {
    id: 9,
    user_id: 45,
    source_kind: 'transaction',
    source_key: 'demo',
    transaction_id: 1,
    guest_purchase_id: null,
    payment_method: 'yookassa',
    amount_kopeks: 10000,
    paid_at: '2027-01-01T10:00:00Z',
    threshold_min_kopeks: 5000,
    tickets_count: 2,
    status: 'active',
    annulled_at: null,
    annul_reason: null,
    created_at: null,
  };
  let current = award;
  const posts: unknown[] = [];
  await prepareAuthenticatedPage(page, {
    responses: adminRaffleResponses(['raffle:read', 'raffle:edit']),
  });
  await page.route('**/api/cabinet/admin/raffles/8/accruals**', async (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: { items: [current], total: 1, page: 1, limit: 50 } });
    posts.push(route.request().postDataJSON());
    if (posts.length === 1) return route.fulfill({ status: 403, json: { detail: 'forbidden' } });
    current = { ...award, status: 'annulled', annul_reason: 'payment_refund' };
    return route.fulfill({
      json: { awards_annulled: 1, tickets_annulled: 2, winners_revoked: [3] },
    });
  });
  await page.goto('/admin/raffles/8/accruals');
  await page
    .getByRole('combobox', { name: 'Annulment reason', exact: true })
    .selectOption('payment_refund');
  const button = page.getByRole('button', { name: 'Annul', exact: true });
  page.once('dialog', (dialog) => dialog.dismiss());
  await button.click();
  expect(posts).toHaveLength(0);
  page.once('dialog', (dialog) => dialog.accept());
  await button.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(button).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await button.click();
  await expect(page.getByRole('status')).toContainText('Tickets annulled: 2, wins revoked: 1');
  await expect(button).toHaveCount(0);
  expect(posts).toEqual([{ reason: 'payment_refund' }, { reason: 'payment_refund' }]);
});

test('stats and direct admin routes use their own read permission', async ({ page }) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      ...adminRaffleResponses(['raffle:read']),
      [base + '/stats']: {
        raffle_id: 8,
        participants_count: 1,
        tickets_by_status: { active: 3 },
        tickets_total: 3,
        real_payments_total_kopeks: 10000,
        real_payments_count: 1,
        awarded_amount_kopeks: 10000,
        awards_by_status: { active: { count: 1, amount_kopeks: 10000 } },
        by_method: [{ payment_method: 'yookassa', count: 1, amount_kopeks: 10000 }],
        daily: [],
      },
    },
  });
  await page.goto('/admin/raffles/8/stats');
  await expect(page.getByText('YooKassa', { exact: true })).toBeVisible();
  expect(apiRequests.filter((request) => request.includes(base))).toEqual([
    'GET ' + base,
    'GET ' + base + '/stats',
  ]);
  await expect(page.getByRole('link', { name: 'Statistics', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('direct stats, participants and accruals routes reject users without raffle read', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: adminRaffleResponses(['raffle:edit', 'raffle:pii']),
  });
  for (const sub of ['stats', 'participants', 'accruals']) {
    await page.goto('/admin/raffles/8/' + sub);
    await expect(page).toHaveURL(/\/admin$/);
  }
  expect(apiRequests.filter((request) => request.includes(base))).toEqual([]);
});

test('annulment stays locked until the last page is refreshed and returns to a valid page', async ({
  page,
}) => {
  const award: AdminAward = {
    id: 9,
    user_id: 45,
    source_kind: 'transaction',
    source_key: 'last-page-demo',
    transaction_id: 1,
    guest_purchase_id: null,
    payment_method: 'yookassa',
    amount_kopeks: 10000,
    paid_at: null,
    threshold_min_kopeks: 5000,
    tickets_count: 2,
    status: 'active',
    annulled_at: null,
    annul_reason: null,
    created_at: null,
  };
  let annulled = false;
  let refreshing = false;
  let finish!: () => void;
  const refresh = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await prepareAuthenticatedPage(page, {
    responses: adminRaffleResponses(['raffle:read', 'raffle:edit']),
  });
  await page.route('**/api/cabinet/admin/raffles/8/accruals**', async (route) => {
    if (route.request().method() === 'POST') {
      annulled = true;
      return route.fulfill({
        json: { awards_annulled: 1, tickets_annulled: 2, winners_revoked: [] },
      });
    }
    const p = Number(new URL(route.request().url()).searchParams.get('page') ?? 1);
    if (annulled && p === 2) {
      refreshing = true;
      await refresh;
    }
    return route.fulfill({
      json: {
        items:
          p === 1 ? [{ ...award, id: 1, source_key: 'first-page-demo' }] : annulled ? [] : [award],
        total: annulled ? 50 : 51,
        page: p,
        limit: 50,
      },
    });
  });
  await page.goto('/admin/raffles/8/accruals');
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('active');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('last-page-demo')).toBeVisible();
  const button = page.getByRole('button', { name: 'Annul', exact: true });
  page.once('dialog', (dialog) => dialog.accept());
  await button.click();
  try {
    await expect.poll(() => refreshing).toBe(true);
    await expect(button).toBeDisabled();
  } finally {
    finish();
  }
  await expect(page.getByText('first-page-demo')).toBeVisible();
});

test('annulment lock survives leaving the accruals page and returning before the POST finishes', async ({
  page,
}) => {
  const award: AdminAward = {
    id: 9,
    user_id: 45,
    source_kind: 'transaction',
    source_key: 'demo',
    transaction_id: 1,
    guest_purchase_id: null,
    payment_method: 'yookassa',
    amount_kopeks: 10000,
    paid_at: null,
    threshold_min_kopeks: 5000,
    tickets_count: 2,
    status: 'active',
    annulled_at: null,
    annul_reason: null,
    created_at: null,
  };
  let current = award;
  let posts = 0;
  let finish!: () => void;
  const response = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await prepareAuthenticatedPage(page, {
    responses: {
      ...adminRaffleResponses(['raffle:read', 'raffle:edit']),
      [base + '/stats']: {
        raffle_id: 8,
        participants_count: 1,
        tickets_by_status: { active: 3 },
        tickets_total: 3,
        real_payments_total_kopeks: 10000,
        real_payments_count: 1,
        awarded_amount_kopeks: 10000,
        awards_by_status: {},
        by_method: [],
        daily: [],
      },
    },
  });
  await page.route('**/api/cabinet/admin/raffles/8/accruals**', async (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: { items: [current], total: 1, page: 1, limit: 50 } });
    posts++;
    await response;
    current = { ...award, status: 'annulled' };
    return route.fulfill({
      json: { awards_annulled: 1, tickets_annulled: 2, winners_revoked: [] },
    });
  });
  await page.goto('/admin/raffles/8/accruals');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Annul', exact: true }).click();
  try {
    await expect.poll(() => posts).toBe(1);
    await page.getByRole('link', { name: 'Statistics', exact: true }).click();
    await expect(page).toHaveURL(/\/stats$/);
    await page.getByRole('link', { name: 'Accruals', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Annul', exact: true })).toBeDisabled();
  } finally {
    finish();
  }
  await expect(page.getByRole('button', { name: 'Annul', exact: true })).toHaveCount(0);
  expect(posts).toBe(1);
});
