/* ==========================================================================
   Rate-Limit-Safe User Level, Role & Registration Days Cache Service
   - Captures level (`rank`, `coin`), roles, AND registration days (`joinDays`,
     `joinDateStr`) from the EXACT same `/api/account/getInfo/<uid>` payload
     (zero extra API calls!).
   - Designed for opened-post & user-profile hydration ONLY (never feed bursts):
     strict low concurrency (2 -> 1 under pressure), polite 320ms pacing,
     12h localStorage LRU cache, cross-module inflight deduplication, and
     hard exponential 429/403/503 circuit breaker (15s -> 30s -> 60s).
   - Publishes `{ days, dateStr, rank, coin }` to `window.__NS_EXT_USER_META_MAP__`
     so extension enhancements reuse 100% of cached data with zero duplicate hits.
   ========================================================================== */

import type { NsSpaceProfile, NsUser, NsUserBadgeInfo } from '../types/nodeseek';
import { computeJoinDays, formatJoinDate } from '../utils/level';
import {
  getGlobalRateLimitRemainingMs,
  isGlobalRateLimited,
  notifyGlobalRateLimit,
} from './api/client';
import { getStorageNamespace } from './storage';

export interface SharedUserMetaEntry {
  uid: number;
  name?: string;
  rank?: number;
  coin?: number;
  days?: number;
  dateStr?: string | null;
  fetchedAt: number;
}

function storageKey(): string {
  return `${getStorageNamespace()}_user_badges_v1`;
}

const CACHE_TTL_MS = 12 * 3_600_000; // 12 hours (registration dates never change)
const MAX_CACHED_USERS = 1400;
const BASE_CONCURRENCY = 2;
const BASE_INTERVAL_MS = 320;
const SHARED_META_EVENT = 'ns-ext:user-meta-seeded';

function getSharedMetaMap(): Map<number, SharedUserMetaEntry> {
  const w = window as Window & { __NS_EXT_USER_META_MAP__?: Map<number, SharedUserMetaEntry> };
  if (!w.__NS_EXT_USER_META_MAP__) {
    w.__NS_EXT_USER_META_MAP__ = new Map();
  }
  return w.__NS_EXT_USER_META_MAP__;
}

function getSharedInflightSet(): Set<number> {
  const w = window as Window & { __NS_USER_INFO_INFLIGHT__?: Set<number> };
  if (!w.__NS_USER_INFO_INFLIGHT__) {
    w.__NS_USER_INFO_INFLIGHT__ = new Set();
  }
  return w.__NS_USER_INFO_INFLIGHT__;
}

let metaBroadcastTimer: number | null = null;
function notifySharedMetaUpdated(): void {
  if (metaBroadcastTimer !== null) return;
  metaBroadcastTimer = window.setTimeout(() => {
    metaBroadcastTimer = null;
    try {
      window.dispatchEvent(new CustomEvent(SHARED_META_EVENT));
    } catch {
      // ignore
    }
  }, 80);
}

function syncToSharedMeta(info: NsUserBadgeInfo): void {
  const days = info.joinDays ?? computeJoinDays(info.createdAt) ?? undefined;
  const dateStr = info.joinDateStr ?? formatJoinDate(info.createdAt) ?? null;
  const map = getSharedMetaMap();
  const prev = map.get(info.uid);
  map.set(info.uid, {
    uid: info.uid,
    name: info.name ?? prev?.name,
    rank: info.rank,
    coin: info.coin ?? prev?.coin,
    days: days ?? prev?.days,
    dateStr: dateStr ?? prev?.dateStr ?? null,
    fetchedAt: info.fetchedAt,
  });
  notifySharedMetaUpdated();
}

const badgeMap = new Map<number, NsUserBadgeInfo>();
const uidListeners = new Map<number, Set<() => void>>();
const dirtyUids = new Set<number>();
const pendingUrgent: number[] = [];
const pendingHigh: number[] = [];
const pendingNormal: number[] = [];
const queuedSet = new Set<number>();
const cooldownUntil = new Map<number, number>();

let storeLoaded = false;
let saveTimer: number | null = null;
let notifyTimer: number | null = null;
let retryPumpTimer: number | null = null;
let activeWorkers = 0;
let globalBackoffUntil = 0;
let rateLimitStreak = 0;
let visibilityResumeBound = false;

