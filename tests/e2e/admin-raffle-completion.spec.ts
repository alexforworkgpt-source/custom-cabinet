import { expect, test } from '@playwright/test';
import type {
  AdminRaffleDetail,
  AdminWinner,
  DrawEvent,
  HandoverStatus,
} from '../../src/api/raffles';
import { adminRaffle, adminRafflePath, adminRaffleResponses } from './adminRaffleFixture';
import { prepareAuthenticatedPage } from './cabinetTestHarness';

const detailPath = adminRafflePath + '/8';
const drawView = '/admin/raffles/8/draw';
const cardView = '/admin/raffles/8';
const frozen = {
  ...adminRaffle,
  status: 'frozen' as const,
  is_published: true,
  frozen_entries_count: 10,
  frozen_at: '2027-01-04T10:00:00Z',
  snapshot_hash: 'synthetic-snapshot',
};
const winner: AdminWinner = {
  id: 31,
  prize_id: 7,
  prize_title: 'Synthetic prize',
  slot_no: 1,
  live_number: 2,
  public_code: 'PUBLIC-2',
  user_id: 81,
  display_name: 'Synthetic winner',
  status: 'confirmed',
  revoked_reason: null,
  needs_redraw: false,
  fixed_at: '2027-01-04T10:01:00Z',
  fixed_by_user_id: 99,
  revoked_at: null,
  handover_status: 'pending',
  handover_note: null,
  handed_over_at: null,
  has_profile: true,
  profile_missing: false,
  handed_over_but_refunded: false,
  profile: {
    last_name: 'PRIVATE-LAST',
    first_name: 'PRIVATE-FIRST',
    middle_name: null,
    phone: '+10000000000',
    telegram_username: null,
    whatsapp: null,
    preferred_contact: 'phone',
    pd_consent_at: null,
  },
  contact_links: { phone: 'tel:+10000000000' },
};
const event: DrawEvent = {
  id: 14,
  actor_user_id: 99,
  action: 'winner_fixed',
  input_raw: '2',
  live_number: 2,
  result: null,
  ticket_id: 22,
  winner_id: 31,
  prize_id: 7,
  details: null,
  ip: null,
  created_at: '2027-01-04T10:01:00Z',
  prev_hash: null,
  hash: 'synthetic-hash',
};
const completeResult = {
  raffle_id: 8,
  status: 'completed',
  moved: 7,
  burned: 3,
  burned_over_cap: 2,
};
const drawResponses = {
  [detailPath]: frozen,
  [detailPath + '/winners']: { items: [winner], include_pii: true },
  [detailPath + '/draw-log']: { items: [event], total: 1, page: 1, limit: 50, chain_valid: true },
};

test('a winner handover is changed separately from the draw and refusal appears in the refreshed journal', async ({
  page,
}) => {
  let handover: HandoverStatus = 'pending';
  let events = [event];
  const recorded: unknown[] = [];
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      ...adminRaffleResponses(['raffle:read', 'raffle:edit', 'raffle:pii']),
      ...drawResponses,
    },
  });
  await page.route('**/api/cabinet/admin/raffles/8/winners', (route) =>
    route.fulfill({
      json: { items: [{ ...winner, handover_status: handover }], include_pii: true },
    }),
  );
  await page.route(
    (url) => url.pathname === detailPath + '/draw-log',
    (route) =>
      route.fulfill({
        json: { items: events, total: events.length, page: 1, limit: 50, chain_valid: true },
      }),
  );
  await page.route('**/api/cabinet/admin/raffles/8/winners/31/handover', (route) => {
    const body = route.request().postDataJSON();
    recorded.push({ method: route.request().method(), body });
    handover = body.handover_status;
    events = [
      { ...event, id: events.length + 14, action: 'handover_changed', result: handover },
      ...events,
    ];
    return route.fulfill({
      json: {
        winner_id: 31,
        handover_status: handover,
        handover_note: null,
        handed_over_at: handover === 'handed_over' ? '2027-01-04T11:00:00Z' : null,
      },
    });
  });
  await page.goto(cardView);
  await page.getByRole('link', { name: 'Broadcast and winners' }).click();
  await expect(page).toHaveURL(new RegExp(drawView + '$'));
  await expect(page.getByRole('heading', { name: 'Winners' })).toBeVisible();
  await expect(page.getByText('Chain intact', { exact: true })).toBeVisible();
  await expect(page.getByText('Winner fixed', { exact: true })).toBeVisible();
  await expect(page.getByText('PUBLIC-2', { exact: true })).toBeVisible();
  const select = page.getByRole('combobox', { name: 'Handover' });
  await expect(select).toHaveValue('pending');
  await select.selectOption('refused');
  await expect(select).toHaveValue('refused');
  await expect(page.getByText('Handover status', { exact: true })).toBeVisible();
  await expect(page.getByText('Refused', { exact: true }).last()).toBeVisible();
  await expect(page.getByText('Numbers assigned', { exact: true })).toBeVisible();
  await select.selectOption('handed_over');
  await expect(select).toHaveValue('handed_over');
  await expect(page.getByText('Handed over', { exact: true }).last()).toBeVisible();
  expect(recorded).toEqual([
    { method: 'PATCH', body: { handover_status: 'refused', note: null } },
    { method: 'PATCH', body: { handover_status: 'handed_over', note: null } },
  ]);
  expect(
    apiRequests.filter((request) => /POST .*\/live\/winners|POST .*\/complete/.test(request)),
  ).toEqual([]);
});

