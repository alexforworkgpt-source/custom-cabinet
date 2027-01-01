import { expect, test } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
import { livePath, liveResponses } from './adminRaffleLiveFixture';
import { adminUserId, adminUserResponses, makeSubscription } from './adminUserFixture';

const contactsPath = livePath + '/lookups/12/contacts';
const contactView = '/admin/raffles/8/live/contacts/12';
const profilePath = livePath + '/lookups/12/profile-link';
const profileView = '/admin/raffles/8/live/profile/12';
const targetPath = `/admin/users/${adminUserId}`;
const targetResponses = adminUserResponses(makeSubscription());
const syntheticContact = {
  lookup_id: 12,
  live_number: 2,
  has_profile: true,
  preferred_contact: 'phone',
  profile: {
    last_name: 'Synthetic',
    first_name: 'Participant',
    middle_name: null,
    phone: '+10000000000',
    telegram_username: null,
    whatsapp: null,
    preferred_contact: 'phone',
    pd_consent_at: null,
  },
  contact_links: { phone: 'tel:+10000000000' },
};

test('contact window with both rights requests the selected lookup without admin navigation', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      ...liveResponses(['raffle:draw', 'raffle:pii']),
      [contactsPath]: syntheticContact,
    },
  });
  await page.goto(contactView);
  await expect(page.getByRole('heading', { name: 'Winner contacts' })).toBeVisible();
  await expect(page.getByText('+10000000000', { exact: true })).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  expect(apiRequests.filter((request) => request.includes('/lookups/'))).toEqual([
    'POST ' + contactsPath,
  ]);
});

test('contact identifiers preserve their left-to-right order in Persian', async ({ page }) => {
  await prepareAuthenticatedPage(page, {
    language: 'fa',
    responses: {
      ...liveResponses(['raffle:draw', 'raffle:pii']),
      [contactsPath]: syntheticContact,
    },
  });
  await page.goto(contactView);
  const number = page.getByText('№2', { exact: true });
  const phone = page.getByText('+10000000000', { exact: true });
  await expect(number).toBeVisible();
  await expect(phone).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(number).toHaveCSS('direction', 'ltr');
  await expect(phone).toHaveCSS('direction', 'ltr');
});

for (const [view, permissions] of [
  [contactView, ['raffle:draw']],
  [contactView, ['raffle:pii']],
  [profileView, ['raffle:pii']],
  [profileView, ['users:read']],
] as const) {
  test(
    'direct private route requires its complete pair ' + view + ' ' + permissions.join(','),
    async ({ page }) => {
      const { apiRequests } = await prepareAuthenticatedPage(page, {
        responses: liveResponses([...permissions]),
      });
      await page.goto(view);
      await expect(page).toHaveURL(/\/admin$/);
      expect(apiRequests.filter((request) => request.includes('/lookups/'))).toEqual([]);
    },
  );
}

test('profile link requires PII and users read and stays inside the cabinet', async ({ page }) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      ...liveResponses(['raffle:pii', 'users:read']),
      [profilePath]: { url: targetPath },
      ...targetResponses,
    },
  });
  await page.goto(profileView);
  await expect(page).toHaveURL(new RegExp(profileView + '$'));
  await expect(page.getByText('Browser Test Target', { exact: true })).toBeVisible();
  await expect(page.locator('[data-mobile-nav]')).toHaveCount(0);
  expect(apiRequests.filter((request) => request.includes('/lookups/'))).toEqual([
    'GET ' + profilePath,
  ]);
});

test('profile link cannot navigate to an external URL', async ({ page }) => {
  await prepareAuthenticatedPage(page, {
    responses: {
      ...liveResponses(['raffle:pii', 'users:read']),
      [profilePath]: { url: '//outside.example.test/admin/users/45' },
    },
  });
  await page.goto(profileView);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/live\/profile\/12$/);
});

