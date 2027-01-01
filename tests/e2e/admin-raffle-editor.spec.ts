import { expect, test } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
import { adminRaffle, adminRaffleResponses } from './adminRaffleFixture';

test('editor sends changed fields and version, and reloads a conflicting version', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, {
    responses: adminRaffleResponses(['raffle:read', 'raffle:edit']),
  });
  const patches: unknown[] = [];
  let current = adminRaffle;
  await page.route('**/api/cabinet/admin/raffles/8', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: current });
    patches.push(route.request().postDataJSON());
    if (patches.length === 1) {
      current = {
        ...current,
        version: 4,
        title: 'Other editor',
        title_i18n: { ru: 'Other editor' },
      };
      return route.fulfill({ status: 409, json: { detail: { code: 'version_mismatch' } } });
    }
    current = { ...current, ...route.request().postDataJSON(), version: 5 };
    return route.fulfill({ json: current });
  });
  await page.goto('/admin/raffles/8');
  await page.getByLabel(/Raffle time zone/).fill('UTC');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('changed in another tab');
  await expect(page.getByRole('heading', { name: 'Other editor' })).toBeVisible();
  expect(patches).toEqual([
    {
      timezone: 'UTC',
      accrual_starts_at: '2027-01-01T13:00',
      accrual_ends_at: '2027-01-03T13:00',
      draw_at: '2027-01-04T13:00',
      version: 3,
    },
  ]);
  await page.getByLabel(/Raffle time zone/).fill('UTC');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => patches.length).toBe(2);
  expect(patches[1]).toEqual({ ...(patches[0] as object), version: 4 });
  expect(patches[1]).not.toHaveProperty('title_i18n');
});

test('creates a draft after complete dates and validates ticket limits', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-01T10:00:00Z'));
  await prepareAuthenticatedPage(page, {
    responses: adminRaffleResponses(['raffle:read', 'raffle:edit']),
  });
  const posts: unknown[] = [];
  await page.route('**/api/cabinet/admin/raffles', async (route) => {
    if (route.request().method() === 'POST') {
      posts.push(route.request().postDataJSON());
      await route.fulfill({ json: adminRaffle });
    } else {
      await route.fulfill({ json: { items: [adminRaffle], total: 1, page: 1, limit: 50 } });
    }
  });
  await page.goto('/admin/raffles/create');
  await page.getByRole('button', { name: 'Create draft' }).click();
  await expect(page.getByRole('alert')).toContainText('Enter a title');
  await page.getByRole('textbox', { name: 'Title (ru)' }).fill('Winter raffle');
  for (const [label, day] of [
    ['Accrual start', 1],
    ['Accrual end', 3],
    ['Broadcast', 4],
  ] as const) {
    await page.getByRole('button', { name: new RegExp('^' + label + ':') }).click();
    await page
      .getByRole('button', { name: new RegExp('January ' + day + '(?:st|rd|th), 2027') })
      .click();
  }
  const limit = page.getByLabel(/Ticket limit per participant/);
  await limit.fill('1000001');
  await page.getByRole('button', { name: 'Create draft' }).click();
  await expect(page.getByRole('alert')).toContainText('1,000,000');
  expect(posts).toHaveLength(0);
  await limit.fill('1000000');
  await page.getByRole('button', { name: 'Create draft' }).click();
  await expect(page).toHaveURL(/\/admin\/raffles\/8$/);
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({
    title_i18n: { ru: 'Winter raffle' },
    max_tickets_per_user: 1000000,
    accrual_starts_at: '2027-01-01T00:00',
    accrual_ends_at: '2027-01-03T23:59',
    draw_at: '2027-01-04T20:00',
    one_prize_per_user: true,
  });
  expect(posts[0]).not.toHaveProperty('version');
});

