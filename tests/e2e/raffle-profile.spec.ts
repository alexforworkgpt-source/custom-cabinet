import { detail } from './raffleFixture';
import { test, expect } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
const profilePath = '/api/cabinet/raffles/profile';
const profile = {
  fields_config: {
    phone: { enabled: true, required: true },
    last_name: { enabled: false, required: false },
  },
  contact_channels: [],
  values: {},
  exists: false,
  pd_consent_at: null,
  pd_consent_text: '<p>Only for prizes</p>',
  raffles_rules: [],
};
test('profile validates consent and corrects a rejected phone before saving', async ({ page }) => {
  const { apiRequests } = await prepareAuthenticatedPage(page);
  const payloads: unknown[] = [];
  let data: unknown = profile;
  await page.route('**' + profilePath, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: data });
    payloads.push(route.request().postDataJSON());
    if (payloads.length === 1)
      return route.fulfill({
        status: 422,
        json: { detail: { code: 'invalid_field', field: 'phone', reason: 'invalid' } },
      });
    data = {
      ...profile,
      values: { phone: '5550101' },
      exists: true,
      pd_consent_at: '2026-12-30T12:00:00Z',
    };
    return route.fulfill({ json: data });
  });
  await page.goto('/raffles/profile');
  const phone = page.getByRole('textbox', { name: /Phone/ });
  await expect(phone).toBeVisible();
  await expect(page.getByText('Only for prizes')).toBeVisible();
  await expect(page.getByText('Last name')).toHaveCount(0);
  const save = page.getByRole('button', { name: 'Save form' });
  await save.click();
  await expect(page.getByText('Required field')).toBeVisible();
  await expect(page.getByText('Consent to personal data processing is required')).toBeVisible();
  expect(payloads).toEqual([]);
  await phone.fill('wrong');
  await page.getByRole('checkbox', { name: /processing/ }).check();
  await save.click();
  await expect(page.getByText('Invalid format')).toBeVisible();
  await phone.fill('5550101');
  await save.click();
  await expect(page.getByText('Form saved')).toBeVisible();
  expect(payloads).toEqual(
    ['wrong', '5550101'].map((phone) => ({ values: { phone }, pd_consent: true })),
  );
  expect(apiRequests.filter((v) => v.endsWith('/accept-rules'))).toEqual([]);
});

test('profile delete removes values before a fresh GET and on reopening', async ({ page }) => {
  await prepareAuthenticatedPage(page);
  let removed = false,
    reopen = false;
  await page.route('**' + profilePath, (route) => {
    if (route.request().method() === 'DELETE') {
      removed = true;
      return route.fulfill({ status: 204 });
    }
    if (removed && !reopen) return route.fulfill({ status: 503, json: {} });
    return route.fulfill({
      json: removed
        ? profile
        : {
            ...profile,
            exists: true,
            values: { phone: '5550101' },
            pd_consent_at: '2026-12-30T12:00:00Z',
          },
    });
  });
  await page.goto('/raffles/profile');
  const phone = page.getByRole('textbox', { name: /Phone/ });
  await expect(phone).toHaveValue('5550101');
  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete form' }).click();
  await expect(phone).toHaveValue('');
  expect(removed).toBe(true);
  await expect(page.getByRole('checkbox')).not.toBeChecked();
  reopen = true;
  await page.reload();
  await expect(phone).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Delete form' })).toHaveCount(0);
});

test('profile modes explain pending tickets and handover without loading private values', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page);
  for (const [mode, pattern] of [
    ['before_draw', /Tickets take part/],
    ['at_handover', /form is needed/],
    ['none', null],
  ] as const) {
    await page.route('**/cabinet/raffles/7', (r) =>
      r.fulfill({ json: { ...detail, profile: { ...detail.profile, mode } } }),
    );
    await page.goto('/raffles/7');
    await expect(page.getByText('First place')).toBeVisible();
    const link = page.getByRole('link', { name: 'Participant form' });
    if (pattern) {
      await expect(page.getByText(pattern)).toBeVisible();
      await expect(link).toHaveAttribute('href', '/raffles/profile');
      await expect(page.getByText('Missing: Phone')).toBeVisible();
    } else await expect(link).toHaveCount(0);
  }
  expect(apiRequests.filter((v) => v.includes(profilePath))).toEqual([]);
});

