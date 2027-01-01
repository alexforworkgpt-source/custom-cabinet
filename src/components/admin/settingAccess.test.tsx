// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/Toast';
import { usePermissionStore } from '@/store/permissions';
import type { SettingDefinition } from '@/api/adminSettings';
import { FavoritesTab } from './FavoritesTab';
import { SettingsTab } from './SettingsTab';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'ru' } }),
}));
const api = vi.hoisted(() => ({
  getSettings: vi.fn(),
  updateSetting: vi.fn(),
  resetSetting: vi.fn(),
}));
vi.mock('@/api/adminSettings', () => ({ adminSettingsApi: api }));
const item = {
  key: 'NEW_SETTING',
  name: 'New setting',
  type: 'str',
  is_optional: false,
  current: 'old',
  original: 'original',
  has_override: true,
  read_only: false,
  env_locked: false,
  choices: [],
  category: { key: 'OTHER', label: 'Other' },
};
beforeEach(() => {
  vi.resetAllMocks();
  usePermissionStore.setState({ permissions: ['settings:read', 'settings:edit'], isLoaded: true });
});
afterEach(() => {
  cleanup();
  usePermissionStore.getState().reset();
});

function List({ favorites }: { favorites: boolean }) {
  const { data: settings = [] } = useQuery<SettingDefinition[]>({
    queryKey: ['admin-settings'],
    queryFn: api.getSettings,
  });
  const props = { isFavorite: () => favorites, toggleFavorite: vi.fn() };
  return favorites ? (
    <FavoritesTab {...props} settings={settings} />
  ) : (
    <SettingsTab
      {...props}
      categories={[{ ...item.category, settings }]}
      filteredSettings={[]}
      searchQuery=""
    />
  );
}
function show(favorites: boolean, setting: Partial<SettingDefinition>) {
  api.getSettings.mockResolvedValueOnce([{ ...item, ...setting }]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <List favorites={favorites} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

it.each([false, true])(
  'shows critical and read-only flags without controls (favorites %s)',
  async (favorites) => {
    show(favorites, { critical: true, read_only: true });
    await screen.findByText(item.key);
    expect(screen.getByText('admin.settings.badgeCritical')).toBeTruthy();
    expect(screen.getByText('admin.settings.criticalOwnerOnlyHint')).toBeTruthy();
    expect(screen.getByText('admin.settings.readOnly')).toBeTruthy();
    expect(screen.queryByTitle('admin.settings.reset')).toBeNull();
    expect(screen.queryByRole('button', { name: 'old' })).toBeNull();
  },
);

it.each([false, true])(
  'preserves new settings for readers without allowing edits (favorites %s)',
  async (favorites) => {
    usePermissionStore.setState({ permissions: ['settings:read'] });
    show(favorites, { type: 'bool', current: true });
    await screen.findByText(item.key);
    expect(screen.queryByTitle('admin.settings.reset')).toBeNull();
    expect(screen.queryByText('admin.settings.quickToggles')).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByText('admin.settings.enabled')).toBeTruthy();
  },
);

it.each([false, true])(
  'ignores a pasted mask and permits an explicit replacement (favorites %s)',
  async (favorites) => {
    const mask = '••••••••';
    const { container } = show(favorites, { is_secret: true, current: mask, original: mask });
    api.getSettings.mockResolvedValue([{ ...item, is_secret: true, current: mask }]);
    for (const value of [mask, 'synthetic-replacement']) {
      fireEvent.click(await screen.findByText(mask));
      const input = container.querySelector('input');
      if (!input) throw new Error('missing password input');
      expect(input.type).toBe('password');
      expect(input.value).toBe('');
      fireEvent.change(input, { target: { value } });
      fireEvent.keyDown(input, { key: 'Enter' });
    }
    await waitFor(() =>
      expect(api.updateSetting.mock.calls).toEqual([[item.key, 'synthetic-replacement']]),
    );
    await waitFor(() => expect(api.getSettings).toHaveBeenCalledTimes(2));
  },
);

for (const favorites of [false, true]) {
  for (const [status, detail, key] of [
    [400, 'Value must be one of: first, second', 'apiErrors.template011'],
    [
      403,
      "Setting 'NEW_SETTING' controls infrastructure or trust and can only be changed by an owner listed in ADMIN_IDS/ADMIN_EMAILS.",
      'apiErrors.template095',
    ],
    [
      409,
      "Setting 'NEW_SETTING' is fixed in the environment (.env) and cannot be changed here. Remove it from .env (and restart) to manage it from the cabinet.",
      'admin.settings.envLockedHint',
    ],
  ] as const) {
    it(`rereads after ${status} in favorites=${favorites}`, async () => {
      const reset = status === 409 || (favorites && status === 403);
      const mutation = reset ? api.resetSetting : api.updateSetting;
      mutation.mockRejectedValueOnce({
        isAxiosError: true,
        config: { url: '/cabinet/admin/settings/NEW_SETTING', method: reset ? 'delete' : 'put' },
        response: { status, data: { detail } },
      });
      show(favorites, {
        critical: true,
        choices: [
          { value: 'old', label: 'Old' },
          { value: 'new', label: 'New' },
        ],
      });
      api.getSettings.mockResolvedValue([
        { ...item, current: 'confirmed', env_locked: status === 409, read_only: status === 403 },
      ]);
      await screen.findByText(item.key);
      if (reset) fireEvent.click(screen.getByTitle('admin.settings.reset'));
      else fireEvent.change(screen.getByRole('combobox'), { target: { value: 'new' } });
      await waitFor(() => expect(mutation).toHaveBeenCalledTimes(1));
      await screen.findByText('confirmed');
      expect(screen.getByText(key)).toBeTruthy();
      expect(api.getSettings).toHaveBeenCalledTimes(2);
      if (status === 409) expect(screen.getByText('admin.settings.badgeEnv')).toBeTruthy();
    });
  }
}

it('explains a refused critical URL without echoing the submitted value', async () => {
  api.updateSetting.mockRejectedValueOnce({
    isAxiosError: true,
    config: { url: '/cabinet/admin/settings/NEW_SETTING', method: 'put' },
    response: { status: 400, data: { detail: 'NEW_SETTING: URL must use https' } },
  });
  show(false, {
    critical: true,
    choices: [
      { value: 'old', label: 'Old' },
      { value: 'new', label: 'New' },
    ],
  });
  api.getSettings.mockResolvedValue([{ ...item, current: 'confirmed' }]);
  fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'new' } });
  await screen.findByText('confirmed');
  expect(screen.getByText('admin.settings.invalidCriticalUrl')).toBeTruthy();
});
