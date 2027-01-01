import { Navigate, useLocation } from 'react-router';
import { useAuthStore } from '../../store/auth';
import { usePermissionStore } from '../../store/permissions';
import { saveReturnUrl } from '../../utils/token';
import PageLoader from '../common/PageLoader';
import Layout from '../layout/Layout';

interface PermissionRouteProps {
  children: React.ReactNode;
  /** Single permission to check */
  permission?: string;
  /** Multiple permissions (OR by default, AND if requireAll is true) */
  permissions?: readonly string[];
  withLayout?: boolean;
  /** When true, ALL listed permissions are required instead of ANY */
  requireAll?: boolean;
}

export function PermissionRoute({
  children,
  permission,
  permissions,
  requireAll = false,
  withLayout = true,
}: PermissionRouteProps) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isLoading = useAuthStore((state) => state.isLoading);
  const isAdmin = useAuthStore((state) => state.isAdmin);
  const location = useLocation();

  const permissionsLoaded = usePermissionStore((state) => state.isLoaded);
  const hasAccess = usePermissionStore((state) => {
    if (permission) return state.hasPermission(permission);
    if (!permissions?.length) return true;
    return requireAll
      ? state.hasAllPermissions(...permissions)
      : state.hasAnyPermission(...permissions);
  });

  // Still loading auth state, or admin but permissions not fetched yet
  if (isLoading || (isAdmin && !permissionsLoaded)) {
    return <PageLoader variant="light" />;
  }

  if (!isAuthenticated) {
    saveReturnUrl();
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  if (!hasAccess) {
    // Avoid a redirect loop on the admin landing page.
    const target = location.pathname === '/admin' ? '/' : '/admin';
    return <Navigate to={target} replace />;
  }

  return withLayout ? <Layout>{children}</Layout> : <>{children}</>;
}
