// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { rafflesApi } from '@/api/raffles';
import { useRaffleSummary } from './useRaffleSummary';

const session = vi.hoisted(() => ({ isAuthenticated: true, user: { id: 7 } }));
vi.mock('@/store/auth', () => ({
  useAuthStore: (select: (state: typeof session) => unknown) => select(session),
}));
vi.mock('@/api/raffles', () => ({ rafflesApi: { getSummary: vi.fn() } }));
const summary = { enabled: true, has_visible: true, active_id: 2 };
const get = vi.mocked(rafflesApi.getSummary);
const key = ['raffles-summary'];
function mount(client = new QueryClient()) {
  vi.stubEnv('VITE_UPSTREAM_BOT_SHA', 'bbcdac1cd47729b848e125e47917fb25e36794bd');
  const hook = renderHook(() => useRaffleSummary(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  return { ...hook, client };
}
afterEach(() => {
  cleanup();
  get.mockReset();
  vi.unstubAllEnvs();
  session.isAuthenticated = true;
  session.user.id = 7;
});
it('shares a visible summary for one minute between screens', async () => {
  get.mockResolvedValue(summary);
  const first = mount();
  await waitFor(() => expect(first.result.current).toMatchObject(summary));
  first.unmount();
  expect(mount(first.client).result.current).toMatchObject(summary);
  expect(first.client.getQueryState(key)?.status).toBe('success');
  expect(get).toHaveBeenCalledTimes(1);
});

it('blocks reads and cached visibility outside an authenticated 5.4 session', async () => {
  session.isAuthenticated = false;
  get.mockResolvedValue(summary);
  const h = mount();
  expect(get).not.toHaveBeenCalled();
  session.isAuthenticated = true;
  h.rerender();
  await waitFor(() => expect(h.result.current).toMatchObject(summary));
  vi.stubEnv('VITE_UPSTREAM_BOT_SHA', '64beb370e6d69b23d3b651f91033f3b72e9e1f56');
  h.rerender();
  expect(h.result.current).toBeUndefined();
  await act(() => h.client.invalidateQueries({ queryKey: key }));
  expect(get).toHaveBeenCalledTimes(1);
});

it.each([
  { enabled: false, has_visible: true },
  { enabled: true, has_visible: false },
])('requires both publication flags %j', async (flags) => {
  get.mockResolvedValue({ ...summary, ...flags });
  const h = mount();
  await waitFor(() => expect(h.client.getQueryState(key)?.status).toBe('success'));
  expect(h.result.current).toBeUndefined();
});

it('hides a stale summary after a failed refresh without a retry', async () => {
  get.mockResolvedValueOnce(summary).mockRejectedValue(new Error('offline'));
  const h = mount();
  await waitFor(() => expect(h.result.current).toMatchObject(summary));
  await act(() => h.client.invalidateQueries({ queryKey: key }));
  await waitFor(() => expect(h.result.current).toBeUndefined());
  expect(get).toHaveBeenCalledTimes(2);
}, 12000);

it('does not render a previous account banner on a hot user change', async () => {
  get.mockResolvedValueOnce(summary).mockResolvedValue({ ...summary, active_id: 9 });
  const h = mount();
  await waitFor(() => expect(h.result.current?.active_id).toBe(2));
  session.user.id = 9;
  h.rerender();
  expect(h.result.current).toBeUndefined();
  h.client.clear();
  h.rerender();
  await waitFor(() => expect(h.result.current?.active_id).toBe(9));
});
