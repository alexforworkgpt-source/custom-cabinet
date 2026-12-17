import { expect, test } from '@playwright/test';
import { browserTestUser, prepareAuthenticatedPage } from './cabinetTestHarness';

const activeSubscription = {
  id: 1,
  status: 'active',
  is_trial: false,
  start_date: '2026-08-01T00:00:00Z',
  end_date: '2026-09-15T00:00:00Z',
  days_left: 30,
  hours_left: 0,
  minutes_left: 0,
  time_left_display: '30 days',
  traffic_limit_gb: 100,
  traffic_used_gb: 25,
  traffic_used_percent: 25,
  device_limit: 3,
  connected_squads: [],
  servers: [],
  autopay_enabled: false,
  autopay_days_before: 0,
  subscription_url: 'https://subscription.example.test/browser-test',
  hide_subscription_link: false,
  is_active: true,
  is_expired: false,
  is_limited: false,
  tariff_id: 10,
  tariff_name: 'Standard',
};

const secondSubscription = {
  ...activeSubscription,
  id: 2,
  tariff_id: 20,
  tariff_name: 'Family',
};

const devicesResponse = {
  devices: [
    {
      hwid: 'device-12345678',
      platform: 'Windows',
      device_model: 'Test Laptop',
      created_at: '2026-08-01T00:00:00Z',
      local_name: 'Home laptop',
    },
  ],
  total: 1,
  device_limit: 3,
};

const trafficResponse = {
  success: true,
  cached: false,
  traffic_used_bytes: 25_000_000_000,
  traffic_used_gb: 25,
  traffic_limit_bytes: 100_000_000_000,
  traffic_limit_gb: 100,
  traffic_used_percent: 25,
  is_unlimited: false,
};

const connectionResponses = {
  '/api/cabinet/subscription/app-config': {
    platformNames: { windows: { en: 'Windows' }, android: { en: 'Android' } },
    hasSubscription: true,
    subscriptionUrl: activeSubscription.subscription_url,
    hideLink: false,
    baseSettings: { isShowTutorialButton: false, tutorialUrl: '' },
    uiConfig: { installationGuidesBlockType: 'cards' },
    svgLibrary: {
      testApp: {
        svgString:
          '<svg viewBox="0 0 24 24"><path data-app-icon="test-app" d="M4 4h16v16H4z" /></svg>',
      },
      alternativeApp: {
        svgString:
          '<svg viewBox="0 0 24 24"><circle data-app-icon="alternative-app" cx="12" cy="12" r="8" /></svg>',
      },
    },
    platforms: {
      windows: {
        displayName: { en: 'Windows' },
        apps: [
          {
            name: 'Test App',
            featured: true,
            deepLink: 'testapp://import/{subscriptionUrl}',
            svgIconKey: 'testApp',
            blocks: [
              {
                title: { en: 'Install Test App' },
                description: { en: 'Download and install Test App first.' },
                buttons: [
                  {
                    text: { en: 'Download Test App' },
                    type: 'external',
                    url: 'https://example.test/download',
                  },
                ],
              },
              {
                title: { en: 'Add subscription' },
                description: { en: 'Import the subscription into Test App.' },
                buttons: [
                  {
                    text: { en: 'Add to Test App' },
                    type: 'subscriptionLink',
                  },
                ],
              },
              {
                title: { en: 'Connection ready' },
                description: { en: 'Turn on the VPN in Test App.' },
              },
            ],
          },
          {
            name: 'Alternative App',
            deepLink: 'alternative://import/{subscriptionUrl}',
            svgIconKey: 'alternativeApp',
            blocks: [
              {
                title: { en: 'Install Alternative App' },
                description: { en: 'Install the alternative app.' },
                buttons: [
                  {
                    text: { en: 'Download Alternative App' },
                    type: 'external',
                    url: 'https://example.test/alternative',
                  },
                  {
                    text: { en: 'Quick import Alternative' },
                    type: 'subscriptionLink',
                  },
                ],
              },
              {
                title: { en: 'Add subscription' },
                description: { en: 'Import into Alternative App.' },
                buttons: [
                  {
                    text: { en: 'Add to Alternative App' },
                    type: 'subscriptionLink',
                  },
                  {
                    text: { en: 'Alternative mirror' },
                    type: 'external',
                    url: 'https://example.test/alternative-mirror',
                  },
                ],
              },
            ],
          },
        ],
      },
      android: {
        displayName: { en: 'Android' },
        apps: [
          {
            name: 'Mobile App',
            deepLink: 'mobileapp://import/{subscriptionUrl}',
            blocks: [],
          },
        ],
      },
    },
  },
  '/api/cabinet/subscription/connection-link': {
    subscription_url: activeSubscription.subscription_url,
    display_link: activeSubscription.subscription_url,
    happ_redirect_link: null,
    happ_scheme_link: null,
    connect_mode: 'plain',
    hide_link: false,
    instructions: { steps: [] },
  },
};

const activeResponses = {
  '/api/cabinet/subscription': { has_subscription: true, subscription: activeSubscription },
  '/api/cabinet/subscriptions': {
    subscriptions: [activeSubscription],
    multi_tariff_enabled: false,
  },
  '/api/cabinet/subscription/devices': devicesResponse,
  '/api/cabinet/subscription/refresh-traffic': trafficResponse,
};

const enabledReferralTerms = {
  is_enabled: true,
  commission_percent: 10,
  minimum_topup_kopeks: 0,
  minimum_topup_rubles: 0,
  first_topup_bonus_kopeks: 0,
  first_topup_bonus_rubles: 0,
  inviter_bonus_kopeks: 0,
  inviter_bonus_rubles: 0,
  max_commission_payments: 0,
};

test('keeps management usable as a page and Connection as compact as Balance', async ({
  page,
}, testInfo) => {
  test.skip(
    !['mobile-320', 'mobile-375', 'tablet-768'].includes(testInfo.project.name),
    'Mobile and tablet density only',
  );
  if (testInfo.project.name === 'mobile-320') {
    await page.setViewportSize({ width: 320, height: 568 });
  }
  await prepareAuthenticatedPage(page, {
    responses: {
      ...activeResponses,
      ...connectionResponses,
      '/api/cabinet/subscription/purchase-options': {
        sales_mode: 'classic',
        periods: [],
        balance_kopeks: 100_000,
        balance_label: '1,000 RUB',
      },
      '/api/cabinet/subscription/platega-recurrent': { status: 'none' },
      '/api/cabinet/subscription/lava-recurrent': { status: 'none' },
    },
  });

  await page.goto('/balance');
  const balanceDialog = page.getByRole('dialog');
  await expect(balanceDialog.getByRole('button', { name: 'Transaction History' })).toBeInViewport();
  const balanceBox = await balanceDialog.boundingBox();
  if (!balanceBox) throw new Error('Balance overlay must have a visible bounding box');

  await page.goto('/subscriptions/1');
  const managementDialog = page.locator('main');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const additionalOptions = managementDialog.getByRole('heading', { name: 'Additional Options' });
  await expect(additionalOptions).toBeVisible();
  await expect(managementDialog.getByRole('button', { name: 'Additional Options' })).toHaveCount(0);
  await expect(
    managementDialog.getByRole('link', { name: /Extend Subscription/ }),
  ).toBeInViewport();
  await expect(managementDialog.getByRole('link', { name: /My Devices/ })).toBeInViewport();
  await expect(managementDialog.getByRole('switch', { name: 'Auto-renew' })).toBeVisible();
  await expect(additionalOptions).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(managementDialog.getByRole('button', { name: 'Reissue Subscription' })).toHaveCount(
    0,
  );

  await page.goto('/connection?sub=1&step=application&platform=windows');
  const installDialog = page.getByRole('dialog');
  await expect(installDialog.getByRole('button', { name: 'Next', exact: true })).toBeInViewport();
  await expect
    .poll(async () => (await installDialog.boundingBox())?.height ?? Number.POSITIVE_INFINITY)
    .toBeLessThanOrEqual(balanceBox.height + 16);

  await page.goto('/connection?sub=1&step=success&platform=windows&app=Test%20App');
  const successDialog = page.getByRole('dialog');
  await expect(successDialog.getByRole('button', { name: 'Finish' })).toBeInViewport();
  await expect
    .poll(async () => (await successDialog.boundingBox())?.height ?? Number.POSITIVE_INFINITY)
    .toBeLessThanOrEqual(balanceBox.height + 16);
});

test.describe('unified dashboard states', () => {
  const scenarios = [
    {
      name: 'trial',
      responses: {
        '/api/cabinet/subscription/trial': {
          is_available: true,
          duration_days: 7,
          traffic_limit_gb: 10,
          device_limit: 1,
          requires_payment: false,
          price_kopeks: 0,
          price_rubles: 0,
          reason_unavailable: null,
        },
      },
      heading: 'Free Trial Available',
    },
    {
      name: 'active single subscription',
      responses: activeResponses,
      heading: 'Subscription active',
    },
    {
      name: 'active trial subscription',
      responses: {
        ...activeResponses,
        '/api/cabinet/subscription': {
          has_subscription: true,
          subscription: { ...activeSubscription, is_trial: true, tariff_name: 'Trial' },
        },
      },
      heading: 'Trial subscription',
      visibleText: 'Trial',
    },
    {
      name: 'limited subscription',
      responses: {
        ...activeResponses,
        '/api/cabinet/subscription': {
          has_subscription: true,
          subscription: {
            ...activeSubscription,
            status: 'limited',
            is_limited: true,
            traffic_used_gb: 100,
            traffic_used_percent: 100,
          },
        },
      },
      heading: 'Traffic Limit Reached',
    },
    {
      name: 'expired subscription',
      responses: {
        ...activeResponses,
        '/api/cabinet/subscription': {
          has_subscription: true,
          subscription: {
            ...activeSubscription,
            status: 'expired',
            is_active: false,
            is_expired: true,
            days_left: 0,
          },
        },
      },
      heading: 'Subscription Expired',
    },
  ];

  for (const scenario of scenarios) {
    test(`shows ${scenario.name} @desktop-flow`, async ({ page }) => {
      const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
        responses: scenario.responses,
      });

      await page.goto('/');
      await expect(page.getByRole('heading', { name: scenario.heading })).toBeVisible();
      if (scenario.visibleText) {
        await expect(page.getByText(scenario.visibleText, { exact: true }).first()).toBeVisible();
      }
      await expect(page.locator('body')).not.toContainText('Locations');
      expect([...unexpectedApiRequests]).toEqual([]);
    });
  }

  test('selects between multiple subscriptions without a separate page @desktop-flow', async ({
    page,
  }) => {
    const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
      responses: {
        ...activeResponses,
        '/api/cabinet/subscriptions': {
          subscriptions: [activeSubscription, secondSubscription],
          multi_tariff_enabled: true,
        },
      },
    });

    await page.goto('/');
    const subscriptionSelector = page.getByRole('combobox', { name: 'Subscriptions' });
    await expect(subscriptionSelector).toHaveCount(1);
    await subscriptionSelector.selectOption('2');
    await expect(page).toHaveURL('/?sub=2');
    await expect(page.getByRole('heading', { name: 'Subscription active' })).toBeVisible();
    expect([...unexpectedApiRequests]).toEqual([]);
  });
});

