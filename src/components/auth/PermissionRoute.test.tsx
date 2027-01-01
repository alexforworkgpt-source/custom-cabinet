// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { raffleRoutes } from '@/config/raffleRoutes';
import { usePermissionStore } from '@/store/permissions';
import { PermissionRoute } from './PermissionRoute';
vi.mock('@/store/auth', () => ({
  useAuthStore: (select: (state: object) => unknown) =>
    select({ isAuthenticated: true, isLoading: false, isAdmin: true }),
}));
vi.mock('@/api/client', () => ({ default: {} }));
vi.mock('../layout/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>Admin menu{children}</main>,
}));
vi.mock('../common/PageLoader', () => ({ default: () => null }));
afterEach(() => {
  cleanup();
  usePermissionStore.getState().reset();
});
it.each(['contacts', 'lookupProfile'] as const)(
  'keeps %s detached only after checking BOTH permissions',
  (id) => {
    const request = vi.fn();
    const { access } = raffleRoutes[id];
    function Data() {
      request();
      return <p>Data</p>;
    }
    function open(permissions: string[]) {
      usePermissionStore.setState({ permissions, isLoaded: true });
      render(
        <MemoryRouter initialEntries={['/live']}>
          <Routes>
            <Route
              path="/live"
              element={
                <PermissionRoute {...access}>
                  <Data />
                </PermissionRoute>
              }
            />
            <Route path="/admin" element={<p>Denied</p>} />
          </Routes>
        </MemoryRouter>,
      );
    }
    for (const permission of access.permissions) {
      open([permission]);
      expect(screen.getByText('Denied')).toBeTruthy();
      expect(request).not.toHaveBeenCalled();
      cleanup();
    }
    open([...access.permissions]);
    expect(screen.getByText('Data')).toBeTruthy();
    expect(screen.queryByRole('main')).toBeNull();
  },
);
