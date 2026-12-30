import { OverlayCoveredContext } from '@/components/primitives/ResponsiveOverlay';
import { useBlockingStore } from '@/store/blocking';
import { useSuccessNotification } from '@/store/successNotification';
import { AppShell } from './AppShell';
import { MobileNavigationProvider } from './AppShell/MobileNavigation';

interface LayoutProps {
  children: React.ReactNode;
}

/**
 * Main layout component that wraps all pages.
 * Uses the new AppShell system with:
 * - Desktop sidebar navigation
 * - Mobile bottom navigation
 * - Command palette (⌘K)
 * - Platform-aware features (Telegram integration)
 */
export default function Layout({ children }: LayoutProps) {
  const blocked = useBlockingStore((state) => state.blockingType !== null);
  const notificationOpen = useSuccessNotification((state) => state.isOpen);

  return (
    <MobileNavigationProvider>
      <OverlayCoveredContext.Provider value={blocked || notificationOpen}>
        <AppShell>{children}</AppShell>
      </OverlayCoveredContext.Provider>
    </MobileNavigationProvider>
  );
}
