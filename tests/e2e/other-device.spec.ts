import { expect, test, type Page } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
import { responses } from './classicRenewalFixture';

const url = 'https://example.test/selected?key=42';
async function pastedLink(page: Page) {
  const field = await page
    .getByRole('dialog')
    .evaluateHandle((dialog) => dialog.appendChild(document.createElement('textarea')));
  try {
    await field.focus();
    await page.keyboard.press('ControlOrMeta+v');
    return await field.inputValue();
  } finally {
    await field.evaluate((element) => element.remove());
  }
}

async function openSetup(page: Page, hide = false, twoSources = false) {
  const app = {
    name: 'Happ',
    featured: true,
    blocks: [
      {
        title: {},
        description: {},
        buttons: twoSources
          ? [
              {
                type: 'external',
                text: { ru: 'Скачать в Google Play' },
                link: 'https://example.test/play',
              },
              {
                type: 'external',
                text: { ru: 'Скачать APK' },
                link: 'https://example.test/app.apk',
              },
            ]
          : [{ type: 'external', text: { ru: 'Магазин' }, link: 'https://example.test/store' }],
      },
    ],
  };
  await prepareAuthenticatedPage(page, {
    language: 'ru',
    responses: {
      ...responses,
      '/api/cabinet/subscription/connection-link': {
        subscription_id: 42,
        subscription_url: url,
        display_link: url,
        connect_mode: 'plain',
        hide_link: hide,
      },
      '/api/cabinet/subscription/app-config': {
        hasSubscription: true,
        subscriptionUrl: url,
        platformNames: {},
        platforms: {
          android: { apps: [app] },
          windows: { apps: [app] },
          androidTV: { apps: [app] },
          ios: { apps: [app] },
          macos: { apps: [app] },
          appleTV: { apps: [app] },
          linux: { apps: [] },
        },
      },
    },
  });
  await page.goto('/connection?sub=42', { waitUntil: 'domcontentloaded' });
  const dialog = page.getByRole('dialog');
  await dialog
    .getByRole('button', { name: 'Настроить на другом устройстве' })
    .click({ timeout: 15000 });
  return dialog;
}

test('device tiles and quick QR keep the subscription and return to normal setup', async ({
  page,
}) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const dialog = await openSetup(page);
  const tile = dialog.getByRole('button', { name: 'Android', exact: true });
  await expect(tile).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Linux' })).toHaveCount(0);
  const quick = dialog.getByRole('button', { name: /Приложение уже установлено/ });
  await quick.click();
  await expect(dialog.getByRole('img', { name: 'QR-код подписки' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Скопировать ссылку подписки' }).click();
  await expect.poll(() => pastedLink(page)).toBe(url);
  await quick.click();
  await expect(dialog.getByRole('img', { name: 'QR-код подписки' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Назад', exact: true }).click();
  await expect(page).toHaveURL('/connection?sub=42');
  await expect(dialog.getByRole('button', { name: /Продолжить с/ })).toBeVisible();
});

test('phone offers installation QR then subscription QR and another setup', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const dialog = await openSetup(page);
  const button = (name: string) => dialog.getByRole('button', { name, exact: true });
  await button('Android').click();
  await button('QR-код · Магазин').click({ timeout: 4000 });
  await expect(dialog.getByRole('img', { name: 'Магазин' })).toBeVisible();
  await button('Скопировать ссылку на установку').click();
  await expect.poll(() => pastedLink(page)).toBe('https://example.test/store');
  await button('Далее').click();
  await expect(dialog.getByRole('heading', { name: 'Добавьте подписку' })).toBeInViewport({
    ratio: 1,
  });
  await expect(dialog.getByRole('img', { name: 'QR-код подписки' })).toBeVisible();
  await button('Далее').click();
  await expect(dialog.getByRole('heading', { name: 'Завершите настройку' })).toBeVisible();
  await button('Настроить ещё устройство').click();
  await expect(button('Windows')).toBeVisible();
  await button('Назад').click();
  await expect(dialog.getByRole('button', { name: /Продолжить с/ })).toBeVisible();
});

test('desktop transfers by link first and can reveal a QR code', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const dialog = await openSetup(page);
  await dialog.getByRole('button', { name: 'Windows', exact: true }).click();
  await dialog.getByRole('button', { name: 'Далее', exact: true }).click();
  const code = dialog.getByRole('img', { name: 'QR-код подписки' });
  await expect(code).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Скопировать ссылку подписки' }).click();
  await expect.poll(() => pastedLink(page)).toBe(url);
  await dialog.getByRole('button', { name: 'Показать QR-код' }).click();
  await expect(code).toBeVisible();
});

test('hidden subscription skips copy and Happ TV uses pairing instead of the link', async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route('https://check.happ.su/**', (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  const dialog = await openSetup(page, true);
  const copy = dialog.getByRole('button', { name: 'Скопировать ссылку подписки' });
  const code = dialog.getByRole('img', { name: 'QR-код подписки' });
  await dialog.getByRole('button', { name: /Приложение уже установлено/ }).click();
  await expect(code).toBeVisible();
  await expect(copy).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Android TV', exact: true }).click();
  await dialog.getByRole('button', { name: 'Далее', exact: true }).click();
  await expect(dialog.getByPlaceholder('A1B2C')).toBeVisible();
  await expect(copy).toHaveCount(0);
  await expect(code).toHaveCount(0);
  expect(requests).toEqual([]);
});

test('compact installation keeps both sources and Next in view', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const dialog = await openSetup(page, false, true);
  await dialog.getByRole('button', { name: 'Android', exact: true }).click();
  const next = dialog.getByRole('button', { name: 'Далее', exact: true });
  await expect(next).toBeInViewport({ ratio: 1, timeout: 2500 });
  for (const [name, path] of [
    ['Скачать в Google Play', 'play'],
    ['Скачать APK', 'app.apk'],
  ]) {
    const group = dialog.getByRole('group', { name });
    await group.getByRole('button', { name: 'Копировать' }).click();
    await expect.poll(() => pastedLink(page)).toBe(`https://example.test/${path}`);
    await group.getByRole('button', { name: 'QR-код' }).click();
    await expect(group.getByRole('img', { name })).toBeVisible();
  }
  await next.click();
  await expect(dialog.getByRole('heading', { name: 'Добавьте подписку' })).toBeVisible();
  await expect(next).toBeInViewport({ ratio: 1, timeout: 1800 });
});

test('compact picker shows all six platforms without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const dialog = await openSetup(page);
  for (const name of ['Android', 'iOS', 'Windows', 'macOS', 'Android TV', 'Apple TV']) {
    await expect(dialog.getByRole('button', { name, exact: true })).toBeInViewport({
      ratio: 1,
      timeout: 1500,
    });
  }
});
