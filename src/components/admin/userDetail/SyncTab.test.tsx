// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PanelSyncStatusResponse, UserDetailResponse } from '@/api/adminUsers';
import { PlatformProvider } from '@/platform/PlatformProvider';
import { SyncTab } from './SyncTab';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(cleanup);
const status: PanelSyncStatusResponse = {
  user_id: 1,
  telegram_id: 10,
  remnawave_id: 4,
  subscription_id: 7,
  subscription_tariff_name: 'Командный',
  last_sync: null,
  bot_subscription_status: 'expired',
  bot_subscription_end_date: '2026-09-15T00:00:00Z',
  bot_traffic_limit_gb: 300,
  bot_traffic_used_gb: 5,
  bot_device_limit: 3,
  bot_squads: ['own'],
  panel_found: true,
  panel_status: 'ACTIVE',
  panel_expire_at: '2026-09-16T00:00:00Z',
  panel_traffic_limit_gb: 74,
  panel_traffic_used_gb: 5,
  panel_device_limit: 3,
  panel_squads: ['grace'],
  grace_open: true,
  grace_until: '2026-09-16T00:00:00Z',
  has_differences: true,
  differences: ['legacy backend wording'],
};

describe('SyncTab grace comparison', () => {
  it('explains a grace overlay instead of reporting a real panel difference', () => {
    render(
      <SyncTab
        user={{ remnawave_id: 4 } as UserDetailResponse}
        syncStatus={status}
        userSubscriptions={[]}
        activeSubscriptionId={null}
        onActiveSubscriptionChange={() => {}}
        actionLoading={false}
        onSyncFromPanel={() => {}}
        onSyncToPanel={() => {}}
        locale="ru-RU"
      />,
    );

    expect(screen.getByText('admin.users.detail.sync.graceOverlay')).toBeTruthy();
    expect(screen.queryByText('admin.users.detail.sync.hasDifferences')).toBeNull();
    expect(screen.getAllByText(/admin.users.detail.sync.byGrace/).length).toBeGreaterThan(0);
  });
});

it('requires fresh confirmation per user, address and subscription', () => {
  const pull = vi.fn();
  const view = (id: number, email: string, subscriptionId: number, requiresConsent = true) => (
    <SyncTab
      user={{ id, email } as UserDetailResponse}
      syncStatus={{
        ...status,
        user_id: id,
        subscription_id: subscriptionId,
        matched_by_unconfirmed_email: requiresConsent,
      }}
      userSubscriptions={[]}
      activeSubscriptionId={subscriptionId}
      onActiveSubscriptionChange={vi.fn()}
      actionLoading={false}
      onSyncFromPanel={pull}
      onSyncToPanel={vi.fn()}
      locale="ru-RU"
    />
  );
  const { rerender } = render(view(1, 'first@example.test', 7), { wrapper: PlatformProvider });
  expect(screen.getByRole('alert').textContent).toContain('admin.syncUnconfirmedEmailWarning');
  expect(screen.queryByText('admin.users.detail.sync.synced')).toBeNull();
  const start = () => fireEvent.click(screen.getByText('admin.syncBindAnyway'));
  const confirm = () => screen.queryByText('common.confirm');
  start();
  fireEvent.click(screen.getByText('common.cancel'));
  expect(confirm()).toBeNull();
  for (const next of [
    view(1, 'first@example.test', 9),
    view(1, 'second@example.test', 9),
    view(2, 'second@example.test', 9),
  ]) {
    start();
    expect(confirm()).toBeTruthy();
    rerender(next);
    expect(confirm()).toBeNull();
  }
  expect(pull).not.toHaveBeenCalled();
  start();
  fireEvent.click(screen.getByText('common.confirm'));
  expect(pull.mock.calls).toEqual([[true]]);
  expect(confirm()).toBeNull();
  rerender(view(2, 'second@example.test', 9, false));
  fireEvent.click(screen.getByText('admin.users.detail.sync.fromPanel'));
  expect(pull.mock.calls).toEqual([[true], []]);
});
