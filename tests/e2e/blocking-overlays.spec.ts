import { expect, test } from '@playwright/test';
import { mockTopUpNotification, prepareAuthenticatedPage } from './cabinetTestHarness';
import { responses } from './classicRenewalFixture';

test('the first visit tutorial waits until Balance closes', async ({ page }) => {
  await page.clock.install();
  await prepareAuthenticatedPage(page, { onboardingCompleted: false });
  await page.goto('/balance');
  await expect(page.getByRole('link', { name: 'Top Up Balance' })).toBeVisible();
  await expect(page.locator('[data-onboarding="balance"]')).toBeVisible();
  await page.clock.runFor(1500);
  const skip = page.getByText('Skip', { exact: true });
  await expect(skip).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await skip.click({ timeout: 5000 });
  await expect(skip).toBeHidden();
  await expect(page).toHaveURL('/');
});

test('channel check takes priority over payment methods and stays open on Escape', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page);
  const required = {
    status: 403,
    json: { detail: { code: 'channel_subscription_required', message: 'Subscribe first' } },
  };
  await page.route('**/api/cabinet/balance/payment-methods', (route) => route.fulfill(required));
  await page.goto('/balance/top-up');
  const screen = page.getByRole('alertdialog', { name: 'Channel Subscription' });
  await expect(screen).toBeVisible();
  await page.route('**/api/cabinet/auth/me', (route) => route.fulfill(required));
  const check = screen.getByRole('button', { name: 'Check Subscription' });
  await check.click({ timeout: 3000 });
  await expect(screen.getByText("You haven't subscribed to the channel yet")).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(screen).toBeVisible();
  await expect(page).toHaveURL('/balance/top-up');
});

test('retry after an outage restores the open payment method selector', async ({ page }) => {
  await prepareAuthenticatedPage(page);
  await page.goto('/balance');
  const topUp = page.getByRole('link', { name: 'Top Up Balance' });
  await expect(topUp).toBeVisible();
  let offline = true;
  const methods = '**/api/cabinet/balance/payment-methods';
  for (const url of [methods, '**/health/unified']) {
    await page.route(url, (route) =>
      offline ? route.abort('connectionfailed') : route.fallback(),
    );
  }
  await topUp.click();
  const screen = page.getByRole('alertdialog', { name: 'Service unavailable' });
  const retry = screen.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeEnabled({ timeout: 10000 });
  offline = false;
  await retry.click({ timeout: 3000 });
  await expect(screen).toBeHidden();
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('resizing does not let Balance take focus from a top-up notification', async ({ page }) => {
  await prepareAuthenticatedPage(page);
  const notify = await mockTopUpNotification(page);
  await page.goto('/balance');
  await expect(page.getByRole('link', { name: 'Top Up Balance' })).toBeVisible();
  const confirmation = await notify();
  await page.setViewportSize({
    width: (page.viewportSize()?.width ?? 0) < 768 ? 1024 : 375,
    height: 812,
  });
  await page.keyboard.press('Tab');
  await expect(confirmation.getByRole('button', { name: 'Go to Balance' })).toBeFocused();
  await confirmation.getByText('Close', { exact: true }).click({ timeout: 3000 });
  await expect(confirmation).toBeHidden();
  await page.getByRole('link', { name: 'Top Up Balance' }).click({ timeout: 3000 });
});

test('a top-up pauses the tutorial and preserves the current step', async ({ page }) => {
  await prepareAuthenticatedPage(page, { onboardingCompleted: false, responses });
  const notify = await mockTopUpNotification(page);
  await page.goto('/?sub=42');
  await page.getByRole('button', { name: 'Next', exact: true }).click({ timeout: 5000 });
  const finish = page.getByRole('button', { name: 'Finish', exact: true });
  await expect(finish).toBeVisible();
  const dialog = await notify();
  await dialog.getByText('Close', { exact: true }).click();
  await expect(dialog).toBeHidden();
  await finish.click({ timeout: 5000 });
  await expect(finish).toBeHidden();
});
