// @vitest-environment jsdom
import { AxiosError, AxiosHeaders } from 'axios';
import type { Tariff } from '@/types';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { SwitchTariffSheet } from './SwitchTariffSheet';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: object) =>
      values && typeof values === 'object' ? `${key} ${JSON.stringify(values)}` : key,
  }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
vi.mock('../../../hooks/useCurrency', () => ({
  useCurrency: () => ({ formatAmount: (value: number) => String(value), currencySymbol: '₽' }),
}));
vi.mock('../../../hooks/usePromoDiscount', () => ({
  usePromoDiscount: () => ({ applyPromoDiscount: (value: number) => value }),
}));
const preview = vi.hoisted(() => vi.fn());
const confirmSwitch = vi.hoisted(() => vi.fn());
const fallback = vi.fn();
let limits: Record<string, number | string> = {};
vi.mock('../../../api/subscription', () => ({
  subscriptionApi: {
    switchTariff: confirmSwitch,
    previewTariffSwitch: (_tariff: number, subscription: number) =>
      preview(_tariff, subscription) ??
      Promise.resolve({
        can_switch: true,
        current_tariff_id: subscription,
        current_tariff_name: `Source ${subscription}`,
        new_tariff_id: 9,
        new_tariff_name: 'Target',
        remaining_days: subscription,
        upgrade_cost_kopeks: subscription * 100,
        upgrade_cost_label: `${subscription} ₽`,
        balance_kopeks: 100000,
        balance_label: '',
        has_enough_balance: true,
        missing_amount_kopeks: 0,
        missing_amount_label: '',
        is_upgrade: true,
        ...limits,
      }),
  },
}));

HTMLElement.prototype.scrollIntoView = () => {};
afterEach(() => {
  cleanup();
  limits = {};
  vi.resetAllMocks();
});

it('recalculates the same target tariff when the selected source subscription changes', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const sheet = (subscriptionId: number) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SwitchTariffSheet
          open
          tariffId={9}
          subscriptionId={subscriptionId}
          tariffs={[]}
          onClose={() => {}}
          onExpiredFallback={() => {}}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const { rerender } = render(sheet(11));
  expect(await screen.findByText('Source 11')).toBeTruthy();
  rerender(sheet(22));
  expect(await screen.findByText('Source 22')).toBeTruthy();
  expect(screen.queryByText('Source 11')).toBeNull();
  expect(screen.getByText(/^22\s₽$/)).toBeTruthy();
  rerender(sheet(11));
  expect(await screen.findByText('Source 11')).toBeTruthy();
  expect(screen.queryByText('Source 22')).toBeNull();
  client.clear();
});

function showSheet() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SwitchTariffSheet
          open
          tariffId={9}
          subscriptionId={5}
          current={{ id: 5, traffic_limit_gb: 80, device_limit: 3 }}
          tariffs={[{ id: 9, traffic_limit_gb: 45, device_limit: 7 } as Tariff]}
          onClose={() => {}}
          onExpiredFallback={fallback}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
it('compares the selected limit with the resulting total and explains paid devices', async () => {
  limits = {
    new_traffic_limit_gb: 110,
    kept_traffic_gb: 10,
    current_device_limit: 6,
    new_device_limit: 2,
    extra_devices: 1,
    extra_devices_cost_kopeks: 0,
  };
  showSheet();
  await screen.findByText('Source 5');
  expect(screen.getByText(/^80 /)).toBeTruthy();
  expect(screen.getByText(/^110 /)).toBeTruthy();
  for (const part of [
    'keptTraffic {"gb":10}',
    'keptDevices {"devices":1}',
    'fewerDevices {"from":6,"to":2}',
    'extraDevicesLater',
  ])
    expect(screen.getByText(`subscription.switchTariff.${part}`)).toBeTruthy();
});

