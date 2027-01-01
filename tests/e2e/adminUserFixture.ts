import type { Page } from '@playwright/test';
import type { UserDetailResponse, UserSubscriptionInfo } from '../../src/api/adminUsers';
import { browserTestUser, prepareAuthenticatedPage } from './cabinetTestHarness';

const adminUserId = 84_210;

const adminIdentity = {
  ...browserTestUser,
  id: 91_001,
  username: 'browser_admin',
  first_name: 'Browser Admin',
  email: 'browser-admin@example.test',
};

function makeSubscription(overrides: Partial<UserSubscriptionInfo> = {}): UserSubscriptionInfo {
  return {
    id: 70_001,
    status: 'trial',
    is_trial: true,
    start_date: '2026-08-01T00:00:00Z',
    end_date: '2026-08-08T00:00:00Z',
    traffic_limit_gb: 10,
    traffic_used_gb: 0,
    device_limit: 1,
    tariff_id: 701,
    tariff_name: 'Local Browser Trial',
    autopay_enabled: false,
    sbp_recurring_status: null,
    sbp_recurring_id: null,
    is_active: true,
    days_remaining: 7,
    purchased_traffic_gb: 0,
    traffic_purchases: [],
    ...overrides,
  };
}

function makeAdminUser(subscription: UserSubscriptionInfo): UserDetailResponse {
  return {
    id: adminUserId,
    telegram_id: 9_000_084_210,
    username: 'browser_test_target',
    first_name: 'Browser',
    last_name: 'Target',
    full_name: 'Browser Test Target',
    status: 'active',
    language: 'en',
    balance_kopeks: 0,
    balance_rubles: 0,
    email: 'browser-target@example.test',
    email_verified: true,
    created_at: '2026-08-01T00:00:00Z',
    updated_at: null,
    last_activity: null,
    cabinet_last_login: null,
    subscription,
    subscriptions: [subscription],
    promo_group: null,
    referral: {
      referral_code: 'BROWSER_TARGET',
      referrals_count: 0,
      total_earnings_kopeks: 0,
      commission_percent: null,
      referred_by_id: null,
      referred_by_username: null,
    },
    total_spent_kopeks: 0,
    purchase_count: 0,
    used_promocodes: 0,
    has_had_paid_subscription: !subscription.is_trial,
    lifetime_used_traffic_bytes: 0,
    campaign_name: null,
    campaign_id: null,
    restriction_topup: false,
    restriction_subscription: false,
    restriction_reason: null,
    promo_offer_discount_percent: 0,
    promo_offer_discount_source: null,
    promo_offer_discount_expires_at: null,
    recent_transactions: [],
    remnawave_id: null,
  };
}

function adminUserResponses(subscription: UserSubscriptionInfo): Record<string, unknown> {
  return {
    [`/api/cabinet/admin/users/${adminUserId}`]: makeAdminUser(subscription),
    [`/api/cabinet/admin/users/${adminUserId}/referrals`]: {
      users: [],
      total: 0,
      offset: 0,
      limit: 50,
    },
    [`/api/cabinet/admin/users/${adminUserId}/panel-info`]: {
      found: false,
      trojan_password: null,
      vless_uuid: null,
      ss_password: null,
      subscription_url: null,
      happ_link: null,
      used_traffic_bytes: 0,
      lifetime_used_traffic_bytes: 0,
      traffic_limit_bytes: 0,
      first_connected_at: null,
      online_at: null,
      last_connected_node_uuid: null,
      last_connected_node_name: null,
    },
    [`/api/cabinet/admin/users/${adminUserId}/available-tariffs`]: {
      user_id: adminUserId,
      promo_group_id: null,
      promo_group_name: null,
      tariffs: [],
      total: 0,
      current_tariff_id: subscription.tariff_id,
      current_tariff_name: subscription.tariff_name,
    },
    [`/api/cabinet/admin/users/${adminUserId}/node-usage`]: {
      items: [],
      categories: [],
      period_days: 30,
    },
    [`/api/cabinet/admin/users/${adminUserId}/subscriptions/${subscription.id}/cispay-recurrent`]: {
      status: 'none',
    },
    [`/api/cabinet/admin/users/${adminUserId}/subscriptions/${subscription.id}/payhot-recurring`]: {
      status: 'none',
    },
    [`/api/cabinet/admin/users/${adminUserId}/devices`]: {
      devices: [],
      total: 0,
      device_limit: subscription.device_limit,
    },
  };
}

async function prepareAdminPage(
  page: Page,
  permissions: string[],
  responses: Record<string, unknown>,
) {
  return prepareAuthenticatedPage(page, {
    user: adminIdentity,
    responses: {
      '/api/cabinet/auth/me/is-admin': { is_admin: true },
      '/api/cabinet/auth/me/permissions': {
        permissions,
        roles: ['browser_test_admin'],
        role_level: 100,
      },
      '/api/cabinet/admin/tickets/notifications/unread-count': { unread_count: 0 },
      ...responses,
    },
  });
}

export {
  adminUserId,
  adminIdentity,
  makeSubscription,
  makeAdminUser,
  adminUserResponses,
  prepareAdminPage,
};