test('two private windows close on a new lookup and the live tab never requests or shows contacts', async ({
  page,
  context,
}) => {
  const { baseApiResponses } = await import('./cabinetTestHarness');
  const permissions = ['raffle:draw', 'raffle:pii', 'users:read'];
  const newContact = {
    ...syntheticContact,
    lookup_id: 13,
    live_number: 3,
    profile: { ...syntheticContact.profile, phone: '+20000000000' },
  };
  const popupRequests: string[] = [];
  const responses: Record<string, unknown> = {
    ...baseApiResponses,
    ...liveResponses(permissions),
    [contactsPath]: syntheticContact,
    [livePath + '/lookups/13/contacts']: newContact,
    [profilePath]: { url: targetPath },
    ...targetResponses,
  };
  await context.route('**/health/unified', (route) => route.fulfill({ json: { status: 'ok' } }));
  await context.route('**/api/cabinet/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.includes('/lookups/')) popupRequests.push(route.request().method() + ' ' + path);
    return route.fulfill({ json: responses[path] ?? {} });
  });
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: liveResponses(permissions),
  });
  let lookupId = 11;
  await page.route('**/api/cabinet/admin/raffles/8/live/lookup', (route) => {
    lookupId++;
    const n = lookupId === 12 ? 2 : 3;
    return route.fulfill({
      json: {
        lookup_id: lookupId,
        input_normalized: String(n),
        live_number: n,
        result: 'found',
        card: { live_number: n, public_code: 'PUBLIC-' + n },
      },
    });
  });
  await page.goto('/admin/raffles/8/live');
  await page.getByLabel('Ticket number').fill('2');
  await page.getByRole('button', { name: 'Find ticket' }).click();
  const [contacts] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('button', { name: 'Show contacts' }).click(),
  ]);
  await expect(contacts.getByText('+10000000000', { exact: true })).toBeVisible();
  const [profile] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('button', { name: 'Open profile' }).click(),
  ]);
  await expect(profile).toHaveURL(new RegExp(profileView + '$'));
  await expect(profile.getByText('Browser Test Target', { exact: true })).toBeVisible();
  await expect(profile.locator('[data-mobile-nav]')).toHaveCount(0);
  expect(await page.locator('body').innerText()).not.toContain('+10000000000');
  expect(apiRequests.filter((request) => request.includes('/lookups/'))).toEqual([]);
  await page.getByLabel('Ticket number').fill('3');
  await page.getByRole('button', { name: 'Find ticket' }).click();
  await expect.poll(() => contacts.isClosed() && profile.isClosed()).toBe(true);
  await expect(page.getByText('PUBLIC-3', { exact: true })).toBeVisible();
  const [newWindow] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('button', { name: 'Show contacts' }).click(),
  ]);
  await expect(newWindow.getByText('+20000000000', { exact: true })).toBeVisible();
  await expect(newWindow.getByText('+10000000000', { exact: true })).toHaveCount(0);
  expect(popupRequests).toEqual([
    'POST ' + contactsPath,
    'GET ' + profilePath,
    'POST ' + livePath + '/lookups/13/contacts',
  ]);
  await page.getByRole('button', { name: 'Hide contacts' }).click();
  await expect.poll(() => newWindow.isClosed()).toBe(true);
});

