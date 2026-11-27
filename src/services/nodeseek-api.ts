import type {
  HotSortMode,
  HotTimeRange,
  LotteryFilterMode,
  NsAttendanceBoardRow,
  NsCategory,
  NsCommentItem,
  NsCreditRow,
  NsDirectMessage,
  NsFanMember,
  NsFriendItem,
  NsHotPostItem,
  NsMemberCardItem,
  NsMessageSummary,
  NsNotificationItem,
  NsPageConfig,
  NsPostDetail,
  NsPostListItem,
  NsProviderItem,
  NsRotateTopic,
  NsRulingItem,
  NsSpaceCollectionItem,
  NsSpaceCommentItem,
  NsSpaceDiscussionItem,
  NsSpaceProfile,
  NsStardustRow,
  NsTodayProgress,
  NsUnreadCounts,
  NsVoteInfo,
  SortMode,
  StickerGroup,
} from '../types/nodeseek';

import { ansiToHtml } from '../utils/rich-render';
import { seedFromSpaceProfile, seedUserBadge } from './user-badges';

/* ── Official NodeSeek Stickers ───────────────────────────────────────────── */
export const STICKER_GROUPS: StickerGroup[] = [
  {
    group: 'ac',
    cn_text: 'AC娘',
    files: [
      ...Array.from({ length: 54 }, (_, i) => `${String(i + 1).padStart(2, '0')}.png`),
      ...Array.from({ length: 40 }, (_, i) => `${1001 + i}.png`),
      ...Array.from({ length: 55 }, (_, i) => `${2001 + i}.png`),
    ],
  },
  {
    group: 'yct',
    cn_text: '洋葱头',
    files: Array.from({ length: 22 }, (_, i) => `${String(i + 1).padStart(3, '0')}.gif`),
  },
  {
    group: 'xhj',
    cn_text: '小黄鸡',
    files: [
      '001.png','002.png','003.png','004.gif','005.png','006.png','007.png','008.gif',
      '009.gif','010.gif','011.png','012.gif','013.gif','014.gif','015.gif','016.gif',
      '017.gif','018.gif','019.gif','020.gif','021.gif','022.png','023.gif','024.png',
      '025.png','026.gif','027.gif','028.gif','029.gif','030.gif','031.png','032.png',
    ],
  },
  {
    group: 'emoji',
    cn_text: 'Fluent',
    is_video: true,
    files: Array.from({ length: 49 }, (_, i) => String(i).padStart(2, '0')),
  },
];

export function stickerMarkdown(group: string, file: string): string {
  const stem = file.replace(/\.[^.]+$/, '');
  return `:${group}${stem}:`;
}

export function stickerPreviewUrl(group: string, file: string, isVideo?: boolean): string {
  if (isVideo) return `/static/image/sticker/${group}/${file}.webm`;
  return `/static/image/sticker/${group}/${file}`;
}

/* ── CSRF Token & Concurrency-limited Fetch Queue ─────────────────────────── */
export function generateCsrfToken(len = 16): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  let out = '';
  for (let i = 0; i < len; i++) out += chars[arr[i] % chars.length];
  return out;
}

const MAX_CONCURRENCY = 4;
let activeRequests = 0;
interface QueuedTask {
  run: () => void;
  cancel: () => void;
  signal?: AbortSignal;
}
const waitQueue: QueuedTask[] = [];

export function isAbortError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  if (err instanceof Error && (err.name === 'AbortError' || err.message === 'ABORTED')) return true;
  return false;
}

async function withConcurrency<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  if (activeRequests >= MAX_CONCURRENCY) {
    await new Promise<void>((resolve, reject) => {
      const task: QueuedTask = {
        run: () => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        },
        cancel: () => {
          signal?.removeEventListener('abort', onAbort);
          reject(new DOMException('Aborted', 'AbortError'));
        },
        signal,
      };
      const onAbort = () => {
        const idx = waitQueue.indexOf(task);
        if (idx >= 0) waitQueue.splice(idx, 1);
        task.cancel();
      };
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      waitQueue.push(task);
    });
  }
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  activeRequests++;
  try {
    return await fn();
  } finally {
    activeRequests--;
    while (waitQueue.length > 0) {
      const next = waitQueue.shift()!;
      if (next.signal?.aborted) {
        next.cancel();
        continue;
      }
      next.run();
      break;
    }
  }
}

/* ── Small TTL LRU Cache ──────────────────────────────────────────────────── */
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const htmlCache = new Map<string, CacheEntry<unknown>>();

function cacheGet<T>(key: string): T | null {
  const hit = htmlCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    htmlCache.delete(key);
    return null;
  }
  return hit.value as T;
}

function cacheSet<T>(key: string, value: T, ttlMs = 30_000): void {
  if (htmlCache.size > 60) {
    const oldest = htmlCache.keys().next().value;
    if (oldest) htmlCache.delete(oldest);
  }
  htmlCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function invalidateCache(prefix?: string): void {
  if (!prefix) {
    htmlCache.clear();
    return;
  }
  for (const k of htmlCache.keys()) {
    if (k.startsWith(prefix)) htmlCache.delete(k);
  }
}

/* ── Decode NodeSeek #temp-script Base64 JSON ─────────────────────────────── */
function b64DecodeUnicode(str: string): string {
  return decodeURIComponent(
    atob(str.trim())
      .split('')
      .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
      .join('')
  );
}

export function extractConfigFromDoc(doc: Document): NsPageConfig | null {
  const el = doc.getElementById('temp-script');
  if (!el || !el.textContent) return null;
  try {
    return JSON.parse(b64DecodeUnicode(el.textContent)) as NsPageConfig;
  } catch {
    return null;
  }
}

/**
 * Sandbox-safe runtime page config reader.
 * In Tampermonkey / Violentmonkey / ScriptCat with @grant, `window.__config__` is isolated
 * from the page global; reading `unsafeWindow.__config__` + `#temp-script` avoids losing login state.
 */
export function getRuntimePageConfig(): NsPageConfig {
  let fromUnsafe: NsPageConfig | undefined;
  try {
    if (typeof unsafeWindow !== 'undefined' && unsafeWindow && unsafeWindow.__config__) {
      fromUnsafe = unsafeWindow.__config__;
    }
  } catch {
    // ignore restricted sandbox access
  }

  let fromWindow: NsPageConfig | undefined;
  try {
    if (typeof window !== 'undefined' && window.__config__) {
      fromWindow = window.__config__;
    }
  } catch {
    // ignore
  }

  const fromTemp = extractConfigFromDoc(document) || undefined;
  if (!fromTemp && !fromWindow && !fromUnsafe) return {};
  return {
    ...(fromTemp || {}),
    ...(fromWindow || {}),
    ...(fromUnsafe || {}),
  };
}

/**
 * Fallback session/config hydrator for environments where unsafeWindow is unavailable
 * and NodeSeek already deleted #temp-script before the userscript ran.
 */
let fallbackConfigPromise: Promise<NsPageConfig | null> | null = null;
export async function fetchRuntimePageConfigFallback(): Promise<NsPageConfig | null> {
  if (fallbackConfigPromise) return fallbackConfigPromise;
  fallbackConfigPromise = (async () => {
    try {
      const targetUrl = `${location.pathname || '/'}${location.search || ''}`;
      const { config } = await fetchDoc(targetUrl);
      if (config) return config;
      const home = await fetchDoc('/');
      return home.config;
    } catch {
      return null;
    } finally {
      fallbackConfigPromise = null;
    }
  })();
  return fallbackConfigPromise;
}

const freshConfigListeners = new Set<(cfg: NsPageConfig) => void>();

export function subscribeFreshConfig(cb: (cfg: NsPageConfig) => void): () => void {
  freshConfigListeners.add(cb);
  return () => {
    freshConfigListeners.delete(cb);
  };
}

function emitFreshConfig(cfg: NsPageConfig | null): void {
  if (!cfg) return;
  freshConfigListeners.forEach((cb) => {
    try {
      cb(cfg);
    } catch {
      // ignore subscriber errors
    }
  });
}

async function fetchDoc(
  url: string,
  signal?: AbortSignal
): Promise<{ doc: Document; config: NsPageConfig | null; finalUrl: string }> {
  return withConcurrency(async () => {
    let res = await fetch(url, {
      credentials: 'same-origin',
      headers: { Accept: 'text/html,application/xhtml+xml' },
      signal,
    });
    // Graceful automatic retry on transient HTTP 429 rate-limit (e.g. /search cooldown)
    if (res.status === 429 && !signal?.aborted) {
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(resolve, 1400);
        const onAbort = () => {
          window.clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
      });
      res = await fetch(url, {
        credentials: 'same-origin',
        headers: { Accept: 'text/html,application/xhtml+xml' },
        signal,
      });
    }
    if (res.status === 429) {
      throw new Error('请求过于频繁，请稍候 2 秒后点击重试');
    }
    if (res.status === 403 || res.status === 503) {
      throw new Error('CF_CHALLENGE');
    }
    if (!res.ok) {
      if (res.status === 404) {
        const errHtml = await res.text().catch(() => '');
        if (errHtml.includes('设为私有') || errHtml.includes('没有阅读权限')) {
          throw new Error('本帖已被作者设为私有，您没有阅读权限');
        }
        if (errHtml.includes('等级') || errHtml.includes('权限')) {
          throw new Error('阅读权限不足，需要更高等级才能查看');
        }
      }
      throw new Error(`HTTP ${res.status}`);
    }
    const html = await res.text();
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (html.includes('cf-challenge') && !html.includes('nsk-head')) {
      throw new Error('CF_CHALLENGE');
    }
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const config = extractConfigFromDoc(doc);
    emitFreshConfig(config);
    return { doc, config, finalUrl: res.url };
  }, signal);
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  return withConcurrency(async () => {
    const res = await fetch(url, {
      credentials: 'same-origin',
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init?.headers || {}),
      },
    });
    if (res.status === 403) {
      throw new Error('请求被拒绝或需要重新验证，请刷新页面重试');
    }
    if (!res.ok) {
      throw new Error(`请求失败 (HTTP ${res.status})`);
    }
    const data = (await res.json()) as T;
    return data;
  }, init?.signal ?? undefined);
}

