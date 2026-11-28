import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { NsUnreadCounts, NsUser } from '../types/nodeseek';
import { apiUnreadCount } from '../services/nodeseek-api';

interface UseUnreadCountsOptions {
  user: NsUser | null;
  enabled: boolean;
  pollSeconds: number;
  initialCounts?: Partial<NsUnreadCounts>;
}

const EMPTY_COUNTS: NsUnreadCounts = { message: 0, atMe: 0, reply: 0, all: 0 };

function normalizeCounts(raw?: Partial<NsUnreadCounts> | null): NsUnreadCounts {
  if (!raw) return EMPTY_COUNTS;
  const message = Math.max(0, Number(raw.message || 0));
  const atMe = Math.max(0, Number(raw.atMe || 0));
  const reply = Math.max(0, Number(raw.reply || 0));
  const computed = message + atMe + reply;
  const all = raw.all !== undefined ? Math.max(0, Number(raw.all || 0)) : computed;
  return { message, atMe, reply, all };
}

/**
 * Manages unread notification counters with:
 * - Immediate optimistic decrements (so clicking a notification updates the red badge in 0ms)
 * - Short stale-override guard (prevents cached HTML __config__ from resurrecting cleared badges)
 * - Visibility-aware conservative polling + automatic re-sync when returning to the tab
 */
export function useUnreadCounts({
  user,
  enabled,
  pollSeconds,
  initialCounts,
}: UseUnreadCountsOptions) {
  const [unreadCounts, setUnreadCounts] = useState<NsUnreadCounts>(() =>
    normalizeCounts(initialCounts)
  );
  const lastMutationTsRef = useRef(0);
  const refreshInFlightRef = useRef<Promise<void> | null>(null);

  const syncFromConfig = useCallback((counts?: Partial<NsUnreadCounts> | null) => {
    if (!counts) return;
    // Ignore potentially stale SSR HTML config right after a local mark-as-read mutation
    if (Date.now() - lastMutationTsRef.current < 8_000) return;
    setUnreadCounts(normalizeCounts(counts));
  }, []);

  const decrementUnread = useCallback(
    (channel: 'reply' | 'atMe' | 'message', delta = 1) => {
      if (delta <= 0) return;
      lastMutationTsRef.current = Date.now();
      setUnreadCounts((prev) => {
        const nextVal = Math.max(0, prev[channel] - delta);
        const next = { ...prev, [channel]: nextVal };
        next.all = Math.max(0, next.message + next.atMe + next.reply);
        return next;
      });
    },
    []
  );

  const clearChannelUnread = useCallback((channel: 'reply' | 'atMe' | 'message') => {
    lastMutationTsRef.current = Date.now();
    setUnreadCounts((prev) => {
      const next = { ...prev, [channel]: 0 };
      next.all = Math.max(0, next.message + next.atMe + next.reply);
      return next;
    });
  }, []);

  const isLoggedIn = Boolean(user?.member_id);

  const refreshUnread = useCallback(async () => {
    if (!isLoggedIn) return;
    if (refreshInFlightRef.current) return refreshInFlightRef.current;
    const startedAt = Date.now();
    const p = (async () => {
      const u = await apiUnreadCount();
      // Do not overwrite newer optimistic decrements/clears with a stale in-flight response
      if (u && lastMutationTsRef.current <= startedAt) {
        setUnreadCounts(normalizeCounts(u));
      }
    })().finally(() => {
      refreshInFlightRef.current = null;
    });
    refreshInFlightRef.current = p;
    return p;
  }, [isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn || !enabled) {
      if (!isLoggedIn) setUnreadCounts(EMPTY_COUNTS);
      return;
    }
    void refreshUnread();
    const intervalMs = Math.max(45, pollSeconds || 90) * 1000;
    const timer = window.setInterval(() => {
      if (!document.hidden) void refreshUnread();
    }, intervalMs);

    const onVisChange = () => {
      if (!document.hidden && Date.now() - lastMutationTsRef.current > 2_000) {
        void refreshUnread();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [user?.member_id, isLoggedIn, enabled, pollSeconds, refreshUnread]);

  return {
    unreadCounts,
    refreshUnread,
    decrementUnread,
    clearChannelUnread,
    syncFromConfig,
  };
}