test('a late contact response cannot become visible after hide, including a direct window that cannot close', async ({
  page,
  context,
}) => {
  const newer = {
    ...syntheticContact,
    lookup_id: 13,
    live_number: 3,
    profile: { ...syntheticContact.profile, phone: '+20000000000' },
  };
  await prepareAuthenticatedPage(page, {
    responses: {
      ...liveResponses(['raffle:draw', 'raffle:pii']),
      [livePath + '/lookups/13/contacts']: newer,
    },
  });
  await page.addInitScript(() => {
    window.close = () => undefined;
  });
  let requested = false;
  let finish!: () => void;
  const response = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route('**/api/cabinet/admin/raffles/8/live/lookups/12/contacts', async (route) => {
    requested = true;
    await response;
    await route.fulfill({ json: syntheticContact }).catch(() => undefined);
  });
  await page.goto(contactView);
  await expect.poll(() => requested).toBe(true);
  const sibling = await context.newPage();
  await sibling.route('**/same-origin-fixture', (route) =>
    route.fulfill({ contentType: 'text/html', body: 'synthetic' }),
  );
  await sibling.goto('/same-origin-fixture');
  await sibling.evaluate(() => {
    const channel = new BroadcastChannel('raffle-live-contacts-8');
    channel.postMessage({ type: 'hide' });
    channel.close();
  });
  try {
    await expect(page.getByText('Contacts are hidden. You can close this window.')).toBeVisible();
  } finally {
    finish();
  }
  await expect(page.getByText('+10000000000', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Contacts are hidden. You can close this window.')).toBeVisible();
  await expect(page.getByText('+10000000000', { exact: true })).toHaveCount(0);
  await page.goto('/admin/raffles/8/live/contacts/13');
  await expect(page.getByText('+20000000000', { exact: true })).toBeVisible();
  await expect(page.getByText('+10000000000', { exact: true })).toHaveCount(0);
  await sibling.close();
});

test('the opened private profile hides its user data on a hide event while ordinary user cards retain their layout', async ({
  page,
  context,
}) => {
  const permissions = ['raffle:pii', 'users:read'];
  await prepareAuthenticatedPage(page, {
    responses: {
      ...liveResponses(permissions),
      ...targetResponses,
      [profilePath]: { url: targetPath },
    },
  });
  await page.addInitScript(() => {
    window.close = () => undefined;
  });
  await page.goto(profileView);
  await expect(page.getByText('Browser Test Target', { exact: true })).toBeVisible();
  await expect(page.locator('[data-mobile-nav]')).toHaveCount(0);
  const sibling = await context.newPage();
  await sibling.route('**/same-origin-fixture', (route) =>
    route.fulfill({ contentType: 'text/html', body: 'synthetic' }),
  );
  await sibling.goto('/same-origin-fixture');
  await sibling.evaluate(() => {
    const channel = new BroadcastChannel('raffle-live-contacts-8');
    channel.postMessage({ type: 'hide' });
    channel.close();
  });
  await expect(page.getByText('Contacts are hidden. You can close this window.')).toBeVisible();
  await expect(page.getByText('Browser Test Target', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Contacts are hidden. You can close this window.')).toBeVisible();
  await expect(page.getByText('Browser Test Target', { exact: true })).toHaveCount(0);
  const ordinary = await context.newPage();
  await prepareAuthenticatedPage(ordinary, {
    responses: { ...liveResponses(['users:read']), ...targetResponses },
  });
  await ordinary.goto(targetPath);
  await expect(ordinary.getByText('Browser Test Target', { exact: true })).toBeVisible();
  await expect(ordinary.locator('[data-mobile-nav]')).toHaveCount(1);
  await ordinary.close();
  await sibling.close();
});

test('malformed protected window IDs issue no lookup requests', async ({ page }) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: liveResponses(['raffle:draw', 'raffle:pii', 'users:read']),
  });
  for (const path of [
    '/admin/raffles/8e0/live/contacts/12',
    '/admin/raffles/8/live/profile/12e0',
  ]) {
    await page.goto(path);
    await expect(page.getByRole('alert')).toBeVisible();
  }
  expect(apiRequests.filter((request) => request.includes('/lookups/'))).toEqual([]);
});

test('private profile tabs retain the protected surface and receive hide events', async ({
  page,
  context,
}) => {
  await prepareAuthenticatedPage(page, {
    responses: {
      ...liveResponses(['raffle:pii', 'users:read']),
      ...targetResponses,
      [profilePath]: { url: targetPath },
    },
  });
  await page.addInitScript(() => {
    window.close = () => undefined;
  });
  await page.goto(profileView);
  await expect(page.getByText('Browser Test Target', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Balance', exact: true }).click();
  await expect(page.locator('[data-mobile-nav]')).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(profileView + '\\?tab=balance$'));
  const publisher = await context.newPage();
  await publisher.route('**/same-origin-fixture', (route) =>
    route.fulfill({ contentType: 'text/html', body: 'synthetic' }),
  );
  await publisher.goto('/same-origin-fixture');
  await publisher.evaluate(() => {
    const channel = new BroadcastChannel('raffle-live-contacts-8');
    channel.postMessage({ type: 'hide' });
    channel.close();
  });
  await expect(page.getByText('Contacts are hidden. You can close this window.')).toBeVisible();
  await expect(page.getByText('Browser Test Target', { exact: true })).toHaveCount(0);
  await publisher.close();
});

test('a direct private profile cannot return from history after a missed hide event', async ({
  page,
  context,
}) => {
  await prepareAuthenticatedPage(page, {
    responses: {
      ...liveResponses(['raffle:pii', 'users:read']),
      ...targetResponses,
      [profilePath]: { url: targetPath },
    },
  });
  await page.addInitScript(() => {
    window.close = () => undefined;
    Object.defineProperty(window, 'BroadcastChannel', { value: undefined, configurable: true });
  });
  await page.goto(profileView);
  await expect(page.getByText('Browser Test Target', { exact: true })).toBeVisible();
  await page.route('**/same-origin-fixture', (route) =>
    route.fulfill({ contentType: 'text/html', body: 'synthetic' }),
  );
  await page.goto('/same-origin-fixture');

  const live = await context.newPage();
  await prepareAuthenticatedPage(live, { responses: liveResponses(['raffle:draw']) });
  await live.route('**/api/cabinet/admin/raffles/8/live/lookup', (route) =>
    route.fulfill({
      json: {
        lookup_id: 13,
        input_normalized: '3',
        live_number: 3,
        result: 'found',
        card: { live_number: 3, public_code: 'PUBLIC-3' },
      },
    }),
  );
  await live.goto('/admin/raffles/8/live');
  await live.getByLabel('Ticket number').fill('3');
  await live.getByRole('button', { name: 'Find ticket' }).click();
  await expect(live.getByText('PUBLIC-3', { exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByText('Contacts are hidden. You can close this window.')).toBeVisible();
  await expect(page.getByText('Browser Test Target', { exact: true })).toHaveCount(0);
  await live.close();
});

test('a direct contacts window still hides on a new look-up without BroadcastChannel', async ({
  page,
  context,
}) => {
  await prepareAuthenticatedPage(page, {
    responses: {
      ...liveResponses(['raffle:draw', 'raffle:pii']),
      [contactsPath]: syntheticContact,
    },
  });
  await page.addInitScript(() => {
    window.close = () => undefined;
    Object.defineProperty(window, 'BroadcastChannel', { value: undefined, configurable: true });
  });
  await page.goto(contactView);
  await expect(page.getByText('+10000000000', { exact: true })).toBeVisible();
  const live = await context.newPage();
  await prepareAuthenticatedPage(live, { responses: liveResponses(['raffle:draw']) });
  await live.route('**/api/cabinet/admin/raffles/8/live/lookup', (route) =>
    route.fulfill({
      json: {
        lookup_id: 13,
        input_normalized: '3',
        live_number: 3,
        result: 'found',
        card: { live_number: 3, public_code: 'PUBLIC-3' },
      },
    }),
  );
  await live.goto('/admin/raffles/8/live');
  await live.getByLabel('Ticket number').fill('3');
  await live.getByRole('button', { name: 'Find ticket' }).click();
  await expect(page.getByText('Contacts are hidden. You can close this window.')).toBeVisible();
  await expect(page.getByText('+10000000000', { exact: true })).toHaveCount(0);
  await expect(live.getByText('PUBLIC-3', { exact: true })).toBeVisible();
  await live.close();
});

test('private user cards retain other-party data as text and cannot open ordinary admin routes', async ({
  page,
  context,
}) => {
  const userPath = '/api/cabinet/admin/users/' + adminUserId;
  const user = targetResponses[userPath] as import('../../src/api/adminUsers').UserDetailResponse;
  const responses = {
    ...liveResponses(['raffle:pii', 'users:read', 'broadcasts:send']),
    ...targetResponses,
    [profilePath]: { url: targetPath },
    [userPath]: {
      ...user,
      referral: {
        ...user.referral,
        referrals_count: 1,
        referred_by_id: 77,
        referred_by_username: 'synthetic_referrer',
      },
    },
    [userPath + '/referrals']: {
      users: [{ ...user, id: 78, full_name: 'Related user', username: 'related_user' }],
      total: 1,
      offset: 0,
      limit: 50,
    },
    [userPath + '/gifts']: {
      sent: [
        {
          id: 71,
          token: 'synthetic-gift',
          status: 'paid',
          tariff_name: 'Synthetic gift',
          period_days: 30,
          device_limit: 1,
          amount_kopeks: 1000,
          payment_method: null,
          gift_recipient_type: null,
          gift_recipient_value: null,
          gift_message: null,
          buyer_user_id: adminUserId,
          buyer_username: null,
          buyer_full_name: null,
          receiver_user_id: 79,
          receiver_username: 'gift_receiver',
          receiver_full_name: 'Gift receiver',
          created_at: null,
          paid_at: null,
          delivered_at: null,
        },
      ],
      received: [],
      sent_total: 1,
      received_total: 0,
    },
  };
  await prepareAuthenticatedPage(page, { responses });
  await page.goto(profileView);
  await expect(page.getByText('Browser Test Target', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Email', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Related user/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Referrals', exact: true }).click();
  await expect(page.getByRole('button', { name: /synthetic_referrer/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: /Related user/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Gifts', exact: true }).click();
  await expect(page.getByText('#79', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '#79', exact: true })).toHaveCount(0);
  await expect(page.locator('[data-mobile-nav]')).toHaveCount(0);

  const ordinary = await context.newPage();
  await prepareAuthenticatedPage(ordinary, { responses });
  await ordinary.goto(targetPath);
  await expect(ordinary.getByRole('button', { name: 'Email', exact: true })).toBeVisible();
  await expect(ordinary.getByRole('button', { name: /Related user/ })).toBeEnabled();
  await ordinary.getByRole('button', { name: 'Referrals', exact: true }).click();
  await expect(ordinary.getByRole('button', { name: /synthetic_referrer/ })).toBeEnabled();
  await ordinary.getByRole('button', { name: 'Gifts', exact: true }).click();
  await expect(ordinary.getByRole('button', { name: '#79', exact: true })).toBeVisible();
  await ordinary.close();
});
