export const detail = {
  id: 7,
  title: 'Winter prize',
  description_html: '<b>Welcome</b>',
  rules_html:
    '<p>Winter rules <a href="https://example.test/">More</a><img src="/missing.png"></p>',
  prizes: [{ title: 'First place', quantity: 1, description: null }],
  thresholds: [{ min_amount_kopeks: 50000, tickets: 2 }],
  max_tickets_per_user: 5,
  draw_at: '2027-01-03T10:00:00Z',
  accrual_starts_at: '2026-12-01T10:00:00Z',
  accrual_ends_at: '2027-01-02T10:00:00Z',
  timezone: 'Europe/Moscow',
  status: 'active',
  profile: {
    mode: 'before_draw',
    required: true,
    missing_fields: ['phone'],
    rules_accepted: false,
  },
  my_tickets_summary: { total: 3, pending_profile: 1 },
  my_tickets: { total: 3 },
};
