import type {
  AppleUiSettings,
  AutoCheckinMode,
  ExportMdMode,
  KeywordFilterRule,
  ReadingHistoryItem,
  ReportDockWidth,
  ReportRenderSize,
  ThemeMode,
} from '../types/nodeseek';
import {
  DEFAULT_ENABLED_THEME_STICKER_GROUPS,
  normalizeEnabledThemeStickerGroups,
} from './sticker-catalog';

declare function GM_getValue<T>(key: string, defaultValue: T): T;
declare function GM_setValue<T>(key: string, value: T): void;

/**
 * Configured explicitly by `configureStorageNamespace()` during bootstrap.
 * Until then the prefix is empty and every key getter throws, so a theme that
 * forgets to configure storage fails on the first read instead of silently
 * writing into another theme's namespace.
 */
let storagePrefix = '';

/**
 * Configures the GM / localStorage key namespace for a theme.
 * Must be called at startup before any storage reads/writes.
 */
export function configureStorageNamespace(prefix: string): void {
  const clean = prefix.trim();
  if (clean) storagePrefix = clean;
}

/** Current namespace, for services that build their own keys. */
export function getStorageNamespace(): string {
  if (!storagePrefix) {
    throw new Error(
      '[storage] 主题未在入口调用 configureStorageNamespace(runtime.storagePrefix)，已阻止写入共享命名空间'
    );
  }
  return storagePrefix;
}

function kSettings(): string {
  return `${getStorageNamespace()}_settings_v1`;
}
function kReadMap(): string {
  return `${getStorageNamespace()}_read_map_v1`;
}
function kDrafts(): string {
  return `${getStorageNamespace()}_drafts_v1`;
}
function kHistory(): string {
  return `${getStorageNamespace()}_history_v1`;
}
function kCheckinDate(): string {
  return `${getStorageNamespace()}_checkin_date_v1`;
}

/**
 * Reads a theme-private key under `${storagePrefix}_${suffix}` with symmetric
 * GM_getValue -> localStorage fallback.
 */
export function readNamespacedValue<T>(suffix: string, fallback: T): T {
  const clean = suffix.replace(/^_+/, '');
  return gmGet<T>(`${getStorageNamespace()}_${clean}`, fallback);
}

/**
 * Persists a theme-private key under `${storagePrefix}_${suffix}` with
 * GM_setValue -> localStorage fallback.
 */
export function writeNamespacedValue<T>(suffix: string, value: T): void {
  const clean = suffix.replace(/^_+/, '');
  gmSet(`${getStorageNamespace()}_${clean}`, value);
}

const LEGACY_V113_NAV_KEYS = ['all', 'daily', 'tech', 'info', 'review', 'trade', 'carpool'];
const LEGACY_V120_NAV_KEYS = ['all', 'hot', 'daily', 'tech', 'info', 'review', 'trade', 'carpool'];

export const DEFAULT_PRIMARY_NAV_KEYS = [
  'all',
  'hot',
  'lottery',
  'daily',
  'tech',
  'info',
  'review',
  'trade',
  'carpool',
];