/* ── Parse Post List from Document ────────────────────────────────────────── */
function parseIntSafe(text: string | null | undefined): number {
  if (!text) return 0;
  const cleaned = text.replace(/[^\d]/g, '');
  return cleaned ? parseInt(cleaned, 10) : 0;
}

export function parsePostListFromDoc(doc: Document): {
  items: NsPostListItem[];
  maxPage: number;
  currentPage: number;
} {
  const items: NsPostListItem[] = [];
  const seen = new Set<number>();

  const listEls = doc.querySelectorAll('ul.post-list:not(.topic-carousel-panel) > li.post-list-item');

  listEls.forEach((li) => {
    const titleLink = li.querySelector<HTMLAnchorElement>('.post-title a[href*="/post-"]');
    if (!titleLink) return;
    const href = titleLink.getAttribute('href') || '';
    const postMatch = /\/post-(\d+)-/.exec(href);
    if (!postMatch) return;
    const postId = parseInt(postMatch[1], 10);
    if (seen.has(postId)) return;
    seen.add(postId);

    const avatarImg = li.querySelector<HTMLImageElement>('img.avatar-normal, img[data-uid]');
    const authorLink = li.querySelector<HTMLAnchorElement>('.info-author a, a[href^="/space/"]');
    const authorHref = authorLink?.getAttribute('href') || '';
    const authorUidMatch = /\/space\/(\d+)/.exec(authorHref);
    const authorUid = authorUidMatch
      ? parseInt(authorUidMatch[1], 10)
      : parseInt(avatarImg?.getAttribute('data-uid') || '0', 10);
    const authorName = (authorLink?.textContent || avatarImg?.alt || '未知用户').trim();
    const authorAvatar = avatarImg?.getAttribute('src') || (authorUid ? `/avatar/${authorUid}.png` : '');

    const viewsEl = li.querySelector('.info-views span');
    const commentsEl = li.querySelector('.info-comments-count span');
    const lastCommenterEl = li.querySelector<HTMLAnchorElement>('.info-last-commenter a');
    const lastCommenterMatch = /\/space\/(\d+)/.exec(lastCommenterEl?.getAttribute('href') || '');
    const timeLinkEl = li.querySelector<HTMLAnchorElement>('.info-last-comment-time');
    const timeEl = li.querySelector<HTMLTimeElement>('.info-last-comment-time time, time');
    const catEl = li.querySelector<HTMLAnchorElement>('a.post-category');
    const catHref = catEl?.getAttribute('href') || '';
    const catKeyMatch = /\/categories\/([^/?#]+)/.exec(catHref);

    const titleWrap = li.querySelector('.post-title');
    const titleHtml = titleWrap?.innerHTML || '';
    const isPinned =
      Boolean(titleWrap?.querySelector('[title="置顶"], .sticky, use[href="#pin"], use[href="#pushpin"]')) ||
      titleHtml.includes('置顶');
    const isAward =
      Boolean(titleWrap?.querySelector('[title="精华"], [title="推荐"], [title="推荐阅读"], use[href="#diamonds"]')) ||
      titleHtml.includes('#diamonds');

    let rankLimit: number | undefined;
    let isLocked = false;
    titleWrap?.querySelectorAll('span, div').forEach((badge) => {
      const hasLockSvg = Boolean(badge.querySelector('use[href="#lock"], use[href="#locking"]'));
      const txt = (badge.textContent || '').trim();
      const titleAttr = badge.getAttribute('title') || '';
      const rankMatch = /^(?:Lv\s*)?(\d+)$/i.exec(txt) || /Lv\s*(\d+)|(\d+)\s*级/i.exec(titleAttr);
      if (rankMatch) {
        rankLimit = parseInt(rankMatch[1] || rankMatch[2], 10);
      } else if (
        titleAttr.includes('锁定') ||
        titleAttr.toLowerCase().includes('locked') ||
        txt === '只读' ||
        (hasLockSvg && !txt)
      ) {
        isLocked = true;
      }
    });

    items.push({
      postId,
      title: (titleLink.textContent || '').trim(),
      href,
      authorUid,
      authorName,
      authorAvatar,
      views: parseIntSafe(viewsEl?.textContent),
      commentsCount: parseIntSafe(commentsEl?.textContent),
      lastCommenterName: lastCommenterEl?.textContent?.trim() || undefined,
      lastCommenterUid: lastCommenterMatch ? parseInt(lastCommenterMatch[1], 10) : undefined,
      lastActiveIso: timeEl?.getAttribute('datetime') || undefined,
      lastActiveRel: (timeEl?.textContent || '').trim(),
      lastCommentLink: timeLinkEl?.getAttribute('href') || undefined,
      categoryKey: catKeyMatch ? catKeyMatch[1] : '',
      categoryName: (catEl?.textContent || '').trim(),
      isPinned,
      isAward,
      isLocked,
      isBlocked: li.classList.contains('blocked') || li.getAttribute('data-blocked') === 'true',
      rankLimit,
    });
  });

  let maxPage = 1;
  let currentPage = 1;
  const pager = doc.querySelector('.nsk-pager');
  if (pager) {
    const curEl = pager.querySelector('.pager-cur');
    if (curEl) currentPage = parseIntSafe(curEl.textContent) || 1;
    pager.querySelectorAll('.pager-pos').forEach((el) => {
      const n = parseIntSafe(el.textContent);
      if (n > maxPage) maxPage = n;
    });
  }

  return { items, maxPage, currentPage };
}

export function buildFeedUrl(
  category: string,
  page: number,
  sort: SortMode,
  searchQuery?: string,
  searchCategory?: string
): string {
  const qs = sort === 'postTime' ? 'sortBy=postTime' : '';
  if (category === 'hot') {
    return '/#hot';
  }
  if (category === 'lottery') {
    return '/#lottery';
  }
  if (category === 'search' && searchQuery) {
    const params = new URLSearchParams({ q: searchQuery });
    if (searchCategory && searchCategory !== 'all' && searchCategory !== 'lottery') {
      params.set('category', searchCategory);
    }
    if (page > 1) params.set('page', String(page));
    if (sort === 'postTime') params.set('sortBy', 'postTime');
    return `/search?${params.toString()}`;
  }
  if (category === 'award') {
    const base = page > 1 ? `/award/page-${page}` : '/award';
    return qs ? `${base}?${qs}` : base;
  }
  if (category === 'all' || !category) {
    const base = page > 1 ? `/page-${page}` : '/';
    return qs ? `${base}?${qs}` : base;
  }
  const base = page > 1 ? `/categories/${category}/page-${page}` : `/categories/${category}`;
  return qs ? `${base}?${qs}` : base;
}

export interface FeedPageResult {
  items: NsPostListItem[];
  rotateTopics: NsRotateTopic[];
  maxPage: number;
  currentPage: number;
  categories?: NsCategory[];
}

export function peekCachedFeedPage(
  category: string,
  page: number,
  sort: SortMode,
  searchQuery?: string,
  searchCategory?: string
): FeedPageResult | null {
  const url = buildFeedUrl(category, page, sort, searchQuery, searchCategory);
  return cacheGet<FeedPageResult>(`feed:${url}`);
}

export function seedFeedCache(
  category: string,
  page: number,
  sort: SortMode,
  result: FeedPageResult,
  searchQuery?: string,
  searchCategory?: string
): void {
  const url = buildFeedUrl(category, page, sort, searchQuery, searchCategory);
  cacheSet(`feed:${url}`, result, 45_000);
}

export async function fetchFeedPage(
  category: string,
  page: number,
  sort: SortMode,
  options?: { searchQuery?: string; searchCategory?: string; force?: boolean; signal?: AbortSignal }
): Promise<FeedPageResult> {
  const url = buildFeedUrl(category, page, sort, options?.searchQuery, options?.searchCategory);
  const cacheKey = `feed:${url}`;
  if (!options?.force) {
    const cached = cacheGet<FeedPageResult>(cacheKey);
    if (cached) return cached;
  }
  const { doc, config } = await fetchDoc(url, options?.signal);
  const parsed = parsePostListFromDoc(doc);
  const res: FeedPageResult = {
    ...parsed,
    rotateTopics: config?.rotateTopics || [],
    categories: config?.allCategory,
  };
  cacheSet(cacheKey, res, 45_000);
  return res;
}

/* ── Native Multi-Page Hot / Trending Aggregator (Time-Range Aware) ───────── */
export interface HotListResult {
  items: NsHotPostItem[];
  fetchedAt: number;
  sampledCount: number;
  pages: number;
  timeRange: HotTimeRange;
  categories?: NsCategory[];
}

export const HOT_TIME_RANGE_HOURS: Record<HotTimeRange, number | null> = {
  '6h': 6,
  '24h': 24,
  '3d': 72,
  '7d': 168,
  all: null,
};

function getHotRangeSamplePlan(
  timeRange: HotTimeRange,
  category: string,
  mode: HotSortMode
): { replyPages: number[]; postPages: number[] } {
  if (mode === 'award') {
    return {
      replyPages: timeRange === '6h' || timeRange === '24h' ? [1, 2] : [1, 2, 3],
      postPages: [],
    };
  }

  const isAll = !category || category === 'all';
  if (timeRange === '6h') {
    return isAll
      ? { replyPages: [1, 2, 3], postPages: [1, 2] }
      : { replyPages: [1, 2], postPages: [1] };
  }
  if (timeRange === '24h') {
    return isAll
      ? { replyPages: [1, 2, 3, 5, 8], postPages: [1, 3, 7, 14] }
      : { replyPages: [1, 2, 3], postPages: [1, 2] };
  }
  if (timeRange === '3d') {
    return isAll
      ? { replyPages: [1, 2, 5, 10], postPages: [1, 8, 20, 38] }
      : { replyPages: [1, 2, 4, 6], postPages: [1, 3, 6] };
  }
  if (timeRange === '7d') {
    return isAll
      ? { replyPages: [1, 3, 8, 16], postPages: [1, 15, 40, 75] }
      : { replyPages: [1, 3, 6, 10], postPages: [1, 5, 10] };
  }
  // 'all' — wide recent + curated award blend for broader horizon
  return isAll
    ? { replyPages: [1, 3, 8, 18], postPages: [1, 25, 65] }
    : { replyPages: [1, 2, 5, 10], postPages: [1, 4, 10] };
}

export function computePostHeatScore(
  item: NsPostListItem,
  newestPostId: number,
  timeRange: HotTimeRange = '24h'
): number {
  const comments = Math.max(0, item.commentsCount || 0);
  const views = Math.max(0, item.views || 0);

  // Discussion velocity & depth: replies signal conversation; views add broad reach with diminishing returns
  const replyWeight = comments * 11 + Math.sqrt(comments) * 8;
  const viewWeight = Math.sqrt(views) * 2.4 + Math.min(views, 25000) * 0.015;
  const engagement = replyWeight + viewWeight;

  // Time recency decay tuned per selected timeRange (shorter window -> sharper recency boost)
  let ageHours = 12;
  if (item.lastActiveIso) {
    const ts = Date.parse(item.lastActiveIso);
    if (!Number.isNaN(ts)) {
      ageHours = Math.max(0.15, (Date.now() - ts) / 3_600_000);
    }
  }
  const decayExp =
    timeRange === '6h'
      ? 0.55
      : timeRange === '24h'
        ? 0.38
        : timeRange === '3d'
          ? 0.24
          : timeRange === '7d'
            ? 0.16
            : 0.1;
  const timeFactor = 1 / Math.pow(ageHours + 2.0, decayExp);

  // Freshness factor based on postId distance (stronger for short ranges so ancient bumped threads don't dominate)
  const idGap = Math.max(0, newestPostId - item.postId);
  const idWindow =
    timeRange === '6h'
      ? 900
      : timeRange === '24h'
        ? 3600
        : timeRange === '3d'
          ? 12000
          : timeRange === '7d'
            ? 30000
            : 120000;
  const freshnessFactor =
    idGap <= idWindow * 0.4
      ? 1.08
      : idGap <= idWindow
        ? 0.96
        : idGap <= idWindow * 2.5
          ? 0.78
          : 0.6;

  const awardBonus = item.isAward ? 1.18 : 1;
  return Math.round(engagement * timeFactor * freshnessFactor * awardBonus);
}

export function filterHotItemsByTimeRange(
  items: NsHotPostItem[],
  timeRange: HotTimeRange
): NsHotPostItem[] {
  const maxHours = HOT_TIME_RANGE_HOURS[timeRange];
  if (maxHours === null) return items;
  const cutoffMs = Date.now() - maxHours * 3_600_000;
  const matched = items.filter((it) => {
    if (!it.lastActiveIso) return true;
    const ts = Date.parse(it.lastActiveIso);
    if (Number.isNaN(ts)) return true;
    return ts >= cutoffMs;
  });
  return matched;
}

export function sortHotItems(
  items: NsHotPostItem[],
  hotSort: HotSortMode,
  filterCategory = 'all',
  timeRange: HotTimeRange = '24h'
): NsHotPostItem[] {
  let list = filterHotItemsByTimeRange(items, timeRange);
  if (hotSort === 'award') {
    list = list.filter((it) => it.isAward);
  }
  if (filterCategory && filterCategory !== 'all') {
    list = list.filter((it) => it.categoryKey === filterCategory);
  }
  const sorted = [...list].sort((a, b) => {
    if (hotSort === 'comments') {
      return b.commentsCount - a.commentsCount || b.views - a.views;
    }
    if (hotSort === 'views') {
      return b.views - a.views || b.commentsCount - a.commentsCount;
    }
    return b.heatScore - a.heatScore || b.commentsCount - a.commentsCount;
  });
  return sorted.map((it, idx) => ({ ...it, rankNo: idx + 1 }));
}

function makeHotCacheKey(category: string, timeRange: HotTimeRange, mode: HotSortMode): string {
  return `hot:${mode === 'award' ? 'award' : category || 'all'}:${timeRange}`;
}

export function peekCachedHotList(
  category = 'all',
  timeRange: HotTimeRange = '24h',
  mode: HotSortMode = 'composite'
): HotListResult | null {
  return cacheGet<HotListResult>(makeHotCacheKey(category, timeRange, mode));
}

export async function fetchHotList(options?: {
  category?: string;
  timeRange?: HotTimeRange;
  mode?: HotSortMode;
  force?: boolean;
  signal?: AbortSignal;
}): Promise<HotListResult> {
  const category = options?.category || 'all';
  const timeRange: HotTimeRange = options?.timeRange ?? '24h';
  const mode = options?.mode ?? 'composite';
  const cacheKey = makeHotCacheKey(category, timeRange, mode);

  if (!options?.force) {
    const cached = cacheGet<HotListResult>(cacheKey);
    if (cached) return cached;
  }

  const targetCat = mode === 'award' ? 'award' : category === 'all' ? 'all' : category;
  const plan = getHotRangeSamplePlan(timeRange, targetCat, mode);

  const jobs: Array<Promise<FeedPageResult | null>> = [];
  for (const p of plan.replyPages) {
    jobs.push(
      fetchFeedPage(targetCat, p, 'replyTime', { force: options?.force, signal: options?.signal }).catch((e) => {
        if (isAbortError(e)) throw e;
        return null;
      })
    );
  }
  for (const p of plan.postPages) {
    jobs.push(
      fetchFeedPage(targetCat, p, 'postTime', { force: options?.force, signal: options?.signal }).catch((e) => {
        if (isAbortError(e)) throw e;
        return null;
      })
    );
  }
  // For 'all' range in full-site mode, also include page 1 of /award so landmark posts surface naturally
  if (timeRange === 'all' && mode !== 'award' && targetCat === 'all') {
    jobs.push(
      fetchFeedPage('award', 1, 'replyTime', { force: options?.force, signal: options?.signal }).catch((e) => {
        if (isAbortError(e)) throw e;
        return null;
      })
    );
  }

  const results = await Promise.all(jobs);
  if (options?.signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const byId = new Map<number, NsPostListItem>();
  let categories: NsCategory[] | undefined;
  let newestPostId = 0;

  for (const res of results) {
    if (!res) continue;
    if (!categories && res.categories && res.categories.length > 0) {
      categories = res.categories;
    }
    for (const it of res.items) {
      if (it.postId > newestPostId) newestPostId = it.postId;
      // Exclude pinned global announcements so real trending posts occupy the top ranks
      if (it.isPinned && mode !== 'award') continue;
      const existing = byId.get(it.postId);
      if (!existing || it.commentsCount > existing.commentsCount || it.views > existing.views) {
        byId.set(it.postId, it);
      }
    }
  }

  const hotItems: NsHotPostItem[] = Array.from(byId.values()).map((it) => ({
    ...it,
    heatScore: computePostHeatScore(it, newestPostId, timeRange),
  }));
  hotItems.sort((a, b) => b.heatScore - a.heatScore || b.commentsCount - a.commentsCount);

  const out: HotListResult = {
    items: hotItems,
    fetchedAt: Date.now(),
    sampledCount: hotItems.length,
    pages: jobs.length,
    timeRange,
    categories,
  };
  cacheSet(cacheKey, out, 120_000);
  return out;
}

/* ── Dedicated Lottery (抽奖) Category Aggregator & Classifier ─────────────── */
const LOTTERY_STRONG_RX =
  /[\[【(（「『]\s*(?:[^\]】)）」』]{0,12})?(?:抽奖|福利|送鸡|送号|开奖|送福利|白嫖|免费送|抽个|抽台|抽点|抽\d+|赠送|已开奖)(?:[^\]】)）」』]{0,12})?[\]】)）」』]|(?:^|\s)(?:抽奖|开奖|抽个|抽台|抽一台|抽几台|抽\d+[台个份枚颗张套]|免费抽|福利抽|黑五抽奖|周年抽奖|节点抽奖|鸡腿抽奖)/i;