it('shows the extra device share as included, never adding it to the quote', async () => {
  limits = {
    new_device_limit: 5,
    extra_devices: 2,
    extra_devices_cost_kopeks: 180,
    upgrade_cost_kopeks: 0,
    upgrade_cost_label: '0 ₽',
  };
  showSheet();
  await screen.findByText('Source 5');
  expect(
    screen.getByText('subscription.switchTariff.devicesIncluded {"amount":"1.8 ₽"}'),
  ).toBeTruthy();
  expect(screen.getByText('0 ₽')).toBeTruthy();
});

it('uses plan limits on legacy replies without promising add-ons or sending a guessed limit', async () => {
  limits = { extra_devices: 1, kept_traffic_gb: 10 };
  showSheet();
  await screen.findByText('Source 5');
  expect(screen.getByText(/^45 /)).toBeTruthy();
  expect(screen.getByText('subscription.devices {"count":7}')).toBeTruthy();
  expect(screen.getByText('subscription.switchTariff.newLimits')).toBeTruthy();
  expect(screen.queryByText(/keptTraffic|keptDevices/)).toBeNull();
  fireEvent.click(screen.getByText('subscription.switchTariff.switch'));
  await waitFor(() => expect(confirmSwitch).toHaveBeenCalledWith(9, 5, { upgradeCostKopeks: 500 }));
});

it('blocks paid to free without opening a new purchase on preview refusal', async () => {
  preview.mockRejectedValueOnce({
    isAxiosError: true,
    response: {
      status: 400,
      data: { detail: { code: 'paid_to_free_switch_blocked', use_purchase_flow: true } },
    },
  });
  showSheet();
  expect((await screen.findByRole('alert')).textContent).toContain('apiErrors.paidToFreeBlocked');
  expect(screen.queryByText('subscription.switchTariff.switch')).toBeNull();
  expect(fallback).not.toHaveBeenCalled();
  expect(confirmSwitch).not.toHaveBeenCalled();
});

it('does not refresh another subscription on a late conflict', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = (subscriptionId: number) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SwitchTariffSheet
          open
          tariffId={9}
          subscriptionId={subscriptionId}
          tariffs={[]}
          onClose={vi.fn()}
          onExpiredFallback={fallback}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );
  let fail!: () => void;
  confirmSwitch.mockReturnValueOnce(
    new Promise((_, reject) => {
      fail = () =>
        reject({
          isAxiosError: true,
          response: { status: 409, data: { detail: { code: 'switch_terms_changed' } } },
        });
    }),
  );
  const { rerender } = render(view(1));
  await screen.findByText('Source 1');
  fireEvent.click(screen.getByText('subscription.switchTariff.switch'));
  await waitFor(() => expect(confirmSwitch).toHaveBeenCalledTimes(1));
  rerender(view(2));
  await screen.findByText('Source 2');
  fail();
  await waitFor(() => expect(client.isMutating() + client.isFetching()).toBe(0));
  expect(preview.mock.calls).toEqual([
    [9, 1],
    [9, 2],
  ]);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('distinguishes unlimited traffic and devices from missing limits and sends both zeros', async () => {
  limits = {
    new_traffic_limit_gb: 0,
    kept_traffic_gb: 15,
    current_device_limit: 3,
    new_device_limit: 0,
    upgrade_cost_kopeks: 0,
  };
  showSheet();
  await screen.findByText('Source 5');
  expect(screen.getAllByText('subscription.traffic')).toHaveLength(2);
  expect(screen.getAllByText('subscription.devices')).toHaveLength(2);
  expect(screen.getAllByText(/subscription.unlimited/)).toHaveLength(2);
  expect(screen.queryByText(/keptTraffic|fewerDevices/)).toBeNull();
  fireEvent.click(screen.getByText('subscription.switchTariff.switch'));
  await waitFor(() =>
    expect(confirmSwitch).toHaveBeenCalledWith(9, 5, { upgradeCostKopeks: 0, deviceLimit: 0 }),
  );
});

