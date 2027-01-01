import { expect, test, type Page } from '@playwright/test';
import { browserTestUser, prepareAuthenticatedPage } from './cabinetTestHarness';

const session = {
  access_token: 'fresh.eyJleHAiOjQxMDI0NDQ4MDB9.owner',
  refresh_token: 'synthetic-new-refresh',
};
const providers = [
  { provider: 'email', linked: true, identifier: browserTestUser.email },
  { provider: 'google', linked: true, identifier: 'google@example.test' },
];

async function accounts(page: Page) {
  await prepareAuthenticatedPage(page, {
    language: 'ru',
    responses: { '/api/cabinet/auth/account/linked-providers': { providers } },
  });
  await page.goto('/profile/accounts');
  await expect(page.getByRole('button', { name: 'Сменить почту' })).toBeVisible();
  const calls: string[] = [];
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname.replace('/api/cabinet/auth/', '');
    if (path === 'me' || path === 'account/linked-providers') {
      calls.push(
        path +
          (req.headers().authorization === `Bearer ${session.access_token}` ? ' fresh' : ' old'),
      );
    }
  });
  return calls;
}

test('email change installs the reissued pair before reading the profile', async ({ page }) => {
  const calls = await accounts(page);
  const email = 'updated@example.test';
  await page.route('**/auth/email/change', (route) =>
    route.fulfill({ json: { new_email: email, expires_in_minutes: 5 } }),
  );
  await page.route('**/auth/email/change/verify', (route) =>
    route.fulfill({ json: { new_email: email, session } }),
  );
  await page.route('**/auth/me', (route) => route.fulfill({ json: { ...browserTestUser, email } }));
  await page.getByRole('button', { name: 'Сменить почту' }).click();
  await page.getByLabel('Новый email').fill(email);
  await page.getByRole('button', { name: 'Отправить код', exact: true }).click();
  await page.getByLabel('Код подтверждения').fill('123456');
  await page.getByRole('button', { name: 'Подтвердить', exact: true }).click();
  await expect.poll(() => calls).toEqual(['me fresh', 'account/linked-providers fresh']);
  expect(await page.evaluate(() => localStorage.getItem('refresh_token'))).toBe(
    session.refresh_token,
  );
});

test('unlink refreshes the profile and providers with the new session', async ({ page }) => {
  const calls = await accounts(page);
  await page.route('**/auth/account/unlink/google', (route) =>
    route.fulfill({ json: { success: true, session } }),
  );
  await page.getByRole('button', { name: 'Отвязать', exact: true }).click();
  await page.getByRole('button', { name: 'Точно отвязать?' }).click();
  await expect.poll(() => calls).toEqual(['me fresh', 'account/linked-providers fresh']);
});

test('logout on every device requires consent and clears the local session exactly once', async ({
  page,
}) => {
  await accounts(page);
  const calls: string[] = [];
  await page.route('**/auth/logout**', (route) => {
    const req = route.request();
    calls.push(
      [req.method(), new URL(req.url()).pathname, !!req.headers().authorization].join(' '),
    );
    return route.fulfill({ json: { revoked_sessions: 3 } });
  });
  const button = page.getByRole('button', { name: 'Выйти на всех устройствах' });
  await expect(button).toBeVisible();
  const messages: string[] = [];
  page.on('dialog', async (dialog) => {
    messages.push(dialog.message());
    if (messages.length === 1) await dialog.dismiss();
    else await dialog.accept();
  });
  await button.click();
  await expect(button).toBeEnabled();
  expect(messages[0]).toMatch(/включая (это|текущее).*войти заново/i);
  expect(calls).toEqual([]);
  expect(await page.evaluate(() => !!localStorage.getItem('refresh_token'))).toBe(true);
  await button.click();
  await expect(page).toHaveURL(/\/login$/);
  expect(calls).toEqual(['POST /api/cabinet/auth/logout/all true']);
  await expectSignedOut(page);
});

async function expectSignedOut(page: Page) {
  expect(
    await page.evaluate(() => [
      sessionStorage.getItem('access_token'),
      localStorage.getItem('refresh_token'),
      JSON.parse(localStorage.getItem('cabinet-auth') ?? '{}').state?.user ?? null,
    ]),
  ).toEqual([null, null, null]);
}

