import { expect, type Page, test } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';

const method = {
  id: 'yookassa',
  name: 'YooKassa',
  min_amount_kopeks: 10000,
  max_amount_kopeks: 100000,
  is_available: true,
  quick_amounts: [30000],
  open_url_direct: false,
  options: ['card', 'sbp', 'link_method'].map((id) => ({ id, name: id })),
};
const card = {
  id: 3,
  method_type: 'bank_card',
  card_last4: '1234',
  card_type: 'visa',
  created_at: '2026-03-01',
};
const sbp = { id: 4, method_type: 'sbp', title: 'Test Bank', created_at: '2026-03-01' };
async function prepare(page: Page) {
  return prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/balance/payment-methods': [method],
      '/api/cabinet/balance/saved-cards': {
        topup_enabled: true,
        recurrent_enabled: false,
        cards: [card, sbp],
      },
      '/api/cabinet/balance/pending-payments/yookassa/42': {
        id: 42,
        method: 'yookassa',
        amount_kopeks: 30000,
        status: 'succeeded',
        is_paid: true,
      },
    },
  });
}
test('chooses the newest SBP binding and pays with an explicitly chosen card only once @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepare(page);
  const requests: unknown[] = [];
  await page.route('**/api/cabinet/balance/topup/saved-card', async (route) => {
    expect(route.request().method()).toBe('POST');
    requests.push(route.request().postDataJSON());
    await route.fulfill({
      json: {
        payment_id: '42',
        amount_kopeks: 30000,
        payment_url: 'https://payments.example.test/42',
        status: 'pending',
      },
    });
  });
  await page.goto('/balance/top-up/yookassa?amount=300&returnTo=%2Fprofile');
  const selected = page.getByRole('button', { name: /Test Bank/ });
  await expect(selected).toHaveAttribute('aria-pressed', 'true', { timeout: 4000 });
  await selected.click();
  await page.getByRole('button', { name: /1234/ }).click();
  await expect(page.getByRole('button', { name: /1234/ })).toHaveAttribute('aria-pressed', 'true');
  expect(requests).toHaveLength(0);
  await page.getByRole('button', { name: 'Top Up', exact: true }).evaluate((button) => {
    (button as HTMLButtonElement).click();
    (button as HTMLButtonElement).click();
  });
  await expect(page).toHaveURL('/profile');
  await expect(page.getByText('Balance topped up!', { exact: true })).toBeVisible();
  expect(requests).toEqual([
    {
      payment_method: 'yookassa',
      payment_option: 'saved_card',
      amount_kopeks: 30000,
      saved_card_id: 3,
      checkout_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    },
  ]);
  expect(apiRequests.filter((r) => r.includes('/pending-payments/'))).toEqual([
    'GET /api/cabinet/balance/pending-payments/yookassa/42',
  ]);
});

test('another payment method submits a hosted option without a saved charge @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepare(page);
  const requests: unknown[] = [];
  await page.route('**/api/cabinet/balance/topup', async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({
      json: {
        payment_id: '43',
        amount_kopeks: 30000,
        payment_url: 'https://payments.example.test/43',
        status: 'pending',
      },
    });
  });
  await page.goto('/balance/top-up/yookassa?amount=300');
  await expect(page.getByRole('button', { name: /Test Bank/ })).toBeVisible();
  await page.getByRole('button', { name: 'Another payment method' }).click({ timeout: 4000 });
  await expect(page.getByText('Payment link is ready')).toBeVisible();
  expect(requests).toEqual([
    {
      payment_method: 'yookassa',
      payment_option: 'link_method',
      amount_kopeks: 30000,
      language: 'en',
    },
  ]);
  expect(apiRequests.filter((r) => r.endsWith('topup/saved-card'))).toEqual([]);
});

test('bindings are manageable when top-ups are enabled independently of recurring @critical-flow', async ({
  page,
}) => {
  await prepare(page);
  await page.goto('/balance');
  await page.getByText('Saved payment methods', { exact: true }).first().click({ timeout: 4000 });
  await expect(page).toHaveURL('/balance/saved-cards');
  await expect(page.getByText('SBP · Test Bank', { exact: true })).toBeVisible();
  await expect(page.getByText(/1234/)).toBeVisible();
});

