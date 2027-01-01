// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { PermissionRoute } from './components/auth/PermissionRoute';
import { usePermissionStore } from './store/permissions';
import { EXPECTED } from './test/adminWritePermissions';

vi.mock('./store/auth', () => ({
  useAuthStore: (selector: (state: object) => unknown) =>
    selector({ isAuthenticated: true, isAdmin: true, isLoading: false }),
}));
vi.mock('./components/layout/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('./components/common/PageLoader', () => ({ default: () => null }));

afterEach(() => {
  cleanup();
  usePermissionStore.getState().reset();
});
for (const [path, permission] of Object.entries(EXPECTED)) {
  it(`${path} rejects read-only access including after permission revocation`, () => {
    const read = `${permission.split(':')[0]}:read`;
    function visit(permissions: string[]) {
      usePermissionStore.setState({ permissions, isLoaded: true });
      return render(
        <MemoryRouter initialEntries={[path.replace(/:\w+/, '1')]}>
          <Routes>
            <Route path="/admin" element={<div>landing</div>} />
            <Route
              path={path}
              element={
                <PermissionRoute permission={permission}>
                  <div>action</div>
                </PermissionRoute>
              }
            />
          </Routes>
        </MemoryRouter>,
      );
    }
    const denied = visit([read]);
    expect(screen.getByText('landing')).toBeTruthy();
    denied.unmount();
    visit([read, permission]);
    expect(screen.getByText('action')).toBeTruthy();
    act(() => usePermissionStore.setState({ permissions: [read] }));
    expect(screen.queryByText('action')).toBeNull();
  });
}