const LOTTERY_GENERAL_RX =
  /(?:抽奖|开奖|抽个|抽台|抽点|抽一台|抽几台|抽\d+\s*[台个份枚颗张套名]|送\d+\s*[台个份枚张]|免费送|福利贴|福利帖|回帖抽|评论抽|楼层抽)/i;

const LOTTERY_QUESTION_EXCLUDE_RX =
  /(?:哪里开奖|怎么抽奖|如何抽奖|抽奖工具|抽奖脚本|抽奖链接怎么|抽不到|中奖率|为什么.*抽奖|请问.*抽奖|求助.*抽奖|抽奖.*怎么|不出了\s*抽奖见新帖)/i;

const LOTTERY_ENDED_RX =
  /(?:已开奖|已结束|已抽完|已送完|已领完|已发奖|已失效|已过期|开奖完毕|抽奖结束|已兑奖|已领走|已出完)/i;

export function isLotteryPost(title: string): boolean {
  const t = (title || '').trim();
  if (!t) return false;
  if (LOTTERY_QUESTION_EXCLUDE_RX.test(t)) return false;
  return LOTTERY_STRONG_RX.test(t) || LOTTERY_GENERAL_RX.test(t);
}

export function isLotteryEnded(item: NsPostListItem): boolean {
  if (item.isLocked) return true;
  return LOTTERY_ENDED_RX.test(item.title || '');
}

