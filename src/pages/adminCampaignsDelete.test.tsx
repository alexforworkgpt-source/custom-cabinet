// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PlatformProvider } from '@/platform/PlatformProvider';
import { usePermissionStore } from '@/store/permissions';
import ruLocale from '@/locales/ru.json';

/**
 * Удаление рекламной кампании из списка.
 *
 * Кампанию с регистрациями бэкенд удалить не даёт. Кнопка удаления не должна
 * молча ничего не делать: диалог объясняет причину и предлагает деактивацию.
 */

function resolveRu(key: string): string | undefined {
  const value = key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], ruLocale);
  return typeof value === 'string' ? value : undefined;
}

function ru(key: string, options?: Record<string, unknown>): string {
  return (resolveRu(key) ?? key).replace(/{{(\w+)}}/g, (_m, name) => String(options?.[name] ?? ''));
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => ru(key, options),
    i18n: { language: 'ru', changeLanguage: () => Promise.resolve() },
  }),
  Trans: ({ children }: { children?: unknown }) => children ?? null,
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

const getOverview = vi.hoisted(() => vi.fn(async () => null));
const deleteCalls: number[] = [];
const toggleCalls: number[] = [];
const listResponse = vi.hoisted(() => vi.fn());
const toggleResponse = vi.hoisted(() => vi.fn());
let deleteError: unknown = null;

function campaign(id: number, name: string, registrations: number, isActive = true) {
  return {
    id,
    name,
    start_parameter: `c${id}`,
    bonus_type: 'balance' as const,
    is_active: isActive,
    registrations_count: registrations,
    total_revenue_kopeks: 0,
    conversion_rate: 0,
    partner_user_id: null,
    partner_name: null,
    created_at: '2026-11-01T00:00:00Z',
  };
}

vi.mock('@/api/campaigns', () => ({
  campaignsApi: {
    getCampaigns: () =>
      listResponse() ??
      Promise.resolve({
        campaigns: [
          campaign(1, 'Осень', 3),
          campaign(2, 'Пустая', 0),
          campaign(3, 'Архив', 5, false),
        ],
        total: 3,
      }),
    getOverview,
    toggleCampaign: (id: number) => {
      toggleCalls.push(id);
      return toggleResponse() ?? Promise.resolve({ id, is_active: false, message: 'ok' });
    },
    deleteCampaign: (id: number) => {
      deleteCalls.push(id);
      return deleteError ? Promise.reject(deleteError) : Promise.resolve({ message: 'ok' });
    },
  },
}));

import AdminCampaigns from './AdminCampaigns';

beforeEach(() => {
  getOverview.mockClear();
  deleteCalls.length = 0;
  toggleCalls.length = 0;
  deleteError = null;
  usePermissionStore.setState({ permissions: ['campaigns:*'], isLoaded: true });
});

afterEach(() => {
  cleanup();
});

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <PlatformProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <AdminCampaigns />
        </MemoryRouter>
      </QueryClientProvider>
    </PlatformProvider>,
  );
  return client;
}

const deleteLabel = ru('admin.campaigns.table.delete');

async function openDeleteDialog(name: string): Promise<HTMLElement> {
  const title = await screen.findByText(name);
  const card = title.closest('div.rounded-xl') as HTMLElement;
  const button = within(card).getByTitle(deleteLabel) as HTMLButtonElement;
  expect(button.disabled).toBe(false);
  fireEvent.click(button);
  return screen.findByRole('dialog');
}

function button(dialog: HTMLElement, key: string) {
  return within(dialog).queryByRole('button', { name: ru(key) });
}

it('кампания с регистрациями: диалог объясняет запрет и предлагает деактивацию', async () => {
  renderPage();
  const dialog = await openDeleteDialog('Осень');

  expect(within(dialog).getByText(ru('admin.campaigns.confirm.blockedTitle'))).toBeTruthy();
  expect(
    within(dialog).getByText(ru('admin.campaigns.confirm.blockedText', { count: 3 })),
  ).toBeTruthy();
  expect(
    within(dialog).getByText(ru('admin.campaigns.confirm.blockedDeactivateHint')),
  ).toBeTruthy();
  expect(button(dialog, 'admin.campaigns.confirm.delete')).toBeNull();

  const deactivate = button(dialog, 'admin.campaigns.confirm.deactivate');
  expect(deactivate).toBeTruthy();
  fireEvent.click(deactivate as HTMLElement);

  await waitFor(() => expect(toggleCalls).toEqual([1]));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(deleteCalls).toEqual([]);
});

it('кампания с регистрациями без права редактирования: только объяснение и «Закрыть»', async () => {
  usePermissionStore.setState({
    permissions: ['campaigns:read', 'campaigns:delete'],
    isLoaded: true,
  });
  renderPage();
  const dialog = await openDeleteDialog('Осень');

  expect(button(dialog, 'admin.campaigns.confirm.deactivate')).toBeNull();
  expect(button(dialog, 'admin.campaigns.confirm.delete')).toBeNull();
  fireEvent.click(button(dialog, 'admin.campaigns.confirm.close') as HTMLElement);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(toggleCalls).toEqual([]);
});

