import { expect, test } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
import { classicPurchaseOptions } from './classicPurchasePricingFixture';
import { subscription } from './classicRenewalFixture';

const trial = { ...subscription, is_trial: true, status: 'trial', traffic_limit_gb: 30 };
const optionsPath = '/api/cabinet/subscription/purchase-options';
const previewPath = '/api/cabinet/subscription/purchase-preview';
const fixed = { ...classicPurchaseOptions.traffic, current: 0 };
const defaults = {
  '/api/cabinet/subscription': { has_subscription: true, subscription: trial },
  '/api/cabinet/subscriptions': { subscriptions: [trial], multi_tariff_enabled: false },
};
const preview = {
  total_price_kopeks: 9900,
  total_price_label: '99 ₽',
  per_month_price_kopeks: 9900,
  per_month_price_label: '99 ₽',
  balance_kopeks: 125000,
  balance_label: '1 250 ₽',
  missing_amount_kopeks: 0,
  can_purchase: true,
  breakdown: [{ label: 'Период', value: '99 ₽' }],
};

test('classic period shows the paid allowance instead of the active trial limit', async ({
  page,
}) => {
  const options = {
    ...classicPurchaseOptions,
    traffic: fixed,
    selection: { ...classicPurchaseOptions.selection, traffic_value: 0 },
    periods: classicPurchaseOptions.periods.map((period) =>
      period.period_days === 30 ? { ...period, traffic: fixed } : period,
    ),
  };
  await prepareAuthenticatedPage(page, {
    language: 'ru',
    responses: { ...defaults, [optionsPath]: options, [previewPath]: preview },
  });
  await page.goto('/subscription/purchase');
  const wizard = page.locator('[data-purchase-layout="classic"]');
  await expect(wizard.getByText('Период', { exact: true })).toBeVisible();
  await expect(wizard.getByText('Безлимитный трафик')).toBeVisible();
  await wizard.getByRole('button', { name: /^90 дней/ }).click();
  await expect(wizard.getByText('100 ГБ трафика')).toBeVisible();
  await expect(wizard.getByText('Безлимитный трафик')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

const selectable = {
  ...fixed,
  selectable: true,
  mode: 'selectable',
  current: 100,
  options: [
    { value: 100, label: '100 ГБ', price_kopeks: 0, price_label: '0 ₽', is_available: true },
    { value: 200, label: '200 ГБ', price_kopeks: 5000, price_label: '50 ₽', is_available: true },
    { value: 500, label: '500 ГБ', price_kopeks: 10000, price_label: '100 ₽', is_available: false },
    { value: 0, label: 'Безлимит', price_kopeks: 15000, price_label: '150 ₽', is_available: true },
  ],
};
const selectableOptions = {
  ...classicPurchaseOptions,
  traffic: selectable,
  periods: classicPurchaseOptions.periods.map((period) => ({ ...period, traffic: selectable })),
};

test('classic traffic cards distinguish an included package from an extra charge', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, {
    language: 'ru',
    responses: { ...defaults, [optionsPath]: selectableOptions, [previewPath]: preview },
  });
  await page.goto('/subscription/purchase');
  const wizard = page.locator('[data-purchase-layout="classic"]');
  await expect(wizard.getByText('Период', { exact: true })).toBeVisible();
  await expect(wizard.getByText('Безлимитный трафик')).toHaveCount(0);
  await wizard.getByRole('button', { name: /^Далее/ }).click();
  await expect(wizard.getByRole('button', { name: /^100 ГБ/ })).toContainText('Включено');
  await expect(wizard.getByRole('button', { name: /^500 ГБ/ })).toBeDisabled();
  const paid = wizard.getByRole('button', { name: /^200 ГБ/ });
  await expect(paid).toContainText(/\+50[.,]00\s₽/);
  const request = page.waitForRequest(
    (req) => req.url().endsWith(previewPath) && req.postDataJSON().selection.traffic_value === 200,
  );
  await paid.press('Enter');
  await request;
  await expect(paid).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('confirmation includes fixed unlimited traffic when the API only lists charges', async ({
  page,
}) => {
  const options = {
    ...classicPurchaseOptions,
    traffic: fixed,
    selection: { ...classicPurchaseOptions.selection, traffic_value: 0 },
    periods: classicPurchaseOptions.periods.map((period) => ({ ...period, traffic: fixed })),
  };
  await prepareAuthenticatedPage(page, {
    language: 'ru',
    responses: { ...defaults, [optionsPath]: options, [previewPath]: preview },
  });
  await page.goto('/subscription/purchase');
  const next = page.getByRole('button', { name: /^Далее/ });
  await next.click();
  await next.click();
  await expect(page.getByRole('button', { name: 'Оплатить' })).toBeEnabled();
  const summary = page.locator('[data-order-summary]');
  await expect(summary.getByText('Трафик', { exact: true })).toBeVisible();
  await expect(summary.getByText('Безлимит', { exact: true })).toBeVisible();
  await expect(summary.getByText('99 ₽', { exact: true })).toBeVisible();
});

test('confirmation keeps the quoted traffic charge and sends the selected package', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, {
    language: 'ru',
    responses: { ...defaults, [optionsPath]: selectableOptions },
  });
  await page.route(`**${previewPath}`, async (route) => {
    const { selection } = route.request().postDataJSON();
    await route.fulfill({
      json:
        selection.traffic_value === 200
          ? {
              ...preview,
              total_price_kopeks: 14900,
              total_price_label: '149 ₽',
              per_month_price_kopeks: 14900,
              per_month_price_label: '149 ₽',
              breakdown: [...preview.breakdown, { label: 'Трафик', value: '50 ₽' }],
            }
          : preview,
    });
  });
  const purchasePath = '/api/cabinet/subscription/purchase';
  await page.route(`**${purchasePath}`, (route) =>
    route.fulfill({ json: { success: true, was_trial_conversion: true, subscription } }),
  );
  await page.goto('/subscription/purchase');
  const next = page.getByRole('button', { name: /^Далее/ });
  await next.click();
  await page.getByRole('button', { name: /^200 ГБ/ }).click();
  await page.getByRole('button', { name: /^Далее.*149/ }).click();
  await next.click();
  const summary = page.locator('[data-order-summary]');
  const row = summary.locator('[data-order-summary-row]').filter({ hasText: 'Трафик' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('200 ГБ');
  await expect(row).toContainText('50 ₽');
  await expect(summary).toContainText('149.00 ₽');
  const request = page.waitForRequest((req) => req.url().endsWith(purchasePath));
  await page.getByRole('button', { name: 'Оплатить', exact: true }).click();
  expect((await request).postDataJSON().selection).toMatchObject({
    period_days: 30,
    traffic_value: 200,
    devices: 1,
  });
});

test('confirmation does not repeat the volume already supplied in the price label', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, {
    language: 'ru',
    responses: {
      ...defaults,
      [optionsPath]: selectableOptions,
      [previewPath]: {
        ...preview,
        breakdown: [...preview.breakdown, { label: 'Трафик · 100 ГБ', value: 'Включено' }],
      },
    },
  });
  await page.goto('/subscription/purchase');
  const next = page.getByRole('button', { name: /^Далее/ });
  await next.click();
  await next.click();
  await next.click();
  await expect(page.getByRole('button', { name: 'Оплатить' })).toBeEnabled();
  const summary = page.locator('[data-order-summary]');
  await expect(summary.getByText('Трафик · 100 ГБ')).toBeVisible();
  await expect(summary.getByText('100 ГБ', { exact: true })).toHaveCount(0);
});
