import { test, expect, type Page } from '@playwright/test';
import { prepare, open, quote } from './tariffCopyFixture';

async function chooseCopy(page: Page, opts: Record<string, unknown>, devices = false) {
  const requests = await prepare(page, opts);
  await enter(page, devices);
  return requests;
}
async function enter(page: Page, devices: boolean) {
  await page.route('**/api/cabinet/subscription/purchase-tariff/preview', (route) => {
    const data = quote();
    data.device_selection.selectable = devices;
    return route.fulfill({ json: data });
  });
  const dialog = await open(page);
  await dialog.getByRole('button', { name: 'Buy one more' }).click();
  await expect(page.getByRole('button', { name: 'Pay', exact: true })).toBeEnabled();
}
for (const provider of ['cispay', 'payhot'] as const) {
  test(`confirms ${provider} copy with the exact quoted terms and retries safely @critical-flow`, async ({
    page,
  }) => {
    const prefix = `/api/cabinet/subscription/${provider}-recurrent/`;
    const requests = await chooseCopy(page, {
      [`${provider}_recurrent_enabled`]: true,
      payhot_recurrent_methods: ['card'],
    });
    const quotes: unknown[] = [],
      orders: unknown[] = [];
    let release!: () => void;
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(`**${prefix}**`, async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      expect(req.method()).toBe('POST');
      expect(url.search).toBe('');
      if (url.pathname === `${prefix}quote`) {
        quotes.push(req.postDataJSON());
        return route.fulfill({
          json: {
            quote_id: 'consent',
            amount_kopeks: 12300,
            period_days: 30,
            expires_at: new Date(Date.now() + 300000).toISOString(),
            payment_method: 'card',
            source_subscription_id: null,
            first_payment_required: true,
          },
        });
      }
      expect(url.pathname).toBe(`${prefix}purchase`);
      orders.push(req.postDataJSON());
      if (orders.length === 1) {
        await wait;
        return route.fulfill({ status: 503, json: { detail: 'Interrupted' } });
      }
      return route.fulfill({ json: { subscription_id: 99, status: 'ACTIVE' } });
    });

    const setup = page.getByRole('button', {
      name: provider === 'cispay' ? 'Pay with CisPay and enable renewal' : 'Set up HOT Pay autopay',
    });
    await expect(setup).toBeEnabled();
    await setup.click();
    const submit = page.getByRole('button', { name: 'Pay for the period and enable' });
    await expect(submit).toBeEnabled();
    expect(quotes).toEqual([
      {
        tariff_id: 7,
        period_days: 30,
        as_copy: true,
        ...(provider === 'payhot' ? { payment_method: 'card' } : {}),
      },
    ]);
    await expect(page.getByText(/123[.,]00/).first()).toBeVisible();
    expect(orders).toHaveLength(0);
    await submit.dblclick();
    await expect.poll(() => orders.length).toBe(1);
    release();
    await expect(page.getByRole('alert')).toBeVisible();
    await submit.click();
    await expect.poll(() => orders.length).toBe(2);
    expect(orders[0]).toEqual({ quote_id: 'consent', checkout_id: expect.any(String) });
    await expect(page.getByRole('button', { name: 'Renew or buy more' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Pay', exact: true })).toHaveCount(0);
    expect(orders[1]).toEqual(orders[0]);
    expect(requests.filter((r) => r.includes('purchase-tariff') || r.endsWith('/renew'))).toEqual(
      [],
    );
  });
}

for (const [provider, name] of [
  ['platega', 'SBP'],
  ['lava', 'Lava'],
  ['cashera', 'Cashera'],
] as const) {
  test(`reviews ${provider} copy price again when expired and preserves checkout after a lost response @critical-flow`, async ({
    page,
  }) => {
    const prefix = `/api/cabinet/subscription/${provider}-recurrent/`;
    const requests = await prepare(page, { [`${provider}_recurrent_enabled`]: true });
    const prices: unknown[] = [],
      orders: Record<string, string>[] = [];
    let release!: () => void;
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(`**${prefix}**`, async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      const params = Object.fromEntries(url.searchParams);
      if (url.pathname === `${prefix}purchase-preview`) {
        expect(req.method()).toBe('GET');
        prices.push(params);
        const expired = prices.length === 1;
        return route.fulfill({
          json: {
            amount_kopeks: expired ? 12000 : 15000,
            charge_days: 30,
            selected_device_limit: 3,
            interval: 'month',
            quote_id: expired ? 'old' : 'new',
            expires_at: new Date(Date.now() + (expired ? -5000 : 300000)).toISOString(),
          },
        });
      }
      expect(req.method()).toBe('POST');
      expect(url.pathname).toBe(`${prefix}purchase`);
      expect(req.postDataJSON()).toEqual({});
      orders.push(params);
      if (orders.length === 1) {
        await wait;
        return route.fulfill({ status: 503, json: { detail: 'Interrupted' } });
      }
      return route.fulfill({
        json: { status: 'PENDING', redirect_url: null, subscription_id: 99 },
      });
    });
    await enter(page, true);
    const submit = page.getByRole('button', { name: new RegExp(`Subscribe with ${name}`) });
    await expect(submit).toBeEnabled();
    const query = { tariff_id: '7', selected_device_limit: '3', as_copy: 'true' };
    expect(prices).toEqual([query]);
    await submit.click();
    await expect.poll(() => prices.length).toBe(2);
    await expect(submit).toBeEnabled();
    expect(orders).toHaveLength(0);
    await expect(page.getByText(/1[.]50.*30/).first()).toBeVisible();
    await submit.dblclick();
    await expect.poll(() => orders.length).toBe(1);
    release();
    await expect(page.getByText('Interrupted', { exact: true })).toBeVisible();
    await submit.click();
    await expect(page).toHaveURL('/subscriptions');
    expect(prices).toEqual([query, query]);
    expect(orders).toHaveLength(2);
    expect(orders[0]).toEqual({ ...query, quote_id: 'new', checkout_id: expect.any(String) });
    expect(orders[1]).toEqual(orders[0]);
    expect(requests.filter((r) => r.includes('purchase-tariff') || r.endsWith('/renew'))).toEqual(
      [],
    );
  });
}

for (const provider of ['cispay', 'payhot']) {
  test(`${provider} refreshes expired consent before purchase @critical-flow`, async ({ page }) => {
    await chooseCopy(page, {
      [`${provider}_recurrent_enabled`]: true,
      payhot_recurrent_methods: ['card'],
    });
    const calls: string[] = [];
    await page.route(`**/api/cabinet/subscription/${provider}-recurrent/**`, (route) => {
      const price = route.request().url().endsWith('/quote');
      calls.push(price ? 'price' : 'send');
      return route.fulfill({
        json: {
          quote_id: `version-${calls.length}`,
          expires_at: new Date(Date.now() + (calls.length === 1 ? -60000 : 300000)).toISOString(),
          amount_kopeks: calls.length === 1 ? 15000 : 17500,
          period_days: 30,
          payment_method: 'card',
        },
      });
    });
    await page
      .getByRole('button', {
        name:
          provider === 'cispay' ? 'Pay with CisPay and enable renewal' : 'Set up HOT Pay autopay',
      })
      .click();
    const submit = page.getByRole('button', { name: 'Pay for the period and enable' });
    await submit.click();
    await expect.poll(() => calls.length).toBe(2);
    expect(calls).toEqual(['price', 'price']);
    await expect(page.getByText(/175[.,]00/).first()).toBeVisible();
    await expect(submit).toBeEnabled();
  });
}

for (const provider of ['cispay', 'payhot', 'platega', 'lava', 'cashera']) {
  test(`${provider} copy returns to selection on a definite limit refusal @critical-flow`, async ({
    page,
  }) => {
    const requests = await prepare(page, {
      [`${provider}_recurrent_enabled`]: true,
      payhot_recurrent_methods: ['card'],
    });
    const consent = provider === 'cispay' || provider === 'payhot';
    const calls: string[] = [];
    await page.route(`**/api/cabinet/subscription/${provider}-recurrent/**`, (route) => {
      const price = !new URL(route.request().url()).pathname.endsWith('/purchase');
      calls.push(price ? 'price' : 'send');
      return price
        ? route.fulfill({
            json: {
              quote_id: 'consent',
              expires_at: new Date(Date.now() + 300000).toISOString(),
              amount_kopeks: 17500,
              period_days: 30,
              charge_days: 30,
              selected_device_limit: 3,
              payment_method: 'card',
            },
          })
        : route.fulfill({ status: 400, json: { detail: 'max_subscriptions_reached' } });
    });
    await enter(page, true);
    const back = page.getByRole('button', { name: /← Back/ });
    await expect(back).toBeVisible();
    const setup = page.getByRole('button', {
      name: provider === 'cispay' ? 'Pay with CisPay and enable renewal' : 'Set up HOT Pay autopay',
    });
    if (consent) await setup.click();
    else await expect.poll(() => calls.length).toBe(1);
    await back.click();
    await page.getByRole('button', { name: 'Renew or buy more' }).click();
    await page.getByRole('button', { name: 'Buy one more' }).click();
    if (consent) await setup.click();
    await expect.poll(() => calls.length).toBe(2);
    await page
      .getByRole('button', { name: consent ? 'Pay for the period and enable' : /Subscribe with/ })
      .click();
    await expect(page.getByRole('alert')).toContainText('maximum number of subscriptions');
    await expect(page.getByRole('button', { name: 'Renew or buy more' })).toBeEnabled();
    expect(calls).toEqual(['price', 'price', 'send']);
    expect(requests.filter((r) => r.includes('purchase-tariff') || r.endsWith('/renew'))).toEqual(
      [],
    );
  });
}

for (const provider of ['platega', 'lava', 'cashera']) {
  test(`${provider} fixed limit copy requires a new choice after an uncertain checkout @critical-flow`, async ({
    page,
  }) => {
    await prepare(page, { [`${provider}_recurrent_enabled`]: true });
    const orders: string[] = [];
    await page.route(`**/api/cabinet/subscription/${provider}-recurrent/**`, (route) => {
      const req = route.request();
      orders.push(req.method() + ' ' + new URL(req.url()).search);
      return route.fulfill({ status: 503, json: { detail: 'Interrupted' } });
    });
    await enter(page, false);
    await page.getByRole('button', { name: /Subscribe with/ }).click();
    await expect(page.getByRole('alert')).toContainText('check your subscription and balance');
    await expect(page.getByRole('button', { name: 'Renew or buy more' })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Subscribe with/ })).toHaveCount(0);
    expect(orders).toEqual(['POST ?tariff_id=7&as_copy=true']);
  });
}