test('keeps the compact Dashboard responsive in dark and light themes', async ({ page }) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    featureFlags: { referralEnabled: true },
    responses: {
      ...activeResponses,
      '/api/cabinet/referral/terms': enabledReferralTerms,
    },
  });
  await page.addInitScript(() => {
    if (!localStorage.getItem('cabinet-theme')) localStorage.setItem('cabinet-theme', 'dark');
  });

  const expectCompactLayout = async () => {
    const summary = page.getByRole('region', { name: 'Subscription active' });
    const managementButton = page.getByRole('button', { name: 'Manage subscription' });
    const balanceCard = page.getByRole('link', { name: /Balance/ });
    const referralCard = page.getByRole('link', { name: /Referrals/ });
    await expect
      .poll(async () => {
        const [balanceBox, referralBox] = await Promise.all([
          balanceCard.boundingBox(),
          referralCard.boundingBox(),
        ]);
        return balanceBox && referralBox ? Math.abs(referralBox.y - balanceBox.y) : Infinity;
      })
      .toBeLessThan(2);
    const [summaryBox, managementBox, balanceBox, referralBox] = await Promise.all([
      summary.boundingBox(),
      managementButton.boundingBox(),
      balanceCard.boundingBox(),
      referralCard.boundingBox(),
    ]);

    if (!summaryBox || !managementBox || !balanceBox || !referralBox) {
      throw new Error('Compact Dashboard elements must have visible bounding boxes');
    }
    await expect(balanceCard).toHaveAttribute('href', '/balance');
    expect(summaryBox.height).toBeLessThanOrEqual(500);
    expect(managementBox.y).toBeGreaterThan(summaryBox.y + summaryBox.height / 2);
    expect(referralBox.x).toBeGreaterThan(balanceBox.x);
    expect(Math.abs(referralBox.y - balanceBox.y)).toBeLessThan(2);
    await expect(summary.getByRole('link', { name: 'Choose tariff' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /My Devices/ })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      await page.evaluate(() => window.innerWidth),
    );
  };

  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.getByRole('heading', { name: /Welcome/ })).toHaveCount(0);
  await expectCompactLayout();

  await page.evaluate(() => localStorage.setItem('cabinet-theme', 'light'));
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/light/);
  await expectCompactLayout();
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('keeps Dashboard content clear of the mobile bottom navigation at 320x568', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    featureFlags: { referralEnabled: true },
    responses: {
      ...activeResponses,
      '/api/cabinet/referral/terms': enabledReferralTerms,
    },
  });
  await page.goto('/');
  await page.addStyleTag({
    content: `
      :root { --safe-area-inset-bottom: 34px; }
      nav:has(a[href="/"]) { bottom: calc(16px + var(--safe-area-inset-bottom)) !important; }
    `,
  });
  const dashboardContent = page.locator('main > div').first();
  const bottomNavigation = page.locator('nav:visible').filter({
    has: page.getByRole('link', { name: 'Dashboard', exact: true }),
  });
  await expect(dashboardContent).toBeVisible();
  await expect(bottomNavigation).toBeVisible();

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const [contentBox, navigationBox] = await Promise.all([
    dashboardContent.boundingBox(),
    bottomNavigation.boundingBox(),
  ]);
  if (!contentBox || !navigationBox) {
    throw new Error('Dashboard content and mobile bottom navigation must be measurable');
  }

  expect(navigationBox.y - (contentBox.y + contentBox.height)).toBeGreaterThanOrEqual(24);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('keeps the top-right traffic value visible at 420 px @telegram-flow', async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 860 });
  const longTrafficSubscription = {
    ...activeSubscription,
    traffic_limit_gb: 999.9,
    traffic_used_gb: 987.6,
    traffic_used_percent: 98.77,
  };
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      ...activeResponses,
      '/api/cabinet/subscription': {
        has_subscription: true,
        subscription: longTrafficSubscription,
      },
      '/api/cabinet/subscriptions': {
        subscriptions: [longTrafficSubscription],
        multi_tariff_enabled: false,
      },
      '/api/cabinet/subscription/refresh-traffic': {
        ...trafficResponse,
        traffic_used_gb: 987.6,
        traffic_limit_gb: 999.9,
        traffic_used_percent: 98.77,
      },
    },
    language: 'ru',
  });

  await page.goto('/');

  const summary = page.getByRole('region', { name: 'Подписка активна' });
  const trafficValue = summary.getByText('987,6 ГБ / 999,9 ГБ', { exact: true });
  await expect(trafficValue).toBeVisible();

  const horizontalBounds = await trafficValue.evaluate((element) => {
    const valueBox = element.getBoundingClientRect();
    const card = element.closest('section');
    if (!card) return null;
    const cardBox = card.getBoundingClientRect();
    const cardStyles = getComputedStyle(card);
    const contentRight = cardBox.right - Number.parseFloat(cardStyles.paddingRight);
    return { valueRight: valueBox.right, contentRight };
  });

  expect(horizontalBounds).not.toBeNull();
  if (!horizontalBounds) {
    throw new Error('Traffic value bounds were not measured');
  }
  expect(horizontalBounds.valueRight).toBeLessThanOrEqual(horizontalBounds.contentRight + 0.5);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('opens traffic top-up from the unified Dashboard @desktop-flow', async ({ page }) => {
  const limitedSubscription = {
    ...activeSubscription,
    status: 'limited',
    is_limited: true,
    traffic_used_gb: 100,
    traffic_used_percent: 100,
  };
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      ...activeResponses,
      '/api/cabinet/subscription': {
        has_subscription: true,
        subscription: limitedSubscription,
      },
      '/api/cabinet/subscription/purchase-options': {
        sales_mode: 'tariffs',
        tariffs: [],
        current_tariff_id: 10,
        balance_kopeks: 100_000,
        balance_label: '1,000 RUB',
      },
      '/api/cabinet/subscription/traffic-packages': [
        { gb: 50, price_kopeks: 10_000, price_rubles: 100, is_unlimited: false },
      ],
    },
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Buy Traffic' }).click();
  await expect(page.getByRole('heading', { name: 'Buy more traffic' })).toBeVisible();
  await expect(page.getByRole('button', { name: /50 GB/ })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: 'Buy Traffic' })).toBeFocused();
  await expect(page).toHaveURL('/');
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('opens complete subscription management on the Dashboard @desktop-flow', async ({ page }) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    featureFlags: { referralEnabled: true },
    responses: {
      ...activeResponses,
      ...connectionResponses,
      '/api/cabinet/referral/terms': enabledReferralTerms,
      '/api/cabinet/subscription/purchase-options': {
        sales_mode: 'classic',
        periods: [],
        balance_kopeks: 100_000,
        balance_label: '1,000 RUB',
      },
      '/api/cabinet/subscription/platega-recurrent': { status: 'none' },
      '/api/cabinet/subscription/lava-recurrent': { status: 'none' },
    },
  });

  await page.goto('/?sub=1');

  const summary = page.getByRole('region', { name: 'Traffic Usage' });
  const managementTrigger = page.getByRole('button', { name: 'Manage subscription' });
  await expect(managementTrigger).not.toHaveAttribute('aria-haspopup', 'dialog');
  await expect(page.getByText(activeSubscription.subscription_url, { exact: true })).toBeVisible();
  await expect(page.getByText(activeSubscription.tariff_name, { exact: true })).toHaveCount(1);
  const balanceCard = page.getByRole('link', { name: /Balance/ });
  const referralCard = page.getByRole('link', { name: /Referrals/ });
  const [managementBox, balanceBox, referralBox] = await Promise.all([
    managementTrigger.boundingBox(),
    balanceCard.boundingBox(),
    referralCard.boundingBox(),
  ]);
  if (!managementBox || !balanceBox || !referralBox) {
    throw new Error('Dashboard action elements must have visible bounding boxes');
  }
  expect(referralBox.x).toBeGreaterThan(balanceBox.x);
  expect(Math.abs(referralBox.y - balanceBox.y)).toBeLessThan(2);
  const dashboardActions = await page.locator('main button, main a, main code').allTextContents();
  expect(dashboardActions.findIndex((text) => text.includes('Set Up VPN'))).toBeLessThan(
    dashboardActions.findIndex((text) => text.includes(activeSubscription.subscription_url)),
  );
  await expect(summary.getByRole('link', { name: 'Choose tariff' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /My Devices/ })).toHaveCount(0);

  await managementTrigger.click();
  await expect(page).toHaveURL('/subscriptions/1');
  const managementDialog = page.locator('main');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(managementDialog).toBeVisible();
  await expect(
    managementDialog.getByText(activeSubscription.subscription_url, { exact: true }),
  ).toHaveCount(0);
  await expect(managementDialog.getByRole('heading', { name: 'Traffic Usage' })).toHaveCount(0);
  const renewalLink = managementDialog.getByRole('link', { name: /Extend Subscription/ });
  const autoRenewSwitch = managementDialog.getByRole('switch', { name: 'Auto-renew' });
  const devicesLink = managementDialog.getByRole('link', { name: /My Devices/ });
  await expect(renewalLink).toBeVisible();
  await expect(autoRenewSwitch).toBeVisible();
  await expect(devicesLink).toContainText('Connected devices: 1');
  const [renewalBox, autoRenewBox] = await Promise.all([
    renewalLink.boundingBox(),
    autoRenewSwitch.boundingBox(),
  ]);
  if (!renewalBox || !autoRenewBox) {
    throw new Error('Expected subscription management actions to have measurable bounds');
  }
  expect(renewalBox.y).toBeLessThan(autoRenewBox.y);
  await expect(managementDialog.getByRole('heading', { name: 'Additional Options' })).toBeVisible();
  await expect(managementDialog.getByRole('button', { name: 'Additional Options' })).toHaveCount(0);
  await expect(managementDialog.getByRole('button', { name: 'Reissue Subscription' })).toHaveCount(
    0,
  );

  await page.goBack();
  await expect(page).toHaveURL('/?sub=1');
  await expect(managementTrigger).toBeVisible();
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('manages Devices from subscription management and returns to it @critical-flow', async ({
  page,
}) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    featureFlags: { referralEnabled: true },
    responses: {
      ...activeResponses,
      '/api/cabinet/referral/terms': enabledReferralTerms,
      '/api/cabinet/subscription/purchase-options': {
        sales_mode: 'classic',
        periods: [],
        balance_kopeks: 100_000,
        balance_label: '1,000 RUB',
      },
      '/api/cabinet/subscription/platega-recurrent': { status: 'none' },
      '/api/cabinet/subscription/lava-recurrent': { status: 'none' },
    },
  });

  await page.goto('/subscriptions/1');
  const managementDialog = page.locator('main');
  const devicesLink = managementDialog.getByRole('link', { name: /My Devices/ });
  await expect(devicesLink).toContainText('Connected devices: 1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
  await devicesLink.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/subscriptions/1?overlay=devices');

  await page.goBack();
  await expect(page).toHaveURL('/subscriptions/1');
  await expect(
    managementDialog.getByRole('heading', { name: 'Subscription', exact: true }),
  ).toBeVisible();
  await managementDialog.getByRole('link', { name: /My Devices/ }).click();
  await expect(page).toHaveURL('/subscriptions/1?overlay=devices');

  const dialog = page.getByRole('dialog');
  const devicesHeading = dialog.getByRole('heading', { name: 'My Devices' });
  await expect(devicesHeading).toBeVisible();
  const [dialogBox, headingBox] = await Promise.all([
    dialog.boundingBox(),
    devicesHeading.boundingBox(),
  ]);
  if (!dialogBox || !headingBox) throw new Error('Devices overlay header must be visible');
  expect(
    Math.abs(headingBox.x + headingBox.width / 2 - (dialogBox.x + dialogBox.width / 2)),
  ).toBeLessThanOrEqual(1);
  await expect(devicesHeading).toHaveCSS('text-align', 'center');
  expect(
    await page.evaluate(() =>
      document.querySelector('[role="dialog"]')?.contains(document.activeElement),
    ),
  ).toBe(true);
  await expect(dialog.getByText('Devices: 1 of 3', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Home laptop')).toBeVisible();
  const renameButton = dialog.getByRole('button', { name: 'Rename' });
  const deleteButton = dialog.getByRole('button', { name: 'Delete device' });
  const deviceRow = dialog.getByText('Home laptop', { exact: true }).locator('xpath=ancestor::li');
  // Sample all three boxes in the same frame: the mobile Sheet is still moving.
  const { rowBox, renameBox, deleteBox } = await deviceRow.evaluate((row) => {
    const box = (element: Element | null) => {
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    };
    return {
      rowBox: box(row),
      renameBox: box(row.querySelector('button[aria-label="Rename"]')),
      deleteBox: box(row.querySelector('button[aria-label="Delete device"]')),
    };
  });
  if (!rowBox || !renameBox || !deleteBox) {
    throw new Error('Device row and icon actions must have visible bounding boxes');
  }
  expect(renameBox.x).toBeGreaterThan(rowBox.x + rowBox.width / 2);
  expect(deleteBox.x).toBeGreaterThan(renameBox.x);
  expect(Math.abs(deleteBox.y - renameBox.y)).toBeLessThan(2);
  expect(await renameButton.textContent()).toBe('');
  expect(await deleteButton.textContent()).toBe('');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
  await renameButton.click();
  await dialog.getByRole('textbox', { name: 'Rename' }).fill('Temporary name');
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/subscriptions/1');
  await expect(
    managementDialog.getByRole('heading', { name: 'Subscription', exact: true }),
  ).toBeVisible();
  await expect(managementDialog.getByRole('link', { name: /My Devices/ })).toBeVisible();
  await expect(managementDialog.getByRole('link', { name: /My Devices/ })).toBeFocused();
  expect([...unexpectedApiRequests]).toEqual([]);
});

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`VPN stays still with delayed settings and preserves the closing step (${motion})`, async ({
    page,
  }) => {
    const config = connectionResponses['/api/cabinet/subscription/app-config'];
    await prepareAuthenticatedPage(page, {
      responses: {
        ...activeResponses,
        ...connectionResponses,
        '/api/cabinet/subscription/app-config': {
          ...config,
          platforms: { windows: config.platforms.windows },
        },
      },
    });
    await page.emulateMedia({ reducedMotion: motion });
    let releaseConfig!: () => void;
    const configPending = new Promise<void>((resolve) => {
      releaseConfig = resolve;
    });
    await page.route('**/api/cabinet/subscription/app-config*', async (route) => {
      await configPending;
      await route.fallback();
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const trigger = page.getByRole('button', { name: /Set Up VPN/ });
    await trigger.scrollIntoViewIfNeeded();
    const dashboardScroll = await page.evaluate(() => window.scrollY);
    const dialog = page.getByRole('dialog');
    let skeletonTitle = null;
    try {
      await trigger.click();
      const loading = dialog.getByRole('status', { name: 'Loading...' }).first();
      await expect(loading).toBeVisible();
      skeletonTitle = await loading
        .locator('div:first-child > :nth-child(2)')
        .first()
        .boundingBox();
    } finally {
      releaseConfig();
    }

    const title = dialog.getByRole('heading', { name: 'Set up Windows' });
    await expect(title).toBeVisible();
    const titleBox = await title.boundingBox();
    if (!skeletonTitle || !titleBox)
      throw new Error('The loading and ready headings must be visible');
    expect.soft(skeletonTitle.x).toBeCloseTo(titleBox.x, 0);
    expect.soft(skeletonTitle.y).toBeCloseTo(titleBox.y, 0);

    const capture = await page.evaluateHandle(() => {
      const trace = { running: true, closing: false, offset: 0, flashedPlatform: false };
      const frame = () => {
        if (!trace.running) return;
        const step = document.querySelector<HTMLElement>('[role="dialog"] [data-connection-step]');
        if (step) {
          const transform = getComputedStyle(step).transform;
          const offset = transform === 'none' ? 0 : new DOMMatrix(transform).m41;
          trace.offset = Math.max(trace.offset, Math.abs(offset));
          if (trace.closing && step.dataset.connectionStep === 'platform')
            trace.flashedPlatform = true;
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      return trace;
    });
    await dialog.getByRole('button', { name: 'Continue with Windows' }).click();
    await expect(dialog.getByRole('link', { name: 'Download Test App' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Add to Test App' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(dialog.getByRole('link', { name: 'Download Test App' })).toBeVisible();
    await capture.evaluate((trace) => {
      trace.closing = true;
    });
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    const trace = await capture.evaluate((trace) => {
      trace.running = false;
      return trace;
    });
    await capture.dispose();
    expect.soft(trace.offset).toBeLessThanOrEqual(0.5);
    expect.soft(trace.flashedPlatform).toBe(false);
    expect(await page.evaluate(() => window.scrollY)).toBe(dashboardScroll);
  });
}

test('runs the Connection wizard with Back, reload fallback, and legacy entry @critical-flow', async ({
  page,
}, testInfo) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: { ...activeResponses, ...connectionResponses },
  });

  await page.goto('/connection?sub=1');
  const dialog = page.getByRole('dialog');
  const detectedPlatform = testInfo.project.name === 'mobile-320' ? 'Android' : 'Windows';
  const otherPlatform = detectedPlatform === 'Android' ? 'Windows' : 'Android';
  const overlayHeading = dialog.getByRole('heading', { name: 'Connect VPN' });
  await expect(dialog.getByRole('heading', { name: `Set up ${detectedPlatform}` })).toBeVisible();
  await expect(dialog.locator('[data-selected-platform] svg')).toHaveCount(2);
  if (testInfo.project.name === 'mobile-320') {
    await expect(overlayHeading).toHaveCSS('text-align', 'center');
    await expect(
      dialog.getByText('Select a device and follow the connection instructions.'),
    ).toHaveCSS('text-align', 'center');
  }
  await expect(dialog.getByRole('button', { name: otherPlatform, exact: true })).toHaveCount(0);
  await expect(
    dialog.getByRole('button', { name: 'Choose another device', exact: true }),
  ).toHaveCount(0);
  const platformCard = dialog.getByRole('button', {
    name: new RegExp(detectedPlatform + '.*Change'),
  });
  await expect(platformCard).toHaveAttribute('aria-expanded', 'false');
  await platformCard.focus();
  await page.keyboard.press('Enter');
  await expect(platformCard).toHaveAttribute('aria-expanded', 'true');
  await expect(dialog.getByRole('button', { name: otherPlatform, exact: true })).toBeVisible();
  if (detectedPlatform === 'Android') {
    await dialog.getByRole('button', { name: 'Windows', exact: true }).click();
    await expect(dialog.getByRole('heading', { name: 'Set up Windows' })).toBeVisible();
  }
  await dialog.getByRole('button', { name: 'Continue with Windows' }).click();
  await expect(page).toHaveURL(/step=application/);
  await expect(dialog.getByRole('heading', { name: 'Install Test App', level: 2 })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Install Test App', level: 2 })).toBeFocused();
  const installSection = dialog.locator('[data-connection-section="install"]');
  const installContent = installSection.locator('[data-connection-section-content]');
  const installActions = installSection.locator('[data-connection-section-actions]');
  const downloadApp = installActions.getByRole('link', { name: 'Download Test App' });
  await expect(downloadApp).toBeVisible();
  await expect(installContent.getByRole('link', { name: 'Download Test App' })).toHaveCount(0);
  await expect(downloadApp).toHaveClass(/btn-primary/);
  await expect(downloadApp.locator('svg')).toHaveCount(1);
  const [installContentBox, installActionsBox] = await Promise.all([
    installContent.boundingBox(),
    installActions.boundingBox(),
  ]);
  expect(installActionsBox?.y).toBeGreaterThanOrEqual(
    (installContentBox?.y ?? 0) + (installContentBox?.height ?? 0),
  );
  const appCard = dialog.getByRole('button', { name: /Test App.*Change/ });
  await expect(appCard.locator('svg')).toHaveCount(2);
  const appCardBox = await appCard.boundingBox();
  const downloadAppBox = await downloadApp.boundingBox();
  expect(appCardBox?.y).toBeLessThan(downloadAppBox?.y ?? 0);
  expect(downloadAppBox?.width).toBeGreaterThanOrEqual((installActionsBox?.width ?? 0) - 1);
  await expect(dialog.getByRole('button', { name: 'Add to Test App' })).toHaveCount(0);
  await downloadApp.click();
  await expect(page).toHaveURL(/step=add/);
  await expect(dialog.getByRole('heading', { name: 'Add subscription', level: 2 })).toBeVisible();
  await expect(dialog.locator('[data-connection-step="add"]')).toHaveCSS('opacity', '1');
  await dialog.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/step=application/);
  const nextFromApplication = dialog
    .locator('[data-connection-step="application"]')
    .getByRole('button', { name: 'Next', exact: true });
  await expect(nextFromApplication).toHaveClass(/btn-secondary/);
  await nextFromApplication.click();
  await expect(page).toHaveURL(/step=add/);
  await expect(dialog.getByRole('heading', { name: 'Add subscription', level: 2 })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Add subscription', level: 2 })).toBeFocused();
  const addSection = dialog.locator('[data-connection-section="add"]');
  const addContent = addSection.locator('[data-connection-section-content]');
  const addActions = addSection.locator('[data-connection-section-actions]');
  const addToApp = addActions.getByRole('button', { name: 'Add to Test App' });
  await expect(addToApp).toHaveClass(/btn-primary/);
  await expect(addContent.getByRole('button', { name: 'Add to Test App' })).toHaveCount(0);
  await expect(addToApp.locator('svg')).toHaveCount(1);
  const [addContentBox, addActionsBox] = await Promise.all([
    addContent.boundingBox(),
    addActions.boundingBox(),
  ]);
  expect(addActionsBox?.y).toBeGreaterThanOrEqual(
    (addContentBox?.y ?? 0) + (addContentBox?.height ?? 0),
  );
  expect((await addToApp.boundingBox())?.width).toBeGreaterThanOrEqual(
    (addActionsBox?.width ?? 0) - 1,
  );
  const nextFromAdd = dialog
    .locator('[data-connection-step="add"]')
    .getByRole('button', { name: 'Next', exact: true });
  await expect(nextFromAdd).toBeVisible();
  await expect(nextFromAdd).toHaveClass(/btn-secondary/);
  await addToApp.click();
  await expect(page).toHaveURL(/step=success/);
  await expect(
    dialog.getByRole('heading', { name: 'Subscription added successfully' }),
  ).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Connection ready' })).toBeVisible();

  await page.reload();
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'Subscription added successfully' }),
  ).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Back' }).click();
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'Add subscription', level: 2 }),
  ).toBeVisible();
  await expect(dialog.locator('[data-connection-step="add"]')).toHaveCSS('opacity', '1');
  await page.getByRole('dialog').getByRole('button', { name: 'Back' }).click();
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'Install Test App', level: 2 }),
  ).toBeVisible();
  await expect(dialog.locator('[data-connection-step="application"]')).toHaveCSS('opacity', '1');
  await page.getByRole('dialog').getByRole('button', { name: 'Back' }).click();
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'Set up Windows' }),
  ).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Continue with Windows' }).click();
  await dialog
    .locator('[data-connection-step="application"]')
    .getByRole('button', { name: 'Next', exact: true })
    .click();
  await dialog
    .locator('[data-connection-step="add"]')
    .getByRole('button', { name: 'Next', exact: true })
    .click();
  await expect(page).toHaveURL(/step=success/);
  await page.getByRole('dialog').getByRole('button', { name: 'Finish' }).click();
  await expect(page).toHaveURL('/?sub=1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('centers Russian overlay headers at 320 px @critical-flow', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-320');
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      ...activeResponses,
      ...connectionResponses,
      '/api/cabinet/subscription/purchase-options': {
        sales_mode: 'classic',
        periods: [],
        balance_kopeks: 100_000,
        balance_label: '1,000 RUB',
      },
      '/api/cabinet/subscription/platega-recurrent': { status: 'none' },
      '/api/cabinet/subscription/lava-recurrent': { status: 'none' },
    },
  });
  await page.addInitScript(() => localStorage.setItem('cabinet_language', 'ru'));

  await page.goto('/connection?sub=1');
  const dialog = page.getByRole('dialog');
  const title = dialog.getByRole('heading', { name: 'Подключить VPN' });
  const description = dialog.getByText('Выберите устройство и следуйте инструкции по подключению.');

  await expect(title).toHaveCSS('text-align', 'center');
  await expect(description).toHaveCSS('text-align', 'center');
  await expect(dialog.getByText('Ваше устройство', { exact: true })).toBeVisible();
  await expect(dialog.locator('[data-selected-platform] svg')).toHaveCount(2);

  await page.goto('/subscriptions/1');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Подписка', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('uses Далее on both VPN steps and Готово at the end', async ({ page }) => {
  await prepareAuthenticatedPage(page, {
    language: 'ru',
    responses: { ...activeResponses, ...connectionResponses },
  });
  await page.goto('/connection?sub=1&step=application&platform=windows');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Рекомендуем', { exact: true })).toBeVisible();
  await dialog
    .locator('[data-connection-step="application"]')
    .getByRole('button', { name: 'Далее', exact: true })
    .click({ timeout: 6000 });
  await dialog
    .locator('[data-connection-step="add"]')
    .getByRole('button', { name: 'Далее', exact: true })
    .click();
  await dialog
    .locator('[data-connection-step="success"]')
    .getByRole('button', { name: 'Готово', exact: true })
    .click();
  await expect(page).toHaveURL('/?sub=1');
});

