import { describe, expect, it } from 'vitest';
import { backTo, resolveAdminBackTarget, resolveNativeBackAction } from './backNavigation';

describe('resolveNativeBackAction', () => {
  it('использует реальную history при обычном переходе внутри приложения', () => {
    expect(
      resolveNativeBackAction({ depth: 2, pathname: '/admin/users/7', search: '', state: null }),
    ).toEqual({ kind: 'history' });
  });

  it('после reload сохраняет записанный экран-источник', () => {
    expect(
      resolveNativeBackAction({
        depth: 0,
        pathname: '/admin/users/7',
        search: '',
        state: { backTo: '/admin/payments?page=3' },
      }),
    ).toEqual({ kind: 'replace', to: '/admin/payments?page=3' });
  });

  it('при прямом входе без state возвращает в маршрут-родитель', () => {
    expect(
      resolveNativeBackAction({ depth: 0, pathname: '/admin/users/7', search: '', state: null }),
    ).toEqual({ kind: 'replace', to: '/admin/users' });
  });
});

describe('shared source contract', () => {
  it('строит и безопасно читает внутренний источник', () => {
    const source = backTo({ pathname: '/admin/payments', search: '?page=3' });
    expect(resolveAdminBackTarget(source.state, '/admin')).toBe('/admin/payments?page=3');
    expect(resolveAdminBackTarget({ backTo: '//example.test' }, '/admin')).toBe('/admin');
  });
});

it('direct raffle detail returns to profile without the single-item redirect', () => {
  for (const pathname of ['/raffles/7', '/raffles/7/', '/raffles/profile']) {
    expect(resolveNativeBackAction({ depth: 0, pathname, search: '', state: null })).toEqual({
      kind: 'replace',
      to: '/profile',
    });
    expect(resolveNativeBackAction({ depth: 1, pathname, search: '', state: null })).toEqual({
      kind: 'history',
    });
  }
  expect(
    resolveNativeBackAction({ depth: 0, pathname: '/raffles/7/tickets', search: '', state: null }),
  ).toEqual({ kind: 'replace', to: '/raffles/7' });
});