it('blocks repeat confirmation after reopening the same subscription during a pending switch', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = (open: boolean) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SwitchTariffSheet
          open={open}
          tariffId={9}
          subscriptionId={7}
          tariffs={[]}
          onClose={vi.fn()}
          onExpiredFallback={fallback}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );
  let finish!: () => void;
  confirmSwitch.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  const { rerender } = render(view(true));
  const button = () => screen.findByText('subscription.switchTariff.switch');
  fireEvent.click(await button());
  await waitFor(() => expect(confirmSwitch).toHaveBeenCalledTimes(1));
  rerender(view(false));
  rerender(view(true));
  await screen.findByText('Source 7');
  const repeat = screen.queryByText('subscription.switchTariff.switch') as HTMLButtonElement | null;
  if (repeat) fireEvent.click(repeat);
  finish();
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(confirmSwitch).toHaveBeenCalledTimes(1);
});

for (const code of [
  'trial_cannot_switch',
  'subscription_expired',
  'free_tariff_cannot_switch',
  'paid_to_free_switch_blocked',
]) {
  it(`keeps purchase fallback limited to allowed reasons: ${code}`, async () => {
    const config = { headers: new AxiosHeaders() };
    confirmSwitch.mockRejectedValueOnce(
      new AxiosError('switch', 'ERR_BAD_REQUEST', config, null, {
        config,
        headers: {},
        status: 400,
        statusText: '',
        data: { detail: { code, use_purchase_flow: true } },
      }),
    );
    showSheet();
    fireEvent.click(await screen.findByText('subscription.switchTariff.switch'));
    if (code === 'paid_to_free_switch_blocked') {
      await screen.findByText(/paidToFreeBlocked/);
      expect(
        (screen.getByText('subscription.switchTariff.switch') as HTMLButtonElement).disabled,
      ).toBe(true);
      expect(fallback).not.toHaveBeenCalled();
    } else
      await waitFor(() =>
        expect(fallback).toHaveBeenCalledWith(expect.objectContaining({ id: 9 })),
      );
    expect(confirmSwitch).toHaveBeenCalledTimes(1);
  });
}
it('never offers an obsolete quote when recalculation fails', async () => {
  confirmSwitch.mockImplementationOnce(() => {
    preview.mockRejectedValueOnce(new Error('offline'));
    return Promise.reject({
      isAxiosError: true,
      response: { status: 409, data: { detail: { code: 'switch_terms_changed' } } },
    });
  });
  showSheet();
  fireEvent.click(await screen.findByText('subscription.switchTariff.switch'));
  await screen.findByText('subscription.switchTariff.previewError');
  expect(screen.queryByText('subscription.switchTariff.switch')).toBeNull();
  expect(confirmSwitch).toHaveBeenCalledTimes(1);
  expect(preview.mock.calls).toEqual([
    [9, 5],
    [9, 5],
  ]);
});

it('does not send a quote belonging to a different target tariff', async () => {
  limits = { new_tariff_id: 15 };
  showSheet();
  await screen.findByText('subscription.switchTariff.title');
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText('subscription.switchTariff.switch')).toBeNull();
});

it('refreshes devices and both subscription views after switching plans', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const keys = [
    ['subscription', 'primary'],
    ['subscription', 5],
    ['subscriptions-list'],
    ['devices', 5],
    ['renewal-options', 5],
    ['device-reduction-info', 5],
    ['device-price', 5],
  ];
  for (const key of keys) client.setQueryData(key, { id: 5 });
  confirmSwitch.mockResolvedValueOnce({ success: true });
  const close = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SwitchTariffSheet
          open
          tariffId={9}
          subscriptionId={5}
          tariffs={[]}
          onClose={close}
          onExpiredFallback={fallback}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByText('subscription.switchTariff.switch'));
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(keys.filter((key) => !client.getQueryState(key)?.isInvalidated)).toEqual([]);
});