export const DEFAULT_SETTINGS: AppleUiSettings = {
  enabled: true,
  theme: 'auto',
  primaryNavKeys: [...DEFAULT_PRIMARY_NAV_KEYS],
  adBlockEnabled: true,
  hidePromotionInAll: false,
  hideSoldPosts: false,
  hideReadPosts: false,
  showSignatures: false,
  autoFoldLongCode: true,
  showTopBarLevel: true,
  extendedLevelEnabled: true,
  autoCheckinEnabled: false,
  autoCheckinMode: 'random',
  defaultMdExportMode: 'op-replies',
  postSheetExpanded: false,
  postSheetSide: 'right',
  lowMemoryMode: false,
  autoSplitReportTabs: true,
  reportRenderSize: 'auto',
  reportDockWidth: 'standard',
  keywordFilters: [],
  blockedUsersLocal: [],
  nodeImageApiKey: '',
  nodeImageAutoFetchKey: true,
  nodeImageFormat: 'markdown',
  pollUnreadSeconds: 90,
  enabledThemeStickerGroups: [...DEFAULT_ENABLED_THEME_STICKER_GROUPS],
};

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function gmGet<T>(key: string, fallback: T): T {
  try {
    if (typeof GM_getValue === 'function') {
      const val = GM_getValue<T | string | undefined>(key, undefined as unknown as T);
      if (val !== undefined && val !== null) {
        if (typeof val === 'string' && typeof fallback !== 'string') {
          try {
            const parsed = JSON.parse(val) as T | null | undefined;
            if (parsed !== null && parsed !== undefined) return parsed;
          } catch {
            // fall through to raw value
          }
        }
        return val as T;
      }
    }
  } catch {
    // fallback to localStorage
  }
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as T | null | undefined;
      if (parsed !== null && parsed !== undefined) return parsed;
    }
  } catch {
    // ignore
  }
  return fallback;
}

function gmSet<T>(key: string, value: T): void {
  try {
    if (typeof GM_setValue === 'function') {
      GM_setValue(key, value);
      return;
    }
  } catch {
    // fallback
  }
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

function isExactLegacyDefaultNav(keys: string[]): boolean {
  if (keys.length === LEGACY_V113_NAV_KEYS.length && keys.every((k, i) => k === LEGACY_V113_NAV_KEYS[i])) {
    return true;
  }
  if (keys.length === LEGACY_V120_NAV_KEYS.length && keys.every((k, i) => k === LEGACY_V120_NAV_KEYS[i])) {
    return true;
  }
  return false;
}

function normalizeMdMode(v: unknown): ExportMdMode {
  if (v === 'op' || v === 'op-replies' || v === 'all') return v;
  return DEFAULT_SETTINGS.defaultMdExportMode;
}

function normalizeReportRenderSize(v: unknown): ReportRenderSize {
  if (v === 'auto' || v === 'compact' || v === 'standard' || v === 'large' || v === 'xlarge') return v;
  return DEFAULT_SETTINGS.reportRenderSize;
}

function normalizeReportDockWidth(v: unknown): ReportDockWidth {
  if (v === 'compact' || v === 'standard' || v === 'wide') return v;
  return DEFAULT_SETTINGS.reportDockWidth;
}

function normalizeTheme(v: unknown): ThemeMode {
  if (v === 'auto' || v === 'light' || v === 'dark') return v;
  return DEFAULT_SETTINGS.theme;
}

function normalizeAutoCheckinMode(v: unknown): AutoCheckinMode {
  if (v === 'random' || v === 'fixed') return v;
  return DEFAULT_SETTINGS.autoCheckinMode;
}

export function loadSettings(): AppleUiSettings {
  const rawSaved = gmGet<unknown>(kSettings(), {});
  const saved: Partial<AppleUiSettings> = isPlainRecord(rawSaved) ? (rawSaved as Partial<AppleUiSettings>) : {};
  const cleanedNavKeys = Array.isArray(saved.primaryNavKeys)
    ? Array.from(
        new Set(
          saved.primaryNavKeys
            .filter((k): k is string => typeof k === 'string')
            .map((k) => k.trim())
            .filter(Boolean)
        )
      )
    : [];

  const resolvedNavKeys =
    cleanedNavKeys.length === 0 || isExactLegacyDefaultNav(cleanedNavKeys)
      ? [...DEFAULT_PRIMARY_NAV_KEYS]
      : cleanedNavKeys;

  const pollRaw = Number(saved.pollUnreadSeconds);
  const pollUnreadSeconds = Number.isFinite(pollRaw) ? Math.max(45, Math.min(600, Math.round(pollRaw))) : DEFAULT_SETTINGS.pollUnreadSeconds;

  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    theme: normalizeTheme(saved.theme),
    autoCheckinEnabled: Boolean(saved.autoCheckinEnabled),
    autoCheckinMode: normalizeAutoCheckinMode(saved.autoCheckinMode),
    primaryNavKeys: resolvedNavKeys,
    defaultMdExportMode: normalizeMdMode(saved.defaultMdExportMode),
    postSheetSide: saved.postSheetSide === 'left' ? 'left' : 'right',
    reportRenderSize: normalizeReportRenderSize(saved.reportRenderSize),
    reportDockWidth: normalizeReportDockWidth(saved.reportDockWidth),
    nodeImageFormat: saved.nodeImageFormat === 'direct' ? 'direct' : 'markdown',
    pollUnreadSeconds,
    keywordFilters: Array.isArray(saved.keywordFilters)
      ? saved.keywordFilters.filter(
          (r): r is KeywordFilterRule => Boolean(r && typeof r === 'object' && typeof r.pattern === 'string' && r.pattern)
        )
      : [],
    blockedUsersLocal: Array.isArray(saved.blockedUsersLocal)
      ? saved.blockedUsersLocal.filter((u): u is string => typeof u === 'string')
      : [],
    enabledThemeStickerGroups: normalizeEnabledThemeStickerGroups(saved.enabledThemeStickerGroups),
  };
}

