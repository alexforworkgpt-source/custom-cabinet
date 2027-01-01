// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { PlatformProvider } from '@/platform/PlatformProvider';
import { usePermissionStore } from '@/store/permissions';
import type { AdminRaffleDetail } from '@/api/raffles';
import { RaffleLifecycleActions } from './RaffleLifecycleActions';

const state = vi.hoisted(() => ({
  controller: new AbortController(),
  freeze: vi.fn(),
  get: vi.fn(),
}));
vi.mock('@/api/raffles', () => ({ adminRafflesApi: { freeze: state.freeze, get: state.get } }));
vi.mock('@/api/client', () => ({ default: {} }));
vi.mock('@/utils/token', () => ({
  tokenStorage: {
    get sessionSignal() {
      return state.controller.signal;
    },
  },
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
afterEach(() => {
  cleanup();
  usePermissionStore.getState().reset();
  vi.clearAllMocks();
});

it('does not fetch or apply a frozen raffle after its session ends while the request is pending', async () => {
  state.controller = new AbortController();
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const raffle = { id: 8, status: 'active', is_published: true } as AdminRaffleDetail;
  let finish!: () => void;
  state.freeze.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  state.get.mockResolvedValue({ ...raffle, status: 'frozen' });
  usePermissionStore.setState({ permissions: ['raffle:read', 'raffle:draw'], isLoaded: true });
  const onSaved = vi.fn();
  render(
    <PlatformProvider>
      <QueryClientProvider client={client}>
        <RaffleLifecycleActions raffle={raffle} onSaved={onSaved} onError={vi.fn()} />
      </QueryClientProvider>
    </PlatformProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'admin.raffles.actions.freeze' }));
  fireEvent.click(screen.getByRole('button', { name: 'common.confirm' }));
  await waitFor(() => expect(state.freeze).toHaveBeenCalledWith(8));
  state.controller.abort();
  state.controller = new AbortController();
  await act(async () => finish());
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(state.get).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
});

it('a paused freeze cannot execute after draw permission is removed in the same session', async () => {
  state.controller = new AbortController();
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const raffle = { id: 8, status: 'active', is_published: true } as AdminRaffleDetail;
  state.freeze.mockResolvedValue(undefined);
  state.get.mockResolvedValue({ ...raffle, status: 'frozen' });
  usePermissionStore.setState({ permissions: ['raffle:read', 'raffle:draw'], isLoaded: true });
  try {
    render(
      <PlatformProvider>
        <QueryClientProvider client={client}>
          <RaffleLifecycleActions raffle={raffle} onSaved={vi.fn()} onError={vi.fn()} />
        </QueryClientProvider>
      </PlatformProvider>,
    );
    act(() => onlineManager.setOnline(false));
    fireEvent.click(screen.getByRole('button', { name: 'admin.raffles.actions.freeze' }));
    fireEvent.click(screen.getByRole('button', { name: 'common.confirm' }));
    await waitFor(() =>
      expect(
        client
          .getMutationCache()
          .getAll()
          .some((m) => m.state.isPaused),
      ).toBe(true),
    );
    act(() => usePermissionStore.setState({ permissions: ['raffle:read'], isLoaded: true }));
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(client.isMutating()).toBe(0));
    expect(state.freeze).not.toHaveBeenCalled();
  } finally {
    onlineManager.setOnline(true);
    client.clear();
  }
});

it('a confirmation opened before session replacement cannot send an action in the new session', async () => {
  state.controller = new AbortController();
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const raffle = { id: 8, status: 'active', is_published: true } as AdminRaffleDetail;
  state.freeze.mockResolvedValue(undefined);
  state.get.mockResolvedValue({ ...raffle, status: 'frozen' });
  usePermissionStore.setState({ permissions: ['raffle:read', 'raffle:draw'], isLoaded: true });
  render(
    <PlatformProvider>
      <QueryClientProvider client={client}>
        <RaffleLifecycleActions raffle={raffle} onSaved={vi.fn()} onError={vi.fn()} />
      </QueryClientProvider>
    </PlatformProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'admin.raffles.actions.freeze' }));
  state.controller.abort();
  state.controller = new AbortController();
  fireEvent.click(screen.getByRole('button', { name: 'common.confirm' }));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(state.freeze).not.toHaveBeenCalled();
  client.clear();
});
