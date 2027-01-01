import { expect, test, type Page } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';

async function pasteLink(page: Page) {
  const pasted = await page.evaluateHandle(() =>
    document.body.appendChild(document.createElement('textarea')),
  );
  await pasted.focus();
  await page.keyboard.press('ControlOrMeta+v');
  return pasted.inputValue();
}

const link = 'happ://crypt4/demo+abc%2Fdef==?a=1&b=2';
const encoded = encodeURIComponent(link).replaceAll('%2B', '+');

test('connect offers an immediate launch in the destination card and keeps the original address', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, { language: 'ru' });
  const session = await page.context().newCDPSession(page);
  await session.send('Page.enable');
  const attempts: string[] = [];
  session.on('Page.frameRequestedNavigation', (e) => {
    if (e.url.startsWith('happ:')) attempts.push(e.url);
  });
  await page.goto(`/connect?url=${encoded}`);
  await expect(page.getByRole('heading', { name: 'Открываем Happ' })).toBeVisible({
    timeout: 3000,
  });
  await expect(page.getByText('Добавление подписки')).toBeVisible();
  await expect(page.locator('header img')).toBeVisible();
  await page.getByRole('button', { name: 'Открыть Happ' }).click();
  await expect.poll(() => attempts, { timeout: 1500 }).toEqual([link]);
});

test('add copies sub immediately, otherwise preserving the full deep link including literal plus signs', async ({
  page,
  context,
}) => {
  await prepareAuthenticatedPage(page, { language: 'ru' });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const sub = 'https://example.test/abc+def?a=1&b=2';
  for (const value of [sub, '']) {
    await page.goto(
      `/add?deeplink=${encoded}${value ? `&sub=${encodeURIComponent(value).replaceAll('%2B', '+')}` : ''}`,
    );
    const copy = page.getByRole('button', { name: 'Скопировать ссылку', exact: true });
    await expect(copy).toBeVisible({ timeout: 3000 });
    await copy.click();
    await expect(page.getByText('Скопировано!')).toBeVisible();
    expect(await pasteLink(page)).toBe(value || link);
  }
});

test.describe('Android', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36',
  });
  test('automatic launch leads to expandable help with retry and copy still available', async ({
    page,
  }) => {
    await prepareAuthenticatedPage(page, { language: 'ru' });
    const session = await page.context().newCDPSession(page);
    await session.send('Page.enable');
    const attempts: string[] = [];
    session.on('Page.frameRequestedNavigation', (e) => {
      if (e.url.startsWith('happ:')) attempts.push(e.url);
    });
    await page.goto(`/add?deeplink=${encoded}`);
    await expect(page.getByRole('progressbar')).toBeVisible();
    expect(attempts).toEqual([]);
    await expect.poll(() => attempts, { timeout: 7500 }).toEqual([link]);
    await expect(page.getByRole('heading', { name: 'Не получилось открыть Happ?' })).toBeVisible({
      timeout: 4000,
    });
    await expect(page.getByRole('link', { name: 'Установить Happ' })).toHaveAttribute(
      'href',
      'https://play.google.com/store/apps/details?id=com.happproxy',
    );
    await expect(page.getByRole('button', { name: 'Скопировать ссылку' })).toBeVisible();
    await expect(page.getByRole('list')).toBeHidden();
    await page.getByText('Подключить вручную').evaluate((el: HTMLElement) => el.click());
    await expect(page.getByRole('listitem')).toHaveCount(4);
    await page
      .getByRole('button', { name: 'Попробовать снова' })
      .evaluate((el: HTMLElement) => el.click());
    await expect.poll(() => attempts).toEqual([link, link]);
  });
});

test('invalid app links only offer a return to subscriptions', async ({ page }) => {
  await prepareAuthenticatedPage(page, { language: 'ru' });
  await page.goto('/connect?url=https://example.test');
  await expect(page.getByRole('heading', { name: 'Не удалось подключиться' })).toBeVisible({
    timeout: 3000,
  });
  await expect(page.getByRole('button')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Перейти к подписке' })).toBeVisible();
});

for (const [scheme, name] of [
  ['dodoapp', 'DoDo'],
  ['nimb', 'Nimb'],
]) {
  test(`preserves the ${name} URL on connect and add`, async ({ page, context }) => {
    await prepareAuthenticatedPage(page, { language: 'ru' });
    await context.grantPermissions(['clipboard-write', 'clipboard-read']);
    const target = link.replace('happ:', scheme + ':');
    const session = await context.newCDPSession(page);
    await session.send('Page.enable');
    const attempts: string[] = [];
    session.on('Page.frameRequestedNavigation', ({ url }) => {
      if (url.startsWith(scheme + ':')) attempts.push(url);
    });
    for (const path of ['connect?url', 'add?deeplink']) {
      const value = encodeURIComponent(target);
      await page.goto(
        '/' + path + '=' + (path.startsWith('connect') ? value.replaceAll('%2B', '+') : value),
        { waitUntil: 'domcontentloaded' },
      );
      await expect(page.getByRole('heading', { name: 'Открываем ' + name })).toBeVisible({
        timeout: 3000,
      });
      await page.getByRole('button', { name: 'Скопировать ссылку', exact: true }).click();
      await expect(page.getByText('Скопировано!')).toBeVisible();
      expect(await pasteLink(page)).toBe(target);
      await page.getByRole('button', { name: 'Открыть ' + name }).click();
      await expect.poll(() => attempts, { timeout: 1700 }).toEqual([target]);
      attempts.length = 0;
    }
  });
}
