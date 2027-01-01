import { expect, test } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
import {
  clearEntrances,
  expectFadeEntrance,
  expectStationary,
  recordEntrances,
  expectNoEntranceErrors,
} from './entranceProbe';

test.afterEach(({ page }) => expectNoEntranceErrors(page));
import { responses, subscription } from './classicRenewalFixture';
import { classicPurchaseOptions } from './classicPurchasePricingFixture';

test('a late trial enters independently without repeating the entrance of the welcome banner', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/subscription/trial': {
        is_available: true,
        duration_days: 3,
        traffic_limit_gb: 10,
        device_limit: 1,
        requires_payment: false,
        price_kopeks: 0,
        price_rubles: 0,
      },
    },
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await recordEntrances(page, {
    trial: { css: 'main .subscription-hero--welcome-trial h3', closest: '.grid' },
    welcome: { css: 'main .subscription-hero h2' },
  });
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/cabinet/subscription/trial', async (route) => {
    await gate;
    await route.fallback();
  });
  try {
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Welcome!' }).getByRole('status')).toBeVisible();
    await expect(page.locator('main a[href="/subscription/purchase"]')).toHaveCount(0);
    await page.waitForTimeout(700);
    await clearEntrances(page);
  } finally {
    release();
  }
  await expectFadeEntrance(page, 'trial');
  await page.waitForTimeout(700);
  await expectStationary(page, ['welcome']);
  await expect(page.getByRole('button', { name: 'Activate Free' })).toBeVisible();
});

test('an immediately ready trial has one entrance rather than stacking two lifts', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/subscription/trial': {
        is_available: true,
        duration_days: 3,
        traffic_limit_gb: 10,
        device_limit: 1,
        requires_payment: false,
        price_kopeks: 0,
        price_rubles: 0,
      },
    },
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await recordEntrances(page, {
    trial: { css: 'main .subscription-hero--welcome-trial h3', closest: '.grid' },
  });
  await page.goto('/');
  await expectFadeEntrance(page, 'trial');
  expect(
    await page.evaluate(() => Math.max(...window.entranceFrames.trial.map((frame) => frame.y))),
  ).toBeLessThanOrEqual(8.05);
});

for (const mode of ['purchase', 'renewal'])
  test(`${mode} shows periods without replaying the heading or legacy banners after delayed metadata`, async ({
    page,
  }) => {
    const fixture = await prepareAuthenticatedPage(page, {
      responses: {
        ...responses,
        '/api/cabinet/subscription':
          mode === 'purchase'
            ? { has_subscription: true, subscription: { ...subscription, is_trial: true } }
            : responses['/api/cabinet/subscription'],
        '/api/cabinet/subscriptions': {
          subscriptions: [{ ...subscription, is_trial: mode === 'purchase' }],
          multi_tariff_enabled: false,
        },
        '/api/cabinet/subscription/purchase-options': classicPurchaseOptions,
        '/api/cabinet/subscription/purchase-preview': {
          total_price_kopeks: 9900,
          total_price_label: '99 ₽',
          balance_kopeks: 0,
          missing_amount_kopeks: 9900,
          can_purchase: false,
          breakdown: [],
        },
        '/api/cabinet/promo/group-discounts': {
          group_name: 'Entrance group',
          device_discount_percent: 0,
          server_discount_percent: 0,
          traffic_discount_percent: 0,
          period_discounts: {},
        },
      },
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await recordEntrances(page, {
      heading: { css: 'main h1' },
    });
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const periods = page.getByRole('button', { name: /30 (days|дней)/ }).first();
    await page.route('**/api/cabinet/subscription/' + mode + '-options**', async (route) => {
      await gate;
      await route.fallback();
    });
    try {
      await page.goto(mode === 'purchase' ? '/subscription/purchase' : '/subscriptions/42/renew');
      await expect(page.locator('main h1')).toBeVisible();
      await expect(periods).toHaveCount(0);
      await page.waitForTimeout(700);
      await clearEntrances(page);
    } finally {
      release();
    }
    await expect(periods).toBeEnabled();
    await expect(page.locator('main a[href="/info"]')).toHaveCount(0);
    await expect(page.getByText('Entrance group')).toHaveCount(0);
    expect(fixture.apiRequests).not.toContain('GET /api/cabinet/promo/group-discounts');
    await page.waitForTimeout(700);
    await expectStationary(page, ['heading']);
    expect([...fixture.unexpectedApiRequests]).toEqual([]);
  });
