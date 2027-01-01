import { expect, test } from '@playwright/test';

const target = 'happ://crypt4/demo+abc%2Fdef==?a=1&b=2';
const redirect = (url: string, lang = 'ru') =>
  `/miniapp/redirect.html?${new URLSearchParams({ url, lang })}`;

test('shows the destination and immediately offers the original app link', async ({ page }) => {
  await page.goto(redirect(target));
  await expect(page.getByRole('heading')).toHaveText('Открываем Happ', { timeout: 1000 });
  await expect(page.getByRole('link', { name: 'Открыть Happ' })).toHaveAttribute('href', target);
  await expect(page.getByText('Добавление подписки')).toBeVisible();
  await expect(page.locator('header img')).toBeVisible();
  await expect(page.locator('header svg')).toBeHidden();
});

test.describe('Android', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36',
  });
  test('auto-launches once in a child frame on Android and offers a manual retry after waiting', async ({
    page,
  }) => {
    const session = await page.context().newCDPSession(page);
    await session.send('Page.enable');
    const attempts: string[] = [];
    session.on('Page.frameRequestedNavigation', ({ frameId, url }) => {
      if (url === target) attempts.push(frameId);
    });
    await page.goto(redirect(target));
    const main = (await session.send('Page.getFrameTree')).frameTree.frame.id;
    await expect.poll(() => attempts.length, { timeout: 1500 }).toBe(1);
    expect(attempts[0]).not.toBe(main);
    const retry = page.getByRole('link', { name: 'Попробовать снова' });
    await expect(retry).toHaveAttribute('href', target, { timeout: 4700 });
    await expect(page.getByRole('link', { name: 'Установить Happ' })).toHaveAttribute(
      'href',
      'https://play.google.com/store/apps/details?id=com.happproxy',
    );
    await page.getByText('Как подключить вручную?').evaluate((el: HTMLElement) => el.click());
    await expect(page.getByText(/буфера обмена/)).toBeVisible();
    expect(attempts).toHaveLength(1);
    await retry.evaluate((el: HTMLElement) => el.click());
    await expect.poll(() => attempts[1]).toBe(main);
  });
});

test.describe('iOS', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
  });
  test('requests top-level navigation and offers the iOS app if still visible', async ({
    page,
  }) => {
    const url = 'incy://add/https://example.test/demo';
    const session = await page.context().newCDPSession(page);
    await session.send('Page.enable');
    const attempts: string[] = [];
    session.on('Page.frameRequestedNavigation', (e) => {
      if (e.url === url) attempts.push(e.frameId);
    });
    await page.goto(redirect(url, 'en'), { waitUntil: 'commit' });
    const main = (await session.send('Page.getFrameTree')).frameTree.frame.id;
    await expect.poll(() => attempts).toEqual([main]);
    await expect(page.getByRole('link', { name: 'Install INCY' })).toHaveAttribute(
      'href',
      'https://apps.apple.com/us/app/incy/id6756943388',
    );
  });
});

test('missing or blocked links only offer a return to the cabinet', async ({ page }) => {
  for (const url of [
    '',
    'not-a-link',
    'https://example.test/',
    'intent://example',
    'javascript://example',
    'JaVaScRiPt://%0aalert(1)',
    'java\tscript://example',
    'javascript%3a//example',
    'data://text/html,<script>alert(1)</script>',
    'ftp://example.test/',
    'chrome://settings',
    'ms-settings://privacy',
  ]) {
    await page.goto(redirect(url));
    await expect(page.getByRole('heading')).toHaveText('Не удалось подключиться', { timeout: 850 });
    await expect(page.getByRole('link')).toHaveCount(1);
    await expect(page.getByRole('link', { name: 'Вернуться в кабинет' })).toHaveAttribute(
      'href',
      '/',
    );
  }
});

test('uses the system theme until the user chooses a cabinet theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(redirect(''));
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)', {
    timeout: 1000,
  });
  await page.evaluate(() => localStorage.setItem('cabinet-theme', 'light'));
  await page.reload();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
});

test('keeps an app icon and label for clients without a logo', async ({ page }) => {
  for (const [scheme, name] of [
    ['streisand', 'Streisand'],
    ['demo-vpn', 'VPN-приложение'],
  ]) {
    await page.goto(redirect(`${scheme}://demo`));
    const header = page.locator('header');
    await expect(header.getByText(name, { exact: true })).toBeVisible();
    await expect(header.locator('svg, img').filter({ visible: true })).toHaveCount(1, {
      timeout: 1000,
    });
  }
});

for (const [platform, userAgent] of [
  [
    'Android',
    'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36',
  ],
  [
    'iOS',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
  ],
] as const) {
  test.describe(`${platform} generic VPN client`, () => {
    test.use({ userAgent });
    test('preserves the original unknown scheme and automatically requests launch', async ({
      page,
    }) => {
      const url = 'demo-vpn+client://import/https://example.test/abc+def%2Fghi==?a=1&b=2';
      const session = await page.context().newCDPSession(page);
      await session.send('Page.enable');
      const attempts: string[] = [];
      session.on('Page.frameRequestedNavigation', ({ frameId, url: requested }) => {
        if (requested === url) attempts.push(frameId);
      });
      await page.goto(redirect(url).replaceAll('%2B', '+'), { waitUntil: 'commit' });
      const main = (await session.send('Page.getFrameTree')).frameTree.frame.id;
      await expect.poll(() => attempts.length).toBe(1);
      if (platform === 'iOS') expect(attempts[0]).toBe(main);
      else expect(attempts[0]).not.toBe(main);
      await expect(page.locator('#manualBtn')).toHaveAttribute('href', url);
    });
  });
}

test('falls back to the generic icon if a client logo cannot load', async ({ page }) => {
  await page.route('**/happ.svg', (route) => route.abort());
  await page.goto(redirect(target));
  await expect(page.locator('header svg')).toBeVisible({ timeout: 1000 });
  await expect(page.locator('header img')).toBeHidden();
  await expect(page.getByRole('link', { name: 'Открыть Happ' })).toHaveAttribute('href', target);
});

test('Mini App preserves raw plus signs and names DoDo and Nimb without a store link', async ({
  page,
}) => {
  for (const [scheme, name] of [
    ['dodoapp', 'DoDo'],
    ['nimb', 'Nimb'],
  ]) {
    const url = target.replace('happ:', scheme + ':');
    await page.goto(redirect(url).replaceAll('%2B', '+'));
    await expect(page.locator('#manualBtn')).toHaveAttribute('href', url, { timeout: 1500 });
    await expect(page.getByRole('heading')).toHaveText('Открываем ' + name);
    await expect(page.getByRole('link', { name: /Установить/ })).toHaveCount(0);
  }
});
