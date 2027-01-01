import { expect, test, type Page } from '@playwright/test';
import { baseApiResponses, browserTestUser, prepareAuthenticatedPage } from './cabinetTestHarness';

async function setup(page: Page, verificationEnabled = true) {
  const email = 'owner@example.test';
  const user = { ...browserTestUser, email, email_verified: true, email_proven: false };
  await prepareAuthenticatedPage(page, {
    language: 'ru',
    user,
    responses: {
      '/api/cabinet/auth/account/linked-providers': {
        providers: [{ provider: 'email', linked: true, identifier: email }],
      },
      '/api/cabinet/branding/email-auth': {
        enabled: true,
        verification_enabled: verificationEnabled,
      },
    },
  });
}

test('allowed login does not prove ownership of the email address', async ({ page }) => {
  await setup(page);
  await page.goto('/profile');
  await expect(page.getByText('Не подтверждена', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Подтвердить почту' })).toHaveCount(0);
  await page.goto('/profile/accounts');
  await expect(page.getByRole('button', { name: 'Подтвердить почту' })).toBeVisible();
});

test('resending a proof respects Retry-After and reports a temporary outage', async ({ page }) => {
  await setup(page);
  let attempts = 0;
  await page.route('**/auth/email/resend', (route) => {
    attempts++;
    return route.fulfill({
      status: attempts === 1 ? 429 : attempts === 2 ? 503 : 200,
      headers: { 'Retry-After': '3' },
      json: {},
    });
  });
  await page.goto('/profile/accounts');
  const confirm = page.getByRole('button', { name: 'Подтвердить почту' });
  await confirm.click();
  await expect(page.getByRole('button', { name: /Повторить через [123] сек/ })).toBeDisabled();
  await confirm.click();
  await expect(
    page.getByText('Отправка писем временно недоступна. Попробуйте позже.'),
  ).toBeVisible();
  await confirm.click();
  await expect(page.getByRole('button', { name: /Повторить через/ })).toBeDisabled();
  expect(attempts).toBe(3);
});

test('verification disabled keeps the status but hides the email action', async ({ page }) => {
  await setup(page, false);
  await page.goto('/profile');
  await expect(page.getByText('Не подтверждена', { exact: true })).toBeVisible();
  await page.goto('/profile/accounts');
  await expect(page.getByRole('button', { name: 'Сменить почту' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Подтвердить почту' })).toHaveCount(0);
});

async function guest(page: Page) {
  await page.addInitScript(() => localStorage.setItem('cabinet_language', 'ru'));
  await page.route('**/health/unified', (route) => route.fulfill({ json: { status: 'ok' } }));
  await page.route('**/api/cabinet/**', (route) =>
    route.fulfill({ json: baseApiResponses[new URL(route.request().url()).pathname] ?? {} }),
  );
}

const session = {
  user: browserTestUser,
  access_token: 'test.eyJleHAiOjQxMDI0NDQ4MDB9.owner',
  refresh_token: 'mock-refresh',
};

test('a guest can finish proof after social login with the same link', async ({ page }) => {
  await guest(page);
  const attempts: unknown[] = [];
  await page.route('**/auth/email/verify', (route) => {
    const req = route.request();
    attempts.push([req.postDataJSON().token, !!req.headers().authorization]);
    return attempts.length === 1
      ? route.fulfill({ status: 403, json: { detail: { code: 'login_required_to_verify' } } })
      : route.fulfill({ json: session });
  });
  await page.route('**/auth/oauth/google/callback', (route) => route.fulfill({ json: session }));
  await page.goto('/verify-email?token=a%2Bb%2Fc&next=https://example.test');
  const login = page.getByRole('button', { name: 'Войти через Telegram или соцсеть' });
  await expect(login).toBeVisible();
  await login.click();
  await expect(page).toHaveURL(/\/login$/);
  await page.evaluate(() => {
    sessionStorage.setItem('oauth_state', 'proof');
    sessionStorage.setItem('oauth_provider', 'google');
  });
  await page.goto('/auth/oauth/callback?code=mock&state=proof');
  await expect(page).toHaveURL(/\/verify-email\?token=a%2Bb%2Fc$/);
  await expect
    .poll(() => attempts)
    .toEqual([
      ['a+b/c', false],
      ['a+b/c', true],
    ]);
});

test('after proof a cleared password can be replaced by email on demand', async ({ page }) => {
  await guest(page);
  const sent: unknown[] = [];
  await page.route('**/auth/email/verify', (route) =>
    route.fulfill({ json: { ...session, password_cleared: true } }),
  );
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route('**/auth/password/forgot', async (route) => {
    sent.push(route.request().postDataJSON());
    await pending;
    return route.fulfill({ json: {} });
  });
  await page.goto('/verify-email?token=proof');
  const reset = page.getByRole('button', { name: 'Отправить ссылку' });
  await expect(reset).toBeVisible();
  expect(sent).toHaveLength(0);
  await reset.click();
  try {
    await expect(reset).toBeDisabled();
    await expect(reset).toHaveAttribute('aria-busy', 'true', { timeout: 1400 });
  } finally {
    finish();
  }
  await expect(page.getByText(/мы отправили инструкции по сбросу пароля/)).toBeVisible();
  expect(sent).toEqual([{ email: browserTestUser.email }]);
});

for (const [code, message] of [
  ['email_in_use_link_in_profile', 'Войдите другим способом и привяжите эту соцсеть в профиле.'],
  ['email_unverified_local', 'Если нет — напишите в поддержку.'],
]) {
  test(`social login explains ${code}`, async ({ page }) => {
    await guest(page);
    await page.addInitScript(() => {
      sessionStorage.setItem('oauth_state', 'proof');
      sessionStorage.setItem('oauth_provider', 'google');
    });
    await page.route('**/auth/oauth/google/callback', (route) =>
      route.fulfill({ status: 409, json: { detail: { code, message: 'Conflict' } } }),
    );
    await page.goto('/auth/oauth/callback?code=mock&state=proof');
    await expect(page.getByText(message)).toBeVisible();
  });
}

test('email sign-in disabled prevents sending a proof even with a linked address', async ({
  page,
}) => {
  await setup(page);
  await page.route('**/branding/email-auth', (route) =>
    route.fulfill({ json: { enabled: false, verification_enabled: true } }),
  );
  await page.goto('/profile/accounts');
  await expect(page.getByText('owner@example.test', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Подтвердить почту' })).toHaveCount(0);
});

test('resend hides an unknown provider error behind a local message', async ({ page }) => {
  await setup(page);
  await page.route('**/auth/email/resend', (route) =>
    route.fulfill({ status: 400, json: { detail: { message: 'untrusted provider response' } } }),
  );
  await page.goto('/profile/accounts');
  await page.getByRole('button', { name: 'Подтвердить почту' }).click();
  await expect(page.getByRole('alert')).toHaveText('Ошибка', { timeout: 2000 });
});

test('unexpected verification error stays localized', async ({ page }) => {
  await guest(page);
  await page.route('**/auth/email/verify', (route) =>
    route.fulfill({ status: 400, json: { detail: 'untrusted diagnostic' } }),
  );
  await page.goto('/verify-email?token=proof');
  await expect(page.getByText('Ошибка подтверждения').first()).toBeVisible();
  await expect(page.getByText('untrusted diagnostic')).toHaveCount(0, { timeout: 1500 });
});
