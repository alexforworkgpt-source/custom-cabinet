// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { DeviceReductionSheet } from './DeviceReductionSheet';

const reduce = vi.hoisted(() => vi.fn());
vi.mock('@/api/subscription', () => ({
  subscriptionApi: {
    getDeviceReductionInfo: async () => ({
      available: true,
      current_device_limit: 5,
      min_device_limit: 1,
      connected_devices_count: 2,
    }),
    reduceDevices: reduce,
  },
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: vi.fn() },
}));
afterEach(cleanup);

it('refreshes the primary card, selected subscription and list after reduction', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const keys = [['subscription', 'primary'], ['subscription', 8], ['subscriptions-list']];
  for (const key of keys) client.setQueryData(key, { id: 8, device_limit: 5 });
  client.setQueryData(['subscription', 9], { id: 9, device_limit: 7 });
  const close = vi.fn();
  reduce.mockResolvedValueOnce({ success: true, new_device_limit: 4 });
  render(
    <QueryClientProvider client={client}>
      <DeviceReductionSheet
        open
        onOpen={vi.fn()}
        onClose={close}
        subscriptionPresent
        subscriptionId={8}
        targetDeviceLimit={4}
        onTargetDeviceLimitChange={vi.fn()}
        isDark
      />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByText('subscription.additionalOptions.reduce'));
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(reduce.mock.calls).toEqual([[4, 8]]);
  expect(keys.map((key) => client.getQueryState(key)?.isInvalidated)).toEqual([true, true, true]);
  expect(client.getQueryData(['subscription', 9])).toEqual({ id: 9, device_limit: 7 });
});