test('resetting a password clears the old session without a second logout', async ({ page }) => {
  await prepareAuthenticatedPage(page, { language: 'ru' });
  const calls: string[] = [];
  await page.route('**/auth/logout**', (route) => {
    calls.push('logout');
    return route.fulfill({ json: {} });
  });
  await page.route('**/auth/password/reset', (route) => {
    calls.push('reset');
    return route.fulfill({ json: {} });
  });
  await page.goto('/reset-password?token=proof');
  const submit = page.getByRole('button', { name: 'Установить пароль' });
  await page.locator('#password').fill('я'.repeat(37));
  await page.locator('#confirmPassword').fill('я'.repeat(37));
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('72');
  await expect(page.locator('#password')).toHaveValue('я'.repeat(37));
  expect(calls).toHaveLength(0);
  await page.locator('#password').fill('я'.repeat(36));
  await page.locator('#confirmPassword').fill('я'.repeat(36));
  await submit.click();
  await expect.poll(() => calls).toEqual(['reset']);
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('refresh_token'))).toBe(false);
  await expectSignedOut(page);
  await expect(page).toHaveURL(/\/login$/, { timeout: 8000 });
  expect(calls).toEqual(['reset']);
});

test('a refused logout keeps this device signed in', async ({ page }) => {
  await accounts(page);
  let attempts = 0;
  await page.route('**/auth/logout**', (route) => {
    attempts++;
    return route.fulfill({ status: 403, json: { detail: 'Refused' } });
  });
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Выйти на всех устройствах' }).click();
  await expect(page.getByRole('alert')).toHaveText('Refused');
  expect(attempts).toBe(1);
  expect(await page.evaluate(() => !!localStorage.getItem('refresh_token'))).toBe(true);
  await expect(page).toHaveURL(/\/profile\/accounts$/);
});

test('ordinary logout in profile only ends this session', async ({ page }) => {
  await prepareAuthenticatedPage(page, { language: 'ru' });
  const calls: string[] = [];
  await page.route('**/auth/logout**', (route) => {
    calls.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: {} });
  });
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Выйти', exact: true }).last().click();
  await expect.poll(() => calls).toEqual(['/api/cabinet/auth/logout']);
  await expectSignedOut(page);
});

test('without a replacement pair unlink keeps the existing session', async ({ page }) => {
  const calls = await accounts(page);
  await page.route('**/auth/account/unlink/google', (route) =>
    route.fulfill({ json: { success: true } }),
  );
  await page.getByRole('button', { name: 'Отвязать', exact: true }).click();
  await page.getByRole('button', { name: 'Точно отвязать?' }).click();
  await expect.poll(() => calls).toEqual(['me old', 'account/linked-providers old']);
  expect(await page.evaluate(() => localStorage.getItem('refresh_token'))).toBe(
    'browser-test-refresh-token',
  );
});

test('Mini App does not immediately sign in again after reset', async ({ page }) => {
  await prepareAuthenticatedPage(page, { language: 'ru' });
  let attempts = 0;
  await page.route('**/auth/password/reset', (route) => route.fulfill({ json: {} }));
  await page.route('**/auth/telegram', (route) => {
    attempts++;
    return route.fulfill({ status: 403, json: { detail: 'Unexpected login' } });
  });
  const params = new URLSearchParams({
    tgWebAppData: new URLSearchParams({
      auth_date: '1787443200',
      hash: 'test',
      signature: 'test',
      user: JSON.stringify({ id: 1, first_name: 'Browser', language_code: 'ru' }),
    }).toString(),
    tgWebAppPlatform: 'android',
    tgWebAppThemeParams: '{}',
    tgWebAppVersion: '8.0',
  });
  await page.goto(`/reset-password?token=proof#${params}`);
  await page.locator('#password').fill('mock-password');
  await page.locator('#confirmPassword').fill('mock-password');
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/login$/, { timeout: 8000 });
  await expect(page.getByText('Unexpected login')).toHaveCount(0);
  await expectSignedOut(page);
  expect(attempts).toBe(0);
});
