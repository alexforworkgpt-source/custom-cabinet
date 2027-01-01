import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../Dialog';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../Sheet';

interface ResponsiveOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  children: ReactNode;
  restoreFocusTo?: HTMLElement | null;
  centerHeader?: boolean;
  compactHeader?: boolean;
  showCloseButton?: boolean;
  fullscreen?: boolean;
  stationary?: boolean;
  contentClassName?: string;
  panelClassName?: string;
}

export const OverlayCoveredContext = createContext(false);

function useDesktopOverlay() {
  const covered = useContext(OverlayCoveredContext);
  const [desktop, setDesktop] = useState(() =>
    typeof window === 'undefined' ? true : window.matchMedia('(min-width: 768px)').matches,
  );

  useEffect(() => {
    // Swapping Sheet and Dialog remounts the lower layer and steals focus from the top one.
    if (covered) return;
    const media = window.matchMedia('(min-width: 768px)');
    const update = () => setDesktop(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [covered]);

  return desktop;
}

export function ResponsiveOverlay({
  open,
  onOpenChange,
  title,
  description,
  children,
  restoreFocusTo,
  centerHeader = false,
  compactHeader = false,
  showCloseButton = true,
  fullscreen = false,
  stationary = false,
  contentClassName,
  panelClassName,
}: ResponsiveOverlayProps) {
  const desktop = useDesktopOverlay();
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(open);

  useEffect(() => {
    if (open && restoreFocusTo) restoreFocusRef.current = restoreFocusTo;

    if (wasOpenRef.current && !open) {
      const target = restoreFocusRef.current;
      if (target?.isConnected) requestAnimationFrame(() => target.focus());
      restoreFocusRef.current = null;
    }
    wasOpenRef.current = open;
  }, [open, restoreFocusTo]);

  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          showCloseButton={showCloseButton}
          stationary={stationary}
          className={cn(
            'max-h-[90vh] max-w-4xl p-5 sm:p-6',
            panelClassName,
            compactHeader && 'flex flex-col gap-1 overflow-hidden',
            fullscreen &&
              'flex h-dvh max-h-dvh w-full max-w-none flex-col overflow-hidden rounded-none border-0 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]',
          )}
        >
          <DialogHeader className={centerHeader ? 'px-10 text-center sm:text-center' : 'pr-10'}>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className={compactHeader ? 'sr-only' : undefined}>
              {description}
            </DialogDescription>
          </DialogHeader>
          <div
            className={cn(
              'min-w-0',
              fullscreen && 'min-h-0 flex-1',
              compactHeader && 'min-h-0 flex-1 overflow-y-auto overscroll-contain',
              contentClassName,
            )}
          >
            {children}
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className={cn(
          'max-h-[calc(100dvh-env(safe-area-inset-top,0px))] rounded-t-2xl',
          panelClassName,
          fullscreen &&
            'h-[calc(100dvh-env(safe-area-inset-top,0px))] max-h-[calc(100dvh-env(safe-area-inset-top,0px))] rounded-none border-0 pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]',
        )}
        showDragHandle={!fullscreen}
        showCloseButton={showCloseButton}
        enableDragToClose={false}
        fullHeight={fullscreen || compactHeader}
        bodyClassName={compactHeader ? 'flex min-h-0 flex-col overflow-hidden pb-2' : undefined}
        stationary={stationary}
      >
        <SheetHeader className={centerHeader ? 'px-10 text-center sm:text-center' : 'pr-10'}>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription className={compactHeader ? 'sr-only' : undefined}>
            {description}
          </SheetDescription>
        </SheetHeader>
        <div
          className={cn(
            'min-w-0 pt-4',
            fullscreen && 'min-h-0 flex-1',
            compactHeader && 'min-h-0 flex-1 overflow-y-auto overscroll-contain',
            contentClassName,
          )}
        >
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
}