export function saveSettings(next: AppleUiSettings): void {
  gmSet(kSettings(), next);
}

/**
 * Window event dispatched by host integrations (e.g., Chrome Extension Side Panel
 * or cross-tab storage sync) when persisted settings change outside React state.
 */
export const EXTERNAL_SETTINGS_SYNC_EVENT = 'ns-ext:settings-sync';

/**
 * Subscribes a theme's root `App` to external settings updates so changes made
 * in an extension Side Panel or another tab take effect immediately (0ms, zero reload).
 */
export function subscribeExternalSettings(cb: (next: AppleUiSettings) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onSync = () => {
    try {
      cb(loadSettings());
    } catch {
      // ignore if namespace is not yet initialized
    }
  };
  window.addEventListener(EXTERNAL_SETTINGS_SYNC_EVENT, onSync);
  return () => {
    window.removeEventListener(EXTERNAL_SETTINGS_SYNC_EVENT, onSync);
  };
}

export interface ReadRecord {
  comments: number;
  ts: number;
}

const MAX_READ_RECORDS = 1200;

export function loadReadMap(): Record<string, ReadRecord> {
  const raw = gmGet<unknown>(kReadMap(), {});
  return isPlainRecord(raw) ? { ...(raw as Record<string, ReadRecord>) } : {};
}

export function markPostRead(postId: number, commentsCount: number): Record<string, ReadRecord> {
  const map = loadReadMap();
  map[String(postId)] = { comments: commentsCount, ts: Date.now() };
  const keys = Object.keys(map);
  if (keys.length > MAX_READ_RECORDS) {
    keys
      .sort((a, b) => (map[a]?.ts || 0) - (map[b]?.ts || 0))
      .slice(0, keys.length - MAX_READ_RECORDS)
      .forEach((k) => delete map[k]);
  }
  gmSet(kReadMap(), map);
  return map;
}

/* ── Reading History (Latest 80 Visited Posts) ────────────────────────────── */
const MAX_HISTORY_ITEMS = 80;

export function loadReadingHistory(): ReadingHistoryItem[] {
  const raw = gmGet<unknown>(kHistory(), []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (it): it is ReadingHistoryItem =>
      Boolean(it && typeof it === 'object' && typeof (it as ReadingHistoryItem).postId === 'number' && (it as ReadingHistoryItem).title)
  );
}

export function recordReadingHistory(item: Omit<ReadingHistoryItem, 'visitedAt'>): ReadingHistoryItem[] {
  if (!item.postId || !item.title.trim()) return loadReadingHistory();
  const prev = loadReadingHistory().filter((x) => x.postId !== item.postId);
  const next: ReadingHistoryItem[] = [
    { ...item, visitedAt: Date.now() },
    ...prev,
  ].slice(0, MAX_HISTORY_ITEMS);
  gmSet(kHistory(), next);
  return next;
}