function effectiveConcurrency(): number {
  return rateLimitStreak > 0 ? 1 : BASE_CONCURRENCY;
}

function effectiveIntervalMs(): number {
  if (rateLimitStreak >= 2) return 900;
  if (rateLimitStreak === 1) return 550;
  return BASE_INTERVAL_MS;
}

function ensureVisibilityResumeListener(): void {
  if (visibilityResumeBound || typeof document === 'undefined') return;
  visibilityResumeBound = true;
  document.addEventListener('visibilitychange', () => {
    if (
      !document.hidden &&
      (pendingUrgent.length > 0 || pendingHigh.length > 0 || pendingNormal.length > 0)
    ) {
      pumpQueue();
    }
  });
}

function setBadgeEntry(uid: number, info: NsUserBadgeInfo): void {
  if (badgeMap.has(uid)) {
    badgeMap.delete(uid);
  } else if (badgeMap.size >= MAX_CACHED_USERS) {
    const oldest = badgeMap.keys().next().value;
    if (oldest !== undefined) badgeMap.delete(oldest);
  }
  badgeMap.set(uid, info);
  syncToSharedMeta(info);
}

function loadStoreOnce(): void {
  if (storeLoaded) return;
  storeLoaded = true;
  try {
    const raw = localStorage.getItem(storageKey());
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, NsUserBadgeInfo>;
    const now = Date.now();
    for (const [k, v] of Object.entries(parsed)) {
      if (!v || typeof v.uid !== 'number') continue;
      if (now - (v.fetchedAt || 0) <= CACHE_TTL_MS * 2) {
        const createdAt = typeof v.createdAt === 'string' ? v.createdAt : undefined;
        const joinDays =
          typeof v.joinDays === 'number' && v.joinDays > 0
            ? v.joinDays
            : computeJoinDays(createdAt) ?? undefined;
        const joinDateStr =
          typeof v.joinDateStr === 'string'
            ? v.joinDateStr
            : formatJoinDate(createdAt) ?? undefined;
        const entry: NsUserBadgeInfo = {
          uid: v.uid,
          name: v.name,
          rank: Number(v.rank || 0),
          coin: typeof v.coin === 'number' ? v.coin : undefined,
          roles: Array.isArray(v.roles) ? v.roles : [],
          createdAt,
          joinDays,
          joinDateStr,
          hydrated: Boolean(v.hydrated || (typeof v.coin === 'number' && joinDays !== undefined)),
          fetchedAt: v.fetchedAt || now,
        };
        badgeMap.set(Number(k), entry);
        syncToSharedMeta(entry);
      }
    }
  } catch {
    // ignore corrupted storage
  }
}

function schedulePersist(): void {
  if (saveTimer !== null) return;
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    try {
      const entries = Array.from(badgeMap.values())
        .sort((a, b) => b.fetchedAt - a.fetchedAt)
        .slice(0, MAX_CACHED_USERS);
      const obj: Record<string, NsUserBadgeInfo> = {};
      for (const item of entries) {
        obj[String(item.uid)] = item;
      }
      localStorage.setItem(storageKey(), JSON.stringify(obj));
    } catch {
      // ignore quota errors
    }
  }, 1000);
}

function emitUpdate(uid?: number): void {
  if (uid && uid > 0) dirtyUids.add(uid);
  if (notifyTimer !== null) return;
  notifyTimer = window.setTimeout(() => {
    notifyTimer = null;
    const flushed = Array.from(dirtyUids);
    dirtyUids.clear();
    for (const u of flushed) {
      const set = uidListeners.get(u);
      if (!set) continue;
      set.forEach((cb) => {
        try {
          cb();
        } catch {
          // ignore
        }
      });
    }
  }, 55);
}

export function subscribeUserBadgeByUid(uid: number, cb: () => void): () => void {
  loadStoreOnce();
  let set = uidListeners.get(uid);
  if (!set) {
    set = new Set();
    uidListeners.set(uid, set);
  }
  set.add(cb);
  return () => {
    const cur = uidListeners.get(uid);
    if (!cur) return;
    cur.delete(cb);
    if (cur.size === 0) uidListeners.delete(uid);
  };
}

