// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { PropsWithChildren } from 'react';
import { useWithdrawalApproval } from './useWithdrawalApproval';
import type { AdminWithdrawalDetailResponse } from '@/api/withdrawals';

const approve = vi.fn();
const confirm = vi.fn();
const auth = { user: { id: 5 } };
const permissions = { hasPermission: () => true };
vi.mock('@/store/auth', () => ({
  useAuthStore: Object.assign((select: (s: typeof auth) => unknown) => select(auth), {
    getState: () => auth,
  }),
}));
vi.mock('@/store/permissions', () => ({ usePermissionStore: { getState: () => permissions } }));
vi.mock('@/platform/hooks/useNativeDialog', () => ({ useNativeDialog: () => ({ confirm }) }));
vi.mock('@/api/withdrawals', () => ({
  withdrawalApi: { approve: (...args: unknown[]) => approve(...args) },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: String }) }));
vi.mock('@/utils/api-error-display', () => ({ getLocalizedApiErrorMessage: () => '' }));

const request = {
  id: 42,
  status: 'pending',
  requires_risk_confirmation: true,
  risk_score: 80,
  risk_confirm_threshold: 60,
  amount_kopeks: 51000,
} as AdminWithdrawalDetailResponse;
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  auth.user.id = 5;
});
it.each(['account', 'amount', 'route', 'unmount'])(
  'discards an open confirmation after a change of %s',
  async (change) => {
    const client = new QueryClient();
    const key = ['admin-withdrawal-detail', '42'];
    const data = client.setQueryData<AdminWithdrawalDetailResponse>(key, request);
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const view = renderHook((id: string) => useWithdrawalApproval(id, data), {
      wrapper,
      initialProps: '42',
    });
    let finish!: (ok: boolean) => void;
    confirm.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    let action!: Promise<void>;
    act(() => {
      action = view.result.current.approve();
    });
    expect(confirm).toHaveBeenCalledOnce();
    if (change === 'account') auth.user.id = 6;
    if (change === 'amount') client.setQueryData(key, { ...request, amount_kopeks: 53000 });
    if (change === 'route') view.rerender('43');
    if (change === 'unmount') view.unmount();
    await act(async () => {
      finish(true);
      await action;
    });
    expect(approve).not.toHaveBeenCalled();
    client.clear();
  },
);

function ordinaryApproval() {
  const client = new QueryClient();
  const key = ['admin-withdrawal-detail', '42'];
  const data = client.setQueryData<AdminWithdrawalDetailResponse>(key, {
    ...request,
    requires_risk_confirmation: false,
    risk_level: 'low',
  });
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const mount = () => renderHook(() => useWithdrawalApproval('42', data), { wrapper });
  return { client, key, data, mount };
}

it('blocks repeat approval after a remount and a stale pending response', async () => {
  const { mount } = ordinaryApproval();
  let done!: () => void;
  approve.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      done = resolve;
    }),
  );
  const first = mount();
  let action!: Promise<void>;
  act(() => {
    action = first.result.current.approve();
  });
  first.unmount();
  const second = mount();
  await act(async () => {
    await second.result.current.approve();
  });
  expect(approve).toHaveBeenCalledOnce();
  await act(async () => {
    done();
    await action;
  });
  await act(async () => {
    await second.result.current.approve();
  });
  expect(approve).toHaveBeenCalledOnce();
});

it('refreshes both caches and discards stale risk level after the first conflict', async () => {
  const { client, key, data, mount } = ordinaryApproval();
  client.setQueryData(['admin-withdrawals'], [data]);
  const { result } = mount();
  approve.mockRejectedValueOnce({
    isAxiosError: true,
    response: {
      status: 409,
      data: { detail: { code: 'risk_confirmation_required', risk_score: 92, threshold: 61 } },
    },
  });
  await act(async () => {
    await result.current.approve();
  });
  expect(client.getQueryState(['admin-withdrawals'])?.isInvalidated).toBe(true);
  expect(client.getQueryData(key)).toMatchObject({
    risk_score: 92,
    risk_confirm_threshold: 61,
    requires_risk_confirmation: true,
  });
  expect(client.getQueryData<AdminWithdrawalDetailResponse>(key)?.risk_level).toBeFalsy();
});

it('keeps new confirmation terms on a late 409 when revisiting a pending request', async () => {
  const { client, key, mount } = ordinaryApproval();
  let fail!: (error: unknown) => void;
  approve.mockReturnValueOnce(
    new Promise<void>((_, reject) => {
      fail = reject;
    }),
  );
  const first = mount();
  let action!: Promise<void>;
  act(() => {
    action = first.result.current.approve();
  });
  first.unmount();
  mount();
  await act(async () => {
    fail({
      isAxiosError: true,
      response: {
        status: 409,
        data: { detail: { code: 'risk_confirmation_required', risk_score: 90, threshold: 70 } },
      },
    });
    await action;
  });
  expect(client.getQueryData(key)).toMatchObject({
    risk_score: 90,
    risk_confirm_threshold: 70,
    requires_risk_confirmation: true,
  });
  expect(approve).toHaveBeenCalledOnce();
});
