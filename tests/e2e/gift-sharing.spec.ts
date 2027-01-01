import { test, expect, type Page } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';

const api = {
  gift_code: `GIFT_${'A'.repeat(59)}`,
  cabinet_claim_url: 'https://cabinet.example.test/buy/gift/website-only',
  bot_claim_url: 'https://t.me/ExampleBot?start=GIFT_bot_only',
};
const base = {
  status: 'paid',
  tariff_name: 'Base',
  period_days: 30,
  is_claimable: true,
  is_gift: true,
  device_limit: 2,
};
const urls = { result: '/gift/result?token=request-only', sent: '/gift?tab=myGifts' };
type Surface = keyof typeof urls;
const visible = (page: Page) => page.getByRole('main');
const clipboard = (page: Page) => page.evaluate(() => sessionStorage.getItem('mock-clipboard'));
async function open(
  page: Page,
  surface: Surface,
  fields: Record<string, unknown>,
  language = 'en',
) {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value: string) => sessionStorage.setItem('mock-clipboard', value),
      },
    }),
  );
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    language,
    featureFlags: { giftEnabled: true },
    responses: {
      '/api/cabinet/branding/gift-enabled': { enabled: true },
      '/api/cabinet/branding/telegram-widget': { bot_username: 'SpareBot', enabled: true },
      '/api/cabinet/gift/config': { is_enabled: true, tariffs: [] },
      '/api/cabinet/gift/purchase/request-only': {
        ...base,
        purchase_token: 'display-only',
        ...fields,
      },
      '/api/cabinet/gift/sent': [{ ...base, token: 'display-only', ...fields }],
      '/api/cabinet/gift/received': [
        { ...base, token: 'received-only', sender_display: 'Test sender' },
      ],
    },
  });
  await page.goto(urls[surface]);
  if (surface === 'sent') await expect(visible(page).getByText(/Test sender/)).toBeVisible();
  return apiRequests;
}

test('result shares an API code without creating any links @critical-flow', async ({ page }) => {
  await open(page, 'result', { gift_code: api.gift_code });
  const main = visible(page);
  await expect(main.getByText(api.gift_code, { exact: true })).toBeVisible();
  await expect(main.getByText(/display-only|SpareBot|localhost|request-only/)).toHaveCount(0);
  await main.getByRole('button', { name: 'Copy message' }).click();
  const value = await clipboard(page);
  expect(value).toContain(api.gift_code);
  expect(value).not.toMatch(/https?:|display-only|SpareBot|null/);
});

test('sent gift shares a single API link without inventing code or cabinet address @critical-flow', async ({
  page,
}) => {
  await open(page, 'sent', { bot_claim_url: api.bot_claim_url });
  const main = visible(page);
  await expect(main.getByText(api.bot_claim_url, { exact: true })).toBeVisible();
  await expect(main.getByText(/display-only|SpareBot|localhost|request-only/)).toHaveCount(0);
  await main.getByRole('button', { name: 'SHARE', exact: true }).click();
  const value = await clipboard(page);
  expect(value).toContain(api.bot_claim_url);
  expect(value).not.toMatch(/localhost|display-only|SpareBot|null/);
});

for (const surface of ['result', 'sent'] as const) {
  for (const fields of [
    api,
    { gift_code: api.gift_code },
    { bot_claim_url: api.bot_claim_url },
    { cabinet_claim_url: api.cabinet_claim_url },
  ]) {
    test(`${surface} copies only supplied fields: ${Object.keys(fields).join(', ')} @critical-flow`, async ({
      page,
    }) => {
      const requests = await open(page, surface, fields);
      const main = visible(page);
      await expect(main.getByText(Object.values(fields)[0], { exact: true })).toBeVisible();
      for (const [key, value] of Object.entries(api)) {
        const item = main.getByText(value, { exact: true });
        if (!(key in fields)) {
          await expect(item).toHaveCount(0);
          continue;
        }
        await expect(item).toBeVisible();
        await main
          .getByRole('group')
          .filter({ hasText: value })
          .getByRole('button', { name: 'Copy', exact: true })
          .click({ timeout: 2600 });
        await expect.poll(() => clipboard(page)).toBe(value);
      }
      await main
        .getByRole('button', { name: surface === 'result' ? 'Copy message' : 'SHARE', exact: true })
        .click();
      await expect.poll(() => clipboard(page)).toContain('I have a gift');
      const text = await clipboard(page);
      for (const [key, value] of Object.entries(api))
        expect(text?.includes(value)).toBe(key in fields);
      expect(text).not.toMatch(/localhost|request-only|display-only|SpareBot|null|undefined/);
      expect(requests.filter((req) => /^POST/.test(req) && req.includes('/gift/'))).toEqual([]);
    });
  }
}

