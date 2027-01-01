import { expect, test, type Page } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
import en from '../../src/locales/en.json' with { type: 'json' };

const item = {
  key: 'CHANNEL_IS_REQUIRED_SUB',
  name: 'Channel',
  category: { key: 'CHANNEL', label: 'Channel' },
  current: false,
  type: 'bool',
  choices: [],
  has_override: true,
};
function prepare(page: Page, responses: Record<string, unknown> = {}) {
  return prepareAuthenticatedPage(page, {
    responses: {
      '/api/cabinet/auth/me/is-admin': { is_admin: true },
      '/api/cabinet/auth/me/permissions': {
        permissions: [
          'roles:edit',
          'roles:read',
          'channels:read',
          'settings:read',
          'settings:edit',
        ],
        role_level: 100,
        roles: ['admin'],
      },
      '/api/cabinet/admin/tickets/notifications/unread-count': { unread_count: 0 },
      ...responses,
    },
  });
}

test('global channel settings explain a refusal and reload the confirmed state', async ({
  page,
}) => {
  const { unexpectedApiRequests } = await prepare(page, {
    '/api/cabinet/admin/channel-subscriptions': { items: [], total: 0 },
  });
  let gets = 0;
  let puts = 0;
  await page.route('**/api/cabinet/admin/settings**', async (route) => {
    const req = route.request();
    if (req.method() === 'GET') {
      gets++;
      await route.fulfill({ json: [{ ...item, env_locked: gets > 1 }] });
    } else {
      expect(req.method()).toBe('PUT');
      puts++;
      await route.fulfill({
        status: 403,
        json: {
          detail:
            "Setting 'CHANNEL_IS_REQUIRED_SUB' controls infrastructure or trust and can only be changed by an owner listed in ADMIN_IDS/ADMIN_EMAILS.",
        },
      });
    }
  });
  await page.goto('/admin/channel-subscriptions');
  const toggle = page.getByRole('switch').first();
  await toggle.click();
  await expect(
    page.getByText(en.apiErrors.template095.replace('{{param1}}', item.key), { exact: true }),
  ).toBeVisible();
  await expect(toggle).toBeDisabled();
  expect(gets).toBe(2);
  expect(puts).toBe(1);
  expect([...unexpectedApiRequests]).toEqual([]);
});

for (const unsupported of [true, false]) {
  test(`policy writes respect stored conditions, unsupported=${unsupported}`, async ({ page }) => {
    const conditions = {
      weekdays: [1, 3],
      time_range: { start: '09:00', end: '13:00' },
      ip_whitelist: ['192.0.2.1'],
      ...(unsupported ? { rate_limit: 3, region: 'test' } : {}),
    };
    const policy = {
      id: 1,
      name: 'Support',
      priority: 2,
      effect: 'allow',
      resource: 'tickets',
      actions: ['read'],
      is_active: true,
      conditions,
    };
    const { unexpectedApiRequests } = await prepare(page, {
      '/api/cabinet/admin/rbac/policies': [policy],
      '/api/cabinet/admin/rbac/roles': [],
      '/api/cabinet/admin/rbac/permissions': [{ section: 'tickets', actions: ['read'] }],
    });
    const writes: unknown[] = [];
    await page.route('**/api/cabinet/admin/rbac/policies/1', async (route) => {
      const req = route.request();
      expect(req.method()).toBe('PUT');
      writes.push(req.postDataJSON().conditions);
      await route.fulfill({
        status: 403,
        json: { detail: 'Cannot manage policies of a role at or above your own level' },
      });
    });
    await page.goto('/admin/policies/1/edit');
    const name = page.locator('#policy-name');
    await expect(name).toHaveValue('Support');
    const save = page.getByRole('button', { name: en.admin.policies.form.save, exact: true });
    if (unsupported) {
      await expect(save).toBeDisabled();
      await expect(page.getByRole('alert')).toContainText('rate_limit, region');
      await name.press('Enter');
      await save.evaluate((node: HTMLButtonElement) => {
        node.click();
        node.form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
      await expect(save).toBeDisabled();
      expect(writes).toEqual([]);
    } else {
      await save.click();
      await expect(page.getByText(en.apiErrors.admin207)).toBeVisible();
      expect(writes).toEqual([conditions]);
    }
    expect([...unexpectedApiRequests]).toEqual([]);
  });
}

for (const edit of [false, true]) {
  test(`channel actions check write access and explain refusal, edit=${edit}`, async ({ page }) => {
    const { unexpectedApiRequests } = await prepare(page, {
      '/api/cabinet/auth/me/permissions': {
        permissions: ['channels:read', 'settings:read', ...(edit ? ['channels:edit'] : [])],
        roles: ['admin'],
        role_level: 100,
      },
      '/api/cabinet/admin/settings': [item],
      '/api/cabinet/admin/channel-subscriptions': {
        items: [
          {
            id: 1,
            channel_id: 'fixture',
            title: 'Channel fixture',
            is_active: false,
            sort_order: 1,
          },
        ],
        total: 1,
      },
    });
    let writes = 0;
    await page.route('**/api/cabinet/admin/channel-subscriptions/1/toggle', async (route) => {
      writes++;
      await route.fulfill({ status: 404, json: { detail: 'Channel not found' } });
    });
    await page.goto('/admin/channel-subscriptions');
    await expect(page.getByText('Channel fixture')).toBeVisible();
    const button = page.getByRole('button', {
      name: en.admin.channelSubscriptions.enable,
      exact: true,
    });
    if (edit) {
      await button.click();
      await expect(page.getByText(en.apiErrors.admin075)).toBeVisible();
    } else {
      await expect(button).toHaveCount(0);
      await expect(page.getByRole('switch').first()).toBeDisabled();
    }
    expect(writes).toBe(edit ? 1 : 0);
    expect([...unexpectedApiRequests]).toEqual([]);
  });
}
