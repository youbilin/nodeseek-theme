import type {
  AppleUiSettings,
  ExportMdMode,
  KeywordFilterRule,
  ReadingHistoryItem,
} from '../types/nodeseek';

declare function GM_getValue<T>(key: string, defaultValue: T): T;
declare function GM_setValue<T>(key: string, value: T): void;
declare function GM_deleteValue(key: string): void;

const SETTINGS_KEY = 'ns_apple_settings_v1';
const READ_MAP_KEY = 'ns_apple_read_map_v1';
const DRAFTS_KEY = 'ns_apple_drafts_v1';
const HISTORY_KEY = 'ns_apple_history_v1';
const CHECKIN_DATE_KEY = 'ns_apple_checkin_date_v1';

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
  defaultMdExportMode: 'op-replies',
  postSheetExpanded: false,
  autoSplitReportTabs: true,
  keywordFilters: [],
  blockedUsersLocal: [],
  nodeImageApiKey: '',
  nodeImageAutoFetchKey: true,
  nodeImageFormat: 'markdown',
  pollUnreadSeconds: 90,
};

function gmGet<T>(key: string, fallback: T): T {
  try {
    if (typeof GM_getValue === 'function') {
      const val = GM_getValue<T | undefined>(key, undefined as unknown as T);
      if (val !== undefined && val !== null) return val;
    }
  } catch {
    // fallback to localStorage
  }
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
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

export function loadSettings(): AppleUiSettings {
  const saved = gmGet<Partial<AppleUiSettings>>(SETTINGS_KEY, {});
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

  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    primaryNavKeys: resolvedNavKeys,
    defaultMdExportMode: normalizeMdMode(saved.defaultMdExportMode),
    keywordFilters: Array.isArray(saved.keywordFilters)
      ? saved.keywordFilters.filter((r): r is KeywordFilterRule => Boolean(r && r.pattern))
      : [],
    blockedUsersLocal: Array.isArray(saved.blockedUsersLocal) ? saved.blockedUsersLocal : [],
  };
}

export function saveSettings(next: AppleUiSettings): void {
  gmSet(SETTINGS_KEY, next);
}

export interface ReadRecord {
  comments: number;
  ts: number;
}

const MAX_READ_RECORDS = 1200;

export function loadReadMap(): Record<string, ReadRecord> {
  return gmGet<Record<string, ReadRecord>>(READ_MAP_KEY, {});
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
  gmSet(READ_MAP_KEY, map);
  return map;
}

/* ── Reading History (Latest 80 Visited Posts) ────────────────────────────── */
const MAX_HISTORY_ITEMS = 80;

export function loadReadingHistory(): ReadingHistoryItem[] {
  const raw = gmGet<unknown>(HISTORY_KEY, []);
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
  gmSet(HISTORY_KEY, next);
  return next;
}

export function clearReadingHistory(): ReadingHistoryItem[] {
  gmSet(HISTORY_KEY, []);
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

export function hasCheckedInToday(uid?: number): boolean {
  if (!uid) return false;
  const map = gmGet<Record<string, string>>(CHECKIN_DATE_KEY, {});
  return map[String(uid)] === getBeijingDateKey();
}

export function markCheckedInToday(uid?: number): void {
  if (!uid) return;
  const map = gmGet<Record<string, string>>(CHECKIN_DATE_KEY, {});
  map[String(uid)] = getBeijingDateKey();
  gmSet(CHECKIN_DATE_KEY, map);
}

/* ── Composer Drafts ──────────────────────────────────────────────────────── */
export function loadDraft(key: string): string {
  const all = gmGet<Record<string, { text: string; ts: number }>>(DRAFTS_KEY, {});
  return all[key]?.text || '';
}

export function saveDraft(key: string, text: string): void {
  const all = gmGet<Record<string, { text: string; ts: number }>>(DRAFTS_KEY, {});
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
  gmSet(DRAFTS_KEY, all);
}

export function clearDraft(key: string): void {
  saveDraft(key, '');
}
