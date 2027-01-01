import { expect, test } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
import { adminRaffle, adminRaffleResponses } from './adminRaffleFixture';

for (const choice of ['Cancel', 'Issue tickets', 'Do not issue']) {
  test('publication conflict: ' + choice, async ({ page }) => {
    const current = {
      ...adminRaffle,
      status: 'active',
      is_published: false,
      missed_while_unpublished: 3,
    };
    await prepareAuthenticatedPage(page, {
      responses: {
        ...adminRaffleResponses(['raffle:read', 'raffle:edit']),
        '/api/cabinet/admin/raffles/8': current,
      },
    });
    const bodies: (string | null)[] = [];
    await page.route('**/api/cabinet/admin/raffles/8/publish', async (route) => {
      bodies.push(route.request().postData());
      if (bodies.length === 1)
        return route.fulfill({
          status: 409,
          json: {
            detail: {
              code: 'catch_up_choice_required',
              missed_payments: 3,
              paused_from: '2027-01-01T10:00:00Z',
              paused_until: '2027-01-02T10:00:00Z',
            },
          },
        });
      return route.fulfill({ json: { ...current, is_published: true, version: 4 } });
    });
    await page.goto('/admin/raffles/8');
    const publish = page.getByRole('button', { name: 'Publish', exact: true });
    await expect(page.getByRole('button', { name: 'Freeze and assign numbers' })).toHaveCount(0);
    await publish.click();
    const modal = page.getByRole('dialog', { name: 'Payments while hidden' });
    await expect(modal).toBeVisible();
    expect(bodies).toEqual([null]);
    await modal.getByRole('button', { name: choice, exact: true }).click();
    await expect(modal).toHaveCount(0);
    if (choice === 'Cancel') {
      expect(bodies).toEqual([null]);
      await expect(publish).toBeFocused();
    } else {
      await expect(page.getByText('Published', { exact: true })).toBeVisible();
      expect(bodies).toEqual([
        null,
        JSON.stringify({ catch_up_missed: choice === 'Issue tickets' }),
      ]);
    }
  });
}

test('publication, activation, freeze, unfreeze and cancellation are separate requests', async ({
  page,
}) => {
  let current = adminRaffle;
  const actions: string[] = [];
  await prepareAuthenticatedPage(page, {
    responses: adminRaffleResponses(['raffle:read', 'raffle:edit', 'raffle:draw']),
  });
  await page.route('**/api/cabinet/admin/raffles/8**', async (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop()!;
    if (route.request().method() === 'GET') return route.fulfill({ json: current });
    actions.push(action);
    if (action === 'publish') current = { ...current, is_published: true };
    if (action === 'unpublish') current = { ...current, is_published: false };
    if (action === 'activate') current = { ...current, status: 'active' };
    if (action === 'freeze') current = { ...current, status: 'frozen' };
    if (action === 'unfreeze') current = { ...current, status: 'active' };
    if (action === 'cancel') current = { ...current, status: 'cancelled' };
    current = { ...current, version: current.version + 1 };
    await route.fulfill({
      json:
        action === 'freeze'
          ? {
              raffle_id: 8,
              entries_count: 3,
              snapshot_hash: 'synthetic',
              excluded_users: 0,
              reconciled: 0,
            }
          : current,
    });
  });
  await page.goto('/admin/raffles/8');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Published', { exact: true })).toBeVisible();
  await expect(page.getByText('Draft', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Hide', exact: true }).click();
  await expect(page.getByText('Hidden', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Published', { exact: true })).toBeVisible();
  for (const [label, status] of [
    ['Start', 'Running'],
    ['Freeze and assign numbers', 'Numbers assigned'],
    ['Unfreeze', 'Running'],
    ['Cancel raffle', 'Cancelled'],
  ] as const) {
    await page.getByRole('button', { name: label, exact: true }).click();
    const modal = page.getByRole('dialog', { name: label });
    if (label === 'Cancel raffle') {
      await modal.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(modal).toHaveCount(0);
      expect(actions).not.toContain('cancel');
      await page.getByRole('button', { name: label, exact: true }).click();
    }
    await modal.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(page.getByText(status, { exact: true })).toBeVisible();
  }
  expect(actions).toEqual([
    'publish',
    'unpublish',
    'publish',
    'activate',
    'freeze',
    'unfreeze',
    'cancel',
  ]);
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Freeze and assign numbers' })).toHaveCount(0);
});

test('draw permission cannot publish or freeze an unpublished raffle', async ({ page }) => {
  const current = {
    ...adminRaffle,
    status: 'active',
    is_published: false,
    pii_encryption_ready: false,
  };
  const { apiRequests } = await prepareAuthenticatedPage(page, {
    responses: {
      ...adminRaffleResponses(['raffle:read', 'raffle:draw']),
      '/api/cabinet/admin/raffles/8': current,
    },
  });
  await page.goto('/admin/raffles/8');
  await expect(page.getByText('Form encryption keys failed to load')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cancel raffle' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Freeze and assign numbers' })).toBeDisabled();
  expect(
    apiRequests.filter((request) => request.startsWith('POST /api/cabinet/admin/raffles')),
  ).toEqual([]);
});

test('a different HTTP status with the conflict code never opens the catch-up dialog', async ({
  page,
}) => {
  const current = { ...adminRaffle, status: 'active', is_published: false };
  await prepareAuthenticatedPage(page, {
    responses: {
      ...adminRaffleResponses(['raffle:read', 'raffle:edit']),
      '/api/cabinet/admin/raffles/8': current,
    },
  });
  await page.route('**/api/cabinet/admin/raffles/8/publish', (route) =>
    route.fulfill({
      status: 400,
      json: { detail: { code: 'catch_up_choice_required', missed_payments: 3 } },
    }),
  );
  await page.goto('/admin/raffles/8');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Decide whether');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
