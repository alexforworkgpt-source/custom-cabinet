// @vitest-environment jsdom
import AdminPolicies from './AdminPolicies';
import { usePermissionStore } from '@/store/permissions';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { PlatformProvider } from '@/platform/PlatformProvider';
import AdminPolicyEdit from './AdminPolicyEdit';
import ru from '@/locales/ru.json';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, params?: { keys?: string }) => {
      const value = key
        .split('.')
        .reduce<unknown>((a, k) => (a as Record<string, unknown>)?.[k], ru);
      return typeof value === 'string' ? value.replace('{{keys}}', params?.keys ?? '') : key;
    },
    i18n: { language: 'ru' },
  }),
}));
const api = vi.hoisted(() => ({
  getPolicies: vi.fn(),
  getRoles: vi.fn(),
  getPermissionRegistry: vi.fn(),
  updatePolicy: vi.fn(),
  deletePolicy: vi.fn(),
}));
vi.mock('@/api/rbac', () => ({ rbacApi: api }));
const policy = {
  id: 1,
  name: 'Support',
  priority: 2,
  effect: 'allow',
  resource: 'tickets',
  actions: ['read'],
  is_active: true,
  conditions: {},
};
beforeEach(() => {
  vi.resetAllMocks();
  api.getRoles.mockResolvedValue([]);
  api.getPermissionRegistry.mockResolvedValue([{ section: 'tickets', actions: ['read'] }]);
});
afterEach(cleanup);

async function edit(conditions: Record<string, unknown>, cached = false) {
  api.getPolicies.mockResolvedValue([{ ...policy, conditions }]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (cached) client.setQueryData(['admin-policy', '1'], [policy]);
  render(
    <QueryClientProvider client={client}>
      <PlatformProvider>
        <MemoryRouter initialEntries={['/admin/policies/1/edit']}>
          <Routes>
            <Route path="/admin/policies/:id/edit" element={<AdminPolicyEdit />} />
            <Route path="/admin/policies" element={<span>List</span>} />
          </Routes>
        </MemoryRouter>
      </PlatformProvider>
    </QueryClientProvider>,
  );
  const input = await screen.findByDisplayValue(policy.name);
  const save = screen.getByRole('button', {
    name: ru.admin.policies.form.save,
  }) as HTMLButtonElement;
  if (!save.form) throw new Error('missing form');
  return { input, save, form: save.form };
}

it('keeps unsupported source conditions visible and blocks all submissions', async () => {
  const { form, input, save } = await edit({ rate_limit: 100, region: ['test'], weekdays: [1] });
  fireEvent.keyDown(input, { key: 'Enter' });
  fireEvent.click(save);
  fireEvent.submit(form);
  await Promise.resolve();
  expect(api.updatePolicy).not.toHaveBeenCalled();
  expect(save.disabled).toBe(true);
  expect(screen.getByRole('alert').textContent).toContain('rate_limit');
  expect(screen.getByRole('alert').textContent).toContain('region');
  expect(screen.queryByText(ru.admin.policies.conditions.rateLimit)).toBeNull();
});
it('preserves supported conditions in an ordinary save', async () => {
  const conditions = {
    time_range: { start: '09:00', end: '13:00' },
    ip_whitelist: ['192.0.2.1'],
    weekdays: [1, 3],
  };
  const { save } = await edit(conditions);
  fireEvent.click(save);
  await waitFor(() =>
    expect(api.updatePolicy).toHaveBeenCalledWith(1, expect.objectContaining({ conditions })),
  );
});

it.each([
  ['time_range', { start: '08:00', end: '11:00', timezone: 'local' }],
  ['ip_whitelist', ['192.0.2.1', null]],
  ['weekdays', [1, '3']],
] as const)('protects data the editor cannot round-trip in %s', async (key, value) => {
  const { save } = await edit({ [key]: value });
  expect(save.disabled).toBe(true);
  expect(screen.getByRole('alert').textContent).toContain(key);
});

it('shows a localized reason when policy deletion is refused', async () => {
  usePermissionStore.setState({ permissions: ['roles:delete'], isLoaded: true });
  api.getPolicies.mockResolvedValue([policy]);
  api.deletePolicy.mockRejectedValueOnce({
    isAxiosError: true,
    response: {
      status: 403,
      data: { detail: 'Only owners listed in ADMIN_IDS/ADMIN_EMAILS can manage global policies' },
    },
  });
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <PlatformProvider>
        <MemoryRouter>
          <AdminPolicies />
        </MemoryRouter>
      </PlatformProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByTitle(ru.admin.policies.actions.delete));
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: ru.admin.policies.confirm.delete,
    }),
  );
  expect(await screen.findByText(ru.apiErrors.admin206)).toBeTruthy();
  usePermissionStore.getState().reset();
});

it.each(['weekdays', 'ip_whitelist'])(
  'blocks invalid empty %s instead of silently dropping it',
  async (key) => {
    const { save } = await edit({ [key]: [] });
    expect(save.disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toContain(key);
  },
);

it('blocks cached policy submissions during refresh and after a failed read', async () => {
  let fail!: () => void;
  api.getPolicies.mockReturnValueOnce(
    new Promise((_, reject) => {
      fail = () => reject(new Error('offline'));
    }),
  );
  const { save, form } = await edit({}, true);
  expect(save.disabled).toBe(true);
  fireEvent.submit(form);
  fail();
  await screen.findByText(ru.admin.policies.errors.loadFailed);
  expect(save.disabled).toBe(true);
  fireEvent.submit(form);
  await Promise.resolve();
  expect(api.updatePolicy).not.toHaveBeenCalled();
});