it('уже деактивированная кампания с регистрациями: деактивацию не предлагает', async () => {
  renderPage();
  const dialog = await openDeleteDialog('Архив');

  expect(
    within(dialog).getByText(ru('admin.campaigns.confirm.blockedText', { count: 5 })),
  ).toBeTruthy();
  expect(
    within(dialog).getByText(ru('admin.campaigns.confirm.blockedAlreadyInactive')),
  ).toBeTruthy();
  expect(button(dialog, 'admin.campaigns.confirm.deactivate')).toBeNull();
});

it('пустая кампания: обычное подтверждение и удаление', async () => {
  renderPage();
  const dialog = await openDeleteDialog('Пустая');

  expect(within(dialog).getByText(ru('admin.campaigns.confirm.deleteTitle'))).toBeTruthy();
  expect(within(dialog).getByText(ru('admin.campaigns.confirm.deleteText'))).toBeTruthy();
  expect(button(dialog, 'admin.campaigns.confirm.deactivate')).toBeNull();

  fireEvent.click(button(dialog, 'admin.campaigns.confirm.delete') as HTMLElement);
  await waitFor(() => expect(deleteCalls).toEqual([2]));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('отказ бэкенда 400 показывается локализованным текстом', async () => {
  const raw = 'Cannot delete campaign with 1 registrations. Deactivate it instead.';
  deleteError = {
    isAxiosError: true,
    message: 'Request failed with status code 400',
    config: { url: '/cabinet/admin/campaigns/2', method: 'delete' },
    response: { status: 400, data: { detail: raw } },
  };
  renderPage();
  const dialog = await openDeleteDialog('Пустая');
  fireEvent.click(button(dialog, 'admin.campaigns.confirm.delete') as HTMLElement);

  const alert = await within(dialog).findByRole('alert');
  expect(alert.textContent).toBe(ru('apiErrors.template062', { param1: '1' }));
  expect(alert.textContent).not.toContain('Request failed');
  expect(screen.getByRole('dialog')).toBeTruthy();
});

it('без права campaigns:delete кнопки удаления нет', async () => {
  usePermissionStore.setState({
    permissions: ['campaigns:read', 'campaigns:edit'],
    isLoaded: true,
  });
  renderPage();
  await screen.findByText('Осень');
  expect(screen.queryByTitle(deleteLabel)).toBeNull();
});

it('обновляет сводку после переключения активности в списке', async () => {
  renderPage();
  await screen.findByText('Осень');
  fireEvent.click(screen.getAllByTitle(ru('admin.campaigns.table.deactivate'))[0]);
  await waitFor(() => expect(toggleCalls).toEqual([1]));
  await waitFor(() => expect(getOverview).toHaveBeenCalledTimes(2));
});

it('не включает уже отключенную кампанию после обновления списка', async () => {
  const client = renderPage();
  const dialog = await openDeleteDialog('Осень');
  client.setQueryData(['admin-campaigns'], {
    pages: [{ campaigns: [campaign(1, 'Осень', 3, false)], total: 1 }],
    pageParams: [0],
  });
  await waitFor(() => expect(button(dialog, 'admin.campaigns.confirm.deactivate')).toBeNull());
  expect(toggleCalls).toEqual([]);
});

it('keeps the card and reopened dialog locked until the campaign refresh completes', async () => {
  let finish!: () => void;
  let refresh!: () => void;
  toggleResponse.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = () => resolve({ id: 1, is_active: false, message: 'ok' });
    }),
  );
  renderPage();
  const first = await openDeleteDialog('Осень');
  getOverview.mockImplementationOnce(
    () =>
      new Promise<null>((resolve) => {
        refresh = () => resolve(null);
      }),
  );
  fireEvent.click(button(first, 'admin.campaigns.confirm.deactivate') as HTMLElement);
  await waitFor(() => expect(toggleCalls).toEqual([1]));
  fireEvent.click(button(first, 'admin.campaigns.confirm.close') as HTMLElement);
  const reopen = await openDeleteDialog('Осень');
  const confirm = button(reopen, 'admin.campaigns.confirm.deactivate') as HTMLButtonElement;
  const card = screen.getAllByTitle(ru('admin.campaigns.table.deactivate'))[0] as HTMLButtonElement;
  expect(confirm.disabled).toBe(true);
  expect(card.disabled).toBe(true);
  fireEvent.click(confirm);
  finish();
  await waitFor(() => expect(getOverview).toHaveBeenCalledTimes(2));
  expect(card.disabled).toBe(true);
  refresh();
  await waitFor(() => expect(card.disabled).toBe(false));
  expect(screen.getByRole('dialog')).toBe(reopen);
  expect(toggleCalls).toEqual([1]);
});

it('retains the confirmed inactive state when refreshing campaigns fails', async () => {
  const client = renderPage();
  const dialog = await openDeleteDialog('Осень');
  listResponse.mockRejectedValueOnce(new Error('offline'));
  fireEvent.click(button(dialog, 'admin.campaigns.confirm.deactivate') as HTMLElement);
  await waitFor(() => expect(client.getQueryState(['admin-campaigns'])?.status).toBe('error'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  const reopened = await openDeleteDialog('Осень');
  expect(button(reopened, 'admin.campaigns.confirm.deactivate')).toBeNull();
  expect(
    within(reopened).getByText(ru('admin.campaigns.confirm.blockedAlreadyInactive')),
  ).toBeTruthy();
  expect(toggleCalls).toEqual([1]);
});
