import { expect, test, type Dialog, type Page } from '@playwright/test';
import type { UserListItem, UserSubscriptionInfo } from '../../src/api/adminUsers';
import {
  adminUserId,
  adminIdentity,
  makeSubscription,
  makeAdminUser,
  adminUserResponses,
  prepareAdminPage,
} from './adminUserFixture';

async function openSubscriptionTab(page: Page, subscription: UserSubscriptionInfo) {
  await page.goto(`/admin/users/${adminUserId}`);
  await expect(page.getByText('Browser Test Target', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Subscription', exact: true }).click();
  await expect(
    page.getByText(subscription.tariff_name ?? `#${subscription.id}`).first(),
  ).toBeVisible();
}

async function confirmOrdinarySubscriptionDelete(page: Page) {
  const deleteButton = page.getByRole('button', { name: 'Delete subscription', exact: true });
  const deleteButtonBox = await deleteButton.boundingBox();
  expect(deleteButtonBox?.width).toBeGreaterThanOrEqual(44);
  expect(deleteButtonBox?.height).toBeGreaterThanOrEqual(44);
  await deleteButton.click();
  const inlineConfirmation = page.getByRole('button', { name: 'Are you sure?', exact: true });
  await expect(inlineConfirmation).toBeVisible();
  await inlineConfirmation.click();
}

test('restarts admin user list at the first chunk after sorting by subscription end date @desktop-flow', async ({
  page,
}) => {
  const listRequests: URL[] = [];
  const users: UserListItem[] = Array.from({ length: 55 }, (_, index) => ({
    id: index + 1,
    telegram_id: 10_000 + index,
    username: `browser_user_${index + 1}`,
    first_name: `Browser ${index + 1}`,
    last_name: null,
    full_name: `Browser User ${index + 1}`,
    status: 'active',
    balance_kopeks: 0,
    balance_rubles: 0,
    created_at: '2026-08-01T00:00:00Z',
    last_activity: null,
    has_subscription: false,
    subscription_status: null,
    subscription_is_trial: false,
    subscription_end_date: null,
    tariff_id: null,
    tariff_name: null,
    traffic_used_gb: 0,
    traffic_limit_gb: 0,
    device_limit: 0,
    days_remaining: 0,
    promo_group_id: null,
    promo_group_name: null,
    total_spent_kopeks: 0,
    purchase_count: 0,
    has_restrictions: false,
    restriction_topup: false,
    restriction_subscription: false,
  }));
  const { unexpectedApiRequests } = await prepareAdminPage(page, ['users:read'], {
    '/api/cabinet/admin/tariffs': { tariffs: [], total: 0 },
    '/api/cabinet/admin/promo-groups': { items: [], total: 0, offset: 0, limit: 100 },
    '/api/cabinet/admin/campaigns': { campaigns: [], total: 0 },
    '/api/cabinet/admin/users/stats': {
      total_users: 55,
      active_users: 55,
      blocked_users: 0,
      new_today: 0,
      users_with_active_subscription: 0,
    },
  });
  await page.route('**/api/cabinet/admin/users**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== 'GET' || url.pathname !== '/api/cabinet/admin/users') {
      await route.fallback();
      return;
    }

    listRequests.push(url);
    const offset = Number(url.searchParams.get('offset') ?? 0);
    await route.fulfill({
      status: 200,
      json: {
        users: users.slice(offset, offset + 50),
        total: 55,
        offset,
        limit: 50,
      },
    });
  });

  await page.goto('/admin/users');
  await expect(page.getByText('Showing 50 of 55', { exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.getByText('Showing 55 of 55', { exact: true })).toBeVisible();
  expect(listRequests.some((url) => url.searchParams.get('offset') === '50')).toBe(true);

  await page.getByRole('combobox', { name: 'Sort' }).selectOption('expires');
  await expect
    .poll(() =>
      listRequests.find((url) => url.searchParams.get('sort_by') === 'subscription_end_date'),
    )
    .toBeTruthy();
  const sortedRequest = listRequests.find(
    (url) => url.searchParams.get('sort_by') === 'subscription_end_date',
  );
  expect(sortedRequest).toBeDefined();
  expect(sortedRequest?.searchParams.get('offset')).toBe('0');
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('deletes a trial subscription without force @desktop-flow', async ({ page }) => {
  const subscription = makeSubscription();
  const deleteRequests: URL[] = [];
  const { unexpectedApiRequests } = await prepareAdminPage(
    page,
    ['users:read', 'users:subscription'],
    adminUserResponses(subscription),
  );
  await page.route(
    `**/api/cabinet/admin/users/${adminUserId}/subscriptions/${subscription.id}**`,
    async (route) => {
      if (route.request().method() !== 'DELETE') {
        await route.fallback();
        return;
      }
      deleteRequests.push(new URL(route.request().url()));
      await route.fulfill({ status: 200, json: { status: 'deleted' } });
    },
  );

  await openSubscriptionTab(page, subscription);
  await confirmOrdinarySubscriptionDelete(page);

  await expect.poll(() => deleteRequests.length).toBe(1);
  expect(deleteRequests[0].searchParams.has('force')).toBe(false);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('forces paid subscription deletion only after a separate destructive confirmation @desktop-flow', async ({
  page,
}) => {
  const subscription = makeSubscription({
    id: 70_002,
    status: 'active',
    is_trial: false,
    tariff_id: 702,
    tariff_name: 'Local Paid Annual',
    end_date: '2027-08-01T00:00:00Z',
    days_remaining: 365,
    device_limit: 3,
  });
  const deleteRequests: URL[] = [];
  const flowEvents: string[] = [];
  let destructiveWarning = '';
  const { unexpectedApiRequests } = await prepareAdminPage(
    page,
    ['users:read', 'users:subscription'],
    adminUserResponses(subscription),
  );
  await page.route(
    `**/api/cabinet/admin/users/${adminUserId}/subscriptions/${subscription.id}**`,
    async (route) => {
      if (route.request().method() !== 'DELETE') {
        await route.fallback();
        return;
      }

      const url = new URL(route.request().url());
      deleteRequests.push(url);
      flowEvents.push('forced-delete');
      await route.fulfill({ status: 200, json: { status: 'deleted' } });
    },
  );

  await openSubscriptionTab(page, subscription);
  const destructiveDialog = new Promise<Dialog>((resolve) => {
    page.once('dialog', (dialog) => {
      destructiveWarning = dialog.message();
      flowEvents.push('destructive-shown');
      resolve(dialog);
    });
  });
  const clickDelete = page
    .getByRole('button', { name: 'Delete subscription', exact: true })
    .click();
  const confirmation = await destructiveDialog;
  expect(deleteRequests).toHaveLength(0);
  flowEvents.push('destructive-confirmed');
  await confirmation.accept();
  await clickDelete;

  await expect.poll(() => deleteRequests.length).toBe(1);
  expect(deleteRequests[0].searchParams.get('force')).toBe('true');
  expect(destructiveWarning).toContain('Local Paid Annual');
  expect(destructiveWarning).toContain('permanently deleted');
  expect(destructiveWarning).toContain('automatic payments');
  expect(flowEvents).toEqual(['destructive-shown', 'destructive-confirmed', 'forced-delete']);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('hides subscription deletion without the subscription permission @desktop-flow', async ({
  page,
}) => {
  const subscription = makeSubscription();
  const { unexpectedApiRequests } = await prepareAdminPage(
    page,
    ['users:read'],
    adminUserResponses(subscription),
  );

  await openSubscriptionTab(page, subscription);

  await expect(page.getByRole('button', { name: 'Delete subscription', exact: true })).toHaveCount(
    0,
  );
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('shows subscription deletion errors for conflict and missing records @desktop-flow', async ({
  page,
}) => {
  const subscription = makeSubscription();
  const statuses = [409, 404];
  const { unexpectedApiRequests } = await prepareAdminPage(
    page,
    ['users:read', 'users:subscription'],
    adminUserResponses(subscription),
  );
  await page.route(
    `**/api/cabinet/admin/users/${adminUserId}/subscriptions/${subscription.id}**`,
    async (route) => {
      if (route.request().method() !== 'DELETE') {
        await route.fallback();
        return;
      }

      const status = statuses.shift();
      if (status === 409) {
        await route.fulfill({
          status,
          json: { detail: 'Active subscription requires force deletion' },
        });
        return;
      }
      await route.fulfill({ status: status ?? 500, json: {} });
    },
  );

  await openSubscriptionTab(page, subscription);
  await confirmOrdinarySubscriptionDelete(page);
  await expect(page.getByText('Active subscription requires force deletion')).toBeVisible();

  await confirmOrdinarySubscriptionDelete(page);
  await expect(
    page.getByText('The subscription was not found or has already been deleted'),
  ).toBeVisible();
  expect(statuses).toEqual([]);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('connects traffic-only validation and sends the traffic payload @desktop-flow', async ({
  page,
}) => {
  let createPayload: Record<string, unknown> | undefined;
  const { unexpectedApiRequests } = await prepareAdminPage(
    page,
    ['promocodes:read', 'promocodes:create'],
    {
      '/api/cabinet/admin/promo-groups': { items: [], total: 0, limit: 100, offset: 0 },
      '/api/cabinet/admin/promocodes': { items: [], total: 0, limit: 100, offset: 0 },
    },
  );
  await page.route('**/api/cabinet/admin/promocodes', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }

    createPayload = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      status: 201,
      json: {
        id: 80_001,
        ...createPayload,
        balance_bonus_rubles: 0,
        current_uses: 0,
        uses_left: 1,
        is_valid: true,
        valid_from: '2026-08-23T00:00:00Z',
        tariff_id: null,
        tariff_name: null,
        created_by: adminIdentity.id,
        created_at: '2026-08-23T00:00:00Z',
        updated_at: '2026-08-23T00:00:00Z',
      },
    });
  });

  await page.goto('/admin/promocodes/create');
  await expect(page.getByRole('heading', { name: 'New promo code' })).toBeVisible();
  await page.getByRole('switch', { name: 'Balance bonus' }).click();
  await page.getByRole('switch', { name: 'Traffic' }).click();
  await page.locator('#pc-code').fill('traffic_only_25');

  const trafficInput = page.locator('#pc-traffic-gb');
  const saveButton = page.getByRole('button', { name: 'Save', exact: true });
  await expect(trafficInput).toHaveAttribute('aria-invalid', 'true');
  await expect(trafficInput).toHaveAttribute('aria-describedby', 'pc-traffic-gb-error');
  await expect(page.locator('#pc-traffic-gb-error')).toHaveText(
    'Traffic amount must be greater than 0',
  );
  await expect(saveButton).toBeDisabled();

  await trafficInput.fill('25');
  await expect(trafficInput).toHaveAttribute('aria-invalid', 'false');
  await expect(trafficInput).not.toHaveAttribute('aria-describedby', /.+/);
  await expect(page.locator('#pc-traffic-gb-error')).toHaveCount(0);
  await expect(saveButton).toBeEnabled();
  await saveButton.click();

  await expect(page).toHaveURL('/admin/promocodes');
  expect(createPayload).toMatchObject({
    code: 'TRAFFIC_ONLY_25',
    type: 'balance_and_days',
    traffic_gb: 25,
    balance_bonus_kopeks: 0,
    subscription_days: 0,
    promo_group_id: null,
  });
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('loads and updates traffic in an existing promocode @desktop-flow', async ({ page }) => {
  const promocodeId = 80_002;
  let updatePayload: Record<string, unknown> | undefined;
  const existingPromocode = {
    id: promocodeId,
    code: 'MIXED_TRAFFIC_20',
    type: 'balance_and_days',
    balance_bonus_kopeks: 10_000,
    balance_bonus_rubles: 100,
    subscription_days: 7,
    traffic_gb: 20,
    max_uses: 50,
    current_uses: 2,
    uses_left: 48,
    is_active: true,
    is_valid: true,
    first_purchase_only: false,
    valid_from: '2026-08-01T00:00:00Z',
    valid_until: null,
    promo_group_id: null,
    tariff_id: null,
    tariff_name: null,
    created_by: adminIdentity.id,
    created_at: '2026-08-01T00:00:00Z',
    updated_at: '2026-08-01T00:00:00Z',
    total_uses: 2,
    today_uses: 0,
    recent_uses: [],
  };
  const { unexpectedApiRequests } = await prepareAdminPage(
    page,
    ['promocodes:read', 'promocodes:edit'],
    {
      '/api/cabinet/admin/promo-groups': { items: [], total: 0, limit: 100, offset: 0 },
      '/api/cabinet/admin/promocodes': { items: [], total: 0, limit: 100, offset: 0 },
      [`/api/cabinet/admin/promocodes/${promocodeId}`]: existingPromocode,
    },
  );
  await page.route(`**/api/cabinet/admin/promocodes/${promocodeId}`, async (route) => {
    if (route.request().method() !== 'PATCH') {
      await route.fallback();
      return;
    }

    updatePayload = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ status: 200, json: { ...existingPromocode, ...updatePayload } });
  });

  await page.goto(`/admin/promocodes/${promocodeId}/edit`);
  await expect(page.getByRole('heading', { name: 'Edit promo code' })).toBeVisible();
  await expect(page.locator('#pc-code')).toHaveValue('MIXED_TRAFFIC_20');
  await expect(page.getByRole('switch', { name: 'Traffic' })).toBeChecked();
  await expect(page.locator('#pc-traffic-gb')).toHaveValue('20');

  await page.locator('#pc-traffic-gb').fill('35');
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await expect(page).toHaveURL('/admin/promocodes');
  expect(updatePayload).toMatchObject({
    code: 'MIXED_TRAFFIC_20',
    type: 'balance_and_days',
    traffic_gb: 35,
    balance_bonus_kopeks: 10_000,
    subscription_days: 7,
  });
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('uses managed usage, keeps raw counters separate and resets on selection @critical-flow', async ({
  page,
}) => {
  const sub = makeSubscription({
    tariff_name: 'Managed',
    traffic_accounting_mode: 'managed',
    traffic_remaining_gb: 0,
    traffic_limit_gb: 110,
    traffic_used_gb: 18.9,
    next_traffic_refresh_at: '2027-03-15T12:00:00Z',
  });
  const other = makeSubscription({
    id: 70002,
    tariff_id: 702,
    tariff_name: 'Legacy',
    traffic_limit_gb: 110,
    traffic_used_gb: 5,
  });
  const missing = makeSubscription({
    ...sub,
    id: 70003,
    tariff_id: 703,
    tariff_name: 'Missing',
    traffic_remaining_gb: null,
    next_traffic_refresh_at: null,
  });
  const path = `/api/cabinet/admin/users/${adminUserId}`;
  const responses = {
    ...adminUserResponses(other),
    ...adminUserResponses(missing),
    ...adminUserResponses(sub),
    [path]: { ...makeAdminUser(sub), subscriptions: [sub, other, missing] },
  };
  const { unexpectedApiRequests } = await prepareAdminPage(page, ['users:read'], responses);
  const ids: number[] = [];
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/cabinet/admin/users/*/panel-info**', async (route) => {
    const id = Number(new URL(route.request().url()).searchParams.get('subscription_id'));
    ids.push(id);
    if (id === other.id) await wait;
    await route.fulfill({
      json: {
        found: id !== missing.id,
        used_traffic_bytes: Math.round((id === other.id ? 12.3 : 68.9) * 1024 ** 3),
        lifetime_used_traffic_bytes: 0,
        traffic_limit_bytes: 110 * 1024 ** 3,
      },
    });
  });
  await openSubscriptionTab(page, sub);
  await page.getByText('Managed', { exact: true }).first().click();
  await expect(page.getByText('18.9 / 110 GB', { exact: true })).toBeVisible();
  await expect(page.getByText('Panel counter: 68.9 GB')).toBeVisible();
  const summary = page.getByLabel('Available traffic', { exact: true });
  await expect(summary).toContainText('0 MB');
  await expect(summary).toContainText('March');
  await page.getByText('Back to subscriptions').click();
  await page.getByText('Legacy', { exact: true }).click();
  await expect.poll(() => ids.includes(other.id)).toBe(true);
  await expect(page.getByText('68.9 / 110 GB', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Panel counter/)).toHaveCount(0);
  await expect(summary).toHaveCount(0);
  release();
  await expect(page.getByText('12.3 / 110 GB', { exact: true })).toBeVisible();
  await page.getByText('Back to subscriptions').click();
  await page.getByText('Missing', { exact: true }).click();
  await expect(summary).toContainText('—');
  await expect(summary).not.toContainText('March');
  await expect(page.getByText(/Panel counter/)).toHaveCount(0);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('admin creates an owned plan without reusing another subscription ID @desktop-flow', async ({
  page,
}) => {
  const sub = makeSubscription({ status: 'active', is_trial: false, tariff_name: 'Base' });
  const path = `/api/cabinet/admin/users/${adminUserId}`;
  await prepareAdminPage(page, ['users:read', 'users:subscription'], {
    ...adminUserResponses(sub),
    [path]: {
      ...makeAdminUser(sub),
      multi_tariff_enabled: true,
      subscriptions: [sub, { ...sub, id: 70002 }],
    },
    [`${path}/available-tariffs`]: { tariffs: [{ id: 701, name: 'Base' }], total: 1 },
  });
  const orders: unknown[] = [];
  await page.route(`**${path}/subscription`, (route) => {
    orders.push(route.request().postDataJSON());
    return route.fulfill({ json: { success: true } });
  });
  await openSubscriptionTab(page, sub);
  await expect(page.getByText('Base · #70002', { exact: true })).toBeVisible();
  await page.getByRole('combobox').selectOption('701');
  await page.getByRole('button', { name: 'Create subscription', exact: true }).click();
  await expect.poll(() => orders).toEqual([{ action: 'create', tariff_id: 701, days: 30 }]);
});
