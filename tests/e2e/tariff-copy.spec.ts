import { test, expect } from '@playwright/test';
import { prepare, open, quote, inactive, plan } from './tariffCopyFixture';
test('offers live copies before pricing and renews the selected ID @critical-flow', async ({
  page,
}) => {
  const requests = await prepare(page);
  const dialog = await open(page);
  await expect(dialog.getByRole('button', { name: /Standard · #4[23]/ })).toHaveCount(2);
  await expect(dialog).not.toContainText(/#4[456]/);
  const buyAnother = dialog.getByRole('button', { name: 'Buy one more' });
  await expect(buyAnother).toBeVisible();
  expect(await buyAnother.evaluate((button) => button.offsetHeight)).toBeGreaterThanOrEqual(44);
  await dialog.getByRole('button', { name: /#43/ }).click();
  await expect(page).toHaveURL('/subscriptions/43/renew');
  await expect(page.getByText('Standard · #43', { exact: true })).toBeVisible();
  expect(requests.filter((r) => r.includes('purchase-tariff'))).toEqual([]);
});

test('buys an independent subscription with balance and one checkout ID on retry @critical-flow', async ({
  page,
}) => {
  await prepare(page, { cashera_recurrent_enabled: true }, inactive);
  const previews: unknown[] = [],
    orders: Record<string, unknown>[] = [];
  await page.route('**/api/cabinet/subscription/purchase-tariff**', (route) => {
    const req = route.request();
    expect(req.method()).toBe('POST');
    expect(new URL(req.url()).search).toBe('');
    if (req.url().endsWith('/preview')) {
      previews.push(req.postDataJSON());
      return route.fulfill({ json: quote() });
    }
    orders.push(req.postDataJSON());
    return orders.length === 1
      ? route.fulfill({ status: 503, json: { detail: 'Try again' } })
      : route.fulfill({ json: { success: true, subscription_id: 99 } });
  });
  const dialog = await open(page);
  await expect(dialog.getByRole('button', { name: /Renew/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Buy one more' }).click({ timeout: 5000 });
  const pay = page.getByRole('button', { name: 'Pay', exact: true });
  await expect(pay).toBeEnabled();
  const body = { tariff_id: 7, period_days: 30, as_copy: true };
  expect(previews).toEqual([body]);
  await expect(page.getByText(/3[.]50\s*\$/).first()).toBeVisible();
  await pay.dblclick();
  await expect.poll(() => orders.length).toBe(1);
  await expect(pay).toBeEnabled();
  await pay.click();
  await expect(page).toHaveURL('/subscriptions');
  const order = { ...body, checkout_id: expect.any(String) };
  expect(orders).toEqual([order, order]);
  expect(orders[1]).toEqual(orders[0]);
});

for (const preview of [false, true]) {
  test(`returns to explicit choice for a mismatched ${preview ? 'preview' : 'order'} @critical-flow`, async ({
    page,
  }) => {
    await prepare(page);
    const calls: string[] = [];
    await page.route('**/api/cabinet/subscription/purchase-tariff**', (route) => {
      const isPreview = route.request().url().endsWith('/preview');
      calls.push(isPreview ? 'price' : 'send');
      return isPreview && !preview
        ? route.fulfill({ json: quote() })
        : route.fulfill({
            status: 409,
            json: {
              detail: {
                code: preview ? 'copy_requires_new_subscription' : 'subscription_tariff_mismatch',
              },
            },
          });
    });
    const dialog = await open(page);
    await dialog.getByRole('button', { name: 'Buy one more' }).click();
    const pay = page.getByRole('button', { name: 'Pay', exact: true });
    if (!preview) await pay.click();
    await expect(page.getByRole('button', { name: 'Renew or buy more' })).toBeEnabled();
    await expect(page.getByRole('alert')).toContainText(/subscription/i);
    await expect(pay).toHaveCount(0);
    expect(calls).toEqual(preview ? ['price'] : ['price', 'send']);
  });
}

test('lets only a different owned plan through the switch filters @critical-flow', async ({
  page,
}) => {
  const requests = await prepare(page, {
    tariffs: [plan, { ...plan, id: 9, name: 'Second', is_current: false }],
  });
  await page.goto('/subscription/purchase?subscriptionId=43&mode=switch');
  await expect(page.getByRole('button', { name: 'Switch', exact: true })).toHaveCount(1);
  await expect(page.getByText('Second', { exact: true })).toBeVisible();
  await expect(page.getByText('Standard', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Renew or buy more' })).toHaveCount(0);
  expect(requests.filter((r) => r.includes('purchase-tariff'))).toEqual([]);
});

test('resets selection on return and when the purchase route changes mode @critical-flow', async ({
  page,
}) => {
  await prepare(page);
  const previews: unknown[] = [];
  await page.route('**/api/cabinet/subscription/purchase-tariff/preview', (route) => {
    previews.push(route.request().postDataJSON());
    return route.fulfill({ json: quote() });
  });
  const dialog = await open(page);
  const choose = page.getByRole('button', { name: 'Renew or buy more' });
  const another = dialog.getByRole('button', { name: 'Buy one more' });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(choose).toBeFocused({ timeout: 2000 });
  expect(previews).toHaveLength(0);
  await choose.click();
  await another.click();
  const pay = page.getByRole('button', { name: 'Pay', exact: true });
  await expect(pay).toBeEnabled();
  await page.getByRole('button', { name: /← Back/ }).click();
  await choose.click();
  await another.click();
  await expect(pay).toBeEnabled();
  await page.evaluate(() => {
    history.pushState(null, '', '/subscription/purchase?mode=configure');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(choose).toBeVisible();
  await expect(pay).toHaveCount(0);
  expect(previews).toHaveLength(2);
});

test('daily copy uses one day, shows the limit and never falls back to renewal @critical-flow', async ({
  page,
}) => {
  await prepare(page, {
    tariffs: [{ ...plan, is_daily: true, daily_price_kopeks: 5000, periods: [] }],
  });
  const calls: unknown[] = [];
  await page.route('**/api/cabinet/subscription/purchase-tariff**', (route) => {
    const preview = route.request().url().endsWith('/preview');
    calls.push([preview, route.request().postDataJSON()]);
    return preview
      ? route.fulfill({ json: quote(5000) })
      : route.fulfill({
          status: 409,
          json: { detail: { code: 'max_subscriptions_reached', max: 3 } },
        });
  });
  const dialog = await open(page);
  await dialog.getByRole('button', { name: 'Buy one more' }).click();
  const pay = page.getByRole('button', { name: 'Pay', exact: true });
  await pay.click();
  await expect(page.getByRole('alert')).toContainText('maximum number of subscriptions');
  await expect(pay).toHaveCount(0);
  const body = { tariff_id: 7, period_days: 1, as_copy: true };
  expect(calls).toEqual([
    [true, body],
    [false, { ...body, checkout_id: expect.any(String) }],
  ]);
});

test('disabled copies keep the empty state and hide purchased switch targets @critical-flow', async ({
  page,
}) => {
  const requests = await prepare(page, {
    tariff_copies_enabled: false,
    tariffs: [plan, { ...plan, id: 9, name: 'Second', is_current: false }],
  });
  await page.goto('/subscription/purchase');
  await expect(page.getByText('All tariffs already purchased', { exact: true })).toBeVisible();
  await expect(page.getByText('Standard', { exact: true })).toHaveCount(0);
  await page.goto('/subscription/purchase?subscriptionId=43&mode=switch');
  await expect(page.getByText('Standard · #43', { exact: true })).toBeVisible();
  await expect(page.getByText('Second', { exact: true })).toHaveCount(0);
  expect(requests.filter((r) => r.includes('purchase-tariff'))).toEqual([]);
});

test('Telegram Back closes copy choice and leaves the catalogue @telegram-flow', async ({
  page,
}) => {
  const requests = await prepare(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'TelegramWebviewProxy', {
      configurable: true,
      value: {
        postEvent(name: string, data: string) {
          if (name === 'web_app_setup_back_button')
            document.documentElement.dataset.nativeBack = String(JSON.parse(data).is_visible);
        },
      },
    });
  });
  const launch = new URLSearchParams({
    tgWebAppVersion: '8.0',
    tgWebAppPlatform: 'tdesktop',
    tgWebAppThemeParams: '{}',
  });
  await page.goto('/subscription/purchase#' + launch);
  const choice = page.getByRole('button', { name: 'Renew or buy more' });
  await choice.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-native-back', 'true', { timeout: 1800 });
  await page.evaluate(() => {
    const host = window as typeof window & {
      Telegram?: { WebView?: { receiveEvent: (name: string) => void } };
    };
    host.Telegram?.WebView?.receiveEvent('back_button_pressed');
  });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(choice).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('data-native-back', 'false');
  await expect(page).toHaveURL(/\/subscription\/purchase(?:#|$)/);
  expect(requests.filter((r) => r.includes('purchase-tariff'))).toEqual([]);
});

for (const daily of [false, true]) {
  test(`fixed device ${daily ? 'daily' : 'monthly'} copy handles an unknown result @critical-flow`, async ({
    page,
  }) => {
    await prepare(
      page,
      {
        tariffs: [
          {
            ...plan,
            purchase_device_selection_supported: false,
            ...(daily ? { is_daily: true, daily_price_kopeks: 5000, periods: [] } : {}),
          },
        ],
      },
      inactive,
    );
    const orders: Record<string, unknown>[] = [];
    await page.route('**/api/cabinet/subscription/purchase-tariff**', (route) => {
      expect(new URL(route.request().url()).pathname).toBe(
        '/api/cabinet/subscription/purchase-tariff',
      );
      expect(route.request().method()).toBe('POST');
      orders.push(route.request().postDataJSON());
      return orders.length === 1
        ? route.fulfill({ status: 503, json: { detail: 'Try again' } })
        : route.fulfill({ json: { success: true, subscription_id: 99 } });
    });
    const dialog = await open(page);
    await dialog.getByRole('button', { name: 'Buy one more' }).click();
    const pay = page.getByRole('button', { name: 'Pay', exact: true });
    await pay.click();
    await expect(page.getByText(/The operation may have completed/).first()).toBeVisible();
    expect(orders).toEqual([
      { tariff_id: 7, period_days: daily ? 1 : 30, as_copy: true, checkout_id: expect.any(String) },
    ]);
    if (daily) {
      await expect(pay).toBeDisabled();
    } else {
      await pay.click();
      await expect(page).toHaveURL('/subscriptions');
      expect(orders).toEqual([orders[0], orders[0]]);
    }
  });
}