for (const surface of ['result', 'sent'] as const) {
  test(`${surface} offers refresh and support for an empty response @critical-flow`, async ({
    page,
  }) => {
    await open(page, surface, {});
    const main = visible(page);
    await expect(main.getByRole('link', { name: 'Support', exact: true })).toHaveAttribute(
      'href',
      '/support',
    );
    await expect(main.getByRole('button', { name: /^(Copy|Copy message|SHARE)$/ })).toHaveCount(0);
    const updated = { ...base, ...api, purchase_token: 'display-only', token: 'display-only' };
    await page.route(
      surface === 'result' ? '**/gift/purchase/request-only' : '**/gift/sent',
      (route) => route.fulfill({ json: surface === 'result' ? updated : [updated] }),
    );
    await main.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(main.getByText(api.gift_code, { exact: true })).toBeVisible();
  });
}

test('result needs no short display id to use a canonical claim link @critical-flow', async ({
  page,
}) => {
  await open(page, 'result', { purchase_token: null, cabinet_claim_url: api.cabinet_claim_url });
  await expect(visible(page).getByText(api.cabinet_claim_url, { exact: true })).toBeVisible();
});

for (const surface of ['result', 'sent'] as const) {
  test(`${surface} never offers a refunded gift even with stale links @critical-flow`, async ({
    page,
  }) => {
    await open(page, surface, { ...api, status: 'failed', refunded: true });
    const main = visible(page);
    await expect(main.getByText('Payment refunded', { exact: true })).toBeVisible();
    await expect(main.getByRole('button', { name: /^(Copy|Copy message|SHARE)$/ })).toHaveCount(0);
    for (const value of Object.values(api))
      await expect(main.getByText(value, { exact: true })).toHaveCount(0);
  });
}

test('sent never offers stale data on failed without guessing the reason @critical-flow', async ({
  page,
}) => {
  await open(page, 'sent', { ...api, status: 'failed' });
  const main = visible(page);
  await expect(main.getByText('Payment refunded', { exact: true })).toHaveCount(0);
  await expect(main.getByRole('button', { name: 'SHARE', exact: true })).toHaveCount(0);
  for (const value of Object.values(api))
    await expect(main.getByText(value, { exact: true })).toHaveCount(0);
});

test('long gift code has room on a narrow Russian result screen @critical-flow', async ({
  page,
}) => {
  await open(page, 'result', api, 'ru');
  const code = visible(page).getByText(api.gift_code, { exact: true });
  await expect(code).toBeVisible();
  expect(await code.evaluate((el) => el.clientWidth)).toBeGreaterThanOrEqual(145);
});

test('refresh and support are touch sized and refresh stays named @critical-flow', async ({
  page,
}) => {
  await open(page, 'result', {});
  const main = visible(page);
  const refresh = main.getByRole('button', { name: 'Refresh', exact: true });
  const support = main.getByRole('link', { name: 'Support', exact: true });
  await expect(refresh).toBeVisible();
  for (const button of [refresh, support])
    expect(await button.evaluate((el) => el.offsetHeight)).toBeGreaterThanOrEqual(44);
  const { promise: pending, resolve: release } = Promise.withResolvers<void>();
  await page.route('**/gift/purchase/request-only', async (route) => {
    await pending;
    return route.fulfill({ json: { ...base, ...api } });
  });
  await refresh.click();
  try {
    await expect(refresh).toBeDisabled({ timeout: 2000 });
  } finally {
    release();
  }
});