export function getCachedUserBadge(uid: number | undefined | null): NsUserBadgeInfo | null {
  if (!uid || uid <= 0) return null;
  loadStoreOnce();
  return badgeMap.get(uid) || null;
}

export function seedUserBadge(info: {
  uid: number;
  name?: string;
  rank?: number;
  coin?: number;
  roles?: Array<{ name: string; display_text: string }>;
  createdAt?: string;
  hydrated?: boolean;
}): void {
  if (!info.uid || info.uid <= 0) return;
  loadStoreOnce();
  const prev = badgeMap.get(info.uid);
  const createdAt = info.createdAt ?? prev?.createdAt;
  const joinDays = computeJoinDays(createdAt) ?? prev?.joinDays;
  const joinDateStr = formatJoinDate(createdAt) ?? prev?.joinDateStr ?? null;
  const next: NsUserBadgeInfo = {
    uid: info.uid,
    name: info.name ?? prev?.name,
    rank: typeof info.rank === 'number' ? info.rank : prev?.rank ?? 0,
    coin: typeof info.coin === 'number' ? info.coin : prev?.coin,
    roles: Array.isArray(info.roles)
      ? info.roles.map((r) => ({ name: r.name, display_text: r.display_text }))
      : prev?.roles ?? [],
    createdAt,
    joinDays,
    joinDateStr,
    hydrated: Boolean(info.hydrated ?? prev?.hydrated ?? (typeof info.coin === 'number' && joinDays !== undefined)),
    fetchedAt: Date.now(),
  };
  setBadgeEntry(info.uid, next);
  schedulePersist();
  emitUpdate(info.uid);
}

export function seedFromCurrentUser(user: NsUser | null | undefined): void {
  if (!user || !user.member_id) return;
  seedUserBadge({
    uid: user.member_id,
    name: user.member_name,
    rank: user.rank,
    coin: user.coin,
    roles: user.roles || [],
    createdAt: user.created_at,
    hydrated: Boolean(user.created_at),
  });
}

export function seedFromSpaceProfile(profile: NsSpaceProfile | null | undefined): void {
  if (!profile || !profile.member_id) return;
  seedUserBadge({
    uid: profile.member_id,
    name: profile.member_name,
    rank: profile.rank,
    coin: profile.coin,
    roles: (profile.roles || []).map((r) => ({ name: r.name, display_text: r.display_text })),
    createdAt: profile.created_at || profile.created_at_str,
    hydrated: true,
  });
}

function isFresh(uid: number): boolean {
  const hit = badgeMap.get(uid);
  if (!hit) return false;
  if (!hit.hydrated && (hit.coin === undefined || hit.joinDays === undefined)) return false;
  return Date.now() - hit.fetchedAt < CACHE_TTL_MS;
}

function scheduleRetryPump(delayMs: number): void {
  if (retryPumpTimer !== null) return;
  retryPumpTimer = window.setTimeout(() => {
    retryPumpTimer = null;
    pumpQueue();
  }, Math.max(500, delayMs));
}

function clearNonUrgentQueues(): void {
  while (pendingHigh.length > 0) {
    const u = pendingHigh.pop();
    if (u !== undefined) queuedSet.delete(u);
  }
  while (pendingNormal.length > 0) {
    const u = pendingNormal.pop();
    if (u !== undefined) queuedSet.delete(u);
  }
}

function tripRateLimitCircuitBreaker(status: number): void {
  rateLimitStreak = Math.min(4, rateLimitStreak + 1);
  // Strict exponential cooldown: 15s -> 30s -> 60s -> 90s
  const backoffMs =
    rateLimitStreak === 1
      ? 15_000
      : rateLimitStreak === 2
        ? 30_000
        : rateLimitStreak === 3
          ? 60_000
          : 90_000;
  globalBackoffUntil = Math.max(globalBackoffUntil, Date.now() + backoffMs);
  notifyGlobalRateLimit(backoffMs);
  clearNonUrgentQueues();
  // On HTTP 403 or repeated 429/503, also flush pending urgent queue so we immediately stop hammering
  if (status === 403 || rateLimitStreak >= 2) {
    while (pendingUrgent.length > 0) {
      const u = pendingUrgent.pop();
      if (u !== undefined) queuedSet.delete(u);
    }
  }
}

