import { expect, type Page, type WebSocketRoute, test } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
import { responses, subscription } from './classicRenewalFixture';

async function socket(page: Page) {
  let ws: WebSocketRoute | undefined;
  await page.routeWebSocket('**/api/cabinet/ws**', (route) => {
    ws = route;
  });
  return async (type: string, status: string, amount?: number) => {
    await expect.poll(() => !!ws).toBe(true);
    ws?.send(
      JSON.stringify({
        type,
        status,
        amount_kopeks: amount,
        new_balance_kopeks: 33300,
        subscription_id: subscription.id,
      }),
    );
  };
}

test('repeated recurring notifications stay compact over Balance and manual success stays interactive @critical-flow', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page);
  const send = await socket(page);
  await page.goto('/balance');
  const start = page.getByRole('link', { name: 'Top Up Balance' });
  await expect(start).toBeVisible();
  for (let i = 0; i < 2; i++) await send('cashera_recurring.confirmed', 'ACTIVE', 30000);
  await expect(page.getByText('Cashera payment confirmed')).toHaveCount(1);
  await send('lava_recurring.failed', 'CANCELLED');
  await send('lava_recurring.cancelled', 'CANCELLED');
  await expect(page.getByText('Lava auto-payment disabled')).toBeVisible();
  await expect(page.getByText('Lava payment failed')).toHaveCount(0);
  const dialog = page.getByRole('dialog', { name: 'Balance topped up!' });
  await expect(dialog).toHaveCount(0);
  await send('balance.topup', '', 30000);
  await expect(dialog.getByLabel('Close', { exact: true })).toBeFocused();
  await dialog.getByText('Close', { exact: true }).click();
  await send('balance.topup', '', 30000);
  await send('payhot_recurring.updated', 'ACTIVE', 30000);
  await expect(page.getByText('PayHot auto-payment completed')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(start).toBeVisible();
});

test('HOT Pay changes the panel without reloading and does not report success during review @critical-flow', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, { responses });
  const send = await socket(page);
  let status = 'REVIEW';
  let reads = 0;
  await page.route('**/api/cabinet/subscription/payhot-recurrent*', (route) => {
    reads++;
    return route.fulfill({ json: { status, enabled: true, methods: ['card'] } });
  });
  await page.goto(`/subscriptions/${subscription.id}`);
  const panel = page.getByRole('region', { name: 'HOT Pay autopay' });
  await expect(panel.getByText(/Checking the payment result/)).toBeVisible();
  const initial = reads;
  await send('payhot_recurring.updated', 'REVIEW');
  await expect.poll(() => reads).toBeGreaterThan(initial);
  await expect(page.getByText('PayHot auto-payment completed')).toHaveCount(0);
  status = 'ACTIVE';
  await send('payhot_recurring.updated', status, 30000);
  await expect(panel.getByText('Autopay is active')).toBeVisible();
  await expect(page.getByText('PayHot auto-payment completed')).toHaveCount(1);
  await expect(page.getByRole('dialog', { name: 'Balance topped up!' })).toHaveCount(0);
});
