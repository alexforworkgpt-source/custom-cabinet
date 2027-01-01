import { detail } from './raffleFixture';
import { test, expect } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
const publicPath = '/api/cabinet/raffles/public/7/numbers';
const numbers = {
  raffle_id: 7,
  title: 'Published results',
  draw_at: '2026-12-29T13:00:00Z',
  completed_at: '2026-12-29T14:00:00Z',
  snapshot_hash: '22025e1c3cca65ed1d64ea24a0a00cb5fe23078e441812d7edd40ad5e6276844',
  total: 2,
  items: [
    { live_number: 2, public_code: 'ZZZZ-9999', excluded: true },
    { live_number: 1, public_code: 'K7QM-2XAB', excluded: false },
  ],
};
for (const signedIn of [false, true])
  test(
    'published numbers stay anonymous for ' + (signedIn ? 'members' : 'guests'),
    async ({ page }) => {
      if (signedIn) await prepareAuthenticatedPage(page);
      else {
        await page.addInitScript(() => localStorage.setItem('cabinet_language', 'en'));
        await page.route('**/api/cabinet/**', (r) => r.abort());
      }
      await page.route('**' + publicPath + '?*', (r) =>
        r.fulfill({
          json: {
            ...numbers,
            phone: 'private-example',
            user_id: 777,
            email: 'private@example.test',
          },
        }),
      );
      const requests: { path: string; privateHeaders: boolean }[] = [];
      page.on('request', (req) => {
        const u = new URL(req.url());
        if (!u.pathname.startsWith('/api/cabinet/')) return;
        requests.push({
          path: u.pathname + u.search,
          privateHeaders: Object.keys(req.headers()).some((k) =>
            ['authorization', 'x-telegram-init-data', 'x-csrf-token'].includes(k),
          ),
        });
      });
      await page.goto('/raffles/7/numbers');
      await expect(page.getByText('The checksum matches the list')).toBeVisible();
      await expect(page.getByText('K7QM-2XAB')).toBeVisible();
      await expect(page.locator('body')).not.toContainText(
        /private-example|private@example|browser-test|777/,
      );
      expect(requests.some((r) => r.privateHeaders)).toBe(false);
      expect(
        requests.filter(
          (r) => !['/api/cabinet/branding', '/api/cabinet/branding/favicon'].includes(r.path),
        ),
      ).toEqual([{ path: publicPath + '?lang=en', privateHeaders: false }]);
    },
  );

test('hidden or incomplete result reveals no codes', async ({ page }) => {
  await prepareAuthenticatedPage(page);
  for (const [status, json] of [
    [200, { ...numbers, completed_at: null }],
    [404, { detail: 'missing' }],
    [404, { detail: { code: 'numbers_not_published' } }],
    [429, { detail: { code: 'rate_limited' } }],
  ] as const) {
    await page.route('**' + publicPath + '?*', (r) => r.fulfill({ status, json }));
    await page.goto('/raffles/7/numbers');
    await expect(page.getByRole('alert')).toContainText(
      status === 429 ? 'Too many requests' : 'not published',
    );
    await expect(page.getByText('K7QM-2XAB')).toHaveCount(0);
    await expect(page.getByText('Published results')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  }
});

test('rechecks on language change even with equal total and declared hash', async ({ page }) => {
  await prepareAuthenticatedPage(page);
  await page.route('**' + publicPath + '?*', (r) =>
    r.fulfill({
      json: r.request().url().endsWith('lang=en')
        ? numbers
        : { ...numbers, items: [numbers.items[0], { ...numbers.items[1], public_code: 'CHANGE' }] },
    }),
  );
  await page.goto('/raffles/7/numbers');
  await expect(page.getByText('The checksum matches the list')).toBeVisible();
  await page.locator('[data-language-switcher] button').first().click();
  await page.getByRole('menuitemradio', { name: /Русский/ }).click();
  await expect(page.getByText('CHANGE')).toBeVisible();
  await expect(page.getByText('Контрольная сумма не совпадает со списком')).toBeVisible();
});

test('result link requires completion and publication', async ({ page }) => {
  await prepareAuthenticatedPage(page, { responses: { [publicPath]: numbers } });
  const link = page.getByRole('link', { name: 'Broadcast number list' });
  for (const [status, numbers_published] of [
    ['active', true],
    ['completed', false],
    ['completed', true],
  ] as const) {
    await page.route('**/cabinet/raffles/7', (r) =>
      r.fulfill({ json: { ...detail, status, numbers_published } }),
    );
    await page.goto('/raffles/7');
    await expect(page.getByText('First place')).toBeVisible();
    if (status !== 'completed' || !numbers_published) await expect(link).toHaveCount(0);
    else await expect(link).toHaveAttribute('href', '/raffles/7/numbers');
  }
  await link.click();
  await expect(page.getByText('The checksum matches the list')).toBeVisible();
});

test('RTL menu stays inside the viewport', async ({ page }) => {
  await prepareAuthenticatedPage(page, { language: 'fa', responses: { [publicPath]: numbers } });
  await page.goto('/raffles/7/numbers');
  await expect(page.getByText('K7QM-2XAB')).toBeVisible();
  await page.locator('[data-language-switcher] button').first().click();
  await expect(page.getByRole('menu')).toBeVisible();
  const menu = await page.getByRole('menu').boundingBox();
  expect(menu && menu.x >= 0 && menu.x + menu.width <= (page.viewportSize()?.width ?? 0)).toBe(
    true,
  );
});
