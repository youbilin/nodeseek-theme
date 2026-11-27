import type { AppleUiSettings, KeywordFilterRule } from '../types/nodeseek';

declare function GM_getValue<T>(key: string, defaultValue: T): T;
declare function GM_setValue<T>(key: string, value: T): void;
declare function GM_deleteValue(key: string): void;

const SETTINGS_KEY = 'ns_apple_settings_v1';
const READ_MAP_KEY = 'ns_apple_read_map_v1';
const DRAFTS_KEY = 'ns_apple_drafts_v1';

export const DEFAULT_PRIMARY_NAV_KEYS = [
  'all',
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
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    primaryNavKeys: cleanedNavKeys.length > 0 ? cleanedNavKeys : [...DEFAULT_PRIMARY_NAV_KEYS],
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
