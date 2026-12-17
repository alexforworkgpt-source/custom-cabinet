import { useLayoutEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';

import { cn } from '@/lib/utils';
import { usePlatform } from '@/platform';
import { HIDDEN_UNDER_KEYBOARD, useVirtualKeyboard } from '@/hooks/useVirtualKeyboard';

import { HomeIcon, TariffsIcon, ChatIcon, UserIcon } from './icons';
import type { MobileNavItem, MobileNavKey } from './mobileNavRoutes';
import { isMobileNavItemActive } from './mobileNavRoutes';

type NavIcon = React.ComponentType<{ className?: string }>;

const itemLayout =
  'flex min-w-0 flex-1 flex-col items-center justify-center rounded-full py-[10px] text-center [overflow-wrap:anywhere] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-400';

const ICONS: Record<MobileNavKey, NavIcon> = {
  dashboard: HomeIcon,
  tariffs: TariffsIcon,
  subscription: TariffsIcon,
  subscriptions: TariffsIcon,
  support: ChatIcon,
  profile: UserIcon,
};

interface MobileBottomNavProps {
  items: readonly MobileNavItem[];
  isMenuOpen?: boolean;
  reserveSpaceOnly?: boolean;
  supportUnreadCount?: number;
}

export function MobileBottomNav({
  items,
  isMenuOpen = false,
  reserveSpaceOnly = false,
  supportUnreadCount = 0,
}: MobileBottomNavProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const { haptic } = usePlatform();
  const isKeyboardOpen = useVirtualKeyboard();

  const navRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === 'undefined') return;

    const root = document.documentElement.style;
    const measure = () => {
      const height = nav.offsetHeight;
      if (height) root.setProperty('--mobile-nav-height', `${height}px`);
      else root.removeProperty('--mobile-nav-height');
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => {
      observer.disconnect();
      root.removeProperty('--mobile-nav-height');
    };
  }, []);

  const isActive = (item: MobileNavItem) =>
    isMobileNavItemActive(
      location.pathname,
      item,
      location.state?.instructionsOrigin === 'support',
    );

  const handleNavClick = () => {
    haptic.impact('light');
  };

  return (
    <nav
      ref={navRef}
      inert={reserveSpaceOnly}
      className={cn(
        'mobile-bottom-nav fixed z-50 p-[8px] [container-type:inline-size] rounded-[39px] lg:hidden',
        // Keep measuring wrapped labels while a Dashboard dialog covers the navigation.
        reserveSpaceOnly ? 'invisible' : 'transition-all duration-200',
        'border border-dark-700/30 shadow-mobile-nav',
        isKeyboardOpen || isMenuOpen ? HIDDEN_UNDER_KEYBOARD : 'opacity-100',
      )}
      style={{
        bottom: 'var(--mobile-nav-offset)',
        left: 'max(16px, env(safe-area-inset-left, 0px))',
        right: 'max(16px, env(safe-area-inset-right, 0px))',
      }}
    >
      <div className="grid grid-cols-4 [@container(max-width:16.75rem)]:grid-cols-2">
        {items.map((item) => {
          const Icon = ICONS[item.key];
          if (item.pending || item.onRetry)
            return (
              <button
                key={item.key}
                disabled={item.pending}
                onClick={item.onRetry}
                className={cn(itemLayout, 'text-xs text-dark-400')}
                aria-busy={item.pending}
              >
                <Icon className="mb-[4px] h-5 max-h-[24px] w-5 max-w-[24px]" />
                {t(item.labelKey ?? `nav.${item.key}`)}
              </button>
            );
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={handleNavClick}
              aria-current={isActive(item) ? 'page' : undefined}
              className={cn(
                itemLayout,
                'relative transition-colors duration-200',
                isActive(item) ? 'text-accent-400' : 'text-dark-400 hover:text-dark-200',
              )}
            >
              {isActive(item) && (
                <motion.div
                  layoutId="bottom-nav-active"
                  className="absolute inset-0 rounded-full bg-accent-500/15"
                  transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                />
              )}
              <Icon className="relative z-10 h-5 max-h-[24px] w-5 max-w-[24px]" />
              {item.path === '/support' && supportUnreadCount > 0 && (
                <span className="absolute right-[28%] top-1.5 z-20 min-w-4 rounded-full bg-error-500 px-1 text-center text-[10px] font-bold leading-4 text-white">
                  {Math.min(supportUnreadCount, 99)}
                </span>
              )}
              <span className="relative z-10 mt-[4px] max-w-full text-center text-xs">
                {t(item.labelKey ?? `nav.${item.key}`)}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