export function clearReadingHistory(): ReadingHistoryItem[] {
  gmSet(kHistory(), []);
  return [];
}

/* ── Daily Check-in Indicator (Beijing Time UTC+8) ────────────────────────── */
export function getBeijingDateKey(now = Date.now()): string {
  const bj = new Date(now + 8 * 3600_000);
  const y = bj.getUTCFullYear();
  const m = String(bj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(bj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const checkinListeners = new Set<() => void>();

export function subscribeCheckinStatus(cb: () => void): () => void {
  checkinListeners.add(cb);
  return () => {
    checkinListeners.delete(cb);
  };
}

export function hasCheckedInToday(uid?: number): boolean {
  if (!uid) return false;
  const raw = gmGet<unknown>(kCheckinDate(), {});
  if (!isPlainRecord(raw)) return false;
  return raw[String(uid)] === getBeijingDateKey();
}

export function markCheckedInToday(uid?: number): void {
  if (!uid) return;
  const raw = gmGet<unknown>(kCheckinDate(), {});
  const map: Record<string, string> = isPlainRecord(raw) ? { ...(raw as Record<string, string>) } : {};
  map[String(uid)] = getBeijingDateKey();
  gmSet(kCheckinDate(), map);
  checkinListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore
    }
  });
}

const AUTO_CHECKIN_LOCK_KEY = 'ns_auto_checkin_lock_v1';
const AUTO_CHECKIN_LOCK_TTL_MS = 15_000;

/**
 * Cross-tab short lease lock (via localStorage) to prevent duplicate `/api/attendance`
 * requests when multiple NodeSeek tabs open simultaneously on a new Beijing day.
 */
export function tryAcquireAutoCheckinLock(uid: number, dateKey: string): boolean {
  if (!uid) return false;
  try {
    const key = `${AUTO_CHECKIN_LOCK_KEY}:${uid}`;
    const raw = localStorage.getItem(key);
    const now = Date.now();
    if (raw) {
      const parsed = JSON.parse(raw) as { date?: string; ts?: number } | null;
      if (parsed && parsed.date === dateKey && typeof parsed.ts === 'number' && now - parsed.ts < AUTO_CHECKIN_LOCK_TTL_MS) {
        return false;
      }
    }
    localStorage.setItem(key, JSON.stringify({ date: dateKey, ts: now }));
    return true;
  } catch {
    return true;
  }
}

export function releaseAutoCheckinLock(uid: number): void {
  if (!uid) return;
  try {
    localStorage.removeItem(`${AUTO_CHECKIN_LOCK_KEY}:${uid}`);
  } catch {
    // ignore
  }
}

/* ── Composer Drafts ──────────────────────────────────────────────────────── */
export function loadDraft(key: string): string {
  const raw = gmGet<unknown>(kDrafts(), {});
  if (!isPlainRecord(raw)) return '';
  const entry = raw[key] as { text?: string } | undefined;
  return typeof entry?.text === 'string' ? entry.text : '';
}

export function saveDraft(key: string, text: string): void {
  const raw = gmGet<unknown>(kDrafts(), {});
  const all: Record<string, { text: string; ts: number }> = isPlainRecord(raw)
    ? { ...(raw as Record<string, { text: string; ts: number }>) }
    : {};
  if (!text.trim()) {
    delete all[key];
  } else {
    all[key] = { text, ts: Date.now() };
    const keys = Object.keys(all);
    if (keys.length > 60) {
      keys
        .sort((a, b) => (all[a]?.ts || 0) - (all[b]?.ts || 0))
        .slice(0, keys.length - 60)
        .forEach((k) => delete all[k]);
    }
  }
  gmSet(kDrafts(), all);
}

export function clearDraft(key: string): void {
  saveDraft(key, '');
}