test('read-only staff can see the log but cannot hand over a prize or see private fields', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: { ...adminRaffleResponses(['raffle:read']), ...drawResponses },
  });
  await page.goto(drawView);
  await expect(page.getByText('Winner fixed', { exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Handover' })).toBeDisabled();
  await expect(page.getByText('Synthetic winner', { exact: true })).toHaveCount(0);
  await expect(page.getByText('PRIVATE-LAST', { exact: false })).toHaveCount(0);
  await expect(page.getByText('+10000000000', { exact: false })).toHaveCount(0);
  expect(apiRequests.filter((request) => request.startsWith('PATCH '))).toEqual([]);
  await page.goto(cardView);
  await expect(page.getByRole('button', { name: 'Complete', exact: true })).toHaveCount(0);
});

const target = (id: number, status: typeof adminRaffle.status) => ({
  ...adminRaffle,
  id,
  status,
  title: 'Target ' + id,
});

test('completion accepts only an eligible carry-over target and shows the returned burned-over-cap count', async ({
  page,
}) => {
  let detail: AdminRaffleDetail = {
    ...frozen,
    carry_over_mode: 'carry' as const,
    carry_over_target_id: 9,
  };
  const writes: unknown[] = [];
  await prepareAuthenticatedPage(page, {
    responses: {
      ...adminRaffleResponses(['raffle:read', 'raffle:edit']),
      [detailPath]: detail,
      [adminRafflePath]: {
        items: [
          frozen,
          target(9, 'draft'),
          target(10, 'active'),
          target(11, 'completed'),
          target(12, 'cancelled'),
        ],
        total: 5,
        page: 1,
        limit: 200,
      },
    },
  });
  await page.route('**/api/cabinet/admin/raffles/8', (route) => route.fulfill({ json: detail }));
  await page.route('**/api/cabinet/admin/raffles/8/complete', (route) => {
    writes.push(route.request().postDataJSON());
    detail = { ...detail, status: 'completed' };
    return route.fulfill({ json: completeResult });
  });
  await page.goto(cardView);
  await page.getByRole('button', { name: 'Complete', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const select = dialog.getByRole('combobox', { name: 'Next raffle for carry-over' });
  await expect(select).toHaveValue('9');
  await expect(select.getByRole('option', { name: 'Not selected — tickets burn' })).toHaveCount(0);
  await expect(select.getByRole('option', { name: '#10 Target 10' })).toHaveCount(1);
  await expect(select.getByRole('option', { name: /#8|#11|#12/ })).toHaveCount(0);
  await select.selectOption('10');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(writes).toEqual([]);
  await page.getByRole('button', { name: 'Complete', exact: true }).click();
  await select.selectOption('10');
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(
    page.getByText('Raffle completed. Tickets carried over: 7, burned: 3', { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Of them, 2 tickets burned: they did not fit the ticket limit of the next raffle.',
      { exact: false },
    ),
  ).toBeVisible();
  await expect(page.getByText('Completed', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Complete', exact: true })).toHaveCount(0);
  expect(writes).toEqual([{ carry_over_target_id: 10 }]);
});

test('completion without a selected target sends null and uses the returned burn count', async ({
  page,
}) => {
  const initial = { ...frozen, carry_over_mode: 'carry' as const, carry_over_target_id: null };
  let detail: AdminRaffleDetail = { ...initial };
  const writes: unknown[] = [];
  await prepareAuthenticatedPage(page, {
    responses: {
      ...adminRaffleResponses(['raffle:read', 'raffle:edit']),
      [detailPath]: detail,
      [adminRafflePath]: { items: [frozen, target(9, 'draft')], total: 2, page: 1, limit: 200 },
    },
  });
  await page.route('**/api/cabinet/admin/raffles/8', (route) => route.fulfill({ json: detail }));
  await page.route('**/api/cabinet/admin/raffles/8/complete', (route) => {
    writes.push(route.request().postDataJSON());
    detail = { ...detail, status: 'completed' };
    return route.fulfill({ json: { ...completeResult, moved: 0, burned: 8, burned_over_cap: 0 } });
  });
  await page.goto(cardView);
  await page.getByRole('button', { name: 'Complete', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Next raffle for carry-over' }).selectOption('');
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(
    page.getByText('Raffle completed. Tickets carried over: 0, burned: 8', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Completed', { exact: true })).toBeVisible();
  expect(writes).toEqual([{ carry_over_target_id: null }]);
});

test('a direct draw journal route needs read permission before requesting raffle data', async ({
  page,
}) => {
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: { ...adminRaffleResponses(['raffle:draw', 'raffle:edit']), ...drawResponses },
  });
  await page.goto(drawView);
  await expect(page).toHaveURL(/\/admin$/);
  expect(apiRequests.filter((request) => request.includes(detailPath))).toEqual([]);
});

test('both burn modes complete with no target selection and show server counts', async ({
  page,
}) => {
  let detail: AdminRaffleDetail = { ...frozen };
  const writes: unknown[] = [];
  await prepareAuthenticatedPage(page, {
    responses: { ...adminRaffleResponses(['raffle:read', 'raffle:edit']), [detailPath]: detail },
  });
  await page.route('**/api/cabinet/admin/raffles/8', (route) => route.fulfill({ json: detail }));
  await page.route('**/api/cabinet/admin/raffles/8/complete', (route) => {
    writes.push(route.request().postDataJSON());
    detail = { ...detail, status: 'completed' };
    return route.fulfill({ json: { raffle_id: 8, status: 'completed', moved: 0, burned: 10 } });
  });
  await page.goto(cardView);
  await page.getByRole('button', { name: 'Complete', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('combobox')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(
    page.getByText('Raffle completed. Tickets carried over: 0, burned: 10', { exact: true }),
  ).toBeVisible();
  expect(writes).toEqual([{ carry_over_target_id: null }]);
});

test('the public ticket code is visually separated from the prize slot in Persian', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, {
    language: 'fa',
    responses: { ...adminRaffleResponses(['raffle:read']), ...drawResponses },
  });
  await page.goto(drawView);
  const prize = page.getByText('Synthetic prize', { exact: false });
  const code = page.getByText('PUBLIC-2', { exact: true });
  await expect(prize).toBeVisible();
  await expect(code).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const prizeBox = await prize.boundingBox();
  const codeBox = await code.boundingBox();
  if (!prizeBox || !codeBox) throw new Error('Winner identifiers must be visible');
  expect(codeBox.y).toBeGreaterThanOrEqual(prizeBox.y + prizeBox.height - 1);
});

test('a configured target which is no longer eligible blocks completion until another target is chosen', async ({
  page,
}) => {
  let detail: AdminRaffleDetail = { ...frozen, carry_over_mode: 'carry', carry_over_target_id: 9 };
  const writes: unknown[] = [];
  await prepareAuthenticatedPage(page, {
    responses: {
      ...adminRaffleResponses(['raffle:read', 'raffle:edit']),
      [detailPath]: detail,
      [adminRafflePath]: {
        items: [frozen, target(9, 'completed'), target(10, 'active')],
        total: 3,
        page: 1,
        limit: 200,
      },
    },
  });
  await page.route('**/api/cabinet/admin/raffles/8', (route) => route.fulfill({ json: detail }));
  await page.route('**/api/cabinet/admin/raffles/8/complete', (route) => {
    writes.push(route.request().postDataJSON());
    detail = { ...detail, status: 'completed' };
    return route.fulfill({ json: completeResult });
  });
  await page.goto(cardView);
  await page.getByRole('button', { name: 'Complete', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const select = dialog.getByRole('combobox', { name: 'Next raffle for carry-over' });
  await expect(dialog.getByText('The carry-over raffle must be a draft or active')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Confirm' })).toBeDisabled();
  await expect(select.getByRole('option', { name: 'Not selected — tickets burn' })).toHaveCount(0);
  expect(writes).toEqual([]);
  await select.selectOption('10');
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('Completed', { exact: true })).toBeVisible();
  expect(writes).toEqual([{ carry_over_target_id: 10 }]);
});

test('burn modes still validate a configured target without promising a carry-over', async ({
  page,
}) => {
  let detail: AdminRaffleDetail = { ...frozen, carry_over_target_id: 9 };
  const writes: unknown[] = [];
  await prepareAuthenticatedPage(page, {
    responses: {
      ...adminRaffleResponses(['raffle:read', 'raffle:edit']),
      [detailPath]: detail,
      [adminRafflePath]: { items: [frozen, target(9, 'draft')], total: 2, page: 1, limit: 200 },
    },
  });
  await page.route('**/api/cabinet/admin/raffles/8', (route) => route.fulfill({ json: detail }));
  await page.route('**/api/cabinet/admin/raffles/8/complete', (route) => {
    writes.push(route.request().postDataJSON());
    detail = { ...detail, status: 'completed' };
    return route.fulfill({ json: { raffle_id: 8, status: 'completed', moved: 0, burned: 10 } });
  });
  await page.goto(cardView);
  await page.getByRole('button', { name: 'Complete', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const select = dialog.getByRole('combobox', { name: 'Next raffle for carry-over' });
  await expect(
    dialog.getByText(
      'Carry-over is off in both modes. The bot still validates the selected target.',
    ),
  ).toBeVisible();
  await expect(select).toHaveValue('9');
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(
    page.getByText('Raffle completed. Tickets carried over: 0, burned: 10', { exact: true }),
  ).toBeVisible();
  expect(writes).toEqual([{ carry_over_target_id: 9 }]);
});

test('completion finds the saved eligible target beyond the first page', async ({ page }) => {
  let detail: AdminRaffleDetail = {
    ...frozen,
    carry_over_mode: 'carry',
    carry_over_target_id: 500,
  };
  const writes: unknown[] = [];
  const requests: string[] = [];
  await prepareAuthenticatedPage(page, {
    responses: { ...adminRaffleResponses(['raffle:read', 'raffle:edit']), [detailPath]: detail },
  });
  await page.route('**/api/cabinet/admin/raffles/8', (route) => route.fulfill({ json: detail }));
  await page.route(
    (url) => url.pathname === adminRafflePath,
    (route) => {
      const params = new URL(route.request().url()).searchParams;
      const status = params.get('status');
      const pageNumber = Number(params.get('page') ?? 1);
      requests.push(String(status) + ':' + pageNumber);
      if (status === 'draft')
        return route.fulfill({ json: { items: [], total: 0, page: 1, limit: 200 } });
      if (status === 'active') {
        const items =
          pageNumber === 1
            ? Array.from({ length: 200 }, (_, i) => target(i + 20, 'active'))
            : [target(500, 'active')];
        return route.fulfill({ json: { items, total: 201, page: pageNumber, limit: 200 } });
      }
      const items =
        pageNumber === 1
          ? Array.from({ length: 200 }, (_, i) => target(i + 20, 'completed'))
          : [target(500, 'active')];
      return route.fulfill({ json: { items, total: 201, page: pageNumber, limit: 200 } });
    },
  );
  await page.route('**/api/cabinet/admin/raffles/8/complete', (route) => {
    writes.push(route.request().postDataJSON());
    detail = { ...detail, status: 'completed' };
    return route.fulfill({ json: completeResult });
  });
  await page.goto(cardView);
  await page.getByRole('button', { name: 'Complete', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const select = dialog.getByRole('combobox', { name: 'Next raffle for carry-over' });
  await expect(select.getByRole('option', { name: '#500 Target 500' })).toHaveCount(1);
  await expect(select).toHaveValue('500');
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('Completed', { exact: true })).toBeVisible();
  expect(requests).toContain('active:2');
  expect(writes).toEqual([{ carry_over_target_id: 500 }]);
});