export function filterLotteryItems(
  items: NsPostListItem[],
  status: LotteryFilterMode
): NsPostListItem[] {
  if (status === 'all') return items;
  if (status === 'ended') return items.filter((it) => isLotteryEnded(it));
  return items.filter((it) => !isLotteryEnded(it));
}

export async function fetchLotteryFeedPage(
  page: number,
  sort: SortMode,
  options?: { force?: boolean; signal?: AbortSignal }
): Promise<FeedPageResult> {
  const cacheKey = `feed:lottery:${sort}:p${page}`;
  if (!options?.force) {
    const cached = cacheGet<FeedPageResult>(cacheKey);
    if (cached) return cached;
  }

  // Primary source: NodeSeek's full-text /search?q=抽奖 (supports pagination up to 100 pages & sortBy=postTime)
  // On page 1, also blend recent /?sortBy=postTime page 1 so freshly posted "抽个/送鸡/福利" posts appear immediately
  const jobs: Array<Promise<FeedPageResult | null>> = [
    fetchFeedPage('search', page, sort, {
      searchQuery: '抽奖',
      force: options?.force,
      signal: options?.signal,
    }).catch((e) => {
      if (isAbortError(e)) throw e;
      return null;
    }),
  ];

  if (page === 1) {
    jobs.push(
      fetchFeedPage('all', 1, sort, {
        force: options?.force,
        signal: options?.signal,
      }).catch((e) => {
        if (isAbortError(e)) throw e;
        return null;
      })
    );
  }

  const [searchRes, recentRes] = await Promise.all(jobs);
  if (options?.signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const byId = new Map<number, NsPostListItem>();
  const addChecked = (list: NsPostListItem[] | undefined) => {
    if (!list) return;
    for (const it of list) {
      if (it.isPinned) continue;
      if (!isLotteryPost(it.title)) continue;
      const existing = byId.get(it.postId);
      if (!existing || it.commentsCount > existing.commentsCount) {
        byId.set(it.postId, it);
      }
    }
  };

  addChecked(searchRes?.items);
  addChecked(recentRes?.items);

  const merged = Array.from(byId.values()).sort((a, b) => {
    if (sort === 'postTime') {
      return b.postId - a.postId;
    }
    const ta = a.lastActiveIso ? Date.parse(a.lastActiveIso) : 0;
    const tb = b.lastActiveIso ? Date.parse(b.lastActiveIso) : 0;
    return tb - ta || b.postId - a.postId;
  });

  const out: FeedPageResult = {
    items: merged,
    rotateTopics: [],
    maxPage: searchRes?.maxPage || 1,
    currentPage: page,
    categories: searchRes?.categories || recentRes?.categories,
  };
  cacheSet(cacheKey, out, 45_000);
  return out;
}

export function peekCachedLotteryPage(page: number, sort: SortMode): FeedPageResult | null {
  return cacheGet<FeedPageResult>(`feed:lottery:${sort}:p${page}`);
}

/**
 * Fetches multiple pages of a category (up to 4) for deeper client-side fuzzy search.
 */
export async function fetchMultiPagePool(
  category: string,
  sort: SortMode,
  pages = 4,
  signal?: AbortSignal
): Promise<NsPostListItem[]> {
  if (category === 'lottery') {
    const jobs = Array.from({ length: Math.max(1, Math.min(4, pages)) }, (_, i) =>
      fetchLotteryFeedPage(i + 1, sort, { signal }).catch((e) => {
        if (isAbortError(e)) throw e;
        return null;
      })
    );
    const results = await Promise.all(jobs);
    const seen = new Set<number>();
    const out: NsPostListItem[] = [];
    for (const res of results) {
      if (!res) continue;
      for (const it of res.items) {
        if (!seen.has(it.postId)) {
          seen.add(it.postId);
          out.push(it);
        }
      }
    }
    return out;
  }
  const safeCat = category === 'hot' || category === 'search' ? 'all' : category;
  const jobs = Array.from({ length: Math.max(1, Math.min(6, pages)) }, (_, i) =>
    fetchFeedPage(safeCat, i + 1, sort, { signal }).catch((e) => {
      if (isAbortError(e)) throw e;
      return null;
    })
  );
  const results = await Promise.all(jobs);
  const seen = new Set<number>();
  const out: NsPostListItem[] = [];
  for (const res of results) {
    if (!res) continue;
    for (const it of res.items) {
      if (!seen.has(it.postId)) {
        seen.add(it.postId);
        out.push(it);
      }
    }
  }
  return out;
}

/**
 * Returns a deduplicated pool of all recently cached feed & hot posts for 0ms Spotlight fuzzy search.
 */
export function getCachedPostsPool(): NsPostListItem[] {
  const seen = new Set<number>();
  const out: NsPostListItem[] = [];
  const now = Date.now();
  for (const [key, entry] of htmlCache.entries()) {
    if (now > entry.expiresAt) continue;
    if (key.startsWith('feed:') || key.startsWith('hot:')) {
      const val = entry.value as { items?: NsPostListItem[] } | null;
      if (val && Array.isArray(val.items)) {
        for (const it of val.items) {
          if (!seen.has(it.postId)) {
            seen.add(it.postId);
            out.push(it);
          }
        }
      }
    }
  }
  return out;
}

/**
 * Fetches remaining unloaded pages of a post (for full-thread Markdown export).
 */
export async function fetchAllPostComments(
  post: NsPostDetail,
  existingComments: NsCommentItem[],
  loadedPages: number[],
  options?: { maxPages?: number; onProgress?: (done: number, total: number) => void }
): Promise<NsCommentItem[]> {
  const loadedSet = new Set(loadedPages);
  const maxPages = Math.min(post.postPageCount, options?.maxPages ?? 20);
  const missing: number[] = [];
  for (let p = 1; p <= maxPages; p++) {
    if (!loadedSet.has(p)) missing.push(p);
  }
  if (missing.length === 0) {
    return [...existingComments].sort((a, b) => a.floorIndex - b.floorIndex);
  }

  const byId = new Map<number, NsCommentItem>();
  for (const c of existingComments) byId.set(c.commentId, c);

  let done = 0;
  options?.onProgress?.(0, missing.length);

  await Promise.all(
    missing.map(async (page) => {
      try {
        const res = await fetchPostPage(post.postId, page, false);
        for (const c of res.comments) {
          if (!byId.has(c.commentId)) byId.set(c.commentId, c);
        }
      } finally {
        done++;
        options?.onProgress?.(done, missing.length);
      }
    })
  );

  return Array.from(byId.values()).sort((a, b) => a.floorIndex - b.floorIndex);
}

/* ── Parse Post Detail & Comments (+ Embedded Vote IDs) ───────────────────── */
export function extractVoteIdsFromHtml(html: string): number[] {
  const ids: number[] = [];
  const seen = new Set<number>();
  const rx = /data-href=["']nsapp:\/\/vote\?[^"']*id=(\d+)[^"']*["']/gi;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(html)) !== null) {
    const id = parseInt(m[1], 10);
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

export function parsePostDetailFromDoc(doc: Document, config: NsPageConfig | null): NsPostDetail | null {
  const pd = config?.postData;
  if (!pd) return null;

  const htmlByCommentId = new Map<number, string>();
  const htmlByFloor = new Map<number, string>();
  const voteIds: number[] = [];
  const seenVotes = new Set<number>();

  doc.querySelectorAll('.content-item').forEach((item) => {
    const cid = parseInt(item.getAttribute('data-comment-id') || '0', 10);
    const floor = parseInt(item.getAttribute('id') || '-1', 10);
    const article = item.querySelector('article.post-content');
    if (!article) return;
    const html = article.innerHTML;
    // If live page's xterm.js already mutated the DOM (direct landing on an ANSI/NodeQuality post),
    // skip copying dead xterm DOM so we cleanly render from c.markdown with our ANSI + Magic Tabs renderer!
    const mutatedByXterm = Boolean(article.querySelector('.terminal-container, .xterm'));
    if (!mutatedByXterm) {
      if (cid) htmlByCommentId.set(cid, html);
      if (floor >= 0) htmlByFloor.set(floor, html);
    }
    for (const vid of extractVoteIdsFromHtml(html)) {
      if (!seenVotes.has(vid)) {
        seenVotes.add(vid);
        voteIds.push(vid);
      }
    }
  });

  // Also scan markdown for nsapp://vote?id=... in case DOM didn't carry data-href
  for (const c of pd.comments || []) {
    const mdRx = /nsapp:\/\/vote\?[^\s)"']*id=(\d+)/gi;
    let m: RegExpExecArray | null;
    while ((m = mdRx.exec(c.markdown || '')) !== null) {
      const id = parseInt(m[1], 10);
      if (id && !seenVotes.has(id)) {
        seenVotes.add(id);
        voteIds.push(id);
      }
    }
  }

  const comments: NsCommentItem[] = (pd.comments || []).map((c) => ({
    ...c,
    html:
      htmlByCommentId.get(c.commentId) ??
      htmlByFloor.get(c.floorIndex) ??
      renderBasicMarkdown(c.markdown || ''),
  }));

  // Also seed known poster roles from PostDetail JSON into badge cache
  for (const c of pd.comments || []) {
    if (c.poster?.uid && c.poster.roles && c.poster.roles.length > 0) {
      seedUserBadge({
        uid: c.poster.uid,
        name: c.poster.name,
        roles: c.poster.roles,
      });
    }
  }

  const hasVote = voteIds.length > 0 || Boolean(doc.querySelector('.vote-wrapper, [data-vote-id], .nsk-vote'));

  return {
    postId: pd.postId,
    title: pd.title,
    category: pd.category,
    categoryWord: pd.categoryWord,
    categoryLink: pd.categoryLink,
    postPage: pd.postPage || 1,
    postPageCount: pd.postPageCount || 1,
    rank: pd.rank || 0,
    views: parseIntSafe(String(pd.views)),
    collectionCount: pd.collectionCount || 0,
    collected: Boolean(pd.collected),
    op: pd.op,
    locked: pd.locked || 0,
    award: pd.award || 0,
    comments,
    hasVote,
    voteIds,
  };
}

export function peekCachedPostPage(postId: number, page = 1): NsPostDetail | null {
  return cacheGet<NsPostDetail>(`post:${postId}:${page}`);
}

export function seedPostCache(post: NsPostDetail): void {
  cacheSet(`post:${post.postId}:${post.postPage || 1}`, post, 45_000);
}

/**
 * Gently prefetches page 1 of a post on hover so opening PostSheet feels 0ms instantaneous.
 */
const prefetchInFlight = new Set<number>();
export function prefetchPostPage(postId: number): void {
  if (!postId || prefetchInFlight.has(postId)) return;
  if (peekCachedPostPage(postId, 1)) return;
  if (activeRequests >= 2) return; // Don't compete with active user navigation
  prefetchInFlight.add(postId);
  void fetchPostPage(postId, 1, false)
    .catch(() => {
      // ignore prefetch errors silently
    })
    .finally(() => {
      prefetchInFlight.delete(postId);
    });
}

export async function fetchPostPage(
  postId: number,
  page = 1,
  force = false,
  signal?: AbortSignal
): Promise<NsPostDetail> {
  const url = `/post-${postId}-${page}`;
  const cacheKey = `post:${postId}:${page}`;
  if (!force) {
    const cached = cacheGet<NsPostDetail>(cacheKey);
    if (cached) return cached;
  }
  const { doc, config } = await fetchDoc(url, signal);
  const parsed = parsePostDetailFromDoc(doc, config);
  if (!parsed) {
    throw new Error('该帖子可能需要更高权限查看或已被删除');
  }
  cacheSet(cacheKey, parsed, 45_000);
  return parsed;
}

/* ── Vote APIs (Inline Polls in PostSheet) ────────────────────────────────── */
export async function apiVoteInfo(voteId: number): Promise<NsVoteInfo | null> {
  const res = await fetchJson<{ success: boolean; vote?: NsVoteInfo; message?: string }>(
    `/api/vote/info/${voteId}`
  );
  if (!res.success || !res.vote) return null;
  return res.vote;
}

export async function apiVoteSubmit(ids: number[]): Promise<{ success: boolean; message?: string }> {
  return fetchJson('/api/vote/voteforitem', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids }),
  });
}

