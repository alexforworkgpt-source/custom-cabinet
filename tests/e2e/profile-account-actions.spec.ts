import { expect, test, type Page } from '@playwright/test';
import { baseApiResponses, browserTestUser, prepareAuthenticatedPage } from './cabinetTestHarness';

for (const verified of [true, false]) {
  test(`account actions stay centered and email change works, verified=${verified}`, async ({
    page,
  }) => {
    const email = 'account@example.test';
    await prepareAuthenticatedPage(page, {
      language: 'ru',
      user: { ...browserTestUser, email, email_verified: verified },
      responses: {
        '/api/cabinet/auth/account/linked-providers': {
          providers: [
            { provider: 'email', linked: true, identifier: email },
            { provider: 'google', linked: true, identifier: 'google@example.test' },
          ],
        },
        '/api/cabinet/branding/email-auth': { enabled: true, verification_enabled: true },
      },
    });
    await page.addInitScript(
      (theme) => localStorage.setItem('cabinet-theme', theme),
      verified ? 'dark' : 'light',
    );
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/profile/accounts');
    const changeEmail = page.getByRole('button', { name: 'Сменить почту', exact: true });
    await expect(changeEmail).toBeVisible();
    await expect(page.getByText('Привязан', { exact: true })).toHaveCount(0);
    const emailRow = page.getByText(email, { exact: true }).locator('../../..');
    const googleRow = page.getByText('google@example.test', { exact: true }).locator('../../..');
    await expect(emailRow.getByRole('button', { name: 'Сменить почту', exact: true })).toHaveCount(
      1,
    );
    for (const [row, action] of [
      [emailRow, changeEmail],
      [googleRow, googleRow.getByRole('button', { name: 'Отвязать', exact: true })],
    ]) {
      // The row and action can be measured on different animation frames.
      await expect
        .poll(async () => {
          const [rowBox, actionBox] = await Promise.all([row.boundingBox(), action.boundingBox()]);
          if (!rowBox || !actionBox) return Number.POSITIVE_INFINITY;
          return Math.abs(rowBox.y + rowBox.height / 2 - actionBox.y - actionBox.height / 2);
        })
        .toBeLessThan(1);
    }
    await expect(
      page.getByText('Подтвердите email для использования входа по почте.', { exact: true }),
    ).toHaveCount(verified ? 0 : 1);
    await changeEmail.click();
    await expect(page.getByLabel('Новый email', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Отмена', exact: true }).click();
    await expect(changeEmail).toBeVisible();
    await expect(page.getByLabel('Новый email', { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
}

async function openMiniApp(page: Page, language = 'en') {
  await prepareAuthenticatedPage(page, {
    language,
    responses: {
      '/api/cabinet/info/languages': {
        languages: [{ code: language, name: language, flag: language.toUpperCase() }],
        default: language,
      },
      '/api/cabinet/auth/account/linked-providers': {
        providers: [{ provider: 'google', linked: false }],
      },
    },
  });
  const calls: unknown[] = [];
  let attempts = 0;
  await page.addInitScript(() => {
    window.open = () => null;
  });
  await page.route('**/account/link/google/init', (route) => {
    attempts++;
    return route.fulfill({
      json: { authorize_url: 'https://example.test/authorize', state: `attempt-${attempts}` },
    });
  });
  await page.route('**/account/link/server-confirm', (route) => {
    const req = route.request();
    calls.push([req.method(), !!req.headers().authorization, req.postDataJSON()]);
    return route.fulfill({
      json: { success: true, provider: 'google', provider_email: 'target@example.test' },
    });
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const params = new URLSearchParams({
    tgWebAppVersion: '8.0',
    tgWebAppPlatform: 'android',
    tgWebAppThemeParams: '{}',
  });
  await page.goto(`/profile/accounts?${params}`);
  const connect = page.getByRole('button', {
    name: language === 'fa' ? 'اتصال' : 'Connect',
    exact: true,
  });
  await connect.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return { dialog, connect, calls, attempts: () => attempts };
}

async function prepareCallback(page: Page) {
  await page.addInitScript(() => localStorage.setItem('cabinet_language', 'en'));
  await page.route('**/health/unified', (route) => route.fulfill({ json: { status: 'ok' } }));
  await page.route('**/api/cabinet/**', (route) =>
    route.fulfill({ json: baseApiResponses[new URL(route.request().url()).pathname] ?? {} }),
  );
}

test('external account code returns to the original Mini App window', async ({ page, browser }) => {
  const { dialog, calls, attempts } = await openMiniApp(page);
  const field = dialog.getByRole('textbox');
  await expect(field).toBeFocused();
  const external = await browser.newPage({ viewport: page.viewportSize() });
  try {
    await prepareCallback(external);
    const complete: unknown[] = [];
    await external.route('**/account/link/server-complete', (route) => {
      const req = route.request();
      complete.push([req.method(), !!req.headers().authorization, req.postDataJSON()]);
      return route.fulfill({
        json: {
          success: false,
          confirmation_required: true,
          confirmation_code: 'ABCD-2345',
          provider_email: 'target@example.test',
        },
      });
    });
    await external.goto('/auth/oauth/callback?state=attempt-1&code=provider-code');
    const code = external.getByText('ABCD-2345', { exact: true });
    await expect(code).toBeVisible();
    await expect(external.getByText(/target@example.test/)).toBeVisible();
    await expect(external).toHaveURL(/\/auth\/oauth\/callback$/);
    expect(complete).toEqual([['POST', false, { state: 'attempt-1', code: 'provider-code' }]]);
    await page.bringToFront();
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(field).toBeFocused();
    await page.keyboard.insertText(await code.innerText());
    await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(
      page.getByText('Account connected successfully (target@example.test)'),
    ).toBeVisible();
    expect(attempts()).toBe(1);
    expect(calls).toEqual([['POST', true, { state: 'attempt-1', code: 'ABCD-2345' }]]);
  } finally {
    await external.close();
  }
});

test('cancel restores the account action without confirming', async ({ page }) => {
  const { dialog, connect, calls, attempts } = await openMiniApp(page);
  await dialog.getByRole('textbox').fill('ABCD-2345');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(connect).toBeFocused();
  await connect.click();
  await expect(dialog.getByRole('textbox')).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(attempts()).toBe(2);
  expect(calls).toEqual([]);
});

test('wrong code, rate limit and merge keep the same attempt', async ({ page }) => {
  const { dialog, attempts } = await openMiniApp(page);
  const bodies: unknown[] = [];
  await page.route('**/account/link/server-confirm', (route) => {
    bodies.push(route.request().postDataJSON());
    if (bodies.length === 1)
      return route.fulfill({
        status: 400,
        json: { detail: 'Invalid or expired link confirmation' },
      });
    if (bodies.length === 2)
      return route.fulfill({ status: 429, json: { detail: 'Too many requests' } });
    return route.fulfill({
      json: { success: false, merge_required: true, merge_token: 'preview' },
    });
  });
  await page.route('**/auth/merge/preview', (route) =>
    route.fulfill({ status: 400, json: { detail: 'Expired preview' } }),
  );
  const field = dialog.getByRole('textbox');
  const submit = dialog.getByRole('button', { name: 'Confirm', exact: true });
  await field.fill('ABCD-2346');
  await submit.click();
  await expect(dialog.getByRole('alert')).toContainText('wrong or expired');
  await expect(field).toHaveAttribute('aria-invalid', 'true', { timeout: 1500 });
  await expect(field).toHaveAccessibleDescription(/wrong or expired/);
  await field.fill('ABCD-2345');
  await submit.click();
  await expect(dialog.getByRole('alert')).toContainText('Too many requests');
  await submit.click();
  await expect(page).toHaveURL(/\/merge\/preview$/);
  expect(attempts()).toBe(1);
  expect(bodies).toEqual(
    ['ABCD-2346', 'ABCD-2345', 'ABCD-2345'].map((code) => ({ state: 'attempt-1', code })),
  );
});

test('ten minutes end the attempt and allow a fresh start', async ({ page }) => {
  await page.clock.install();
  const { dialog, connect, calls, attempts } = await openMiniApp(page);
  await page.clock.fastForward(590000);
  await expect(dialog).toBeVisible();
  await page.clock.fastForward(10001);
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/time to confirm the link has run out/)).toBeVisible();
  expect(calls).toEqual([]);
  await connect.click();
  await expect(dialog).toBeVisible();
  expect(attempts()).toBe(2);
});

test('ordinary OAuth login uses the stored provider without a confirmation step', async ({
  page,
}) => {
  await prepareCallback(page);
  await page.addInitScript(() => {
    sessionStorage.setItem('oauth_state', 'login-state');
    sessionStorage.setItem('oauth_provider', 'google');
  });
  const calls: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/auth/account/link/') || req.url().includes('/google/callback'))
      calls.push(new URL(req.url()).pathname);
  });
  await page.route('**/auth/oauth/google/callback', (route) =>
    route.fulfill({
      json: {
        access_token: 'test.eyJleHAiOjQxMDI0NDQ4MDB9.owner',
        refresh_token: 'browser-test-refresh-token',
        user: browserTestUser,
      },
    }),
  );
  await page.goto('/auth/oauth/callback?state=login-state&code=provider-code');
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(() => sessionStorage.getItem('oauth_state'))).toBeNull();
  expect(calls).toEqual(['/api/cabinet/auth/oauth/google/callback']);
});

test('RTL confirmation title stays clear of the close button', async ({ page }) => {
  const { dialog } = await openMiniApp(page, 'fa');
  const title = dialog.getByRole('heading', { name: 'کد تأیید اتصال' });
  await expect(title).toBeVisible();
  const close = dialog.getByRole('button', { name: 'Close', exact: true });
  await expect
    .poll(async () => {
      const right = await title.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect().right;
      });
      const box = await close.boundingBox();
      return box ? box.x - right : -1;
    })
    .toBeGreaterThanOrEqual(0);
});

test('native Back cancels just the confirmation code dialog', async ({ page }) => {
  const { dialog, connect, calls } = await openMiniApp(page);
  await dialog.getByRole('textbox').fill('ABCD-2345');
  await page.evaluate(() => {
    const host = window as typeof window & {
      Telegram?: { WebView?: { receiveEvent: (name: string) => void } };
    };
    host.Telegram?.WebView?.receiveEvent('back_button_pressed');
  });
  await expect(dialog).toHaveCount(0, { timeout: 2200 });
  await expect(page).toHaveURL(/\/profile\/accounts(?:\?|#|$)/);
  await expect(connect).toBeFocused();
  expect(calls).toEqual([]);
});
