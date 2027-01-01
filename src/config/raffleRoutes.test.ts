import { matchRoutes } from 'react-router';
import { expect, it } from 'vitest';
import { raffleRoutes } from './raffleRoutes';

function access(pathname: string) {
  const route = matchRoutes(Object.values(raffleRoutes), pathname)?.[0].route;
  return route?.access;
}

it('only published numbers have a public route', () => {
  expect(access('/raffles/42/numbers')).toBe('public');
  for (const path of ['/raffles', '/raffles/profile', '/raffles/42', '/raffles/42/tickets'])
    expect(access(path)).toBe('session');
  expect(access('/raffles/42/contacts')).toBeUndefined();
});

it('separates editor, read, draw and both independent pairs for detached windows', () => {
  for (const suffix of [
    '',
    '/history',
    '/8',
    '/8/stats',
    '/8/participants',
    '/8/accruals',
    '/8/draw',
  ]) {
    expect(access('/admin/raffles' + suffix)).toEqual({ permission: 'raffle:read' });
  }
  expect(access('/admin/raffles/create')).toEqual({ permission: 'raffle:edit' });
  expect(access('/admin/raffles/8/live')).toEqual({ permission: 'raffle:draw', withLayout: false });
  expect(access('/admin/raffles/8/live/contacts/123')).toEqual({
    permissions: ['raffle:draw', 'raffle:pii'],
    requireAll: true,
    withLayout: false,
  });
  expect(access('/admin/raffles/8/live/profile/123')).toEqual({
    permissions: ['raffle:pii', 'users:read'],
    requireAll: true,
    withLayout: false,
  });
});
