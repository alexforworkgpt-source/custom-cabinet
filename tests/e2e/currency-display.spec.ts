import { test, expect } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';

const method = {
  id: 'test-card',
  name: 'Test Card',
  min_amount_kopeks: 10000,
  max_amount_kopeks: 100000,
  is_available: true,
  quick_amounts: [30000],
};
for (const [language, displayed] of [
  ['ru', '301'],
  ['en', '3.00'],
  ['zh', '21.02'],
  ['fa', '12611'],
] as const) {
  test(`display currency preserves the exact prefilled kopecks in ${language} @critical-flow`, async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on('request', (req) => {
      const { hostname } = new URL(req.url());
      if (hostname === 'open.er-api.com' || hostname === 'api.exchangerate.host')
        requests.push(req.url());
    });
    const { apiRequests } = await prepareAuthenticatedPage(page, {
      language,
      responses: {
        '/api/cabinet/balance/payment-methods': [method],
        '/api/cabinet/balance/topup': { payment_id: '32', amount_kopeks: 30025, status: 'pending' },
      },
    });
    await page.goto('/balance/top-up/test-card?amount=300.25');
    const input = page.locator('#top-up-amount');
    await expect(input).toHaveValue(displayed);
    expect(requests).toEqual(['https://open.er-api.com/v6/latest/RUB']);
    if (language === 'fa') {
      const gap = await input.evaluate((el) => {
        const end =
          el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight);
        return (el.nextElementSibling?.getBoundingClientRect().left ?? 0) - end;
      });
      expect(gap).toBeGreaterThanOrEqual(4);
    }
    const post = page.waitForResponse('**/api/cabinet/balance/topup');
    await input.press('Enter');
    expect((await post).request().postDataJSON()).toMatchObject({
      amount_kopeks: 30025,
      payment_method: 'test-card',
    });
    expect(
      apiRequests.filter((request) => request === 'POST /api/cabinet/balance/topup'),
    ).toHaveLength(1);
  });
}
