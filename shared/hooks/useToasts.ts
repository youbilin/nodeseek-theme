import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { ToastMessage } from '../types/nodeseek';

export interface UseToastsOptions {
  /** Maximum concurrent visible toasts (default 3). */
  maxVisible?: number;
  /** Auto-dismiss delay in ms (default 2600). */
  durationMs?: number;
}

/**
 * Lightweight toast queue with automatic timer cleanup on unmount.
 */
export function useToasts(options: UseToastsOptions = {}) {
  const { maxVisible = 3, durationMs = 2600 } = options;
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<number, number>>(new Map());

  const dismissToast = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearToasts = useCallback(() => {
    timersRef.current.forEach((timer) => window.clearTimeout(timer));
    timersRef.current.clear();
    setToasts([]);
  }, []);

  const pushToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'default') => {
      const id = nextIdRef.current++;
      setToasts((prev) => {
        const sliced = prev.slice(-(Math.max(1, maxVisible) - 1));
        return [...sliced, { id, text, tone }];
      });
      const timer = window.setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, durationMs);
      timersRef.current.set(id, timer);
      return id;
    },
    [maxVisible, durationMs]
  );

  useEffect(() => {
    return () => {
      timersRef.current.forEach((timer) => window.clearTimeout(timer));
      timersRef.current.clear();
    };
  }, []);

  return { toasts, pushToast, dismissToast, clearToasts };
}
