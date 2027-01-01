// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { PlatformProvider } from '@/platform/PlatformProvider';
import { usePermissionStore } from '@/store/permissions';
import AdminRaffleParticipants from './AdminRaffleParticipants';

const api = vi.hoisted(() => ({ get: vi.fn(), participants: vi.fn() }));
vi.mock('@/api/raffles', () => ({ adminRafflesApi: api }));
vi.mock('@/api/client', () => ({ default: {} }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
afterEach(() => {
  cleanup();
  usePermissionStore.getState().reset();
  vi.clearAllMocks();
});

it('clears a private search before fetching again after PII permission is revoked', async () => {
  api.get.mockResolvedValue({
    id: 8,
    title: 'Synthetic raffle',
    status: 'active',
    is_published: true,
  });
  api.participants.mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    limit: 50,
    include_pii: true,
  });
  usePermissionStore.setState({ permissions: ['raffle:read', 'raffle:pii'], isLoaded: true });
  render(
    <PlatformProvider>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={['/admin/raffles/8/participants']}>
          <Routes>
            <Route path="/admin/raffles/:id/participants" element={<AdminRaffleParticipants />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </PlatformProvider>,
  );
  const input = await screen.findByRole('textbox');
  fireEvent.change(input, { target: { value: '+10000000000' } });
  fireEvent.click(screen.getByRole('button', { name: 'admin.raffles.participants.find' }));
  await waitFor(() =>
    expect(api.participants).toHaveBeenLastCalledWith(
      8,
      expect.objectContaining({ q: '+10000000000' }),
    ),
  );
  act(() => usePermissionStore.setState({ permissions: ['raffle:read'] }));
  await waitFor(() =>
    expect(api.participants).toHaveBeenLastCalledWith(
      8,
      expect.not.objectContaining({ q: '+10000000000' }),
    ),
  );
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('');
});

it('rejects malformed aliases even when the numeric detail is already cached', async () => {
  usePermissionStore.setState({ permissions: ['raffle:read'], isLoaded: true });
  api.participants.mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    limit: 50,
    include_pii: false,
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['admin-raffle', 8], {
    id: 8,
    title: 'Synthetic raffle',
    status: 'active',
    is_published: true,
  });
  render(
    <PlatformProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/admin/raffles/8e0/participants']}>
          <Routes>
            <Route path="/admin/raffles/:id/participants" element={<AdminRaffleParticipants />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </PlatformProvider>,
  );
  await screen.findByRole('alert');
  await act(async () => {});
  expect(api.get).not.toHaveBeenCalled();
  expect(api.participants).not.toHaveBeenCalled();
});