test('no automatic retry after losing an SBP response, even on reload @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepare(page);
  const requests: Record<string, unknown>[] = [];
  await page.route('**/api/cabinet/balance/topup/saved-card', async (route) => {
    requests.push(route.request().postDataJSON());
    await route.abort('failed');
  });
  await page.goto('/balance/top-up/yookassa?amount=300');
  await expect(page.getByRole('button', { name: /Test Bank/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Top Up', exact: true }).click();
  await expect(page.getByText('Payment status unknown')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Payment status unknown')).toBeVisible();
  await expect(page.getByText('Check status')).toHaveCount(0);
  expect(requests).toEqual([
    {
      payment_method: 'yookassa',
      payment_option: 'saved_card',
      amount_kopeks: 30000,
      saved_card_id: 4,
      checkout_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    },
  ]);
  expect(
    await page.evaluate(() =>
      JSON.parse(sessionStorage.getItem('topup_pending_payment') ?? 'null'),
    ),
  ).toMatchObject({ owner_id: 1, payment_id: '', saved_card_id: 4, amount_kopeks: 30000 });
  expect(
    apiRequests.filter((r) => r.includes('/pending-payments/') || r.endsWith('topup')),
  ).toEqual([]);
});

test('checks SBP limits before sending and uses the selected amount in kopeks @critical-flow', async ({
  page,
}) => {
  await prepare(page);
  await page.route('**/api/cabinet/balance/payment-methods', (route) =>
    route.fulfill({
      json: [
        {
          ...method,
          options: method.options.map((option) => ({
            ...option,
            min_amount_kopeks: option.id === 'sbp' ? 30000 : 10000,
          })),
        },
      ],
    }),
  );
  const requests: unknown[] = [];
  await page.route('**/api/cabinet/balance/topup/saved-card', async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({
      json: { payment_id: '42', amount_kopeks: 30000, payment_url: '', status: 'pending' },
    });
  });
  await page.goto('/balance/top-up/yookassa?amount=100');
  await expect(page.getByRole('button', { name: /Test Bank/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const submit = page.getByRole('button', { name: 'Top Up', exact: true });
  await submit.click();
  await expect(page.getByRole('alert')).toBeVisible();
  expect(requests).toEqual([]);
  await page.getByRole('button', { name: '3 $', exact: true }).click();
  await submit.click();
  await expect(page.getByText('Balance topped up!', { exact: true })).toBeVisible();
  expect(requests).toEqual([expect.objectContaining({ amount_kopeks: 30000, saved_card_id: 4 })]);
});

for (const option of ['card', 'link_method'] as const) {
  test(`first payment without bindings via ${option} @critical-flow`, async ({ page }) => {
    await prepare(page);
    await page.route('**/api/cabinet/balance/saved-cards', (route) =>
      route.fulfill({ json: { topup_enabled: true, recurrent_enabled: false, cards: [] } }),
    );
    const requests: unknown[] = [];
    await page.route('**/api/cabinet/balance/topup', async (route) => {
      requests.push(route.request().postDataJSON());
      await route.fulfill({
        json: {
          payment_id: '43',
          amount_kopeks: 30000,
          payment_url: 'https://payments.example.test/43',
          status: 'pending',
        },
      });
    });
    await page.goto('/balance/top-up/yookassa?amount=300');
    await expect(page.getByRole('button', { name: 'SBP', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    if (option === 'card') {
      await page.getByRole('button', { name: 'Card', exact: true }).click();
      await page.getByRole('button', { name: 'Top Up', exact: true }).click();
    } else await page.getByRole('button', { name: 'Pay and save this payment method' }).click();
    await expect(page.getByText('Payment link is ready')).toBeVisible();
    expect(requests).toEqual([
      expect.objectContaining({ payment_option: option, amount_kopeks: 30000 }),
    ]);
  });
}

test('the first word of the saved method label fits a narrow screen', async ({ page }) => {
  await prepareAuthenticatedPage(page, {
    language: 'ru',
    responses: {
      '/api/cabinet/balance/saved-cards': {
        topup_enabled: true,
        recurrent_enabled: false,
        cards: [card],
      },
    },
  });
  await page.goto('/balance/saved-cards');
  const label = page.getByText('Сохранённая карта •• 1234', { exact: true });
  await expect(label).toBeVisible();
  const lines = await label.evaluate(async (element) => {
    await document.fonts.ready;
    const range = document.createRange();
    if (!element.firstChild) throw new Error('Missing card label');
    range.setStart(element.firstChild, 0);
    range.setEnd(element.firstChild, 'Сохранённая'.length);
    return range.getClientRects().length;
  });
  expect(lines).toBe(1);
});

for (const ordinary of [true, false]) {
  test(
    'no implicit linking when link_method comes first, card ' + ordinary + ' @critical-flow',
    async ({ page }) => {
      const options = [method.options[2], ...(ordinary ? [method.options[0]] : [])];
      await prepareAuthenticatedPage(page, {
        responses: {
          '/api/cabinet/balance/payment-methods': [{ ...method, options }],
          '/api/cabinet/balance/saved-cards': { topup_enabled: true, cards: [] },
          '/api/cabinet/balance/topup': { payment_id: '42', amount_kopeks: 30000 },
        },
      });
      await page.goto('/balance/top-up/yookassa?amount=300');
      const submit = page.getByRole('button', { name: 'Top Up', exact: true });
      if (!ordinary) {
        await expect(submit).toBeDisabled({ timeout: 3000 });
        return;
      }
      const post = page.waitForRequest('**/api/cabinet/balance/topup');
      await submit.click();
      expect((await post).postDataJSON().payment_option).toBe('card');
    },
  );
}
