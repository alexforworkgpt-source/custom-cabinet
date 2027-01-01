import { expect, test } from '@playwright/test';
import { browserTestUser, prepareAuthenticatedPage } from './cabinetTestHarness';

const promoResponses = {
  '/api/cabinet/referral/terms': {
    is_enabled: true,
    commission_percent: 20,
    minimum_topup_kopeks: 0,
    minimum_topup_rubles: 0,
    first_topup_bonus_kopeks: 0,
    first_topup_bonus_rubles: 0,
    inviter_bonus_kopeks: 0,
    inviter_bonus_rubles: 0,
    max_commission_payments: 0,
  },
  '/api/cabinet/referral/list': { items: [], total: 0, page: 1, per_page: 10 },
  '/api/cabinet/referral/earnings': {
    items: [],
    total: 0,
    page: 1,
    per_page: 10,
    total_amount_kopeks: 0,
    total_amount_rubles: 0,
  },
  '/api/cabinet/referral/partner/status': {
    partner_status: 'none',
    commission_percent: null,
    latest_application: null,
    campaigns: [],
  },
  '/api/cabinet/referral/withdrawal/balance': {
    total_earned: 0,
    referral_spent: 0,
    withdrawn: 0,
    pending: 0,
    available_referral: 0,
    available_total: 0,
    only_referral_mode: true,
    min_amount_kopeks: 0,
    is_withdrawal_enabled: false,
    can_request: false,
    cannot_request_reason: 'Disabled in browser tests',
    requisites_text: '',
  },
  '/api/cabinet/referral/withdrawal/history': { items: [], total: 0 },
  '/api/cabinet/branding/gift-enabled': { enabled: true },
  '/api/cabinet/wheel/config': { is_enabled: true },
};

test('shows personalized promo actions above the fortune wheel in priority order', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { apiRequests, unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    featureFlags: {
      referralEnabled: true,
      giftEnabled: true,
      wheelEnabled: true,
    },
    responses: promoResponses,
  });

  await page.goto('/');

  const carousel = page.getByRole('region', { name: 'Recommended actions' });
  const wheel = page.getByRole('link', { name: /Try your luck/ });
  await expect(carousel.getByRole('heading', { name: 'Link Telegram' })).toBeVisible();
  await expect(carousel.getByRole('button', { name: 'Show slide 5 of 5' })).toBeVisible();
  const artwork = carousel.locator('[data-dashboard-promo-art]');
  await expect(artwork).toHaveCSS('background-image', /banner-objects/);
  await expect(artwork).toHaveCSS('animation-name', 'none');
  const [carouselBox, wheelBox] = await Promise.all([carousel.boundingBox(), wheel.boundingBox()]);
  if (!carouselBox || !wheelBox)
    throw new Error('Promo carousel and fortune wheel must be visible');
  expect(carouselBox.y + carouselBox.height).toBeLessThanOrEqual(wheelBox.y);

  await carousel.getByRole('button', { name: 'Show slide 5 of 5' }).click();
  const earningsSlide = carousel.getByRole('link', { name: /Earn with friends/ });
  await expect(earningsSlide).toBeVisible();
  await expect(earningsSlide).toHaveAttribute('href', '/referral');
  await earningsSlide.click();
  await expect(page).toHaveURL(/\/referral$/);
  const referralPageRequests = [
    'GET /api/cabinet/referral/list',
    'GET /api/cabinet/referral/earnings',
    'GET /api/cabinet/referral/partner/status',
    'GET /api/cabinet/referral/withdrawal/balance',
    'GET /api/cabinet/referral/withdrawal/history',
  ];
  await expect
    .poll(() => referralPageRequests.filter((request) => apiRequests.includes(request)))
    .toEqual(referralPageRequests);
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('prioritizes email setup when Telegram is already linked', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepareAuthenticatedPage(page, {
    user: {
      ...browserTestUser,
      telegram_id: 123456,
      email: null,
      email_verified: false,
      auth_type: 'telegram',
    },
  });

  await page.goto('/');
  const carousel = page.getByRole('region', { name: 'Recommended actions' });
  const emailSlide = carousel.getByRole('link', { name: /Protect your account/ });
  await expect(emailSlide).toBeVisible();
  await expect(emailSlide).toHaveAttribute('href', '/profile/accounts');
});