async function fetchOneUserBadge(uid: number): Promise<void> {
  const now = Date.now();
  const waitMs = Math.max(globalBackoffUntil - now, getGlobalRateLimitRemainingMs());
  if (waitMs > 0) {
    // Re-queue quietly and wait until cooldown finishes rather than holding a worker open
    if (!queuedSet.has(uid) && pendingUrgent.length < 30) {
      queuedSet.add(uid);
      pendingUrgent.push(uid);
    }
    scheduleRetryPump(waitMs + 150);
    return;
  }

  try {
    const res = await fetch(`/api/account/getInfo/${uid}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (res.status === 429 || res.status === 503 || res.status === 403) {
      cooldownUntil.set(uid, Date.now() + 60_000);
      tripRateLimitCircuitBreaker(res.status);
      return;
    }
    if (!res.ok) {
      cooldownUntil.set(uid, Date.now() + 120_000);
      return;
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('json')) {
      // HTML challenge / error page returned with 200
      cooldownUntil.set(uid, Date.now() + 60_000);
      tripRateLimitCircuitBreaker(403);
      return;
    }
    const json = (await res.json()) as {
      success?: boolean;
      detail?: NsSpaceProfile;
      data?: NsSpaceProfile;
    } & Partial<NsSpaceProfile>;
    const p = json.detail || json.data || (json.member_id ? (json as NsSpaceProfile) : null);
    if (p && p.member_id) {
      rateLimitStreak = 0;
      cooldownUntil.delete(uid);
      const rawDate = p.created_at || p.created_at_str;
      const joinDays = computeJoinDays(rawDate) ?? undefined;
      const joinDateStr =
        formatJoinDate(rawDate) || (p.created_at_str ? p.created_at_str.slice(0, 10) : null);
      setBadgeEntry(uid, {
        uid: p.member_id,
        name: p.member_name,
        rank: Number(p.rank || 0),
        coin: typeof p.coin === 'number' ? p.coin : undefined,
        roles: Array.isArray(p.roles)
          ? p.roles.map((r) => ({ name: r.name, display_text: r.display_text }))
          : [],
        createdAt: rawDate,
        joinDays,
        joinDateStr,
        hydrated: true,
        fetchedAt: Date.now(),
      });
      schedulePersist();
      emitUpdate(uid);
    } else {
      // Account deleted / hidden / privacy-restricted: cool down 10 min so we don't loop
      cooldownUntil.set(uid, Date.now() + 600_000);
    }
  } catch {
    cooldownUntil.set(uid, Date.now() + 45_000);
  }
}

function dequeueNextUid(): number | null {
  const now = Date.now();
  const sharedInflight = getSharedInflightSet();
  const tryPull = (arr: number[]): number | null => {
    for (let i = 0; i < arr.length; i++) {
      const uid = arr[i];
      if (isFresh(uid) || sharedInflight.has(uid)) {
        arr.splice(i, 1);
        queuedSet.delete(uid);
        i--;
        continue;
      }
      const cd = cooldownUntil.get(uid) || 0;
      if (cd > now) continue;
      if (cd > 0) cooldownUntil.delete(uid);
      arr.splice(i, 1);
      queuedSet.delete(uid);
      return uid;
    }
    return null;
  };
  return tryPull(pendingUrgent) ?? tryPull(pendingHigh) ?? tryPull(pendingNormal);
}

function pumpQueue(): void {
  if (typeof document !== 'undefined' && document.hidden) {
    ensureVisibilityResumeListener();
    return;
  }
  const waitMs = Math.max(globalBackoffUntil - Date.now(), getGlobalRateLimitRemainingMs());
  if (waitMs > 0) {
    if (pendingUrgent.length > 0 || pendingHigh.length > 0 || pendingNormal.length > 0) {
      scheduleRetryPump(waitMs + 150);
    }
    return;
  }

  const maxWorkers = effectiveConcurrency();
  const sharedInflight = getSharedInflightSet();

  while (activeWorkers < maxWorkers) {
    const uid = dequeueNextUid();
    if (uid === null) break;
    activeWorkers++;
    sharedInflight.add(uid);
    void (async () => {
      try {
        await fetchOneUserBadge(uid);
      } finally {
        sharedInflight.delete(uid);
        await new Promise((r) => window.setTimeout(r, effectiveIntervalMs()));
        activeWorkers = Math.max(0, activeWorkers - 1);
        pumpQueue();
      }
    })();
  }
}

function removeFromArray(arr: number[], uid: number): void {
  const idx = arr.indexOf(uid);
  if (idx >= 0) arr.splice(idx, 1);
}

/**
 * Queues a bounded list of user UIDs to hydrate their level, role titles & join days.
 * Intended ONLY for opened posts (OP + visible/current-page commenters) and profiles.
 */
export function requestUserBadges(
  uids: Iterable<number>,
  priority: 'urgent' | 'high' | 'normal' = 'normal'
): void {
  loadStoreOnce();
  if (isGlobalRateLimited() && priority !== 'urgent') return;

  const now = Date.now();
  const sharedInflight = getSharedInflightSet();
  let added = false;

  // Hard cap per batch to prevent a gigantic multi-page thread from ever flooding the queue
  const list = Array.from(uids).slice(0, 32);

  if (priority === 'urgent') {
    for (let i = list.length - 1; i >= 0; i--) {
      const uid = Number(list[i]);
      if (!uid || uid <= 0 || isFresh(uid) || sharedInflight.has(uid)) continue;
      const cd = cooldownUntil.get(uid);
      if (cd && cd > now) continue;
      if (queuedSet.has(uid)) {
        removeFromArray(pendingNormal, uid);
        removeFromArray(pendingHigh, uid);
        removeFromArray(pendingUrgent, uid);
      }
      queuedSet.add(uid);
      pendingUrgent.unshift(uid);
      added = true;
    }
  } else if (priority === 'high') {
    for (let i = list.length - 1; i >= 0; i--) {
      const uid = Number(list[i]);
      if (!uid || uid <= 0 || isFresh(uid) || sharedInflight.has(uid)) continue;
      const cd = cooldownUntil.get(uid);
      if (cd && cd > now) continue;
      if (queuedSet.has(uid)) {
        if (pendingUrgent.includes(uid)) continue;
        removeFromArray(pendingNormal, uid);
        removeFromArray(pendingHigh, uid);
      }
      queuedSet.add(uid);
      pendingHigh.unshift(uid);
      added = true;
    }
  } else {
    for (const raw of list) {
      const uid = Number(raw);
      if (!uid || uid <= 0 || isFresh(uid) || sharedInflight.has(uid)) continue;
      const cd = cooldownUntil.get(uid);
      if (cd && cd > now) continue;
      if (queuedSet.has(uid)) continue;
      queuedSet.add(uid);
      pendingNormal.push(uid);
      added = true;
    }
  }

  while (pendingUrgent.length > 36) {
    const dropped = pendingUrgent.pop();
    if (dropped !== undefined) queuedSet.delete(dropped);
  }
  while (pendingHigh.length > 24) {
    const dropped = pendingHigh.pop();
    if (dropped !== undefined) queuedSet.delete(dropped);
  }
  while (pendingNormal.length > 20) {
    const dropped = pendingNormal.pop();
    if (dropped !== undefined) queuedSet.delete(dropped);
  }
  if (cooldownUntil.size > 240) {
    for (const [k, exp] of cooldownUntil) {
      if (exp <= now) cooldownUntil.delete(k);
    }
  }

  if (added) pumpQueue();
}

/**
 * Returns semantic CSS class variant for official NodeSeek role names.
 */
export function getRoleTagClass(roleName: string): string {
  const n = (roleName || '').toLowerCase();
  if (n === 'creater' || n === 'creator') return 'is-creater';
  if (n === 'admin') return 'is-admin';
  if (n === 'dev') return 'is-dev';
  if (n === 'provider' || n === 'ai-service' || n === 'isp-service' || n === 'agency') return 'is-provider';
  if (n === 'partner' || n === 'channel-owner' || n === 'blog-owner') return 'is-partner';
  if (n === 'arrange') return 'is-arrange';
  if (n === 'recycler') return 'is-recycler';
  if (n === 'fraud' || n === 'banned' || n === 'suspend') return 'is-warn';
  return 'is-role-default';
}