test('preserves an alternative app when moving back through Connection @critical-flow', async ({
  page,
}) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: { ...activeResponses, ...connectionResponses },
  });

  await page.goto('/connection?sub=1&step=application&platform=windows');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Choose another app', exact: true })).toHaveCount(
    0,
  );
  const recommended = dialog.getByRole('button', {
    name: /^Recommended Test App Change$/,
  });
  await recommended.click();
  await expect(recommended).toHaveAttribute('aria-expanded', 'true');
  await dialog.getByRole('button', { name: 'Alternative App' }).click();
  await expect(
    dialog.getByRole('heading', { name: 'Install Alternative App', level: 2 }),
  ).toBeVisible();
  await expect(
    dialog.getByRole('heading', { name: 'Install Alternative App', level: 2 }),
  ).toBeFocused();
  await expect(dialog.getByRole('link', { name: 'Alternative mirror' })).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: /Selected app.*Alternative App.*Change/ }),
  ).toHaveAttribute('aria-expanded', 'false');
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Add to Alternative App' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Quick import Alternative' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Back' }).click();
  await expect(
    dialog.getByRole('heading', { name: 'Install Alternative App', level: 2 }),
  ).toBeVisible();

  await page.goto('/connection?sub=1&step=success&platform=windows&app=Unknown');
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'Set up Windows' }),
  ).toBeVisible();
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('shows configured application icons in the Connection app picker @critical-flow', async ({
  page,
}) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: { ...activeResponses, ...connectionResponses },
  });

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const observe = () => {
      const list = document.querySelector(
        '[data-connection-step="application"] button[aria-pressed]',
      )?.parentElement;
      if (list) {
        const opacity = Number(getComputedStyle(list).opacity);
        if (opacity > 0 && opacity < 0.99) list.dataset.sampledOpening = 'true';
      }
      requestAnimationFrame(observe);
    };
    requestAnimationFrame(observe);
  });
  await page.goto('/connection?sub=1&step=application&platform=windows');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /Test App.*Change/ }).click();

  const testApp = dialog.getByRole('button', { name: 'Test App', exact: true });
  const alternativeApp = dialog.getByRole('button', { name: 'Alternative App', exact: true });
  await expect(testApp.locator('..')).toHaveAttribute('data-sampled-opening', 'true');
  await expect(testApp.locator('[data-app-icon="test-app"]')).toBeVisible();
  await expect(alternativeApp.locator('[data-app-icon="alternative-app"]')).toBeVisible();
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('shows static VPN selection cards for a single platform and app', async ({ page }) => {
  const config = connectionResponses['/api/cabinet/subscription/app-config'];
  await prepareAuthenticatedPage(page, {
    responses: {
      ...activeResponses,
      ...connectionResponses,
      '/api/cabinet/subscription/app-config': {
        ...config,
        platforms: { android: config.platforms.android },
      },
    },
  });

  await page.goto('/connection?sub=1');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Android', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Android.*Change/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Continue with Android' }).click();
  await expect(dialog.getByText('Mobile App', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Mobile App.*Change/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Add subscription', level: 2 })).toBeVisible();
});