/* ── Reactions & Post Actions ─────────────────────────────────────────────── */
export async function apiUpvote(commentId: number): Promise<{ success: boolean; current?: number; message?: string }> {
  return fetchJson('/api/statistics/upvote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ commentId, action: 'add' }),
  });
}

export async function apiLikeOrDislike(
  commentId: number,
  type: 'like' | 'dislike'
): Promise<{ success: boolean; current?: number; coin?: number; message?: string }> {
  return fetchJson(`/api/statistics/${type}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ commentId, action: 'add' }),
  });
}

export async function apiToggleCollection(
  postId: number,
  collected: boolean
): Promise<{ success: boolean; message?: string; postCollectionCount?: number }> {
  return fetchJson('/api/statistics/collection', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ postId, action: collected ? 'remove' : 'add' }),
  });
}

export async function apiPinComment(
  postId: number,
  commentId: number,
  pined: boolean
): Promise<{ success: boolean; message?: string }> {
  return fetchJson('/api/content/pin-comment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ postId, commentId, action: pined ? 'remove' : 'add' }),
  });
}

/* ── Content Write APIs (Comment / New Discussion / Edit) ─────────────────── */
export async function apiNewComment(
  postId: number,
  content: string
): Promise<{ success: boolean; message?: string; redirect?: string; redirectHash?: string }> {
  invalidateCache(`post:${postId}:`);
  return fetchJson('/api/content/new-comment', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'csrf-token': generateCsrfToken(16),
    },
    body: JSON.stringify({ content, mode: 'new-comment', postId }),
  });
}

export async function apiNewDiscussion(payload: {
  title: string;
  content: string;
  category: string;
  rank: number;
}): Promise<{ success: boolean; message?: string; redirect?: string; redirectHash?: string }> {
  invalidateCache('feed:');
  return fetchJson('/api/content/new-discussion', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'csrf-token': generateCsrfToken(16),
    },
    body: JSON.stringify({ ...payload, mode: 'new-discussion' }),
  });
}

export async function apiEditDiscussion(payload: {
  postId: number;
  title: string;
  content: string;
  rank: number;
}): Promise<{ success: boolean; message?: string }> {
  invalidateCache(`post:${payload.postId}:`);
  return fetchJson('/api/content/edit-discussion', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'csrf-token': generateCsrfToken(16),
    },
    body: JSON.stringify({ ...payload, mode: 'edit-discussion' }),
  });
}

export async function apiEditComment(payload: {
  commentId: number;
  content: string;
  postId: number;
}): Promise<{ success: boolean; message?: string }> {
  invalidateCache(`post:${payload.postId}:`);
  return fetchJson('/api/content/edit-comment', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'csrf-token': generateCsrfToken(16),
    },
    body: JSON.stringify({ commentId: payload.commentId, content: payload.content, mode: 'edit-comment' }),
  });
}

/* ── Inbox: Unread, Mentions, Replies, Direct Messages ────────────────────── */
export async function apiUnreadCount(): Promise<NsUnreadCounts | null> {
  try {
    const res = await fetchJson<{
      success?: boolean;
      unreadCount?: NsUnreadCounts;
      unViewedCount?: NsUnreadCounts;
      message?: number;
      atMe?: number;
      reply?: number;
      all?: number;
    }>('/api/notification/unread-count');
    const obj = res.unreadCount || res.unViewedCount;
    if (obj) {
      return {
        message: Number(obj.message || 0),
        atMe: Number(obj.atMe || 0),
        reply: Number(obj.reply || 0),
        all: Number(obj.all || 0),
      };
    }
    if (typeof res.all === 'number') {
      return {
        message: res.message || 0,
        atMe: res.atMe || 0,
        reply: res.reply || 0,
        all: res.all || 0,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function apiAtMeList(): Promise<NsNotificationItem[]> {
  const res = await fetchJson<{ success: boolean; data?: NsNotificationItem[]; message?: string }>(
    '/api/notification/at-me/list'
  );
  return res.data || [];
}

export async function apiReplyToMeList(): Promise<NsNotificationItem[]> {
  const res = await fetchJson<{ success: boolean; data?: NsNotificationItem[]; message?: string }>(
    '/api/notification/reply-to-me/list'
  );
  return res.data || [];
}

export async function apiMarkAllRead(channel: 'at-me' | 'reply-to-me' | 'message'): Promise<boolean> {
  const res = await fetchJson<{ success: boolean }>(`/api/notification/${channel}/markViewed?all=true`, {
    method: 'POST',
  });
  return Boolean(res.success);
}

export async function apiMarkOneRead(
  channel: 'at-me' | 'reply-to-me',
  id: number
): Promise<boolean> {
  try {
    const res = await fetchJson<{ success: boolean }>(`/api/notification/${channel}/markViewed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    return Boolean(res.success);
  } catch {
    return false;
  }
}

