const read = { permission: 'raffle:read' };
export const raffleRoutes = {
  list: { path: '/raffles', access: 'session' },
  profile: { path: '/raffles/profile', access: 'session' },
  details: { path: '/raffles/:id', access: 'session' },
  tickets: { path: '/raffles/:id/tickets', access: 'session' },
  numbers: { path: '/raffles/:id/numbers', access: 'public' },

  admin: { path: '/admin/raffles', access: read },
  history: { path: '/admin/raffles/history', access: read },
  create: { path: '/admin/raffles/create', access: { permission: 'raffle:edit' } },
  edit: { path: '/admin/raffles/:id', access: read },
  stats: { path: '/admin/raffles/:id/stats', access: read },
  participants: { path: '/admin/raffles/:id/participants', access: read },
  accruals: { path: '/admin/raffles/:id/accruals', access: read },
  draw: { path: '/admin/raffles/:id/draw', access: read },
  live: {
    path: '/admin/raffles/:id/live',
    access: { permission: 'raffle:draw', withLayout: false },
  },
  contacts: {
    path: '/admin/raffles/:id/live/contacts/:lookupId',
    access: { permissions: ['raffle:draw', 'raffle:pii'], requireAll: true, withLayout: false },
  },
  lookupProfile: {
    path: '/admin/raffles/:id/live/profile/:lookupId',
    access: { permissions: ['raffle:pii', 'users:read'], requireAll: true, withLayout: false },
  },
} as const;
