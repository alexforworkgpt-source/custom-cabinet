import type { LiveState } from '../../src/api/raffles';

export const livePath = '/api/cabinet/admin/raffles/8/live';
export const liveRaffle: LiveState = {
  raffle_id: 8,
  title: 'Synthetic live raffle',
  status: 'frozen',
  draw_at: '2027-01-04T10:00:00Z',
  stream_url: null,
  total_entries: 3,
  range: { min: 1, max: 3 },
  excluded_numbers: [],
  snapshot_hash: 'synthetic',
  one_prize_per_user: true,
  prizes: [
    {
      id: 7,
      title: 'Synthetic prize',
      quantity: 2,
      slots: [
        { slot_no: 1, winner_id: null, live_number: null, needs_redraw: false },
        { slot_no: 2, winner_id: null, live_number: null, needs_redraw: false },
      ],
    },
  ],
};
export function liveResponses(permissions: string[], live = liveRaffle) {
  return {
    '/api/cabinet/auth/me/is-admin': { is_admin: true },
    '/api/cabinet/auth/me/permissions': { permissions, roles: ['staff'], role_level: 10 },
    [livePath]: live,
  };
}