export async function apiMessageList(): Promise<NsMessageSummary[]> {
  const res = await fetchJson<{ success: boolean; msgArray?: NsMessageSummary[]; data?: NsMessageSummary[] }>(
    '/api/notification/message/list'
  );
  return res.msgArray || res.data || [];
}

export async function apiMessagesWith(uid: number): Promise<{
  talkTo?: { member_id: number; member_name: string };
  msgArray: NsDirectMessage[];
}> {
  const res = await fetchJson<{
    success: boolean;
    talkTo?: { member_id: number; member_name: string };
    msgArray?: NsDirectMessage[];
  }>(`/api/notification/message/with/${uid}`);
  return { talkTo: res.talkTo, msgArray: res.msgArray || [] };
}

export async function apiSendMessage(
  receiverUid: number,
  content: string,
  markdown = true
): Promise<{ success: boolean; message?: string }> {
  return fetchJson('/api/notification/message/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ receiverUid, content, markdown }),
  });
}

/* ── User Space, Follow, Progress, Attendance, Credit, Stardust, Blocklist ── */
export function peekCachedUserInfo(uid: number): NsSpaceProfile | null {
  return cacheGet<NsSpaceProfile>(`space:profile:${uid}`);
}

export async function apiUserInfo(uid: number, force = false): Promise<NsSpaceProfile | null> {
  const key = `space:profile:${uid}`;
  if (!force) {
    const cached = cacheGet<NsSpaceProfile>(key);
    if (cached) return cached;
  }
  const res = await fetchJson<{ success?: boolean; detail?: NsSpaceProfile; data?: NsSpaceProfile } & Partial<NsSpaceProfile>>(
    `/api/account/getInfo/${uid}?readme=1`
  );
  const p = res.detail || res.data || (res.member_id ? (res as NsSpaceProfile) : null);
  if (p) {
    cacheSet(key, p, 90_000);
    seedFromSpaceProfile(p);
  }
  return p || null;
}

export function peekCachedUserDiscussions(uid: number, page = 1): NsSpaceDiscussionItem[] | null {
  return cacheGet<NsSpaceDiscussionItem[]>(`space:disc:${uid}:${page}`);
}

export async function apiUserDiscussions(
  uid: number,
  page = 1,
  force = false
): Promise<NsSpaceDiscussionItem[]> {
  const key = `space:disc:${uid}:${page}`;
  if (!force) {
    const cached = cacheGet<NsSpaceDiscussionItem[]>(key);
    if (cached) return cached;
  }
  const res = await fetchJson<{
    success: boolean;
    discussions?: NsSpaceDiscussionItem[];
  }>(`/api/content/list-discussions?uid=${uid}&page=${page}`);
  const list = res.discussions || [];
  cacheSet(key, list, 60_000);
  return list;
}

export function peekCachedUserComments(uid: number, page = 1): NsSpaceCommentItem[] | null {
  return cacheGet<NsSpaceCommentItem[]>(`space:comm:${uid}:${page}`);
}

export async function apiUserComments(
  uid: number,
  page = 1,
  force = false
): Promise<NsSpaceCommentItem[]> {
  const key = `space:comm:${uid}:${page}`;
  if (!force) {
    const cached = cacheGet<NsSpaceCommentItem[]>(key);
    if (cached) return cached;
  }
  const res = await fetchJson<{
    success: boolean;
    comments?: NsSpaceCommentItem[];
  }>(`/api/content/list-comments?uid=${uid}&page=${page}`);
  const list = res.comments || [];
  cacheSet(key, list, 60_000);
  return list;
}

export function peekCachedUserCollections(page = 1): NsSpaceCollectionItem[] | null {
  return cacheGet<NsSpaceCollectionItem[]>(`space:col:${page}`);
}

export async function apiUserCollections(
  page = 1,
  force = false
): Promise<NsSpaceCollectionItem[]> {
  const key = `space:col:${page}`;
  if (!force) {
    const cached = cacheGet<NsSpaceCollectionItem[]>(key);
    if (cached) return cached;
  }
  const res = await fetchJson<{
    success: boolean;
    collections?: NsSpaceCollectionItem[];
  }>(`/api/statistics/list-collection?page=${page}`);
  const list = res.collections || [];
  cacheSet(key, list, 60_000);
  return list;
}

export async function apiToggleFollow(
  uid: number,
  currentlyFollowed: boolean
): Promise<{ success: boolean; message?: string }> {
  return fetchJson(currentlyFollowed ? '/api/fans/del' : '/api/fans/add', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ followed_member_id: uid }),
  });
}

export async function apiTodayProgress(): Promise<NsTodayProgress | null> {
  try {
    const res = await fetchJson<{ success: boolean } & NsTodayProgress>('/api/progress/today');
    return res.success ? res : null;
  } catch {
    return null;
  }
}