test('edits ticket thresholds, prizes and notifications with the existing API', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, {
    responses: adminRaffleResponses(['raffle:read', 'raffle:edit']),
  });
  const writes: { path: string; data: unknown }[] = [];
  let current = adminRaffle;
  await page.route('**/api/cabinet/admin/raffles/8**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (method === 'GET') return route.fulfill({ json: current });
    const data = route.request().postDataJSON();
    writes.push({ path, data });
    if (path.endsWith('/notifications/test')) return route.fulfill({ json: { telegram: 'ok' } });
    if (path.endsWith('/thresholds')) current = { ...current, thresholds: data.items };
    if (path.endsWith('/prizes')) current = { ...current, prizes: data.items };
    if (path.endsWith('/notifications')) current = { ...current, notification_rules: data.items };
    current = { ...current, version: current.version + 1 };
    await route.fulfill({ json: current });
  });
  await page.goto('/admin/raffles/8');
  await page.getByRole('button', { name: 'Tickets', exact: true }).click();
  await page.getByRole('button', { name: 'Add threshold' }).click();
  await page.getByLabel('Threshold 1 amount').fill('100.50');
  await page.getByLabel('Threshold 1 tickets').fill('2');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved');
  await page.getByRole('button', { name: 'Prizes', exact: true }).click();
  await page.getByRole('button', { name: 'Add prize' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Enter the prize title');
  await page.getByLabel('Title (ru)').fill('Synthetic prize');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved');
  await page.getByRole('button', { name: 'Notifications', exact: true }).click();
  await page.getByRole('button', { name: 'Add reminder' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved');
  await page.getByRole('button', { name: 'Send to me' }).click();
  await expect(page.getByText('telegram: ok')).toBeVisible();
  expect(writes).toEqual([
    {
      path: '/api/cabinet/admin/raffles/8/thresholds',
      data: { items: [{ min_amount_kopeks: 10050, tickets: 2 }] },
    },
    {
      path: '/api/cabinet/admin/raffles/8/prizes',
      data: {
        items: [{ title_i18n: { ru: 'Synthetic prize' }, description_i18n: {}, quantity: 1 }],
      },
    },
    {
      path: '/api/cabinet/admin/raffles/8/notifications',
      data: {
        items: [
          {
            event_key: 'reminder',
            offset_days: 5,
            send_time: '12:00',
            enabled: true,
            channel_telegram: true,
            channel_email: true,
            text_i18n: null,
          },
        ],
      },
    },
    {
      path: '/api/cabinet/admin/raffles/8/notifications/test',
      data: { event_key: 'reminder', offset_days: 5 },
    },
  ]);
});

test('updates banner and winner limit, rejects zero and can clear an existing ticket cap', async ({
  page,
}) => {
  const responses = adminRaffleResponses(['raffle:read', 'raffle:edit']);
  let current = { ...adminRaffle, max_tickets_per_user: 1 };
  await prepareAuthenticatedPage(page, {
    responses: { ...responses, '/api/cabinet/admin/raffles/8': current },
  });
  const patches: unknown[] = [];
  let uploads = 0;
  await page.route('**/api/cabinet/admin/raffles/media/upload', async (route) => {
    expect(route.request().method()).toBe('POST');
    uploads++;
    await route.fulfill({
      json: {
        banner_media_path: '/uploads/images/banner.png',
        url: 'data:image/png;base64,iVBORw0KGgo=',
      },
    });
  });
  await page.route('**/api/cabinet/admin/raffles/8', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: current });
    const data = route.request().postDataJSON();
    patches.push(data);
    current = { ...current, ...data, version: 4 };
    await route.fulfill({ json: current });
  });
  await page.goto('/admin/raffles/8');
  const limit = page.getByLabel(/Ticket limit per participant/);
  await expect(limit).toHaveValue('1');
  await limit.fill('0');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('1,000,000');
  expect(patches).toEqual([]);
  await limit.fill('');
  await page.getByRole('switch', { name: 'At most one prize per participant' }).click();
  await page.locator('input[type=file]').setInputFiles({
    name: 'synthetic.png',
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgo=', 'base64'),
  });
  await expect(page.getByRole('button', { name: 'Remove banner' })).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved');
  expect(uploads).toBe(1);
  expect(patches).toEqual([
    {
      version: 3,
      max_tickets_per_user: null,
      one_prize_per_user: false,
      banner_media_path: '/uploads/images/banner.png',
    },
  ]);
});