test('HOT Pay clears the copy only when the pending checkout becomes active @critical-flow', async ({
  page,
}) => {
  await chooseCopy(page, { payhot_recurrent_enabled: true, payhot_recurrent_methods: ['card'] });
  const calls: string[] = [];
  await page.route('**/api/cabinet/subscription/payhot-recurrent/*', (route) => {
    const quote = route.request().url().endsWith('/quote');
    calls.push(quote ? 'quote' : 'order');
    return route.fulfill({
      json: quote
        ? {
            quote_id: 'consent',
            amount_kopeks: 12300,
            period_days: 30,
            payment_method: 'card',
            expires_at: new Date(Date.now() + 300000).toISOString(),
          }
        : { subscription_id: 99, status: 'PENDING' },
    });
  });
  await page.route('**/api/cabinet/subscription/payhot-recurrent?subscription_id=99', (route) => {
    calls.push(route.request().method());
    return route.fulfill({ json: { subscription_id: 99, status: 'ACTIVE' } });
  });
  await page.getByRole('button', { name: 'Set up HOT Pay autopay' }).click();
  await page.getByRole('button', { name: 'Pay for the period and enable' }).click();
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Renew or buy more' })).toBeEnabled();
  expect(calls).toEqual(['quote', 'order', 'GET']);
});