const legalPath = '/api/cabinet/admin/legal-pages/raffle-pd-consent';
const legalItem = { language: 'en', is_enabled: true, content: 'Consent text' };
const legalResponses = (permissions: string[]) => ({
  '/api/cabinet/auth/me/is-admin': { is_admin: true },
  '/api/cabinet/auth/me/permissions': { permissions, roles: ['admin'], role_level: 100 },
  '/api/cabinet/admin/tickets/notifications/unread-count': { unread_count: 0 },
  [legalPath]: { items: [legalItem] },
});
test('legal consent separates readonly and editor access', async ({ page }) => {
  await prepareAuthenticatedPage(page, { responses: legalResponses(['info_pages:read']) });
  await page.goto('/admin/legal-pages?tab=raffleConsent');
  const area = page.locator('textarea').first();
  await expect(area).toHaveValue(legalItem.content);
  await expect(area).not.toBeEditable();
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toHaveCount(0);
  await page.route('**/auth/me/permissions', (r) =>
    r.fulfill({
      json: legalResponses(['info_pages:read', 'info_pages:edit'])[
        '/api/cabinet/auth/me/permissions'
      ],
    }),
  );
  await page.reload();
  await expect(area).toHaveValue(legalItem.content);
  await area.fill('New consent');
  const req = page.waitForRequest((r) => r.url().endsWith(legalPath) && r.method() === 'PUT');
  await save.click();
  expect((await req).postDataJSON()).toEqual({ items: [{ ...legalItem, content: 'New consent' }] });
});

test('required contact channel cannot be skipped', async ({ page }) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      [profilePath]: {
        ...profile,
        fields_config: { preferred_contact: { enabled: true, required: true } },
        contact_channels: ['phone'],
      },
    },
  });
  await page.goto('/raffles/profile');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Save form' }).click();
  await expect(page.getByText('Required field')).toBeVisible();
  expect(apiRequests.filter((v) => v.includes(profilePath))).toHaveLength(1);
});

test('failed save never echoes raw private details', async ({ page }) => {
  await prepareAuthenticatedPage(page);
  await page.route('**' + profilePath, (r) =>
    r.request().method() === 'GET'
      ? r.fulfill({ json: profile })
      : r.fulfill({ status: 422, json: { detail: 'sensitive-example' } }),
  );
  await page.goto('/raffles/profile');
  await page.getByRole('textbox', { name: /Phone/ }).fill('5550101');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Save form' }).click();
  const alert = page.locator('form [role="alert"]');
  await expect(alert).toBeVisible();
  await expect(alert).not.toContainText('sensitive-example');
});

test('completed form shows server confirmation instead of missing fields', async ({ page }) => {
  await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/raffles/7': {
        ...detail,
        profile: { ...detail.profile, complete: true, missing_fields: [] },
      },
    },
  });
  await page.goto('/raffles/7');
  await expect(page.getByText('Form completed — you are in')).toBeVisible();
});

test('admin without read cannot load the consent', async ({ page }) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: legalResponses(['info_pages:edit']),
  });
  await page.goto('/admin/legal-pages?tab=raffleConsent');
  await expect(page).toHaveURL(/[/]admin$/);
  expect(apiRequests.filter((v) => v.includes(legalPath))).toEqual([]);
});

test('legal length follows the current language', async ({ page }) => {
  await prepareAuthenticatedPage(page, {
    language: 'fa',
    responses: legalResponses(['info_pages:read']),
  });
  await page.goto('/admin/legal-pages?tab=raffleConsent');
  await expect(page.locator('textarea').first()).toHaveValue(legalItem.content);
  await expect(page.getByText(/تعداد نویسه‌ها/)).toBeVisible();
});

test('raffle main actions have mobile target size and a stable name during submit', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, { responses: { '/api/cabinet/raffles/7': detail } });
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/raffles/7/accept-rules', async (r) => {
    await pending;
    await r.fulfill({ status: 204 });
  });
  await page.goto('/raffles/7');
  const button = page.getByRole('button', { name: 'I accept the raffle rules' });
  await expect(button).toBeVisible();
  for (const target of [button, page.getByRole('link', { name: 'Top up balance' })]) {
    expect((await target.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  try {
    await button.click();
    await expect(button).toBeDisabled();
  } finally {
    release();
  }
});

test('single completed handover still allows opening the participant form', async ({ page }) => {
  const finished = {
    ...detail,
    status: 'completed',
    profile: { ...detail.profile, mode: 'at_handover' },
  };
  await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/raffles': [finished],
      '/api/cabinet/raffles/7': finished,
      [profilePath]: profile,
    },
  });
  await page.goto('/raffles');
  await page.getByRole('link', { name: 'Participant form' }).click({ timeout: 5000 });
  await expect(page.getByRole('textbox', { name: /Phone/ })).toBeVisible();
});