test('all three selected dates remain readable on narrow screens', async ({ page }) => {
  await prepareAuthenticatedPage(page, {
    responses: adminRaffleResponses(['raffle:read', 'raffle:edit']),
  });
  await page.goto('/admin/raffles/8');
  const dates = page.getByRole('button', { name: /^(Accrual start|Accrual end|Broadcast):/ });
  await expect(dates).toHaveCount(3);
  const clipped = await dates.evaluateAll((buttons) =>
    buttons.some((button) => {
      const text = button.querySelector('span');
      return !!text && text.scrollWidth > text.clientWidth;
    }),
  );
  expect(clipped).toBe(false);
});

test('invalid negative, decimal and nonnumeric ticket caps are rejected before writes', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: adminRaffleResponses(['raffle:read', 'raffle:edit']),
  });
  await page.goto('/admin/raffles/8');
  const limit = page.getByLabel(/Ticket limit per participant/);
  for (const value of ['-1', '1.5', 'abc']) {
    await limit.fill(value);
    await expect(limit).toHaveValue(value);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('1,000,000');
  }
  expect(apiRequests.filter((request) => request.startsWith('PATCH '))).toEqual([]);
});

test('banner preview follows the unsaved draft through editor tabs', async ({ page }) => {
  await prepareAuthenticatedPage(page, {
    responses: adminRaffleResponses(['raffle:read', 'raffle:edit']),
  });
  await page.route('**/api/cabinet/admin/raffles/media/upload', (route) =>
    route.fulfill({
      json: {
        banner_media_path: '/uploads/images/banner.png',
        url: 'data:image/png;base64,iVBORw0KGgo=',
      },
    }),
  );
  await page.goto('/admin/raffles/8');
  await page.locator('input[type=file]').setInputFiles({
    name: 'synthetic.png',
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgo=', 'base64'),
  });
  const preview = page.locator('img[src^="data:image/png"]');
  await expect(preview).toBeVisible();
  await page.getByRole('button', { name: 'Tickets', exact: true }).click();
  await page.getByRole('button', { name: 'General', exact: true }).click();
  await expect(preview).toBeVisible();
  await page.getByRole('button', { name: 'Remove banner' }).click();
  await page.getByRole('button', { name: 'Tickets', exact: true }).click();
  await page.getByRole('button', { name: 'General', exact: true }).click();
  await expect(preview).toHaveCount(0);
});

test('malformed raffle routes do not leave a permanent loader or issue a request', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: adminRaffleResponses(['raffle:read', 'raffle:edit']),
  });
  for (const sub of ['', '/stats', '/participants', '/accruals']) {
    await page.goto('/admin/raffles/not-a-number' + sub);
    await expect(page.getByRole('alert')).toContainText('Could not load data');
    await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  }
  expect(apiRequests.filter((request) => request.includes('/admin/raffles/NaN'))).toEqual([]);
});

test('test notification prevents switching tabs until the request finishes', async ({ page }) => {
  const current = {
    ...adminRaffle,
    notification_rules: [
      {
        event_key: 'reminder',
        offset_days: 5,
        send_time: '12:00',
        enabled: true,
        channel_telegram: true,
        channel_email: true,
        text_i18n: null,
      },
    ],
  };
  await prepareAuthenticatedPage(page, {
    responses: {
      ...adminRaffleResponses(['raffle:read', 'raffle:edit']),
      '/api/cabinet/admin/raffles/8': current,
    },
  });
  let requested = false;
  let finish!: () => void;
  const response = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route('**/api/cabinet/admin/raffles/8/notifications/test', async (route) => {
    requested = true;
    await response;
    await route.fulfill({ json: { telegram: 'ok' } });
  });
  await page.goto('/admin/raffles/8');
  await page.getByRole('button', { name: 'Notifications', exact: true }).click();
  await page.getByRole('button', { name: 'Send to me' }).click();
  try {
    await expect.poll(() => requested).toBe(true);
    await expect(page.getByRole('button', { name: 'Tickets', exact: true })).toBeDisabled();
  } finally {
    finish();
  }
  await expect(page.getByText('telegram: ok')).toBeVisible();
});
