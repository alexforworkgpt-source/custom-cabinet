import { expect, test } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
import { livePath, liveRaffle, liveResponses } from './adminRaffleLiveFixture';

test('draw-only staff use the detached live screen with exact lookup and prize slot', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: liveResponses(['raffle:draw']),
  });
  const writes: unknown[] = [];
  let current = liveRaffle;
  await page.route('**/api/cabinet/admin/raffles/8/live', (route) =>
    route.fulfill({ json: current }),
  );
  await page.route('**/api/cabinet/admin/raffles/8/live/lookup', (route) => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        lookup_id: 12,
        input_normalized: '2',
        live_number: 2,
        result: 'found',
        card: { live_number: 2, public_code: 'PUBLIC-2' },
      },
    });
  });
  await page.route('**/api/cabinet/admin/raffles/8/live/winners', (route) => {
    writes.push(route.request().postDataJSON());
    current = {
      ...current,
      prizes: [
        {
          ...current.prizes[0],
          slots: [
            current.prizes[0].slots[0],
            { slot_no: 2, winner_id: 20, live_number: 2, needs_redraw: false },
          ],
        },
      ],
    };
    return route.fulfill({ json: { winner_id: 20, prize_id: 7, slot_no: 2, live_number: 2 } });
  });
  await page.goto('/admin/raffles/8/live');
  await expect(page.getByRole('heading', { name: 'Synthetic live raffle' })).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await page.getByLabel('Ticket number').fill('2');
  await page.getByRole('button', { name: 'Find ticket' }).click();
  await expect(page.getByText('PUBLIC-2', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show contacts' })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Prize', exact: true }).selectOption('7');
  await page.getByRole('combobox', { name: 'Prize slot', exact: true }).selectOption('2');
  await page.getByRole('button', { name: 'Fix the winner' }).click();
  await expect(page.getByRole('status')).toContainText('Winner fixed: No. 2');
  expect(writes).toEqual([{ input: '2' }, { lookup_id: 12, prize_id: 7, slot_no: 2 }]);
  expect(
    apiRequests.filter(
      (request) => request.includes('/contacts') || request.includes('/profile-link'),
    ),
  ).toEqual([]);
});

test('unknown number and an owner already awarded cannot be fixed; a new lookup can succeed', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, { responses: liveResponses(['raffle:draw']) });
  let attempts = 0;
  await page.route('**/api/cabinet/admin/raffles/8/live/lookup', (route) => {
    attempts++;
    const result = attempts === 1 ? 'out_of_range' : attempts === 2 ? 'owner_already_won' : 'found';
    return route.fulfill({
      json: {
        lookup_id: attempts,
        input_normalized: '2',
        live_number: 2,
        result,
        card: result === 'found' ? { live_number: 2, public_code: 'PUBLIC-2' } : null,
      },
    });
  });
  await page.goto('/admin/raffles/8/live');
  for (const [number, warning] of [
    ['9', 'out of range'],
    ['2', 'already won a prize'],
  ] as const) {
    await page.getByLabel('Ticket number').fill(number);
    await page.getByRole('button', { name: 'Find ticket' }).click();
    await expect(page.getByRole('alert')).toContainText(warning);
    await expect(page.getByRole('button', { name: 'Fix the winner' })).toHaveCount(0);
  }
  await page.getByRole('button', { name: 'Find ticket' }).click();
  await expect(page.getByText('PUBLIC-2', { exact: true })).toBeVisible();
  expect(attempts).toBe(3);
});

