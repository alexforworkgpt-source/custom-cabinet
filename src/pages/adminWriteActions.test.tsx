// @vitest-environment jsdom
import BroadcastDetail from './AdminBroadcastDetail';
import { ToastProvider } from '@/components/Toast';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { PlatformProvider } from '@/platform/PlatformProvider';
import { usePermissionStore } from '@/store/permissions';
import Tariffs from './AdminTariffs';
import Campaigns from './AdminCampaigns';
import PromoGroups from './AdminPromoGroups';
import PromoOffers from './AdminPromoOffers';
import Promocodes from './AdminPromocodes';
import PromocodeStats from './AdminPromocodeStats';
import Servers from './AdminServers';
import PinnedMessages from './AdminPinnedMessages';
import PaymentMethods from './AdminPaymentMethods';
import PartnerCampaignAssign from './AdminPartnerCampaignAssign';
import PartnerDetail from './AdminPartnerDetail';
import Partners from './AdminPartners';
import Broadcasts from './AdminBroadcasts';
import WithdrawalDetail from './AdminWithdrawalDetail';

vi.mock('../i18n', () => ({ default: { language: 'en', t: (key: string) => key } }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

afterEach(() => {
  cleanup();
  usePermissionStore.getState().reset();
});

function Location() {
  return <output>{useLocation().pathname}</output>;
}

function show(Page: React.ComponentType) {
  const client = new QueryClient({
    defaultOptions: { queries: { enabled: false, refetchOnMount: false } },
  });
  const item = {
    id: 1,
    name: 'Test',
    type: 'balance',
    country_code: 'RU',
    code: 'DEMO',
    period_discounts: {},
    recent_uses: [],
    bonus_type: 'none',
    status: 'pending',
    risk_level: 'low',
    campaigns: [],
    partner_status: 'approved',
  };
  for (const name of ['promo-groups', 'promocodes', 'promo-templates', 'partner-applications']) {
    client.setQueryData([`admin-${name}`], { items: [item] });
  }
  for (const name of ['promocode', 'partner-detail', 'withdrawal-detail']) {
    client.setQueryData([`admin-${name}`, '1'], item);
  }
  client.setQueryData(['admin', 'pinned-messages', 'list', 0], { items: [item], total: 1 });
  client.setQueryData(['admin', 'broadcasts', 'detail', 1], {
    ...item,
    status: 'queued',
    channel: 'telegram',
    target: 'all',
    total_count: 1,
    progress_percent: 0,
    sent_count: 0,
    blocked_count: 0,
    failed_count: 0,
  });
  client.setQueryData(['admin-tariffs'], { tariffs: [item] });
  client.setQueryData(['admin-servers'], { servers: [item] });
  client.setQueryData(['admin-payment-methods'], [{ method_id: '1', display_name: 'Demo pay' }]);
  client.setQueryData(['admin-campaigns'], {
    pages: [{ campaigns: [item], total: 1 }],
    pageParams: [0],
  });
  render(
    <QueryClientProvider client={client}>
      <PlatformProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/source/1/1']}>
            <Routes>
              <Route path="/source/:id/:userId" element={<Page />} />
              <Route path="*" element={<Location />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </PlatformProvider>
    </QueryClientProvider>,
  );
}

const entries = [
  [Tariffs, 'tariffs:create', 'tariffs/create', 'tariffs.create'],
  [Tariffs, 'tariffs:edit', 'tariffs/1/edit', 'tariffs.edit'],
  [Servers, 'servers:edit', 'servers/1/edit', 'servers.edit'],
  [Broadcasts, 'broadcasts:send', 'broadcasts/create', 'broadcasts.create'],
  [PinnedMessages, 'pinned_messages:create', 'pinned-messages/create', 'pinnedMessages.create'],
  [PinnedMessages, 'pinned_messages:edit', 'pinned-messages/1/edit', 'pinnedMessages.editMessage'],
  [PromoGroups, 'promo_groups:create', 'promo-groups/create', 'promoGroups.addGroup'],
  [PromoGroups, 'promo_groups:edit', 'promo-groups/1/edit', 'promoGroups.actions.edit'],
  [Promocodes, 'promocodes:create', 'promocodes/create', 'promocodes.addPromocode'],
  [Promocodes, 'promocodes:edit', 'promocodes/1/edit', 'promocodes.actions.edit'],
  [PromocodeStats, 'promocodes:edit', 'promocodes/1/edit', 'promocodes.modal.edit'],
  [Campaigns, 'campaigns:create', 'campaigns/create', 'campaigns.createButton'],
  [Campaigns, 'campaigns:edit', 'campaigns/1/edit', 'campaigns.table.edit'],
  [Campaigns, 'campaigns:stats', 'campaigns/1/stats', 'campaigns.table.statistics'],
  [Partners, 'partners:settings', 'partners/settings', 'partners.settings'],
  [Partners, 'partners:approve', 'partners/applications/1/review', 'partners.actions.review'],
  [PartnerDetail, 'partners:edit', 'partners/1/commission', 'partnerDetail.commission.update'],
  [PartnerDetail, 'partners:edit', 'partners/1/campaigns/assign', 'partnerDetail.campaigns.assign'],
  [PartnerDetail, 'partners:revoke', 'partners/1/revoke', 'partnerDetail.dangerZone.revokeButton'],
  [PartnerDetail, 'campaigns:create', 'campaigns/create', 'partnerDetail.campaigns.createNew'],
  [
    PartnerCampaignAssign,
    'campaigns:create',
    'campaigns/create',
    'partnerDetail.campaigns.createNew',
  ],
  [WithdrawalDetail, 'withdrawals:reject', 'withdrawals/1/reject', 'withdrawals.detail.reject'],
  [PaymentMethods, 'payment_methods:edit', 'payment-methods/1/edit', 'common.edit'],
  [PromoOffers, 'promo_offers:edit', 'promo-offers/templates/1/edit', 'common.edit'],
  [PromoOffers, 'promo_offers:send', 'promo-offers/send', 'promoOffers.sendButton'],
] as const;
for (const [Page, permission, target, label] of entries) {
  it(`${Page.name} only opens ${target} with ${permission}`, () => {
    const read = `${permission.split(':')[0]}:read`;
    usePermissionStore.setState({ permissions: [read], isLoaded: true });
    show(Page);
    if (label === 'partners.actions.review')
      fireEvent.click(screen.getByText('admin.partners.tabs.applications'));
    const key = label === 'common.edit' ? label : `admin.${label}`;
    const action = () =>
      screen.queryByText(key) ?? screen.queryByTitle(key) ?? screen.queryByLabelText(key);
    expect(action()).toBeNull();
    act(() => usePermissionStore.setState({ permissions: [read, permission] }));
    const button = action();
    expect(button).toBeTruthy();
    if (button) fireEvent.click(button);
    expect(screen.getByRole('status').textContent).toBe(`/admin/${target}`);
  });
}

const inline = [
  [Campaigns, 'campaigns:edit', 'campaigns.table.activate'],
  [Tariffs, 'tariffs:edit', 'tariffs.dragToReorder', 'tariffs.toggleTrial'],
  [Tariffs, 'tariffs:delete', 'tariffs.delete'],
  [PaymentMethods, 'payment_methods:edit', 'paymentMethods.dragToReorder'],
  [Servers, 'servers:edit', 'servers.sync', 'servers.toggleTrial'],
  [
    PinnedMessages,
    'pinned_messages:edit',
    'pinnedMessages.activate',
    'pinnedMessages.broadcastToAll',
  ],
  [PinnedMessages, 'pinned_messages:delete', 'pinnedMessages.delete'],
  [PromoGroups, 'promo_groups:delete', 'promoGroups.actions.delete'],
  [Promocodes, 'promocodes:delete', 'promocodes.actions.delete'],
  [BroadcastDetail, 'broadcasts:send', 'broadcasts.stop'],
] as const;
for (const [Page, permission, ...labels] of inline) {
  it(`${Page.name} gates inline actions with ${permission}`, () => {
    const read = `${permission.split(':')[0]}:read`;
    usePermissionStore.setState({ permissions: [read], isLoaded: true });
    show(Page);
    const actions = () =>
      labels.map(
        (label) => screen.queryByTitle(`admin.${label}`) ?? screen.queryByText(`admin.${label}`),
      );
    expect(actions().every((x) => !x)).toBe(true);
    act(() => usePermissionStore.setState({ permissions: [read, permission] }));
    expect(actions().every(Boolean)).toBe(true);
  });
}