test('required fields expose the associated errors and an accessible touch target', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, {
    responses: {
      [profilePath]: {
        ...profile,
        fields_config: {
          ...profile.fields_config,
          preferred_contact: { enabled: true, required: true },
        },
        contact_channels: ['phone'],
      },
    },
  });
  await page.goto('/raffles/profile');
  const save = page.getByRole('button', { name: 'Save form' });
  await save.click();
  for (const role of ['textbox', 'combobox', 'checkbox'] as const) {
    const field = page.getByRole(role);
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveAccessibleDescription(/required/i);
  }
  expect((await save.boundingBox())?.height).toBeGreaterThanOrEqual(44);
});

test('consent editor connects its label and server validation', async ({ page }) => {
  await prepareAuthenticatedPage(page, {
    responses: legalResponses(['info_pages:read', 'info_pages:edit']),
  });
  await page.goto('/admin/legal-pages?tab=raffleConsent');
  const area = page.locator('textarea').first();
  await expect(area).toHaveAccessibleName(/Content/i);
  await page.route('**' + legalPath, (r) =>
    r.fulfill({ status: 422, json: { detail: { code: 'content_too_long', language: 'en' } } }),
  );
  await area.fill('Example');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(area).toHaveAccessibleDescription(/20,000/);
  await expect(area).toHaveAttribute('aria-invalid', 'true');
});

test('consent editor marks only the rejected translation', async ({ page }) => {
  await prepareAuthenticatedPage(page, {
    responses: {
      ...legalResponses(['info_pages:read', 'info_pages:edit']),
      [legalPath]: { items: [legalItem, { ...legalItem, language: 'ru', content: 'Текст' }] },
    },
  });
  await page.goto('/admin/legal-pages?tab=raffleConsent');
  const area = page.locator('textarea').first();
  await expect(area).toHaveValue('Текст');
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await page.route('**' + legalPath, (r) =>
    r.fulfill({ status: 422, json: { detail: { code: 'content_too_long', language: 'en' } } }),
  );
  await save.click();
  await expect(page.getByRole('alert')).toContainText('20,000');
  await expect(area).not.toHaveAttribute('aria-invalid', 'true');
  await area.fill('Правка');
  await page.getByRole('button', { name: /^en$/i }).click();
  await expect(area).toHaveAccessibleDescription(/20,000/);
  await area.fill('short');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.route('**' + legalPath, (r) =>
    r.fulfill({ status: 500, json: { detail: 'Save unavailable' } }),
  );
  await save.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(area).not.toHaveAttribute('aria-invalid', 'true');
  await expect(area).not.toHaveAttribute('aria-describedby', /.+/);
});

test('a single completed before-draw raffle retains access to a saved participant form', async ({
  page,
}) => {
  const finished = {
    ...detail,
    status: 'completed',
    profile: { ...detail.profile, mode: 'before_draw', complete: true, required: false },
  };
  await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/raffles': [finished],
      '/api/cabinet/raffles/7': finished,
      [profilePath]: {
        ...profile,
        exists: true,
        values: { phone: '5550101' },
        pd_consent_at: '2026-12-30T12:00:00Z',
      },
    },
  });
  await page.goto('/raffles');
  await page.getByRole('link', { name: 'Participant form' }).click();
  await expect(page.getByRole('textbox', { name: /Phone/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Delete/ })).toBeVisible();
});

test('accepting rules refreshes the current card and ticket totals from the API', async ({
  page,
}) => {
  let current = {
    ...detail,
    profile: { ...detail.profile, complete: false, missing_fields: [], pd_consent: true },
  };
  let reads = 0;
  await prepareAuthenticatedPage(page, { responses: { '/api/cabinet/raffles/7': current } });
  await page.route('**/api/cabinet/raffles/7', (route) => {
    reads++;
    return route.fulfill({ json: current });
  });
  await page.route('**/raffles/7/accept-rules', (route) => {
    current = {
      ...current,
      profile: { ...current.profile, rules_accepted: true, complete: true },
      my_tickets_summary: { total: 3, pending_profile: 0 },
    };
    return route.fulfill({ json: { accepted_at: '2026-12-31T12:00:00Z' } });
  });
  await page.goto('/raffles/7');
  await expect(page.getByText('1 ticket awaits the form')).toBeVisible();
  expect(reads).toBe(1);
  await page.getByRole('button', { name: 'I accept the raffle rules' }).click();
  await expect(page.getByText('Form completed — you are in')).toBeVisible();
  await expect(page.getByText('1 ticket awaits the form')).toHaveCount(0);
  expect(reads).toBeGreaterThan(1);
});
