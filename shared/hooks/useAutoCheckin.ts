import { useEffect, useRef } from 'preact/hooks';
import type { AutoCheckinMode, NsUser, ToastMessage } from '../types/nodeseek';
import { apiAttendance } from '../services/nodeseek-api';
import {
  getBeijingDateKey,
  hasCheckedInToday,
  markCheckedInToday,
  releaseAutoCheckinLock,
  tryAcquireAutoCheckinLock,
} from '../services/storage';

interface UseAutoCheckinOptions {
  user: NsUser | null;
  enabled: boolean;
  autoCheckinEnabled: boolean;
  mode: AutoCheckinMode;
  onUpdateUser: (patch: Partial<NsUser>) => void;
  onToast: (text: string, tone?: ToastMessage['tone']) => void;
}

const INITIAL_DELAY_MS = 1200;
const DAY_CHECK_INTERVAL_MS = 5 * 60_000;
const FAILURE_RETRY_COOLDOWN_MS = 5 * 60_000;

/**
 * Automatically executes NodeSeek daily check-in (Beijing UTC+8) when enabled and logged in.
 * - Runs once per Beijing calendar day per UID (deduped across tabs via short localStorage lease)
 * - Re-checks automatically on tab focus / visibilitychange and across midnight transitions
 * - Updates user coin balance & broadcasts check-in status to all UI buttons immediately
 */
export function useAutoCheckin({
  user,
  enabled,
  autoCheckinEnabled,
  mode,
  onUpdateUser,
  onToast,
}: UseAutoCheckinOptions): void {
  const userRef = useRef<NsUser | null>(user);
  userRef.current = user;

  const modeRef = useRef<AutoCheckinMode>(mode);
  modeRef.current = mode;

  const onUpdateUserRef = useRef(onUpdateUser);
  onUpdateUserRef.current = onUpdateUser;

  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  const inFlightRef = useRef(false);
  const lastFailedRef = useRef<{ uid: number; dateKey: string; ts: number } | null>(null);

  const uid = user?.member_id ?? 0;

  useEffect(() => {
    if (!enabled || !autoCheckinEnabled || !uid) return;

    let cancelled = false;

    const attemptCheckin = async () => {
      if (cancelled || inFlightRef.current) return;
      const currentUser = userRef.current;
      if (!currentUser || currentUser.member_id !== uid) return;

      const todayKey = getBeijingDateKey();
      if (hasCheckedInToday(uid)) return;

      const lastFailed = lastFailedRef.current;
      if (
        lastFailed &&
        lastFailed.uid === uid &&
        lastFailed.dateKey === todayKey &&
        Date.now() - lastFailed.ts < FAILURE_RETRY_COOLDOWN_MS
      ) {
        return;
      }

      if (!tryAcquireAutoCheckinLock(uid, todayKey)) return;

      inFlightRef.current = true;
      try {
        const isRandom = modeRef.current !== 'fixed';
        const res = await apiAttendance(isRandom);
        if (cancelled) return;

        if (res.success) {
          markCheckedInToday(uid);
          lastFailedRef.current = null;
          if (typeof res.current === 'number') {
            onUpdateUserRef.current({ coin: res.current });
          } else if (typeof res.gain === 'number') {
            const latestCoin = userRef.current?.coin ?? currentUser.coin;
            onUpdateUserRef.current({ coin: latestCoin + res.gain });
          }
          const modeLabel = isRandom ? '随机' : '固定';
          const gainText = typeof res.gain === 'number' ? ` +${res.gain} 鸡腿` : '';
          onToastRef.current(
            res.message
              ? `自动签到成功：${res.message}`
              : `自动${modeLabel}签到成功${gainText}`,
            'success'
          );
        } else if (res.alreadyCheckedIn) {
          // Silently sync local check-in state so all check-in buttons reflect "今日已签"
          markCheckedInToday(uid);
          lastFailedRef.current = null;
        } else {
          lastFailedRef.current = { uid, dateKey: todayKey, ts: Date.now() };
        }
      } catch {
        lastFailedRef.current = { uid, dateKey: todayKey, ts: Date.now() };
      } finally {
        inFlightRef.current = false;
        releaseAutoCheckinLock(uid);
      }
    };

    const initTimer = window.setTimeout(() => {
      void attemptCheckin();
    }, INITIAL_DELAY_MS);

    const intervalTimer = window.setInterval(() => {
      if (!document.hidden) {
        void attemptCheckin();
      }
    }, DAY_CHECK_INTERVAL_MS);

    const onVisible = () => {
      if (!document.hidden) {
        void attemptCheckin();
      }
    };

    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
      window.clearInterval(intervalTimer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, autoCheckinEnabled, uid]);
}
