// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { PlatformProvider } from '@/platform/PlatformProvider';
import { tokenStorage } from '@/utils/token';
import { usePermissionStore } from '@/store/permissions';
import { detail } from '../../tests/e2e/raffleFixture';
import { adminRaffle } from '../../tests/e2e/adminRaffleFixture';

const state = vi.hoisted(() => ({
  auth: { user: { id: 7 }, isAuthenticated: true },
  getDetail: vi.fn(),
  acceptRules: vi.fn(),
  getConsent: vi.fn(),
  updateConsent: vi.fn(),
  adminGet: vi.fn(),
  accruals: vi.fn(),
  annul: vi.fn(),
  confirm: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
vi.mock('@/store/auth', () => ({
  useAuthStore: Object.assign(
    (select: (auth: typeof state.auth) => unknown) => select(state.auth),
    {
      getState: () => state.auth,
    },
  ),
}));
vi.mock('@/config/upstreamBotContract', async (original) => ({
  ...(await original<typeof import('@/config/upstreamBotContract')>()),
  hasBot54Contract: () => true,
}));
vi.mock('@/api/raffles', async (original) => ({
  ...(await original<typeof import('@/api/raffles')>()),
  rafflesApi: { get: state.getDetail, acceptRules: state.acceptRules },
  adminRafflesApi: {
    get: state.adminGet,
    accruals: state.accruals,
    annulAccrual: state.annul,
  },
}));
vi.mock('@/platform/hooks/useNativeDialog', async (original) => ({
  ...(await original<typeof import('@/platform/hooks/useNativeDialog')>()),
  useNativeDialog: () => ({ confirm: state.confirm }),
}));
vi.mock('@/api/adminLegalPages', async (original) => {
  const actual = await original<typeof import('@/api/adminLegalPages')>();
  return {
    ...actual,
    adminLegalPagesApi: {
      ...actual.adminLegalPagesApi,
      getRafflePdConsent: state.getConsent,
      updateRafflePdConsent: state.updateConsent,
    },
  };
});

import RaffleDetail from './RaffleDetail';
import AdminLegalPages from './AdminLegalPages';
import AdminRaffleAccruals from './AdminRaffleAccruals';

function mount(path: string, client: QueryClient) {
  return render(
    <QueryClientProvider client={client}>
      <PlatformProvider>
        <MemoryRouter initialEntries={[path]}>
          <Link to="/raffles/8">Other raffle</Link>
          <Link to="/admin/raffles/9/accruals">Other accruals</Link>
          <Routes>
            <Route path="/raffles/:id" element={<RaffleDetail />} />
            <Route path="/admin/raffles/:id/accruals" element={<AdminRaffleAccruals />} />
            <Route path="/admin/legal-pages" element={<AdminLegalPages />} />
          </Routes>
        </MemoryRouter>
      </PlatformProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  onlineManager.setOnline(true);
  cleanup();
  usePermissionStore.getState().reset();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('a paused rules acceptance cannot execute in a replacement session for the same owner', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  let controller = new AbortController();
  vi.spyOn(tokenStorage, 'sessionSignal', 'get').mockImplementation(() => controller.signal);
  state.getDetail.mockResolvedValue(detail);
  state.acceptRules.mockResolvedValue({ accepted_at: '2026-12-31T12:00:00Z' });
  mount('/raffles/7', client);
  await screen.findByText('Winter prize');
  act(() => onlineManager.setOnline(false));
  fireEvent.click(screen.getByRole('button', { name: 'raffle.profile.rules' }));
  await waitFor(() =>
    expect(
      client
        .getMutationCache()
        .getAll()
        .some((m) => m.state.isPaused),
    ).toBe(true),
  );
  controller.abort();
  controller = new AbortController();
  act(() => onlineManager.setOnline(true));
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(state.acceptRules).not.toHaveBeenCalled();
  client.clear();
});

it('a paused raffle consent edit cannot execute after its editor loses permission and unmounts', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const controller = new AbortController();
  vi.spyOn(tokenStorage, 'sessionSignal', 'get').mockImplementation(() => controller.signal);
  usePermissionStore.setState({
    permissions: ['info_pages:read', 'info_pages:edit'],
    isLoaded: true,
  });
  state.getConsent.mockResolvedValue({
    items: [{ language: 'ru', content: 'Old consent', is_enabled: true }],
  });
  state.updateConsent.mockResolvedValue({});
  const view = mount('/admin/legal-pages?tab=raffleConsent', client);
  const textarea = await screen.findByDisplayValue('Old consent');
  fireEvent.change(textarea, { target: { value: 'New consent' } });
  act(() => onlineManager.setOnline(false));
  fireEvent.click(screen.getByRole('button', { name: 'admin.legalPages.save' }));
  await waitFor(() =>
    expect(
      client
        .getMutationCache()
        .getAll()
        .some((m) => m.state.isPaused),
    ).toBe(true),
  );
  view.unmount();
  usePermissionStore.setState({
    permissions: ['info_pages:read'],
    isLoaded: true,
  });
  act(() => onlineManager.setOnline(true));
  await act(async () => {
    await client.resumePausedMutations();
  });
  expect(state.updateConsent).not.toHaveBeenCalled();
  client.clear();
});

it('a paused rules acceptance belongs to the original raffle after same-route navigation', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const controller = new AbortController();
  vi.spyOn(tokenStorage, 'sessionSignal', 'get').mockReturnValue(controller.signal);
  const other = { ...detail, id: 8, title: 'Other prize' };
  state.getDetail.mockImplementation((id) => Promise.resolve(id === 7 ? detail : other));
  state.acceptRules.mockResolvedValue(undefined);
  client.setQueryData(['raffle', 8, 7], other);
  mount('/raffles/7', client);
  await screen.findByText('Winter prize');
  act(() => onlineManager.setOnline(false));
  fireEvent.click(screen.getByRole('button', { name: 'raffle.profile.rules' }));
  await waitFor(() =>
    expect(
      client
        .getMutationCache()
        .getAll()
        .some((m) => m.state.isPaused),
    ).toBe(true),
  );
  fireEvent.click(screen.getByRole('link', { name: 'Other raffle' }));
  await screen.findByText('Other prize');
  act(() => onlineManager.setOnline(true));
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(state.acceptRules).toHaveBeenCalledExactlyOnceWith(7, controller.signal);
  expect(client.getQueryData(['raffle', 8, 7])).toEqual(other);
  client.clear();
});

it('a paused consent save sends the text submitted, even if the draft changes afterwards', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const controller = new AbortController();
  vi.spyOn(tokenStorage, 'sessionSignal', 'get').mockReturnValue(controller.signal);
  usePermissionStore.setState({
    permissions: ['info_pages:read', 'info_pages:edit'],
    isLoaded: true,
  });
  state.getConsent.mockResolvedValue({
    items: [{ language: 'ru', content: 'Old consent', is_enabled: true }],
  });
  state.updateConsent.mockResolvedValue({});
  mount('/admin/legal-pages?tab=raffleConsent', client);
  const textarea = await screen.findByDisplayValue('Old consent');
  fireEvent.change(textarea, { target: { value: 'Submitted consent' } });
  act(() => onlineManager.setOnline(false));
  fireEvent.click(screen.getByRole('button', { name: 'admin.legalPages.save' }));
  await waitFor(() =>
    expect(
      client
        .getMutationCache()
        .getAll()
        .some((m) => m.state.isPaused),
    ).toBe(true),
  );
  fireEvent.change(textarea, { target: { value: 'Unsubmitted draft' } });
  act(() => onlineManager.setOnline(true));
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(state.updateConsent).toHaveBeenCalledExactlyOnceWith({
    items: [{ language: 'ru', content: 'Submitted consent', is_enabled: true }],
  });
  client.clear();
});

it('delayed annulment confirmation retains the raffle chosen before route navigation', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const controller = new AbortController();
  vi.spyOn(tokenStorage, 'sessionSignal', 'get').mockReturnValue(controller.signal);
  usePermissionStore.setState({
    permissions: ['raffle:read', 'raffle:edit'],
    isLoaded: true,
  });
  state.adminGet.mockImplementation((id) =>
    Promise.resolve({ ...adminRaffle, id, title: 'Raffle ' + id }),
  );
  state.accruals.mockResolvedValue({
    total: 1,
    items: [
      {
        id: 1,
        user_id: 45,
        source_kind: 'transaction',
        source_key: 'demo',
        paid_at: '2027-01-01T10:00:00Z',
        amount_kopeks: 10000,
        tickets_count: 2,
        status: 'active',
      },
    ],
  });
  state.annul.mockResolvedValue({
    awards_annulled: 1,
    tickets_annulled: 2,
    winners_revoked: [],
  });
  let confirm!: (value: boolean) => void;
  state.confirm.mockImplementation(
    () =>
      new Promise<boolean>((resolve) => {
        confirm = resolve;
      }),
  );
  mount('/admin/raffles/8/accruals', client);
  fireEvent.click(await screen.findByRole('button', { name: 'admin.raffles.accruals.annul' }));
  fireEvent.click(screen.getByRole('link', { name: 'Other accruals' }));
  await screen.findByRole('heading', { name: 'Raffle 9' });
  await act(async () => confirm(true));
  await waitFor(() => expect(state.annul).toHaveBeenCalledExactlyOnceWith(8, 1, 'admin'));
  expect(screen.queryByText('admin.raffles.accruals.annulled')).toBeNull();
  client.clear();
});