test('does not recommend linking email when Google authorization is linked', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepareAuthenticatedPage(page, {
    user: {
      ...browserTestUser,
      telegram_id: 123456,
      email: null,
      email_verified: false,
      auth_type: 'google',
    },
    responses: {
      ...promoResponses,
      '/api/cabinet/auth/account/linked-providers': {
        providers: [
          { provider: 'telegram', linked: true, identifier: '123456' },
          { provider: 'email', linked: false, identifier: null },
          { provider: 'google', linked: true, identifier: 'user@gmail.com' },
          { provider: 'yandex', linked: false, identifier: null },
        ],
      },
    },
  });

  await page.goto('/');
  const carousel = page.getByRole('region', { name: 'Recommended actions' });
  await expect(carousel.getByRole('heading', { name: 'Choose your plan' })).toBeVisible();
  await expect(carousel.getByRole('link', { name: /Protect your account/ })).toHaveCount(0);
});

test('does not recommend linking email when Yandex authorization is linked', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepareAuthenticatedPage(page, {
    user: {
      ...browserTestUser,
      telegram_id: 123456,
      email: null,
      email_verified: false,
      auth_type: 'yandex',
    },
    responses: {
      ...promoResponses,
      '/api/cabinet/auth/account/linked-providers': {
        providers: [
          { provider: 'telegram', linked: true, identifier: '123456' },
          { provider: 'email', linked: false, identifier: null },
          { provider: 'google', linked: false, identifier: null },
          { provider: 'yandex', linked: true, identifier: 'user@yandex.ru' },
        ],
      },
    },
  });

  await page.goto('/');
  const carousel = page.getByRole('region', { name: 'Recommended actions' });
  await expect(carousel.getByRole('heading', { name: 'Choose your plan' })).toBeVisible();
  await expect(carousel.getByRole('link', { name: /Protect your account/ })).toHaveCount(0);
});

test('shows the news and giveaways Telegram channel as an external recommendation', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, {
    user: {
      ...browserTestUser,
      telegram_id: 123456,
    },
  });

  await page.goto('/');
  const carousel = page.getByRole('region', { name: 'Recommended actions' });
  await carousel.getByRole('button', { name: 'Show slide 2 of 2' }).click();

  const channelSlide = carousel.getByRole('link', { name: /News and giveaways/ });
  await expect(channelSlide).toBeVisible();
  await expect(channelSlide).toHaveAttribute('href', 'https://t.me/private_config_news');
  await expect(channelSlide).toHaveAttribute('target', '_blank');
});

test('waits for authoritative linked providers before showing account actions', async ({
  page,
}) => {
  let releaseLinkedProviders: () => void = () => {};
  const linkedProvidersReady = new Promise<void>((resolve) => {
    releaseLinkedProviders = resolve;
  });

  await prepareAuthenticatedPage(page, {
    user: {
      ...browserTestUser,
      telegram_id: 123456,
      email: 'linked@example.test',
    },
    featureFlags: {
      referralEnabled: true,
      giftEnabled: true,
    },
    responses: promoResponses,
  });
  await page.route('**/api/cabinet/auth/account/linked-providers', async (route) => {
    await linkedProvidersReady;
    await route.fulfill({
      status: 200,
      json: {
        providers: [
          { provider: 'telegram', linked: false, identifier: null },
          { provider: 'email', linked: false, identifier: null },
        ],
      },
    });
  });

  await page.goto('/');
  const carousel = page.getByRole('region', { name: 'Recommended actions' });
  await expect(carousel).toHaveCount(0);

  releaseLinkedProviders();
  await expect(carousel.getByRole('heading', { name: 'Link Telegram' })).toBeVisible();
  await expect(carousel.getByRole('button', { name: 'Show slide 5 of 5' })).toBeVisible();
});

