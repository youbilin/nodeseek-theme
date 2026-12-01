import { useEffect, useRef } from 'preact/hooks';

export interface UseScrollTickOptions {
  /** Minimum interval between layout reads in ms (default 60). */
  intervalMs?: number;
  /** Optional scroll container element; defaults to `window`. */
  target?: HTMLElement | Window | null;
  /** Disable subscription when inactive. */
  enabled?: boolean;
}

/**
 * Timestamp-throttled scroll subscription (visibility-safe).
 *
 * Unlike `requestAnimationFrame`, throttled timers do not stall across
 * background tab switches, and a `visibilitychange` hook reconciles scroll
 * state immediately when returning to the foreground.
 */
export function useScrollTick(
  callback: () => void,
  options: number | UseScrollTickOptions = 60
): void {
  const opts: UseScrollTickOptions =
    typeof options === 'number' ? { intervalMs: options } : options;
  const { intervalMs = 60, target, enabled = true } = opts;

  const cbRef = useRef(callback);
  cbRef.current = callback;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const scrollTarget: EventTarget = target ?? window;
    let last = 0;
    let pending = 0;

    const tick = () => {
      last = performance.now();
      cbRef.current();
    };

    const onScroll = () => {
      const now = performance.now();
      const wait = intervalMs - (now - last);
      if (wait <= 0) {
        window.clearTimeout(pending);
        pending = 0;
        tick();
        return;
      }
      if (pending) return;
      pending = window.setTimeout(() => {
        pending = 0;
        tick();
      }, wait);
    };

    const onVisible = () => {
      if (!document.hidden) tick();
    };

    scrollTarget.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisible);
    tick();

    return () => {
      scrollTarget.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearTimeout(pending);
    };
  }, [intervalMs, target, enabled]);
}