for (const code of ['lookup_superseded', 'winner_conflict', 'owner_already_won']) {
  test(
    'conflict ' + code + ' discards the old selection and reloads without repeating',
    async ({ page }) => {
      const configured = { ...liveRaffle, one_prize_per_user: code === 'owner_already_won' };
      await prepareAuthenticatedPage(page, {
        responses: liveResponses(['raffle:draw'], configured),
      });
      let reads = 0,
        fixes = 0;
      await page.route('**/api/cabinet/admin/raffles/8/live', (route) => {
        reads++;
        return route.fulfill({ json: configured });
      });
      await page.route('**/api/cabinet/admin/raffles/8/live/lookup', (route) =>
        route.fulfill({
          json: {
            lookup_id: 12,
            input_normalized: '2',
            live_number: 2,
            result: 'found',
            card: { live_number: 2, public_code: 'PUBLIC-2' },
          },
        }),
      );
      await page.route('**/api/cabinet/admin/raffles/8/live/winners', (route) => {
        fixes++;
        return route.fulfill({ status: 409, json: { detail: { code } } });
      });
      await page.goto('/admin/raffles/8/live');
      await expect(
        page.getByText(
          'At most one prize per participant: ' + (configured.one_prize_per_user ? 'Yes' : 'No'),
        ),
      ).toBeVisible();
      await page.getByLabel('Ticket number').fill('2');
      await page.getByRole('button', { name: 'Find ticket' }).click();
      await page.getByRole('combobox', { name: 'Prize', exact: true }).selectOption('7');
      await page.getByRole('combobox', { name: 'Prize slot', exact: true }).selectOption('1');
      await page.getByRole('button', { name: 'Fix the winner' }).click();
      await expect(page.getByRole('alert')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Fix the winner' })).toHaveCount(0);
      await expect.poll(() => reads).toBeGreaterThan(1);
      expect(fixes).toBe(1);
    },
  );
}

test('revoke requires confirmation and refreshes the winner slot', async ({ page }) => {
  let current = {
    ...liveRaffle,
    prizes: [
      {
        ...liveRaffle.prizes[0],
        slots: [
          { slot_no: 1, winner_id: 20, live_number: 2, needs_redraw: false },
          liveRaffle.prizes[0].slots[1],
        ],
      },
    ],
  };
  await prepareAuthenticatedPage(page, { responses: liveResponses(['raffle:draw'], current) });
  const posts: unknown[] = [];
  await page.route('**/api/cabinet/admin/raffles/8/live', (route) =>
    route.fulfill({ json: current }),
  );
  await page.route('**/api/cabinet/admin/raffles/8/live/winners/20/revoke', (route) => {
    posts.push(route.request().postDataJSON());
    current = liveRaffle;
    return route.fulfill({ json: { winner_id: 20, prize_id: 7, slot_no: 1, live_number: 2 } });
  });
  await page.goto('/admin/raffles/8/live');
  const button = page.getByRole('button', { name: /Revoke win/ });
  page.once('dialog', (dialog) => dialog.dismiss());
  await button.click();
  expect(posts).toEqual([]);
  page.once('dialog', (dialog) => dialog.accept());
  await button.click();
  await expect(page.getByRole('status')).toContainText('Win revoked');
  await expect(button).toHaveCount(0);
  expect(posts).toEqual([{ reason: 'admin' }]);
});

test('live refreshes matching websocket events and polling, ignores other raffles', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2027-01-01T10:00:00Z') });
  await prepareAuthenticatedPage(page, { responses: liveResponses(['raffle:draw']) });
  let reads = 0,
    connections = 0;
  let socket: import('@playwright/test').WebSocketRoute | undefined;
  await page.routeWebSocket('**/api/cabinet/ws**', (ws) => {
    socket = ws;
    connections++;
    ws.send(JSON.stringify({ type: 'connected' }));
  });
  await page.route('**/api/cabinet/admin/raffles/8/live', (route) => {
    reads++;
    return route.fulfill({ json: liveRaffle });
  });
  await page.goto('/admin/raffles/8/live');
  await expect(page.getByRole('heading', { name: liveRaffle.title })).toBeVisible();
  await expect.poll(() => connections).toBe(1);
  expect(reads).toBe(1);
  socket!.send(JSON.stringify({ type: 'raffle.winner_fixed', raffle_id: 9 }));
  await page.waitForTimeout(150);
  expect(reads).toBe(1);
  socket!.send(JSON.stringify({ type: 'raffle.winner_fixed', raffle_id: 8 }));
  await expect.poll(() => reads).toBe(2);
  await page.clock.fastForward(15000);
  await expect.poll(() => reads).toBeGreaterThan(2);
  const before = reads;
  socket!.close({ code: 1011, reason: 'test reconnect' });
  await page.waitForTimeout(100);
  await page.clock.fastForward(10000);
  await expect.poll(() => connections).toBeGreaterThan(1);
  await expect.poll(() => reads).toBeGreaterThan(before);
});