test('automatically advances to the next available promo action', async ({ page }) => {
  await page.clock.install();
  const { unexpectedApiRequests } = await prepareAuthenticatedPage(page, {
    user: {
      ...browserTestUser,
      telegram_id: 123456,
      email: 'linked@example.test',
    },
    featureFlags: {
      referralEnabled: true,
      giftEnabled: true,
    },
    responses: promoResponses,
  });

  await page.goto('/');
  const carousel = page.getByRole('region', { name: 'Recommended actions' });
  await expect(carousel.getByRole('heading', { name: 'Choose your plan' })).toBeVisible();

  await page.clock.fastForward(6000);
  await expect(carousel.getByRole('heading', { name: 'News and giveaways' })).toBeVisible();
  expect([...unexpectedApiRequests]).toEqual([]);
});

test('keeps the current slide after the user pauses automatic rotation', async ({ page }) => {
  await page.clock.install();
  await prepareAuthenticatedPage(page, {
    featureFlags: {
      referralEnabled: true,
      giftEnabled: true,
    },
    responses: promoResponses,
  });

  await page.goto('/');
  const carousel = page.getByRole('region', { name: 'Recommended actions' });
  await expect(carousel.getByRole('heading', { name: 'Link Telegram' })).toBeVisible();
  await carousel.getByRole('button', { name: 'Pause automatic slide rotation' }).click();

  await page.clock.fastForward(12000);
  await expect(carousel.getByRole('heading', { name: 'Link Telegram' })).toBeVisible();
});

const summaryPath = '/api/cabinet/raffles/summary';
const visible = { enabled: true, has_visible: true, active_id: 2 };
test('raffle entry in profile opens without a banner or other features', async ({ page }) => {
  await prepareAuthenticatedPage(page, {
    responses: { [summaryPath]: visible, '/api/cabinet/raffles': [] },
  });
  await page.goto('/profile');
  const entry = page.getByRole('link', { name: 'Raffle', exact: true });
  await expect(entry).toHaveAttribute('href', '/raffles');
  await entry.click();
  await expect(page.getByText('There are no raffles right now')).toBeVisible();
});

const banner = {
  id: 2,
  title: 'Winter prize',
  status: 'active',
  draw_at: '2027-01-03T10:00:00Z',
  accrual_ends_at: '2027-01-02T10:00:00Z',
  my_tickets: { total: 3, pending_profile: 1 },
};
test('raffle leads the existing five recommendations without waiting for summary', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepareAuthenticatedPage(page, { responses: promoResponses });
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**' + summaryPath, async (route) => {
    await pending;
    await route.fulfill({ json: { ...visible, banner } });
  });
  await page.goto('/');
  const region = page.getByRole('region', { name: 'Recommended actions' });
  await expect(region.getByRole('heading', { name: 'Link Telegram' })).toBeVisible();
  release();
  await expect(region.getByText('Winter prize')).toBeVisible();
  await expect(region.getByText(/You have 3 tickets/)).toBeVisible();
  await expect(region.getByRole('button', { name: 'Show slide 6 of 6' })).toBeVisible();
  for (const [i, id] of ['raffle', 'telegram', 'tariff', 'channel', 'gift', 'earnings'].entries()) {
    await region.getByRole('button', { name: `Show slide ${i + 1} of 6` }).click();
    await expect(region.locator('[data-dashboard-promo-slide]')).toHaveAttribute(
      'data-dashboard-promo-slide',
      id,
    );
  }
});

test('raffle dismiss by keyboard preserves profile, ads and a new draw or status', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const data = { ...visible, banner: { ...banner } };
  await prepareAuthenticatedPage(page, {
    responses: { [summaryPath]: data, '/api/cabinet/raffles': [] },
  });
  await page.goto('/');
  const region = page.getByRole('region', { name: 'Recommended actions' });
  const hide = region.getByRole('button', { name: 'Hide the raffle banner' });
  await expect(region.getByText('Winter prize')).toBeVisible();
  await expect(region.locator('a button,button a')).toHaveCount(0);
  await hide.focus();
  await page.keyboard.press('Enter');
  await expect(region.getByRole('link', { name: /Link Telegram/ })).toBeFocused();
  await page.goto('/profile');
  await expect(page.getByRole('link', { name: 'Raffle', exact: true })).toBeVisible();
  await page.goBack();
  await expect(region.getByRole('heading', { name: 'Link Telegram' })).toBeVisible();
  await expect(hide).toHaveCount(0);
  data.banner.status = 'frozen';
  await page.reload();
  await expect(region.getByText(/Numbers assigned/)).toBeVisible();
  await hide.click();
  data.active_id = data.banner.id = 3;
  await page.reload();
  await expect(hide).toBeVisible();
});

