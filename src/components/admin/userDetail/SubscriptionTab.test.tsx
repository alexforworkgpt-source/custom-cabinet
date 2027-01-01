// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SubscriptionTab, type SubscriptionTabProps } from './SubscriptionTab';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
afterEach(cleanup);

function show(count: number, canManage: boolean) {
  const props = {
    userSubscriptions: Array.from({ length: count }, (_, i) => ({
      id: i + 1,
      status: 'active',
      is_active: true,
      tariff_id: 7,
      tariff_name: 'Base',
      traffic_used_gb: 1,
    })),
    tariffs: [{ id: 7, name: 'Base' }],
    salesMode: 'multi',
    selectedSub: null,
    formatDate: () => '',
    hasPermission: (key: string) => canManage && key === 'users:subscription',
    devices: [],
    requestHistory: [],
    subDays: 30,
  } as unknown as SubscriptionTabProps;
  render(<SubscriptionTab {...props} />);
}

it.each([1, 2])(
  'offers an owned tariff once in the admin creation form with %i subscriptions',
  (count) => {
    show(count, true);
    expect(screen.getAllByRole('option', { name: 'Base' })).toHaveLength(1);
    expect(
      screen.getAllByRole('button', { name: 'admin.users.detail.subscription.create' }),
    ).toHaveLength(1);
  },
);
it('does not expose creation without subscription management rights', () => {
  show(2, false);
  expect(screen.queryByRole('combobox')).toBeNull();
});
