import { useEffect } from 'react';

/**
 * Locks body scroll while a modal is open so the page behind it does
 * not scroll/jump on touch devices. Restores the previous value on
 * unmount (nested modals restore in LIFO order via effect cleanup).
 */
export function useBodyScrollLock(active: boolean = true): void {
  useEffect(() => {
    if (!active) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [active]);
}