export async function apiAttendance(
  random: boolean
): Promise<{ success: boolean; message?: string; gain?: number; current?: number }> {
  return fetchJson(`/api/attendance?random=${random ? 'true' : 'false'}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function apiAttendanceBoard(page = 1): Promise<NsAttendanceBoardRow[]> {
  const res = await fetchJson<{
    success?: boolean;
    list?: NsAttendanceBoardRow[];
    data?: NsAttendanceBoardRow[];
  }>(`/api/attendance/board?page=${page}`);
  return res.list || res.data || [];
}

export async function apiCreditPage(page = 1): Promise<NsCreditRow[]> {
  const res = await fetchJson<{ success?: boolean; data?: Array<[number, number, string, string]> }>(
    `/api/account/credit/page-${page}`
  );
  return (res.data || []).map(([delta, balance, reason, createdAt]) => ({
    delta,
    balance,
    reason,
    createdAt,
  }));
}

const STARDUST_TYPE_LABELS: Record<string, string> = {
  upvote: '收到点赞',
  transfer: '星辰转账',
  system: '系统发放',
  admin: '管理调整',
  invite: '购买邀请码',
  reward: '活动奖励',
};

export async function apiStardustList(memberId: number): Promise<NsStardustRow[]> {
  const res = await fetchJson<{
    success?: boolean;
    records?: Array<Record<string, unknown>>;
    data?: Array<Record<string, unknown>>;
    list?: Array<Record<string, unknown>>;
  }>(`/api/stardust/list?member_id=${memberId}`);
  const arr = res.records || res.data || res.list || [];
  return arr.map((r, i) => {
    const type = typeof r.type === 'string' ? r.type : '';
    const amount = Number(r.diff ?? r.amount ?? r.change ?? r.delta ?? 0);
    const balance = r.result !== undefined ? Number(r.result) : r.balance !== undefined ? Number(r.balance) : undefined;
    const typeLabel = STARDUST_TYPE_LABELS[type] || (type ? type : '星辰变动');
    const reason = String(r.reason ?? r.memo ?? r.desc ?? typeLabel);
    return {
      id: Number(r.id ?? i),
      amount,
      balance,
      reason,
      type,
      peerId: r.peer_id ? Number(r.peer_id) : undefined,
      refId: r.ref_id ? Number(r.ref_id) : undefined,
      commentId: r.comment_id ? Number(r.comment_id) : undefined,
      createdAt: String(r.created_at ?? r.time ?? ''),
      raw: r,
    };
  });
}

export async function apiStardustPrepare(receiverId: number): Promise<{
  success: boolean;
  receiver_name?: string;
  message?: string;
}> {
  return fetchJson('/api/stardust/payment-prepare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ receiver_id: receiverId, origin: window.location.origin }),
  });
}

export async function apiStardustSend(
  memberId: number,
  diff: number,
  refId?: number
): Promise<{ success: boolean; message?: string }> {
  const payload: Record<string, unknown> = { member_id: memberId, diff };
  if (refId !== undefined) payload.ref_id = refId;
  return fetchJson('/api/stardust/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function apiFansList(type: 'fans' | 'follow' = 'follow'): Promise<NsFanMember[]> {
  const res = await fetchJson<{
    success?: boolean;
    memberList?: NsFanMember[];
    data?: NsFanMember[];
    list?: NsFanMember[];
  }>(`/api/fans/${type}`);
  return res.memberList || res.data || res.list || [];
}

export async function apiBlockList(): Promise<Array<{ block_member_name?: string; member_name?: string; name?: string }>> {
  try {
    const res = await fetchJson<{ success?: boolean; data?: Array<{ block_member_name?: string; member_name?: string; name?: string }> }>(
      '/api/block-list/list'
    );
    return res.data || [];
  } catch {
    return [];
  }
}

/* ── Community Pages: Ruling, Providers, Friends, Member Search ───────────── */
export async function apiRulingList(
  page = 1,
  search = ''
): Promise<{ items: NsRulingItem[]; totalPages: number; total: number }> {
  const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
  const res = await fetchJson<{ success: boolean; data?: NsRulingItem[]; total?: number; message?: string }>(
    `/api/admin/ruling/page-${page}${qs}`
  );
  if (!res.success) {
    throw new Error(res.message || '获取管理记录失败（可能需要登录）');
  }
  const total = res.total || 0;
  return {
    items: res.data || [],
    total,
    totalPages: Math.max(1, Math.min(100, Math.ceil(total / 20))),
  };
}

export async function apiRulingById(id: number): Promise<NsRulingItem[]> {
  const res = await fetchJson<{ success: boolean; data?: NsRulingItem[]; message?: string }>(
    `/api/admin/ruling/id-${id}`
  );
  if (!res.success) throw new Error(res.message || '未找到该管理记录');
  return res.data || [];
}

export function formatRulingAction(requestJson: string, categories: NsCategory[] = []): string[] {
  try {
    const t = JSON.parse(requestJson) as {
      target?: { uid?: number; id?: number };
      coin?: { reason?: string; coin_diff: number };
      stardust?: { stardust_diff: number };
      postSummary?: { title?: string; category?: string; rank?: number; locked?: boolean | number; award?: boolean | number };
      hideComment?: { status?: boolean };
      pinComment?: { status?: boolean };
      suspend?: { status?: boolean; value?: number };
    };
    const lines: string[] = [];
    if (t.coin) {
      const reason = t.coin.reason || '违规';
      if (t.coin.coin_diff === 0) {
        lines.push(`因「${reason}」`);
      } else {
        const sign = t.coin.coin_diff < 0 ? '' : '+';
        lines.push(`因「${reason}」${t.coin.coin_diff < 0 ? '被 ' : ''}${sign}${t.coin.coin_diff} 鸡腿`);
      }
    }
    if (t.stardust) {
      const sign = t.stardust.stardust_diff < 0 ? '' : '+';
      lines.push(`${sign}${t.stardust.stardust_diff} 星辰`);
    }
    if (t.postSummary) {
      if (t.postSummary.title) lines.push(`标题改为「${t.postSummary.title}」`);
      if (t.postSummary.category) {
        const cat = categories.find((c) => c.key === t.postSummary!.category);
        lines.push(`移动至「${cat?.cn_text || t.postSummary.category}」版块`);
      }
      if (t.postSummary.rank !== undefined) lines.push(`阅读权限改为 Lv${t.postSummary.rank}`);
      if (t.postSummary.locked !== undefined) lines.push(t.postSummary.locked ? '锁定帖子' : '解锁帖子');
      if (t.postSummary.award !== undefined) lines.push(t.postSummary.award ? '设为推荐阅读' : '取消推荐阅读');
    }
    if (t.hideComment) {
      const scope = t.target?.uid ? '全部' : '';
      lines.push(t.hideComment.status ? `隐藏${scope}内容` : `取消隐藏${scope}内容`);
    }
    if (t.pinComment) {
      lines.push(t.pinComment.status ? '置顶评论' : '取消置顶评论');
    }
    if (t.suspend) {
      lines.push(t.suspend.status ? `禁言 ${t.suspend.value ?? ''} 天` : '取消禁言');
    }
    return lines.length > 0 ? lines : [requestJson];
  } catch {
    return [requestJson];
  }
}

export function parseProvidersFromDoc(doc: Document): NsProviderItem[] {
  const out: NsProviderItem[] = [];
  doc.querySelectorAll('.nsk-providers .provider a').forEach((a) => {
    const href = a.getAttribute('href') || '';
    const m = /\/space\/(\d+)/.exec(href);
    const img = a.querySelector('img');
    const name = (a.getAttribute('title') || img?.getAttribute('alt') || '').trim();
    const logo = img?.getAttribute('src') || '';
    if (name || logo) {
      out.push({
        name: name || (m ? `UID ${m[1]}` : '合作商家'),
        uid: m ? parseInt(m[1], 10) : 0,
        logo,
        href,
      });
    }
  });
  return out;
}

export async function fetchProvidersPage(force = false): Promise<NsProviderItem[]> {
  const key = 'community:providers';
  if (!force) {
    const cached = cacheGet<NsProviderItem[]>(key);
    if (cached) return cached;
  }
  const { doc } = await fetchDoc('/providers');
  const items = parseProvidersFromDoc(doc);
  cacheSet(key, items, 120_000);
  return items;
}

export function parseFriendsFromDoc(doc: Document): NsFriendItem[] {
  const out: NsFriendItem[] = [];
  doc.querySelectorAll('.nsk-friends .friends-container a').forEach((a) => {
    const href = a.getAttribute('href') || '';
    const img = a.querySelector('img');
    const p = a.querySelector('p');
    const name = (p?.textContent || a.getAttribute('title') || '').trim();
    const icon = img?.getAttribute('src') || '';
    if (href && name) {
      out.push({ name, href, icon });
    }
  });
  return out;
}

export async function fetchFriendsPage(force = false): Promise<NsFriendItem[]> {
  const key = 'community:friends';
  if (!force) {
    const cached = cacheGet<NsFriendItem[]>(key);
    if (cached) return cached;
  }
  const { doc } = await fetchDoc('/friends');
  const items = parseFriendsFromDoc(doc);
  cacheSet(key, items, 120_000);
  return items;
}

export function parseMemberCardsFromDoc(doc: Document): NsMemberCardItem[] {
  const out: NsMemberCardItem[] = [];
  const seen = new Set<number>();

  doc.querySelectorAll('.member-list .user-card, .user-card-wrapper .user-card').forEach((card) => {
    const link = card.querySelector<HTMLAnchorElement>('.Username, a[href^="/space/"]');
    const href = link?.getAttribute('href') || '';
    const m = /\/space\/(\d+)/.exec(href);
    if (!m) return;
    const uid = parseInt(m[1], 10);
    if (seen.has(uid)) return;
    seen.add(uid);

    const name = (link?.textContent || '').trim() || `UID ${uid}`;
    const bioEl = card.querySelector('.user-head .menu > div');
    const bio = bioEl?.textContent?.trim() || undefined;
    const text = card.querySelector('.user-stat')?.textContent || '';

    const extractNum = (rx: RegExp): number | undefined => {
      const hit = rx.exec(text);
      return hit ? parseInt(hit[1], 10) : undefined;
    };

    out.push({
      uid,
      name,
      avatar: `/avatar/${uid}.png`,
      bio,
      rank: extractNum(/等级\s*Lv\s*(\d+)/i),
      coin: extractNum(/鸡腿\s*(\d+)/),
      stardust: extractNum(/星辰\s*(\d+)/),
      nPost: extractNum(/主题帖\s*(\d+)/),
      nComment: extractNum(/评论数\s*(\d+)/),
      fans: extractNum(/粉丝\s*(\d+)/),
    });
  });

  // Fallback for plain links
  if (out.length === 0) {
    doc.querySelectorAll<HTMLAnchorElement>('a[href^="/space/"]').forEach((a) => {
      const m = /\/space\/(\d+)/.exec(a.getAttribute('href') || '');
      if (!m) return;
      const uid = parseInt(m[1], 10);
      if (seen.has(uid)) return;
      const name = (a.textContent || a.getAttribute('title') || '').trim();
      if (!name) return;
      seen.add(uid);
      out.push({ uid, name, avatar: `/avatar/${uid}.png` });
    });
  }

  return out;
}

export async function apiSearchMemberCards(query: string, force = false): Promise<NsMemberCardItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const cacheKey = `member:find:${trimmed.toLowerCase()}`;
  if (!force) {
    const cached = cacheGet<NsMemberCardItem[]>(cacheKey);
    if (cached) return cached;
  }

  const mapList = (list: NsFanMember[]): NsMemberCardItem[] =>
    list.map((m) => {
      if (m.member_id) {
        seedUserBadge({
          uid: m.member_id,
          name: m.member_name,
          rank: m.rank,
          coin: m.coin,
        });
      }
      return {
        uid: m.member_id,
        name: m.member_name,
        avatar: `/avatar/${m.member_id}.png`,
        bio: m.bio || undefined,
        rank: m.rank,
        coin: m.coin,
        stardust: m.stardust,
        nPost: m.nPost,
        nComment: m.nComment,
        follows: m.follows,
        fans: m.fans,
        followed: Boolean(m.followed),
      };
    });

  // If landed directly on /member?q=..., native hidden #findUser-mount may have already fetched and rendered cards.
  if (location.pathname.startsWith('/member') && !force) {
    const mount = document.getElementById('findUser-mount');
    if (mount) {
      const domCards = parseMemberCardsFromDoc(document);
      if (domCards.length > 0) {
        cacheSet(cacheKey, domCards, 60_000);
        return domCards;
      }
    }
  }

  const attemptFetch = async (): Promise<NsMemberCardItem[]> => {
    const res = await fetchJson<{
      success?: boolean;
      memberList?: NsFanMember[];
      data?: NsFanMember[];
      message?: string;
    }>(`/api/account/find/${encodeURIComponent(trimmed)}`);
    const list = res.memberList || res.data || [];
    const mapped = mapList(list);
    cacheSet(cacheKey, mapped, 60_000);
    return mapped;
  };

  try {
    return await attemptFetch();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('429')) {
      // Wait briefly so native #findUser-mount finishes or rate-limit window clears
      await new Promise((r) => setTimeout(r, 1400));
      if (location.pathname.startsWith('/member')) {
        const domCards = parseMemberCardsFromDoc(document);
        if (domCards.length > 0) {
          cacheSet(cacheKey, domCards, 60_000);
          return domCards;
        }
      }
      try {
        return await attemptFetch();
      } catch {
        throw new Error('搜索用户请求过于频繁（429），请稍候几秒后点击刷新重试');
      }
    }
    throw err;
  }
}

export async function apiSearchMembers(query: string): Promise<Array<{ uid: number; name: string; avatar: string }>> {
  try {
    const cards = await apiSearchMemberCards(query);
    return cards.slice(0, 12).map((c) => ({ uid: c.uid, name: c.name, avatar: c.avatar }));
  } catch {
    return [];
  }
}

/**
 * Resolves `/member?t=username` (used by `@username` mentions in posts) to a uid without page reload.
 */
export async function resolveMemberUidByName(name: string): Promise<number | null> {
  try {
    const { finalUrl } = await fetchDoc(`/member?t=${encodeURIComponent(name)}`);
    const m = /\/space\/(\d+)/.exec(finalUrl);
    if (m) return parseInt(m[1], 10);
    const list = await apiSearchMemberCards(name);
    const exact = list.find((x) => x.name.toLowerCase() === name.toLowerCase());
    return exact?.uid ?? list[0]?.uid ?? null;
  } catch {
    return null;
  }
}

/* ── Safe Lightweight Markdown Renderer (for previews, DMs, Space comments) ─ */
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const STICKER_LOOKUP = new Map<string, { url: string; isVideo?: boolean }>();
for (const g of STICKER_GROUPS) {
  for (const f of g.files) {
    const stem = f.replace(/\.[^.]+$/, '');
    STICKER_LOOKUP.set(`${g.group}${stem}`, {
      url: stickerPreviewUrl(g.group, f, g.is_video),
      isVideo: g.is_video,
    });
  }
}

function renderMarkdownSegment(md: string): string {
  if (!md) return '';
  const codeBlocks: string[] = [];
  let text = md.replace(/\r\n/g, '\n').replace(/```([\w-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    const normLang = String(lang || 'text').toLowerCase();
    // eslint-disable-next-line no-control-regex
    if (normLang === 'ansi' || /\x1b\[[0-9;]*m/.test(code)) {
      codeBlocks.push(
        `<pre class="ns-ansi-pre ns-ansi-rendered"><code class="language-ansi">${ansiToHtml(code.replace(/\n$/, ''))}</code></pre>`
      );
    } else {
      codeBlocks.push(
        `<pre><code class="language-${escapeHtml(normLang)}">${escapeHtml(code.trimEnd())}</code></pre>`
      );
    }
    return `@@CODEBLOCK_${idx}@@`;
  });

  text = escapeHtml(text);

  text = text.replace(/^### (.+)$/gm, '<h3>$1</h3>');
  text = text.replace(/^## (.+)$/gm, '<h2>$1</h2>');
  text = text.replace(/^# (.+)$/gm, '<h1>$1</h1>');
  text = text.replace(/^&gt; ?(.+)$/gm, '<blockquote><p>$1</p></blockquote>');

  // Markdown images: ![alt](url) or ![alt](url "title")
  const imgTokens: string[] = [];
  text = text.replace(
    /!\[([^\]]*)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)(?:\s+(?:&quot;[^&]*&quot;|'[^']*'))?\)/g,
    (_, alt, src) => {
      const idx = imgTokens.length;
      imgTokens.push(`<img src="${src}" alt="${alt || 'image'}" loading="lazy" class="ns-md-img" />`);
      return `@@MDIMG_${idx}@@`;
    }
  );

  // Markdown links: [label](url) or [label](url "title") — supports nested images like [![alt](img)](href "title")!
  text = text.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)(?:\s+(?:&quot;([^&]*)&quot;|'([^']*)'))?\)/g,
    (_, label, href, title1, title2) => {
      const isInternal = href.startsWith('/') || href.includes('nodeseek.com');
      const target = isInternal ? '' : ' target="_blank" rel="noopener noreferrer"';
      const title = title1 || title2;
      const titleAttr = title ? ` title="${title}"` : '';
      return `<a href="${href}"${target}${titleAttr}>${label}</a>`;
    }
  );

  text = text.replace(/(^|[\s(>])(https?:\/\/[^\s<)"]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  text = text.replace(/@@MDIMG_(\d+)@@/g, (_, idx) => imgTokens[Number(idx)] || '');
  text = text.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
  text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');

  text = text.replace(/:([a-z]+\d+):/g, (full, key) => {
    const st = STICKER_LOOKUP.get(key);
    if (!st) return full;
    if (st.isVideo) {
      return `<video autoplay loop muted playsinline class="sticker" width="44" height="44"><source src="${st.url}" type="video/webm" /></video>`;
    }
    return `<img class="sticker" src="${st.url}" alt="${key}" loading="lazy" />`;
  });

  text = text
    .split(/\n{2,}/)
    .map((para) => {
      const trimmed = para.trim();
      if (!trimmed) return '';
      if (/^<(h[1-3]|blockquote|pre|div)|^@@CODEBLOCK_|^@@TABBLOCK_/.test(trimmed)) return trimmed;
      return `<p>${trimmed.replace(/\n/g, '<br/>')}</p>`;
    })
    .join('\n');

  text = text.replace(/@@CODEBLOCK_(\d+)@@/g, (_, idx) => codeBlocks[Number(idx)] || '');
  return text;
}

export function renderBasicMarkdown(md: string): string {
  if (!md) return '';
  const normalized = md.replace(/\r\n/g, '\n');
  const tabBlocks: string[] = [];

  // Support NodeSeek's `:::: tabs` / `::: tab-item Title` ... `:::` ... `::::` syntax (used by NodeQuality!)
  const withTabPlaceholders = normalized.replace(
    /^::::\s*tabs[ \t]*\n([\s\S]*?)^::::[ \t]*$/gm,
    (_, inner: string) => {
      const items: Array<{ title: string; body: string }> = [];
      const itemRx = /^:::\s*tab-item[ \t]+([^\n]+)\n([\s\S]*?)^:::[ \t]*$/gm;
      let m: RegExpExecArray | null;
      while ((m = itemRx.exec(inner)) !== null) {
        items.push({ title: m[1].trim(), body: m[2].trim() });
      }
      if (items.length === 0) return inner;
      const idx = tabBlocks.length;
      const html = `<div class="nsk-magic-tabs">${items
        .map(
          (it) =>
            `<div class="nsk-magic-tab-title">${escapeHtml(it.title)}</div><div class="nsk-magic-tab-body">${renderMarkdownSegment(it.body)}</div>`
        )
        .join('')}</div>`;
      tabBlocks.push(html);
      return `\n@@TABBLOCK_${idx}@@\n`;
    }
  );

  let rendered = renderMarkdownSegment(withTabPlaceholders);
  rendered = rendered.replace(/@@TABBLOCK_(\d+)@@/g, (_, idx) => tabBlocks[Number(idx)] || '');
  return rendered;
}

/* ── Time Formatting Helper ───────────────────────────────────────────────── */
export function formatRelativeTime(isoOrDate?: string, fallback?: string): string {
  if (!isoOrDate) return fallback || '';
  const ts = Date.parse(isoOrDate);
  if (Number.isNaN(ts)) return fallback || isoOrDate;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  if (diffSec < 86400 * 30) return `${Math.floor(diffSec / 86400)} 天前`;
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const nowYear = new Date().getFullYear();
  return y === nowYear ? `${m}-${day}` : `${y}-${m}-${day}`;
}

export function formatExactTime(isoOrDate?: string): string {
  if (!isoOrDate) return '';
  const ts = Date.parse(isoOrDate);
  if (Number.isNaN(ts)) return isoOrDate;
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
