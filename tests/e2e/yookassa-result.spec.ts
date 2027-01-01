import { expect, test } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';

const method = {
  id: 'yookassa',
  name: 'YooKassa',
  min_amount_kopeks: 10000,
  max_amount_kopeks: 100000,
  is_available: true,
  quick_amounts: [30000],
  open_url_direct: false,
};
const created = {
  payment_id: '42',
  amount_kopeks: 30000,
  payment_url: 'https://payments.example.test/42',
  status: 'pending',
};
const paid = {
  id: 42,
  amount_kopeks: 30000,
  method: 'yookassa',
  status: 'succeeded',
  is_paid: true,
};
const key = 'topup_pending_payment';
test('the created payment is tied to the payer before leaving and a different paid ID cannot settle it @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/balance/payment-methods': [method],
      '/api/cabinet/balance/topup': created,
      '/api/cabinet/balance/pending-payments/yookassa/42': { ...paid, id: 43 },
    },
  });
  await page.goto('/balance/top-up/yookassa?amount=300&returnTo=%2Fprofile');
  await page.getByRole('button', { name: 'Top Up', exact: true }).click();
  await expect.poll(() => apiRequests.filter((r) => r.endsWith('yookassa/42')).length).toBe(1);
  expect(
    await page.evaluate((k) => JSON.parse(sessionStorage.getItem(k) ?? 'null'), key),
  ).toMatchObject({ payment_id: '42', owner_id: 1, amount_kopeks: 30000 });
  await expect(page.getByText('Payment link is ready')).toBeVisible();
  await expect(page.getByRole('dialog').getByText('Balance topped up!')).toHaveCount(0);
  await page.route('**/api/cabinet/balance/pending-payments/yookassa/42', (route) =>
    route.fulfill({ json: paid }),
  );
  await page.goto('/balance/top-up/result?method=yookassa&status=failed');
  await expect(page).toHaveURL('/profile');
  await expect(page.getByText('Balance topped up!', { exact: true })).toBeVisible();
  expect(apiRequests.filter((r) => r === 'POST /api/cabinet/balance/topup')).toHaveLength(1);
});

test('a disconnect after submitting keeps the attempt without inviting another charge @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: { '/api/cabinet/balance/payment-methods': [method] },
  });
  let posts = 0;
  await page.route('**/api/cabinet/balance/topup', async (route) => {
    posts++;
    await route.abort('failed');
  });
  await page.goto('/balance/top-up/yookassa?amount=300');
  await page.getByRole('button', { name: 'Top Up', exact: true }).click();
  await expect(page.getByText('Payment status unknown')).toBeVisible({ timeout: 4000 });
  await expect(page.getByText('Check status')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Top Up', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Balance and history' }).click();
  await expect(page).toHaveURL('/balance');
  expect(
    await page.evaluate((k) => JSON.parse(sessionStorage.getItem(k) ?? 'null'), key),
  ).toMatchObject({ payment_id: '', owner_id: 1, amount_kopeks: 30000 });
  expect(posts).toBe(1);
  expect(apiRequests.filter((r) => r.includes('pending-payments'))).toEqual([]);
});

test('balance keeps the YooKassa provider during a return without storage @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page);
  await page.goto('/balance?method=yookassa&success=true');
  await expect(page.getByText('Payment status unknown')).toBeVisible({ timeout: 4000 });
  await expect(page.getByText('Balance Topped Up!')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page).toHaveURL('/');
  expect(apiRequests.filter((r) => r.includes('/pending-payments'))).toEqual([]);
});

test('the hosted payment can be checked without repeating a POST @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/balance/payment-methods': [method],
      '/api/cabinet/balance/topup': created,
    },
  });
  const requests: string[] = [];
  await page.route('**/api/cabinet/balance/pending-payments/yookassa/42', async (route) => {
    requests.push(route.request().method());
    if (requests.length === 1) return route.fulfill({ status: 503, json: {} });
    await route.fulfill({ json: paid });
  });
  await page.goto('/balance/top-up/yookassa?amount=300&returnTo=%2Fprofile');
  await page.getByRole('button', { name: 'Top Up', exact: true }).click();
  await page.getByRole('button', { name: 'Check status' }).click({ timeout: 4000 });
  await expect(page).toHaveURL('/profile');
  await expect(page.getByText('Balance topped up!', { exact: true })).toBeVisible();
  expect(requests).toEqual(['GET', 'GET']);
  expect(apiRequests.filter((r) => r === 'POST /api/cabinet/balance/topup')).toHaveLength(1);
});

test('a late response cannot restore a cleared attempt @critical-flow', async ({ page }) => {
  await prepareAuthenticatedPage(page, {
    responses: { '/api/cabinet/balance/payment-methods': [method] },
  });
  const gate = Promise.withResolvers<void>();
  await page.route('**/api/cabinet/balance/topup', async (route) => {
    await gate.promise;
    await route.fulfill({ json: { ...created, payment_url: '' } });
  });
  await page.goto('/balance/top-up/yookassa?amount=300');
  const post = page.waitForRequest('**/api/cabinet/balance/topup');
  await page.getByRole('button', { name: 'Top Up', exact: true }).click();
  await post;
  await page.evaluate((k) => sessionStorage.removeItem(k), key);
  const done = page.waitForResponse('**/api/cabinet/balance/topup');
  gate.resolve();
  await (await done).finished();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  expect(await page.evaluate((k) => sessionStorage.getItem(k), key)).toBeNull();
  await expect(page).toHaveURL('/balance/top-up/yookassa?amount=300');
});

test('balance retains verification on conflicting provider parameters @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page);
  await page.goto('/balance?method=lava&method=yookassa&success=true');
  await expect(page.getByText('Payment status unknown')).toBeVisible({ timeout: 4000 });
  await expect(page.getByText('Balance Topped Up!')).toHaveCount(0);
  expect(apiRequests.filter((request) => request.includes('pending-payments'))).toEqual([]);
});

test('explicit Lava return leaves a pending YooKassa payment intact @critical-flow', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page);
  await page.addInitScript(
    (k) =>
      sessionStorage.setItem(
        k,
        JSON.stringify({
          method_id: 'yookassa',
          method_name: 'YooKassa',
          payment_id: '42',
          owner_id: 1,
          amount_kopeks: 30000,
          created_at: Date.now(),
        }),
      ),
    key,
  );
  await page.goto('/balance?method=lava&status=success');
  await expect(page.getByText('Balance Topped Up!', { exact: true })).toBeVisible({
    timeout: 4000,
  });
  expect(
    await page.evaluate((k) => JSON.parse(sessionStorage.getItem(k) ?? 'null'), key),
  ).toMatchObject({ method_id: 'yookassa', payment_id: '42' });
  expect(apiRequests.filter((r) => r.includes('/pending-payments/'))).toEqual([]);
});
