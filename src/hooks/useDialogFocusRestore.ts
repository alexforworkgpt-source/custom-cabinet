import { useRef, type RefObject } from 'react';

// Global dialogs have no Radix Trigger. Restore the control that was active
// before opening, unless it disappeared or another modal now covers it.
export function useDialogFocusRestore(trigger?: RefObject<HTMLElement | null>) {
  const previous = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus() {
      // An async trigger can lose focus when temporarily disabled.
      previous.current =
        trigger?.current ??
        (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    },
    onCloseAutoFocus(event: Event) {
      event.preventDefault();
      const target = previous.current;
      if (target?.isConnected && !target.closest('[aria-hidden="true"]')) {
        target.focus({ preventScroll: true });
      }
    },
  };
}