test('raffle alone is static and closing it leaves no empty carousel', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepareAuthenticatedPage(page, {
    user: { ...browserTestUser, telegram_id: 12345 },
    responses: {
      '/api/cabinet/auth/account/linked-providers': {
        providers: [
          { provider: 'telegram', linked: true },
          { provider: 'email', linked: true },
        ],
      },
      [summaryPath]: { ...visible, banner },
    },
    responseStatuses: { '/api/cabinet/subscriptions': 503, '/api/cabinet/subscription': 503 },
  });
  await page.goto('/');
  const region = page.getByRole('region', { name: 'Recommended actions' });
  const hide = region.getByRole('button', { name: 'Hide the raffle banner' });
  await expect(hide).toBeVisible({ timeout: 15000 });
  await expect(region.locator('button')).toHaveCount(1);
  await hide.click();
  await expect(region).toHaveCount(0);
  await expect(page.locator('main :focus')).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole('main')).toBeVisible();
  await expect(region).toHaveCount(0);
});

test('raffle controls fit, swipe and pause without covering the sixth selector', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await prepareAuthenticatedPage(page, {
    responses: { ...promoResponses, [summaryPath]: { ...visible, banner } },
  });
  await page.goto('/');
  const region = page.getByRole('region', { name: 'Recommended actions' });
  const pause = region.getByRole('button', { name: 'Pause automatic slide rotation' });
  await expect(region.getByText('Winter prize')).toBeVisible();
  await pause.click();
  const resume = region.getByRole('button', { name: 'Resume automatic slide rotation' });
  const last = region.getByRole('button', { name: 'Show slide 6 of 6' });
  const right = await resume.boundingBox();
  const bounds = await region.boundingBox();
  const end = await last.boundingBox();
  if (!right || !bounds || !end) throw new Error('Controls are missing');
  expect(right.x + right.width).toBeLessThanOrEqual(bounds.x + bounds.width);
  expect(end.x + end.width).toBeLessThanOrEqual(right.x + 1);
  expect(right.width).toBeGreaterThanOrEqual(32);
  await region.dispatchEvent('touchstart', {
    touches: [{ identifier: 1, clientX: 240, clientY: 120 }],
  });
  await region.dispatchEvent('touchend', {
    changedTouches: [{ identifier: 1, clientX: 40, clientY: 120 }],
  });
  await expect(region.getByRole('heading', { name: 'Link Telegram' })).toBeVisible();
  await expect(resume).toBeVisible();
});

test('raffle arriving late preserves the explicitly selected promotion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepareAuthenticatedPage(page, { responses: promoResponses });
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**' + summaryPath, async (route) => {
    await pending;
    await route.fulfill({ json: { ...visible, banner } });
  });
  await page.goto('/');
  const region = page.getByRole('region', { name: 'Recommended actions' });
  await region.getByRole('button', { name: 'Show slide 5 of 5' }).click();
  const selected = region.getByRole('link', { name: /Earn with friends/ });
  await expect(selected).toBeVisible();
  release();
  const dot = region.getByRole('button', { name: 'Show slide 6 of 6' });
  await expect(dot).toHaveAttribute('aria-current', 'true');
  await expect(dot).toBeFocused();
  await expect(selected).toBeVisible();
});

test('late raffle keeps the keyboard target on the first promotion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepareAuthenticatedPage(page, { responses: promoResponses });
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**' + summaryPath, async (r) => {
    await pending;
    await r.fulfill({ json: { ...visible, banner } });
  });
  await page.goto('/');
  const region = page.getByRole('region', { name: 'Recommended actions' });
  const first = region.getByRole('link');
  await first.focus();
  const href = await first.getAttribute('href');
  release();
  await expect(region.getByRole('button', { name: 'Show slide 6 of 6' })).toBeVisible();
  await expect(first).toHaveAttribute('href', href ?? '');
  await expect(first).toBeFocused();
});
