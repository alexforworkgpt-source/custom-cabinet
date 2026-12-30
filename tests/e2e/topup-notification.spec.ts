import { expect, test } from '@playwright/test';
import { mockTopUpNotification, prepareAuthenticatedPage } from './cabinetTestHarness';

for (const action of ['Close', 'X', 'Go to Balance', 'Escape', 'backdrop'] as const) {
  test(`top-up over Balance dismisses only the notification via ${action}`, async ({ page }) => {
    await prepareAuthenticatedPage(page);
    const notify = await mockTopUpNotification(page);
    await page.goto('/balance');
    const topUp = page.getByRole('link', { name: 'Top Up Balance' });
    await expect(topUp).toBeVisible();
    const notification = await notify();
    if (action === 'Escape') {
      await page.keyboard.press('Escape');
    } else if (action === 'backdrop') {
      await page.mouse.click(5, 5);
    } else if (action === 'X') {
      await notification.getByLabel('Close', { exact: true }).click({ timeout: 3000 });
    } else {
      await notification.getByText(action, { exact: true }).click({ timeout: 3000 });
    }
    await expect(notification).toBeHidden();
    await expect(page).toHaveURL('/balance');
    await topUp.click({ timeout: 3000 });
    await expect(page).toHaveURL(/\/balance\/top-up/);
  });
}

test('a short window still allows scrolling to Close after a top-up', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 320 });
  await prepareAuthenticatedPage(page);
  const notify = await mockTopUpNotification(page);
  await page.goto('/balance');
  await expect(page.getByRole('link', { name: 'Top Up Balance' })).toBeVisible();
  const dialog = await notify();
  const close = dialog.getByText('Close', { exact: true });
  await close.scrollIntoViewIfNeeded();
  await expect(close).toBeInViewport({ ratio: 0.95 });
  await close.click();
  await expect(dialog).toBeHidden();
});
