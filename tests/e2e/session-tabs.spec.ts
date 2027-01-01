import { expect, test } from '@playwright/test';
import { baseApiResponses } from './cabinetTestHarness';

for (const newLogin of [false, true]) {
  test(`an interrupted operation in two tabs survives rotation only, new login=${newLogin} @desktop-flow`, async ({
    page,
    context,
  }) => {
    const sibling = await context.newPage();
    await sibling.route('**/tab-fixture', (route) =>
      route.fulfill({ contentType: 'text/html', body: 'Same origin' }),
    );
    await sibling.goto('/tab-fixture');
    await page.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', 'true');
      sessionStorage.setItem('access_token', 'first.eyJzdWIiOiIxIiwiZXhwIjo0MTAyNDQ0ODAwfQ.test');
      localStorage.setItem('refresh_token', 'first-refresh');
      localStorage.setItem('cabinet_language', 'ru');
      localStorage.setItem('onboarding_completed', 'true');
    });
    const mutations: boolean[] = [];
    let conflict = false;
    await page.routeWebSocket('**/api/cabinet/ws**', (socket) => socket.close());
    await page.route('**/health/unified', (route) => route.fulfill({ json: { status: 'ok' } }));
    await page.route('**/api/cabinet/**', (route) =>
      route.fulfill({ json: baseApiResponses[new URL(route.request().url()).pathname] ?? {} }),
    );
    await page.route('**/auth/account/linked-providers', (route) =>
      route.fulfill({
        json: {
          providers: [
            { provider: 'google', linked: true },
            { provider: 'email', linked: true },
          ],
        },
      }),
    );
    await page.route('**/auth/account/unlink/google', (route) => {
      mutations.push(route.request().headers().authorization.startsWith('Bearer first.'));
      return mutations.length === 1
        ? route.fulfill({ status: 401, json: {} })
        : route.fulfill({ json: { success: true } });
    });
    await page.route('**/auth/refresh', (route) => {
      if (route.request().postDataJSON().refresh_token === 'first-refresh') {
        conflict = true;
        return route.fulfill({
          status: 401,
          json: { detail: 'Refresh token was already rotated' },
        });
      }
      return route.fulfill({
        json: {
          access_token: 'fresh.eyJleHAiOjQxMDI0NDQ4MDB9.test',
          refresh_token: 'fresh-refresh',
        },
      });
    });
    await page.goto('/profile/accounts');
    await page.getByRole('button', { name: 'Отвязать', exact: true }).click();
    await page.getByRole('button', { name: 'Точно отвязать?' }).click();
    await expect.poll(() => conflict).toBe(true);
    await sibling.evaluate((switched) => {
      if (switched) localStorage.setItem('cabinet_session_id', 'another-login');
      localStorage.setItem('refresh_token', switched ? 'different-user' : 'same-user');
    }, newLogin);
    if (newLogin) {
      await expect(page).not.toHaveURL(/\/profile\/accounts$/);
      expect(mutations).toEqual([true]);
    } else {
      await expect.poll(() => mutations).toEqual([true, false]);
    }
    await sibling.close();
  });
}