test('staff with read alone cannot access the detached live route', async ({ page }) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: liveResponses(['raffle:read']),
  });
  await page.goto('/admin/raffles/8/live');
  await expect(page).toHaveURL(/\/admin$/);
  expect(apiRequests.filter((request) => request.includes(livePath))).toEqual([]);
});

test('the frozen admin card offers the live route only to a draw operator', async ({ page }) => {
  const { adminRaffle, adminRaffleResponses } = await import('./adminRaffleFixture');
  await prepareAuthenticatedPage(page, {
    responses: {
      ...adminRaffleResponses(['raffle:read', 'raffle:draw']),
      '/api/cabinet/admin/raffles/8': { ...adminRaffle, status: 'frozen', is_published: true },
    },
  });
  await page.goto('/admin/raffles/8');
  const link = page.getByRole('link', { name: 'Open live broadcast panel' });
  await expect(link).toHaveAttribute('href', '/admin/raffles/8/live');
  await expect(link).toHaveAttribute('target', '_blank');
});

test('the frozen live panel keeps polling while its tab is hidden', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-01T10:00:00Z') });
  await prepareAuthenticatedPage(page, { responses: liveResponses(['raffle:draw']) });
  let reads = 0;
  await page.route('**/api/cabinet/admin/raffles/8/live', (route) => {
    reads++;
    return route.fulfill({ json: liveRaffle });
  });
  await page.goto('/admin/raffles/8/live');
  await expect(page.getByRole('heading', { name: liveRaffle.title })).toBeVisible();
  expect(reads).toBe(1);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.fastForward(15000);
  await expect.poll(() => reads).toBeGreaterThan(1);
});

test('with multiple prizes allowed a found ticket can win another slot and grid states are accessible', async ({
  page,
}) => {
  const initial = {
    ...liveRaffle,
    one_prize_per_user: false,
    prizes: [
      {
        ...liveRaffle.prizes[0],
        slots: [
          { slot_no: 1, winner_id: 21, live_number: 1, needs_redraw: false },
          liveRaffle.prizes[0].slots[1],
        ],
      },
    ],
  };
  let current = initial;
  const writes: unknown[] = [];
  await prepareAuthenticatedPage(page, { responses: liveResponses(['raffle:draw'], initial) });
  await page.route('**/api/cabinet/admin/raffles/8/live', (route) =>
    route.fulfill({ json: current }),
  );
  await page.route('**/api/cabinet/admin/raffles/8/live/lookup', (route) =>
    route.fulfill({
      json: {
        lookup_id: 13,
        input_normalized: '2',
        live_number: 2,
        result: 'found',
        card: { live_number: 2, public_code: 'PUBLIC-2' },
      },
    }),
  );
  await page.route('**/api/cabinet/admin/raffles/8/live/winners', (route) => {
    writes.push(route.request().postDataJSON());
    current = {
      ...current,
      prizes: [
        {
          ...current.prizes[0],
          slots: [
            current.prizes[0].slots[0],
            { slot_no: 2, winner_id: 22, live_number: 2, needs_redraw: false },
          ],
        },
      ],
    };
    return route.fulfill({ json: { winner_id: 22, prize_id: 7, slot_no: 2, live_number: 2 } });
  });
  await page.goto('/admin/raffles/8/live');
  await expect(page.getByText('Ticket number', { exact: true })).toBeVisible();
  await expect(page.getByRole('listitem', { name: '1 · Won' })).toBeVisible();
  await page.getByLabel('Ticket number').fill('2');
  await page.getByRole('button', { name: 'Find ticket' }).click();
  await expect(page.getByText('PUBLIC-2', { exact: true })).toBeVisible();
  await expect(page.getByRole('listitem', { name: '2 · Active' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await page.getByRole('combobox', { name: 'Prize', exact: true }).selectOption('7');
  await expect(page.getByRole('combobox', { name: 'Prize slot', exact: true })).toHaveValue('2');
  await page.getByRole('button', { name: 'Fix the winner' }).click();
  await expect(page.getByRole('status')).toContainText('Winner fixed: No. 2');
  await expect(page.getByRole('listitem', { name: '2 · Won' })).toBeVisible();
  expect(writes).toEqual([{ lookup_id: 13, prize_id: 7, slot_no: 2 }]);
});