test('keeps the Telegram Connection Back model inside the overlay @telegram-flow', async ({
  page,
}) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: { ...activeResponses, ...connectionResponses },
  });
  const launchParams = new URLSearchParams({
    sub: '1',
    tgWebAppVersion: '8.0',
    tgWebAppPlatform: 'android',
    tgWebAppThemeParams: JSON.stringify({ bg_color: '#000000' }),
  });

  await page.goto(`/connection?${launchParams.toString()}`);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Set up Android' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Back' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Continue with Android' }).click();
  await expect(dialog.getByRole('button', { name: 'Back' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Back' }).click();
  await expect(dialog.getByRole('heading', { name: 'Set up Android' })).toBeVisible();
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('runs top-up method, amount, validation, cancellation, handoff, and result return @critical-flow', async ({
  page,
}, testInfo) => {
  const additionalPaymentMethods = [
    ['yookassa', 'Bank card'],
    ['freekassa_sbp', 'Fast payments'],
    ['cryptobot', 'Crypto Bot'],
    ['heleket', 'Cryptocurrency'],
    ['telegram_stars', 'Telegram Stars'],
  ].map(([id, name]) => ({
    id,
    name,
    description: `${name} provider`,
    min_amount_kopeks: 10_000,
    max_amount_kopeks: 100_000,
    is_available: true,
    quick_amounts: [10_000, 30_000, 50_000],
    open_url_direct: false,
  }));
  const { apiRequests, unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/balance/payment-methods': [
        {
          id: 'test-card',
          name: 'Test Card',
          description: 'Browser-test provider',
          min_amount_kopeks: 10_000,
          max_amount_kopeks: 100_000,
          is_available: true,
          quick_amounts: [10_000, 30_000, 50_000],
          open_url_direct: false,
        },
        ...additionalPaymentMethods,
      ],
      '/api/cabinet/balance/topup': {
        payment_id: '42',
        payment_url: 'https://payments.example.test/42',
        amount_kopeks: 30_000,
        amount_rubles: 300,
        status: 'pending',
        expires_at: null,
      },
      '/api/cabinet/balance/pending-payments/test-card/42': {
        id: 42,
        is_paid: false,
        status: 'pending',
        amount_kopeks: 30_000,
      },
    },
  });

  await page.goto('/');
  await page.getByText('Balance', { exact: true }).click();
  await expect(page).toHaveURL('/balance');
  await page.getByRole('link', { name: 'Top Up Balance' }).click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Select payment method' })).toBeVisible();
  const methodCards = dialog.locator('[data-payment-method-card]');
  await expect(methodCards).toHaveCount(6);
  await expect(dialog.getByText('1 – 10 $', { exact: true })).toHaveCount(0);
  const methodCardHeights = await methodCards.evaluateAll((cards) =>
    cards.map((card) => card.getBoundingClientRect().height),
  );
  expect(Math.min(...methodCardHeights)).toBeGreaterThanOrEqual(44);
  expect(Math.max(...methodCardHeights)).toBeLessThanOrEqual(72);
  if (testInfo.project.name === 'mobile-320') {
    const methodListBox = await dialog.locator('[data-payment-method-list]').boundingBox();
    expect(methodListBox?.height).toBeLessThanOrEqual(425);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      await page.evaluate(() => window.innerWidth),
    );
  }
  await dialog.getByRole('button', { name: /Test Card/ }).click();
  await expect(page).toHaveURL('/balance/top-up/test-card');
  const quickAmountButtons = dialog.getByRole('button', { name: /^(1|3|5) \$$/ });
  await expect(quickAmountButtons).toHaveCount(3);
  const quickAmountButtonHeights = await quickAmountButtons.evaluateAll((buttons) =>
    buttons.map((button) => button.getBoundingClientRect().height),
  );
  expect(Math.min(...quickAmountButtonHeights)).toBeGreaterThanOrEqual(44);
  expect(Math.max(...quickAmountButtonHeights)).toBeLessThanOrEqual(48.5);
  await page.goto('/');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(
    apiRequests.filter((request) => request === 'POST /api/cabinet/balance/topup'),
  ).toHaveLength(0);

  await page.getByText('Balance', { exact: true }).click();
  await expect(page).toHaveURL('/balance');
  await page.getByRole('link', { name: 'Top Up Balance' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /Test Card/ }).click();
  const amountInput = dialog.getByLabel('Enter amount');
  await amountInput.fill('0.5');
  await dialog.getByRole('button', { name: 'Top Up' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await amountInput.fill('3');
  await dialog.getByRole('button', { name: 'Top Up' }).dblclick();
  await expect(dialog.getByText('Payment link is ready')).toBeVisible();
  expect(
    apiRequests.filter((request) => request === 'POST /api/cabinet/balance/topup'),
  ).toHaveLength(1);

  await page.goto('/balance/top-up/result?status=success');
  await expect(page.getByRole('heading', { name: 'Balance Topped Up!' })).toBeVisible();
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('groups secondary functions in Profile and gates admin/features by capability @critical-flow', async ({
  page,
}) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    featureFlags: {
      wheelEnabled: true,
      hasContests: true,
      hasPolls: true,
      giftEnabled: true,
    },
    responses: {
      '/api/cabinet/auth/me/is-admin': { is_admin: true },
      '/api/cabinet/branding/gift-enabled': { enabled: true },
      '/api/cabinet/contests/count': { count: 1 },
      '/api/cabinet/polls/count': { count: 1 },
      '/api/cabinet/wheel/config': { is_enabled: true },
    },
  });
  await page.goto('/profile');
  const accountHeading = page.getByRole('heading', { name: 'Browser Test', exact: true, level: 2 });
  const preferencesHeading = page.getByRole('heading', { name: 'Preferences' });
  const moreHeading = page.getByRole('heading', { name: 'More features' });
  const informationHeading = page.getByRole('heading', { name: 'Information', exact: true });
  const managementHeading = page.getByRole('heading', { name: 'Management' });
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await expect(accountHeading).toBeVisible();
  await expect(page.getByRole('img', { name: 'Profile picture' })).toBeVisible();
  await expect(preferencesHeading).toBeVisible();
  await expect(moreHeading).toBeVisible();
  await expect(informationHeading).toBeVisible();
  await expect(managementHeading).toBeVisible();
  await expect(page.getByRole('link', { name: 'Connected Accounts' })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Notification Settings', exact: true }),
  ).toHaveAttribute('href', '/profile/notifications');
  const adminLink = page.getByRole('link', { name: 'Admin', exact: true });
  await expect(adminLink).toBeVisible();
  await expect(adminLink).toHaveClass(/rounded-full/);
  await expect(adminLink).toHaveClass(/text-warning-500\/70/);
  expect((await adminLink.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expect(page.getByRole('link', { name: 'Fortune Wheel', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Contests', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Polls', exact: true })).toBeVisible();
  const [accountBox, preferencesHeadingBox, moreBox, informationBox, managementBox] =
    await Promise.all([
      accountHeading.boundingBox(),
      preferencesHeading.boundingBox(),
      moreHeading.boundingBox(),
      informationHeading.boundingBox(),
      managementHeading.boundingBox(),
    ]);
  if (!accountBox || !preferencesHeadingBox || !moreBox || !informationBox || !managementBox) {
    throw new Error('Profile section order must be measurable');
  }
  expect(accountBox.y).toBeLessThan(preferencesHeadingBox.y);
  expect(preferencesHeadingBox.y).toBeLessThanOrEqual(moreBox.y);
  expect(moreBox.y).toBeLessThan(informationBox.y);
  expect(informationBox.y).toBeLessThan(managementBox.y);
  await expect(adminLink.locator('svg')).toHaveCount(1);

  const accountsLink = page.getByRole('link', { name: /Connected Accounts/ });
  const accountContent = accountsLink.locator('..');
  const accountRows = accountContent.locator(':scope > div:first-child > div');
  await expect(accountRows).toHaveCount(3);
  await expect(accountRows.nth(0)).toContainText('Telegram ID');
  await expect(accountRows.nth(1)).toContainText('Email');
  await expect(accountRows.nth(2)).toContainText('Registered');
  await expect(accountRows.first()).toHaveCSS('border-top-width', '0px');
  await expect(accountRows.nth(1)).toHaveCSS('border-top-width', '1px');
  await expect(accountRows.nth(2)).toHaveCSS('border-top-width', '1px');
  await expect(accountsLink).toHaveCSS('border-top-width', '0px');
  await expect(accountsLink).toHaveCSS('margin-top', '8px');

  const preferences = page.getByRole('group', { name: 'Preferences' });
  const preferenceRows = preferences.locator(':scope > div');
  await expect(preferenceRows).toHaveCount(2);
  await expect(preferenceRows.nth(1)).toHaveCSS('border-top-width', '1px');
  const themeButton = preferences.getByRole('button', { name: /Choose theme/ });
  await expect(themeButton).toHaveAccessibleName(/Light Theme/);

  const informationLinks = page
    .getByRole('navigation', { name: 'Information', exact: true })
    .getByRole('link');
  await expect(informationLinks).toHaveCount(2);
  await expect(informationLinks.nth(0)).toHaveAttribute('href', '/info');
  await expect(informationLinks.nth(1)).toHaveAttribute('href', '/instructions');

  await themeButton.click();
  await expect(themeButton).toHaveAccessibleName(/Dark Theme/);

  const profileLanguageSwitcher = page.locator('main [data-language-switcher]');
  await profileLanguageSwitcher.getByRole('button', { name: 'Choose language' }).click();
  await page.getByRole('menuitemradio', { name: 'Русский' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await profileLanguageSwitcher.getByRole('button', { name: 'Выбрать язык' }).click();
  await page.getByRole('menuitemradio', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  const logoutButton = page.locator('main').getByRole('button', { name: 'Logout' });
  await expect(logoutButton).toBeVisible();
  await expect(page.locator('main button').last()).toHaveAccessibleName('Logout');
  expect([...unexpectedApiRequests]).toEqual([]);
  await logoutButton.click();
  await expect(page).toHaveURL('/login');
});

test('shows recurring payments inside Information when enabled @critical-flow', async ({
  page,
}) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/info-pages/tab-replacements': {
        faq: null,
        rules: null,
        privacy: null,
        offer: null,
      },
      '/api/cabinet/info-pages': [],
      '/api/cabinet/info/visibility': {
        faq: true,
        rules: true,
        privacy: true,
        offer: true,
        recurrent: true,
      },
      '/api/cabinet/info/faq': [],
      '/api/cabinet/info/recurrent-payments': {
        content: '<p>Recurring payment terms</p>',
        updated_at: null,
      },
    },
  });

  await page.goto('/info');
  const recurringTab = page.getByRole((page.viewportSize()?.width ?? 0) < 768 ? 'link' : 'button', {
    name: 'Recurring Payments',
    exact: true,
  });
  await expect(recurringTab).toBeVisible();
  await recurringTab.click();
  await expect(page.getByText('Recurring payment terms')).toBeVisible();
  await expect(page).toHaveURL('/info');
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('hides recurring payments inside Information when disabled @critical-flow', async ({
  page,
}) => {
  const { apiRequests, unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/info-pages/tab-replacements': {
        faq: null,
        rules: null,
        privacy: null,
        offer: null,
      },
      '/api/cabinet/info-pages': [],
      '/api/cabinet/info/visibility': {
        faq: true,
        rules: true,
        privacy: true,
        offer: true,
        recurrent: false,
      },
      '/api/cabinet/info/faq': [],
    },
  });

  await page.goto('/info');
  await expect(page.getByRole('heading', { name: 'Information', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Recurring Payments', exact: true })).toHaveCount(
    0,
  );
  expect(apiRequests).not.toContain('GET /api/cabinet/info/recurrent-payments');
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('returns authenticated users from public legal pages to Profile @critical-flow', async ({
  page,
}) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/info/public-offer': {
        content: '<p>Public offer terms</p>',
        updated_at: null,
      },
    },
  });

  await page.goto('/offer');
  await expect(page.getByRole('heading', { name: 'Public Offer' })).toBeVisible();
  const backToProfile = page.getByRole('link', { name: 'Back to Profile' });
  await expect(backToProfile).toHaveAttribute('href', '/profile');
  await backToProfile.click();
  await expect(page).toHaveURL('/profile');
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('keeps public legal pages available to guests with a login return @critical-flow', async ({
  page,
}) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/info/public-offer': {
        content: '<p>Public offer terms</p>',
        updated_at: null,
      },
    },
  });
  await page.addInitScript(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  await page.goto('/offer');
  await expect(page.getByRole('heading', { name: 'Public Offer' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to login' })).toHaveAttribute('href', '/login');
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('opens the Instructions and setup catalog from Profile @critical-flow', async ({ page }) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page);
  const instructionImages: string[] = [];
  page.on('request', (request) => {
    if (/\/instructions\/.*\.png$/.test(request.url())) instructionImages.push(request.url());
  });

  await page.goto('/profile');
  const information = page.getByRole('navigation', { name: 'Information', exact: true });
  const links = information.getByRole('link');
  await expect(links).toHaveCount(2);

  const instructions = information.getByRole('link', { name: 'Instructions and setup' });
  await expect(instructions).toHaveAttribute('href', '/instructions');
  await instructions.click();

  await expect(page).toHaveURL('/instructions');
  await expect(
    page.getByRole('heading', { name: 'Instructions and setup', level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Connect VPN', level: 2 })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Как настроить VPN на Android', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('The guides are currently available in Russian.')).toBeVisible();
  await expect(page.getByText(/illustrated step/)).toHaveCount(0);
  expect(instructionImages).toEqual([]);

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await page.getByRole('link', { name: /Как привязать аккаунт/ }).click();
  await expect(page).toHaveURL('/instructions/secure-account');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

  expect([...unexpectedApiRequests]).toEqual([]);
});

test('opens a structured cabinet instruction by its stable URL @critical-flow', async ({
  page,
}) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page);
  const instructionImages: string[] = [];
  page.on('request', (request) => {
    if (/\/instructions\/.*\.png$/.test(request.url())) instructionImages.push(request.url());
  });

  await page.goto('/instructions/renew-subscription');

  await expect(page).toHaveURL('/instructions/renew-subscription');
  await expect(
    page.getByRole('heading', { name: 'Как продлить подписку', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Инструкция показывает продление через управление подпиской, включая пополнение при недостаточном балансе.',
    ),
  ).toBeVisible();
  await expect(page.locator('[data-instruction-step]')).toHaveCount(7);
  await expect(
    page.getByRole('heading', { name: 'Откройте управление подпиской', level: 2 }),
  ).toBeVisible();
  await expect(page.getByLabel('Step 1 of 7')).toBeVisible();
  const firstStep = page.locator('[data-instruction-step="open-management"]');
  const firstIllustration = firstStep.getByRole('img', {
    name: 'Откройте управление подпиской: красная стрелка показывает нужный элемент',
  });
  await expect(firstIllustration).toBeVisible();
  await expect(firstIllustration).toHaveAttribute('loading', 'lazy');
  await expect(firstStep.getByRole('button', { name: 'Open larger' })).toBeVisible();
  const illustrationWidth = await firstIllustration.evaluate(
    (image) => image.getBoundingClientRect().width,
  );
  if ((page.viewportSize()?.width ?? 0) >= 768) expect(illustrationWidth).toBeLessThanOrEqual(512);
  await expect(page.getByRole('link', { name: 'Back to all instructions' })).toHaveAttribute(
    'href',
    '/instructions',
  );
  expect(instructionImages.length).toBeGreaterThan(0);
  expect(instructionImages.every((url) => url.includes('/renew-subscription/'))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  await page.reload();
  await expect(page).toHaveURL('/instructions/renew-subscription');
  await expect(
    page.getByRole('heading', { name: 'Как продлить подписку', level: 1 }),
  ).toBeVisible();
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('shows a local not-found state for an unknown instruction @critical-flow', async ({
  page,
}) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page);

  await page.goto('/instructions/unknown-guide');
  await expect(page).toHaveURL('/instructions/unknown-guide');
  await expect(page.getByRole('heading', { name: 'Instruction not found' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to all instructions' })).toHaveAttribute(
    'href',
    '/instructions',
  );
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('offers a safe cabinet action and related instructions @critical-flow', async ({ page }) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: connectionResponses,
  });

  await page.goto('/instructions/connect-android');
  const action = page.getByRole('link', { name: 'Open VPN setup' });
  await expect(action).toHaveAttribute('href', '/connection');
  const related = page.getByRole('region', { name: 'Related instructions' });
  await expect(
    related.getByRole('link', { name: /Как настроить VPN на iPhone или iPad/ }),
  ).toHaveAttribute('href', '/instructions/connect-ios');

  await action.click();
  await expect(page).toHaveURL(/\/connection/);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('reveals one subscription-sharing scenario at a time @critical-flow', async ({ page }) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page);

  await page.goto('/instructions/share-subscription');
  const sender = page.getByRole('button', { name: /Я делюсь подпиской/ });
  const recipient = page.getByRole('button', { name: /Я подключаюсь к подписке/ });

  await expect(sender).toHaveAttribute('aria-expanded', 'false');
  await expect(recipient).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[data-instruction-step]')).toHaveCount(0);

  const isMobileViewport = (page.viewportSize()?.width ?? 0) < 768;
  if (!isMobileViewport) await sender.scrollIntoViewIfNeeded();
  const scrollPositionBeforeOpening = await page.evaluate(() => window.scrollY);

  if (isMobileViewport) {
    await sender.dispatchEvent('click');
  } else {
    await sender.click();
  }
  await expect(sender).toHaveAttribute('aria-expanded', 'true');
  await expect(
    page.locator('[data-instruction-scenario="sender"] [data-instruction-step]'),
  ).toHaveCount(3);

  if (isMobileViewport) {
    const firstStepHeading = page.getByRole('heading', {
      name: 'Скопируйте ссылку',
      level: 2,
    });
    const mobileNavigation = page.locator('nav.fixed');

    await expect
      .poll(async () => (await sender.boundingBox())?.y ?? Number.POSITIVE_INFINITY)
      .toBeLessThan(120);
    await expect(mobileNavigation).toBeVisible();
    await expect(
      mobileNavigation.getByRole('link', { name: 'Profile', exact: true }),
    ).toHaveAttribute('aria-current', 'page');
    await expect
      .poll(async () => {
        const headingBox = await firstStepHeading.boundingBox();
        return Boolean(
          headingBox && headingBox.y + headingBox.height < (page.viewportSize()?.height ?? 0) - 24,
        );
      })
      .toBe(true);
  } else {
    expect(
      Math.abs((await page.evaluate(() => window.scrollY)) - scrollPositionBeforeOpening),
    ).toBeLessThanOrEqual(4);
  }

  await recipient.click();
  await expect(sender).toHaveAttribute('aria-expanded', 'false');
  await expect(recipient).toHaveAttribute('aria-expanded', 'true');
  await expect(
    page.locator('[data-instruction-scenario="recipient-android"] [data-instruction-step]'),
  ).toHaveCount(9);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('keeps Profile appearance controls compact @critical-flow', async ({ page }) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    featureFlags: { wheelEnabled: true },
    responses: {
      '/api/cabinet/wheel/config': { is_enabled: true },
      '/api/cabinet/info/languages': {
        languages: [
          { code: 'en', name: 'English', flag: 'EN' },
          { code: 'ru', name: 'Русский', flag: 'RU' },
          { code: 'fa', name: 'فارسی', flag: 'FA' },
          { code: 'zh', name: '中文', flag: 'ZH' },
        ],
        default: 'en',
      },
    },
  });

  await page.goto('/profile');
  const preferences = page.getByRole('group', { name: 'Preferences' });
  const themeButton = preferences.getByRole('button', { name: /Choose theme/ });
  const languageButton = preferences.getByRole('button', { name: 'Choose language' });
  await expect(preferences.getByText('Theme', { exact: true })).toBeVisible();
  await expect(preferences.getByText('Language', { exact: true })).toBeVisible();
  await expect(themeButton).toHaveAccessibleName(/Light Theme/);
  await expect(languageButton).toContainText('English');
  await expect(languageButton).toContainText('EN');
  await expect(preferences).toHaveCSS('border-top-width', '0px');
  const [preferencesBox, themeBox, languageBox] = await Promise.all([
    preferences.boundingBox(),
    themeButton.boundingBox(),
    languageButton.boundingBox(),
  ]);

  if (!preferencesBox || !themeBox || !languageBox) {
    throw new Error('Profile appearance controls must have visible bounding boxes');
  }
  expect(themeBox.width).toBeGreaterThanOrEqual(44);
  expect(themeBox.width).toBeLessThanOrEqual(180);
  expect(themeBox.height).toBeCloseTo(44, 3);
  expect(languageBox.height).toBeCloseTo(44, 3);
  expect(languageBox.y).toBeGreaterThan(themeBox.y + themeBox.height);
  expect(
    Math.abs(themeBox.x + themeBox.width - (preferencesBox.x + preferencesBox.width - 8)),
  ).toBeLessThanOrEqual(12);
  expect(
    Math.abs(languageBox.x + languageBox.width - (preferencesBox.x + preferencesBox.width - 8)),
  ).toBeLessThanOrEqual(12);
  expect(preferencesBox.width).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
  expect(
    await languageButton.evaluate((button) => {
      let ancestor = button.parentElement;
      while (ancestor && ancestor !== document.body) {
        const style = getComputedStyle(ancestor);
        if (
          style.overflowX === 'hidden' ||
          style.overflowX === 'clip' ||
          style.overflowY === 'hidden' ||
          style.overflowY === 'clip'
        ) {
          return ancestor.className;
        }
        ancestor = ancestor.parentElement;
      }
      return null;
    }),
  ).toBeNull();

  const moreCard = page.getByRole('heading', { name: 'More features' }).locator('..');
  await expect(page.getByRole('link', { name: 'Fortune Wheel', exact: true })).toBeVisible();
  expect((await moreCard.boundingBox())?.height).toBeLessThanOrEqual(128);
  expect(
    await page.getByRole('link', { name: 'Fortune Wheel', exact: true }).locator('svg').count(),
  ).toBe(2);

  const informationLinks = page
    .getByRole('navigation', { name: 'Information', exact: true })
    .getByRole('link');
  await expect(informationLinks).toHaveCount(2);
  await expect(informationLinks.nth(0)).toHaveAttribute('href', '/info');
  await expect(informationLinks.nth(1)).toHaveAttribute('href', '/instructions');

  await languageButton.click();
  await page.getByRole('menuitemradio', { name: 'فارسی' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const rtlLanguageButton = page.locator('main [data-language-switcher] > button');
  await rtlLanguageButton.click();
  const rtlMenuBox = await page.locator('main [data-language-menu]').boundingBox();
  if (!rtlMenuBox) throw new Error('RTL language menu must have a visible bounding box');
  expect(rtlMenuBox.x).toBeGreaterThanOrEqual(0);
  expect(rtlMenuBox.x + rtlMenuBox.width).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
  await page.getByRole('menuitemradio', { name: '中文' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh');
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('keeps referral link tools out of Profile @critical-flow', async ({ page }) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    language: 'ru',
    featureFlags: { referralEnabled: true },
    responses: {
      '/api/cabinet/referral': {
        referral_code: 'BROWSER_TEST',
        referral_link: 'https://t.me/test_bot?start=BROWSER_TEST',
        total_referrals: 3,
        active_referrals: 2,
        total_earnings_kopeks: 12000,
        total_earnings_rubles: 120,
        commission_percent: 10,
        available_balance_kopeks: 12000,
        available_balance_rubles: 120,
        withdrawn_kopeks: 0,
      },
      '/api/cabinet/referral/terms': {
        is_enabled: true,
        commission_percent: 10,
        minimum_topup_kopeks: 0,
        minimum_topup_rubles: 0,
        first_topup_bonus_kopeks: 0,
        first_topup_bonus_rubles: 0,
        inviter_bonus_kopeks: 0,
        inviter_bonus_rubles: 0,
        max_commission_payments: 0,
      },
    },
  });

  await page.goto('/profile');
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { name: 'Ваши реферальные ссылки' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Копировать' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Поделиться' })).toHaveCount(0);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('presents linked Email and missing Telegram as compact Profile rows @critical-flow', async ({
  page,
}) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, { language: 'ru' });

  const emailAuthLoaded = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/cabinet/branding/email-auth',
  );
  await page.goto('/profile');
  await emailAuthLoaded;
  const connectedAccounts = page.getByRole('link', { name: /Привязанные аккаунты/ });
  const accountCard = connectedAccounts.locator('..');
  const emailAddress = accountCard.getByText('browser-test@example.test', { exact: true });

  await expect(accountCard.getByRole('heading', { name: 'Авторизация по Email' })).toHaveCount(0);
  await expect(accountCard.getByRole('button', { name: 'Сменить почту' })).toHaveCount(0);
  await expect(accountCard.getByText('Подтверждён', { exact: true })).toHaveCount(0);
  await expect(accountCard.getByText('Email', { exact: true })).toBeVisible();
  await expect(emailAddress).toBeVisible();
  expect((await emailAddress.boundingBox())?.height).toBeLessThanOrEqual(25);
  await expect(accountCard.getByRole('link', { name: 'Привязать Telegram ID' })).toHaveAttribute(
    'href',
    '/profile/accounts',
  );
  await expect(connectedAccounts).toHaveAttribute('href', '/profile/accounts');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('keeps verified Email change available from Connected Accounts @critical-flow', async ({
  page,
}) => {
  const { apiRequests, unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    language: 'ru',
    responses: {
      '/api/cabinet/auth/account/linked-providers': {
        providers: [
          {
            provider: 'email',
            linked: true,
            identifier: 'browser-test@example.test',
          },
        ],
      },
      '/api/cabinet/auth/email/change': {
        message: 'sent',
        new_email: 'new@example.test',
        expires_in_minutes: 15,
      },
      '/api/cabinet/auth/email/change/verify': {
        message: 'updated',
        email: 'new@example.test',
      },
    },
  });
  await page.goto('/profile/accounts');
  await expect(page.getByRole('heading', { name: 'Авторизация по Email' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Сменить почту' }).click();
  await page.getByRole('textbox', { name: 'Новый email' }).fill('new@example.test');
  await expect(page.getByRole('button', { name: 'Отправить код' })).toHaveAttribute(
    'type',
    'submit',
  );
  await page.getByRole('button', { name: 'Отправить код' }).click();

  await expect.poll(() => apiRequests.includes('POST /api/cabinet/auth/email/change')).toBe(true);
  await page.getByRole('textbox', { name: 'Код подтверждения' }).fill('123456');
  await page.getByRole('button', { name: 'Подтвердить' }).click();
  await expect(page.getByRole('status')).toHaveText('Email успешно изменён!');
  await expect
    .poll(() => apiRequests.includes('POST /api/cabinet/auth/email/change/verify'))
    .toBe(true);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('keeps Email verification resend available from Connected Accounts @critical-flow', async ({
  page,
}) => {
  const unverifiedUser = {
    ...browserTestUser,
    email_verified: false,
  };
  const { apiRequests, unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    language: 'ru',
    user: unverifiedUser,
    responses: {
      '/api/cabinet/auth/account/linked-providers': {
        providers: [
          {
            provider: 'email',
            linked: true,
            identifier: 'browser-test@example.test',
          },
        ],
      },
      '/api/cabinet/auth/email/resend': { message: 'sent' },
    },
  });

  await page.goto('/profile/accounts');
  await page.getByRole('button', { name: 'Отправить письмо повторно' }).click();

  await expect(page.getByRole('status')).toHaveText('Письмо отправлено повторно!');
  await expect.poll(() => apiRequests.includes('POST /api/cabinet/auth/email/resend')).toBe(true);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('presents linked Telegram and missing Email as compact Profile rows @critical-flow', async ({
  page,
}) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    language: 'ru',
    responses: {
      '/api/cabinet/auth/account/linked-providers': { providers: [] },
    },
    user: {
      id: 2,
      telegram_id: 123456789,
      username: 'telegram_test',
      first_name: 'Telegram Test',
      last_name: null,
      email: null,
      email_verified: false,
      balance_kopeks: 0,
      balance_rubles: 0,
      referral_code: null,
      language: 'ru',
      created_at: '2026-01-01T00:00:00Z',
      auth_type: 'telegram',
    },
  });

  await page.goto('/profile');
  const connectedAccounts = page.getByRole('link', { name: /Привязанные аккаунты/ });
  const accountCard = connectedAccounts.locator('..');

  await expect(accountCard.getByText('123456789', { exact: true })).toBeVisible();
  await expect(accountCard.getByRole('link', { name: 'Привязать Telegram ID' })).toHaveCount(0);
  const linkEmail = accountCard.getByRole('link', { name: 'Привязать Email' });
  await expect(linkEmail).toHaveAttribute('href', '/profile/accounts');
  await expect(linkEmail).toHaveCSS('min-height', '44px');
  await linkEmail.click();
  await expect(page).toHaveURL(/\/profile\/accounts$/);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('opens current notification controls from Profile on a dedicated route @critical-flow', async ({
  page,
}) => {
  const { apiRequests, unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    language: 'ru',
  });

  await page.goto('/profile');
  const notificationsLink = page.getByRole('link', {
    name: 'Настройки уведомлений',
    exact: true,
  });
  await expect(notificationsLink).toHaveAttribute('href', '/profile/notifications');
  await expect(page.getByRole('group', { name: 'Настройки уведомлений' })).toHaveCount(0);

  await notificationsLink.click();
  await expect(page).toHaveURL('/profile/notifications');
  await expect(page.getByRole('heading', { name: 'Настройки уведомлений' })).toBeVisible();

  const settingsGroup = page.getByRole('group', { name: 'Настройки уведомлений' });
  const settingsRows = settingsGroup.locator(':scope > div');
  await expect(settingsRows).toHaveCount(5);
  await expect(settingsRows.first()).toHaveCSS('border-top-width', '0px');
  await expect(settingsRows.nth(1)).toHaveCSS('border-top-width', '1px');
  await expect(settingsRows.nth(2)).toHaveCSS('border-top-width', '1px');
  await expect(settingsRows.nth(3)).toHaveCSS('border-top-width', '1px');
  await expect(settingsRows.nth(4)).toHaveCSS('border-top-width', '1px');
  await expect(settingsGroup.getByRole('switch')).toHaveCount(5);
  await expect(settingsGroup.getByRole('combobox', { name: 'Дней до окончания' })).toBeVisible();
  await expect(settingsGroup.getByRole('combobox', { name: 'При использовании' })).toBeVisible();
  await expect(settingsGroup.getByRole('spinbutton', { name: 'Порог' })).toBeVisible();

  await settingsGroup.getByRole('switch', { name: 'Новости' }).click();
  await expect.poll(() => apiRequests.includes('PATCH /api/cabinet/notifications')).toBe(true);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('shows a retryable error when notification settings fail to load @critical-flow', async ({
  page,
}) => {
  const { apiRequests, unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responseStatuses: {
      '/api/cabinet/notifications': 500,
    },
  });

  await page.goto('/profile/notifications');
  await expect(page.getByRole('alert')).toHaveText('Error');
  await expect(page.getByText('Notification settings unavailable')).toHaveCount(0);
  const requestsBeforeRetry = apiRequests.filter(
    (request) => request === 'GET /api/cabinet/notifications',
  ).length;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect
    .poll(
      () => apiRequests.filter((request) => request === 'GET /api/cabinet/notifications').length,
    )
    .toBeGreaterThan(requestsBeforeRetry);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('keeps notification state and retries after a save failure @critical-flow', async ({
  page,
}) => {
  let patchAttempts = 0;
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page);
  await page.route('**/api/cabinet/notifications', async (route) => {
    if (route.request().method() !== 'PATCH') {
      await route.fallback();
      return;
    }
    patchAttempts += 1;
    await route.fulfill({ status: 500, json: { detail: 'save failed' } });
  });

  await page.goto('/profile/notifications');
  const newsSwitch = page.getByRole('switch', { name: 'News' });
  await expect(newsSwitch).toBeChecked();
  await newsSwitch.click();

  await expect(page.getByRole('alert')).toHaveText('Error');
  await expect(newsSwitch).toBeChecked();
  const attemptsBeforeRetry = patchAttempts;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect.poll(() => patchAttempts).toBeGreaterThan(attemptsBeforeRetry);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('does not edit animated background defaults when its config fails to load @desktop-flow', async ({
  page,
}) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/auth/me/is-admin': { is_admin: true },
      '/api/cabinet/auth/me/permissions': {
        permissions: ['settings:read'],
        roles: [],
        role_level: 100,
      },
      '/api/cabinet/admin/settings': [],
      '/api/cabinet/admin/tickets/notifications/unread-count': { unread_count: 0 },
      '/api/cabinet/branding/bot-start-video': { has_video: false, file_id: null },
      '/api/cabinet/branding/footer-enabled': true,
    },
    responseStatuses: {
      '/api/cabinet/branding/animation-config': 500,
    },
  });

  await page.goto('/admin/settings');
  await expect(
    page.getByRole('alert').filter({ hasText: 'Failed to load animated background settings' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('applies an animated background immediately after admin save @desktop-flow', async ({
  page,
}) => {
  const initialConfig = {
    enabled: false,
    type: 'none',
    settings: {},
    opacity: 1,
    blur: 0,
    reducedOnMobile: true,
  };
  let savedConfig = initialConfig;
  let patchBody: unknown;
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/auth/me/is-admin': { is_admin: true },
      '/api/cabinet/auth/me/permissions': {
        permissions: ['settings:read'],
        roles: [],
        role_level: 100,
      },
      '/api/cabinet/admin/settings': [],
      '/api/cabinet/admin/tickets/notifications/unread-count': { unread_count: 0 },
      '/api/cabinet/branding/bot-start-video': { has_video: false, file_id: null },
      '/api/cabinet/branding/footer-enabled': true,
    },
  });
  await page.route('**/api/cabinet/branding/animation-config', async (route) => {
    if (route.request().method() === 'PATCH') {
      patchBody = route.request().postDataJSON();
      savedConfig = patchBody as typeof initialConfig;
    }
    await route.fulfill({ status: 200, json: savedConfig });
  });

  await page.goto('/admin/settings');
  const backgroundEditor = page
    .getByRole('heading', { name: 'Animated Background' })
    .locator('xpath=ancestor::div[contains(@class, "space-y-6")][1]');
  await backgroundEditor.getByRole('switch', { name: 'Animated Background' }).click();
  await backgroundEditor.getByRole('button', { name: /^Grid/ }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
  expect(patchBody).toMatchObject({ enabled: true, type: 'grid' });
  const background = page.locator('body > .pointer-events-none.fixed.inset-0');
  await expect(background).toHaveCount(1);
  await expect(background.locator('.absolute.inset-0')).toHaveCSS(
    'background-image',
    /linear-gradient/,
  );
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('shows critical data errors instead of zero values @desktop-flow', async ({ page }) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: activeResponses,
    responseStatuses: {
      '/api/cabinet/balance': 500,
      '/api/cabinet/subscription/devices': 500,
    },
  });

  await page.goto('/');
  await expect(page.getByText('Balance could not be loaded.')).toBeVisible();
  await expect(page.getByText('Device usage could not be loaded.')).toBeVisible();
  await expect(page.getByText('Unavailable', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /My Devices/ })).toHaveCount(0);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('shows a load failure on an expanded subscription route @desktop-flow', async ({ page }) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      ...activeResponses,
      '/api/cabinet/subscription/purchase-options': {
        sales_mode: 'classic',
        periods: [],
        balance_kopeks: 100_000,
        balance_label: '1,000 RUB',
      },
    },
    responseStatuses: {
      '/api/cabinet/subscription': 500,
    },
  });

  await page.goto('/subscriptions/1');
  await expect(page).toHaveURL('/subscriptions/1');
  const managementDialog = page.locator('main');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(managementDialog).toBeVisible();
  await expect(
    managementDialog.getByText('Subscription data could not be loaded. Please try again.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Manage subscription' })).toHaveCount(0);
  await expect(
    managementDialog.getByRole('heading', { name: 'Subscription not found' }),
  ).toHaveCount(0);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('keeps tariff sales mode free of a redundant outer card @critical-flow', async ({ page }) => {
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/subscription': { has_subscription: false, subscription: null },
      '/api/cabinet/subscriptions': { subscriptions: [], multi_tariff_enabled: false },
      '/api/cabinet/subscription/purchase-options': {
        sales_mode: 'tariffs',
        tariffs: [
          {
            id: 10,
            name: 'Standard',
            description: 'Base tariff plan',
            tier_level: 1,
            traffic_limit_gb: 100,
            traffic_limit_label: '100 GB',
            is_unlimited_traffic: false,
            device_limit: 1,
            extra_devices_count: 0,
            servers_count: 1,
            servers: [],
            periods: [
              {
                days: 30,
                months: 1,
                label: '30 days',
                price_kopeks: 50_000,
                price_label: '500 RUB',
                price_per_month_kopeks: 50_000,
                price_per_month_label: '500 RUB',
              },
            ],
            is_current: false,
            is_available: true,
            promo_group_name: 'Base user',
            traffic_reset_mode: 'MONTHLY',
          },
        ],
        current_tariff_id: null,
        balance_kopeks: 100_000,
        balance_label: '1,000 RUB',
      },
    },
  });

  await page.goto('/subscription/purchase');
  const purchaseLayout = page.locator('[data-purchase-layout="tariffs"]');
  await expect(purchaseLayout).toBeVisible();
  await expect(purchaseLayout).not.toHaveAttribute('style');
  await expect(purchaseLayout).not.toHaveClass(/rounded-3xl/);
  await expect(page.getByText('Your group: Base user')).toHaveCount(0);

  const tariffCard = page
    .getByText('Base tariff plan')
    .locator('xpath=ancestor::div[contains(@class, "bento-card-hover")][1]');
  await expect(tariffCard).toBeVisible();
  await expect(tariffCard).toHaveCSS('border-top-width', '1px');
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('starts at period selection for classic trial purchases @critical-flow', async ({ page }) => {
  const trialSubscription = {
    ...activeSubscription,
    status: 'trial',
    is_trial: true,
  };
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      ...activeResponses,
      '/api/cabinet/subscription': {
        has_subscription: true,
        subscription: trialSubscription,
      },
      '/api/cabinet/subscriptions': {
        subscriptions: [trialSubscription],
        multi_tariff_enabled: false,
      },
      '/api/cabinet/promo/group-discounts': {
        group_name: 'Base user',
        server_discount_percent: 0,
        traffic_discount_percent: 0,
        device_discount_percent: 0,
        period_discounts: { '30': 10 },
      },
      '/api/cabinet/subscription/purchase-options': {
        sales_mode: 'classic',
        currency: 'RUB',
        balance_kopeks: 100_000,
        balance_label: '1,000 RUB',
        subscription_id: trialSubscription.id,
        periods: [
          {
            id: '30-days',
            period_days: 30,
            months: 1,
            label: '30 days',
            price_kopeks: 30_000,
            price_label: '300 RUB',
            per_month_price_kopeks: 30_000,
            per_month_price_label: '300 RUB',
            is_available: true,
            traffic: { selectable: false, mode: 'fixed', options: [], current: 100 },
            servers: { options: [], min: 0, max: 0, default: [], selected: [] },
            devices: {
              min: 1,
              max: 1,
              default: 1,
              current: 1,
              price_per_device_kopeks: 0,
              price_per_device_label: '0 RUB',
            },
          },
        ],
        traffic: { selectable: false, mode: 'fixed', options: [], current: 100 },
        servers: { options: [], min: 0, max: 0, default: [], selected: [] },
        devices: {
          min: 1,
          max: 1,
          default: 1,
          current: 1,
          price_per_device_kopeks: 0,
          price_per_device_label: '0 RUB',
        },
        selection: {
          period_id: '30-days',
          period_days: 30,
          traffic_value: 100,
          servers: [],
          devices: 1,
        },
      },
      '/api/cabinet/subscription/purchase-preview': {
        total_price_kopeks: 30_000,
        total_price_label: '300 RUB',
        per_month_price_kopeks: 30_000,
        per_month_price_label: '300 RUB',
        breakdown: [{ label: '30 days', value: '300 RUB' }],
        balance_kopeks: 100_000,
        balance_label: '1,000 RUB',
        missing_amount_kopeks: 0,
        can_purchase: true,
      },
    },
  });

  await page.goto('/subscription/purchase');
  await expect(page.locator('[data-purchase-layout="classic"]')).toBeVisible();
  await expect(page.getByText('Choose a plan to continue')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^30 days/ })).toBeVisible();
  await expect(page.getByText('Your group: Base user')).toHaveCount(0);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('shows the complete classic env order before purchase @critical-flow', async ({ page }) => {
  const trialSubscription = {
    ...activeSubscription,
    status: 'trial',
    is_active: false,
    is_trial: true,
  };
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    language: 'ru',
    responses: {
      ...activeResponses,
      '/api/cabinet/subscription': {
        has_subscription: true,
        subscription: trialSubscription,
      },
      '/api/cabinet/subscriptions': {
        subscriptions: [trialSubscription],
        multi_tariff_enabled: false,
      },
      '/api/cabinet/subscription/purchase-options': {
        sales_mode: 'classic',
        currency: 'RUB',
        balance_kopeks: 100_000,
        balance_label: '1 000 ₽',
        subscription_id: trialSubscription.id,
        periods: [
          {
            id: '30-days',
            period_days: 365,
            months: 12,
            label: '12 месяцев',
            price_kopeks: 89_100,
            price_label: '891 ₽',
            per_month_price_kopeks: 89_100,
            per_month_price_label: '891 ₽',
            is_available: true,
            traffic: { selectable: false, mode: 'fixed', options: [], current: 100 },
            servers: { options: [], min: 0, max: 0, default: [], selected: [] },
            devices: {
              min: 1,
              max: 3,
              default: 2,
              current: 2,
              price_per_device_kopeks: 10_000,
              price_per_device_label: '100 ₽',
            },
          },
        ],
        traffic: { selectable: false, mode: 'fixed', options: [], current: 100 },
        servers: { options: [], min: 0, max: 0, default: [], selected: [] },
        devices: {
          min: 1,
          max: 3,
          default: 2,
          current: 2,
          price_per_device_kopeks: 10_000,
          price_per_device_label: '100 ₽',
        },
        selection: {
          period_id: '30-days',
          period_days: 365,
          traffic_value: 100,
          servers: [],
          devices: 2,
        },
      },
      '/api/cabinet/subscription/purchase-preview': {
        total_price_kopeks: 99_100,
        total_price_label: '991 ₽',
        original_price_kopeks: 110_000,
        original_price_label: '1 100 ₽',
        discount_percent: 10,
        discount_label: 'Скидка группы 10%',
        per_month_price_kopeks: 99_100,
        per_month_price_label: '991 ₽',
        breakdown: [
          { label: 'Период', value: '891 ₽' },
          { label: 'Устройства', value: '100 ₽' },
        ],
        balance_kopeks: 100_000,
        balance_label: '1 000 ₽',
        missing_amount_kopeks: 0,
        can_purchase: true,
      },
    },
  });

  await page.route('**/api/cabinet/subscription/purchase-preview', async (route) => {
    const body = route.request().postDataJSON() as { selection?: { devices?: number } };
    const selectedDevices = body.selection?.devices ?? 1;
    const devicesPriceKopeks = Math.max(0, selectedDevices - 1) * 10_000;
    const totalPriceKopeks = 89_100 + devicesPriceKopeks;
    await route.fulfill({
      status: 200,
      json: {
        total_price_kopeks: totalPriceKopeks,
        total_price_label: `${totalPriceKopeks / 100} ₽`,
        original_price_kopeks: totalPriceKopeks + 10_900,
        original_price_label: `${(totalPriceKopeks + 10_900) / 100} ₽`,
        discount_percent: 10,
        discount_label: 'Скидка группы 10%',
        per_month_price_kopeks: totalPriceKopeks,
        per_month_price_label: `${totalPriceKopeks / 100} ₽`,
        breakdown: [
          { label: 'Период', value: '891 ₽' },
          { label: 'Устройства', value: `${devicesPriceKopeks / 100} ₽` },
        ],
        balance_kopeks: 200_000,
        balance_label: '2 000 ₽',
        missing_amount_kopeks: 0,
        can_purchase: true,
      },
    });
  });

  await page.goto('/subscription/purchase');
  await expect(page.getByRole('heading', { name: 'Оформить подписку' })).toHaveCount(1);

  const nextButton = page.getByRole('button', { name: /^Далее · 991(?:[.,]00)? ₽$/ });
  await expect(nextButton).toBeEnabled();
  await nextButton.click();

  await expect(page.getByText('891 ₽', { exact: true }).locator('..')).toContainText('Период');
  await expect(page.getByText('891 ₽', { exact: true }).locator('..')).toContainText('12 месяцев');
  await expect(page.getByText('100 ₽', { exact: true }).locator('..')).toContainText('Устройства');
  await expect(page.getByText('100 ₽', { exact: true }).locator('..')).toContainText(
    '2 устройства',
  );
  const devicesSummary = page.locator('[data-order-summary]');
  const devicesSummaryWidth = (await devicesSummary.boundingBox())?.width;
  const devicesSummaryFontSize = await devicesSummary
    .locator('[data-order-summary-row]')
    .first()
    .evaluate((element) => window.getComputedStyle(element).fontSize);
  await expect(devicesSummary.locator('svg')).toHaveCount(3);

  await page.getByRole('button', { name: '+', exact: true }).click();
  const updatedNextButton = page.getByRole('button', { name: /^Далее · 1091(?:[.,]00)? ₽$/ });
  await expect(updatedNextButton).toBeEnabled();
  await expect(page.getByText('200 ₽', { exact: true }).locator('..')).toContainText('Устройства');
  await expect(page.getByText('200 ₽', { exact: true }).locator('..')).toContainText(
    '3 устройства',
  );
  await updatedNextButton.click();

  await expect(page.getByText('Скидка', { exact: true })).toBeVisible();
  await expect(page.getByText(/^−109(?:[.,]00)? ₽$/)).toBeVisible();
  await expect(page.getByText(/^1091(?:[.,]00)? ₽$/)).toBeVisible();
  await expect(page.getByText(/^1200(?:[.,]00)? ₽$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Оплатить', exact: true })).toBeEnabled();
  const confirmationSummary = page.locator('[data-order-summary]');
  const confirmationSummaryWidth = (await confirmationSummary.boundingBox())?.width;
  const confirmationSummaryFontSize = await confirmationSummary
    .locator('[data-order-summary-row]')
    .first()
    .evaluate((element) => window.getComputedStyle(element).fontSize);
  expect(devicesSummaryWidth).toBeCloseTo(confirmationSummaryWidth ?? 0, 0);
  expect(devicesSummaryFontSize).toBe(confirmationSummaryFontSize);
  await expect(confirmationSummary.getByText('100 ГБ', { exact: true })).toBeVisible();
  await expect(confirmationSummary.locator('svg')).toHaveCount(5);
  await expect(confirmationSummary.locator('[data-order-summary-icon-tone="accent"]')).toHaveCount(
    4,
  );
  await expect(confirmationSummary.locator('[data-order-summary-icon-tone="success"]')).toHaveCount(
    1,
  );
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('opens paid classic management from Subscription and renews without the purchase constructor @critical-flow', async ({
  page,
}) => {
  const expiredSubscription = {
    ...activeSubscription,
    status: 'expired',
    is_active: false,
    is_expired: true,
    days_left: 0,
    tariff_id: null,
    device_limit: 1,
  };
  const { apiRequests, unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      ...activeResponses,
      '/api/cabinet/balance': { balance_kopeks: 100_000, balance_rubles: 1000 },
      '/api/cabinet/subscription/purchase-options': {
        sales_mode: 'classic',
        currency: 'RUB',
        balance_kopeks: 100_000,
        balance_label: '1,000 RUB',
        subscription_id: expiredSubscription.id,
        periods: [
          {
            id: '30-days',
            period_days: 30,
            months: 1,
            label: '30 days',
            price_kopeks: 30_000,
            price_label: '300 RUB',
            per_month_price_kopeks: 30_000,
            per_month_price_label: '300 RUB',
            is_available: true,
            traffic: { selectable: false, mode: 'fixed', options: [], current: 100 },
            servers: { options: [], min: 0, max: 0, default: [], selected: [] },
            devices: {
              min: 1,
              max: 1,
              default: 1,
              current: 1,
              price_per_device_kopeks: 0,
              price_per_device_label: '0 RUB',
            },
          },
        ],
        traffic: { selectable: false, mode: 'fixed', options: [], current: 100 },
        servers: { options: [], min: 0, max: 0, default: [], selected: [] },
        devices: {
          min: 1,
          max: 1,
          default: 1,
          current: 1,
          price_per_device_kopeks: 0,
          price_per_device_label: '0 RUB',
        },
        selection: {
          period_id: '30-days',
          period_days: 30,
          traffic_value: 100,
          servers: [],
          devices: 1,
        },
      },
      '/api/cabinet/subscription/purchase-preview': {
        total_price_kopeks: 30_000,
        total_price_label: '300 RUB',
        per_month_price_kopeks: 30_000,
        per_month_price_label: '300 RUB',
        breakdown: [{ label: '30 days', value: '300 RUB' }],
        balance_kopeks: 100_000,
        balance_label: '1,000 RUB',
        missing_amount_kopeks: 0,
        can_purchase: true,
      },
      '/api/cabinet/subscription/purchase': {
        success: true,
        message: 'Subscription renewed',
        subscription: { ...expiredSubscription, status: 'active', is_active: true },
        was_trial_conversion: false,
      },
      '/api/cabinet/subscription/connection-link': {
        subscription_url: expiredSubscription.subscription_url,
        display_link: expiredSubscription.subscription_url,
        connect_mode: 'plain',
        hide_link: false,
      },
      '/api/cabinet/subscription/platega-recurrent': { status: 'none' },
      '/api/cabinet/subscription/lava-recurrent': { status: 'none' },
      '/api/cabinet/subscription': {
        has_subscription: true,
        subscription: expiredSubscription,
      },
      '/api/cabinet/subscriptions': {
        subscriptions: [expiredSubscription],
        multi_tariff_enabled: false,
      },
      '/api/cabinet/subscription/renewal-options': [
        { period_days: 30, price_kopeks: 30000, price_rubles: 300, discount_percent: 0 },
      ],
      '/api/cabinet/subscription/renew': {
        message: 'Subscription renewed',
        new_end_date: '2027-01-24T00:00:00Z',
        amount_paid_kopeks: 30000,
      },
    },
  });

  await page.addInitScript(() => localStorage.setItem('cabinet-theme', 'light'));
  await page.goto('/');
  const navigation =
    (page.viewportSize()?.width ?? 1280) < 1024
      ? page.locator('nav:visible')
      : page.locator('header:visible nav');
  const tariffsLink = navigation.getByRole('link', { name: 'Subscription', exact: true });
  await tariffsLink.click();
  await expect(page).toHaveURL('/subscriptions/1');
  const classicLayout = page.locator('[data-purchase-layout="classic"]');
  await expect(classicLayout).toHaveCount(0);
  await page.getByRole('link', { name: /Extend Subscription/ }).click();
  await expect(page).toHaveURL('/subscriptions/1/renew');
  const periodButton = page.getByRole('button', { name: /^30 days/ });
  await expect(periodButton).toBeVisible();
  expect(
    apiRequests.filter((request) => request === 'POST /api/cabinet/subscription/renew'),
  ).toEqual([]);
  expect(
    apiRequests.filter((request) => request === 'POST /api/cabinet/subscription/purchase'),
  ).toEqual([]);

  await periodButton.click();
  const purchaseButton = page.getByRole('button', { name: 'Pay', exact: true });
  await expect(purchaseButton).toBeEnabled();
  await purchaseButton.click();
  await expect(page).toHaveURL('/subscriptions/1');
  expect(
    apiRequests.filter((request) => request === 'POST /api/cabinet/subscription/purchase'),
  ).toHaveLength(0);
  expect(
    apiRequests.filter((request) => request === 'POST /api/cabinet/subscription/renew'),
  ).toHaveLength(1);
  expect(apiRequests).not.toContain('POST /api/cabinet/subscription/purchase-preview');
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('updates a deep-linked Support ticket without remounting the page @desktop-flow', async ({
  page,
}) => {
  const ticket = (id: number, title: string) => ({
    id,
    title,
    status: 'open',
    priority: 'normal',
    created_at: '2026-08-16T00:00:00Z',
    updated_at: '2026-08-16T00:00:00Z',
    closed_at: null,
    is_reply_blocked: false,
    messages: [],
  });
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/info/support-config': {
        tickets_enabled: true,
        support_type: 'tickets',
        support_url: null,
        support_username: null,
      },
      '/api/cabinet/tickets': { items: [], total: 0, page: 1, per_page: 20, pages: 0 },
      '/api/cabinet/tickets/1': ticket(1, 'First browser ticket'),
      '/api/cabinet/tickets/2': ticket(2, 'Second browser ticket'),
    },
  });

  await page.goto('/support?ticket=1');
  await expect(page.getByRole('heading', { name: 'First browser ticket' })).toBeVisible();
  await page.evaluate(() => {
    history.pushState({}, '', '/support?ticket=2');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByRole('heading', { name: 'Second browser ticket' })).toBeVisible();
  expect([...unexpectedApiRequests]).toEqual([]);
});
