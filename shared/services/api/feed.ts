import type {
  HotSortMode,
  HotTimeRange,
  LotteryFilterMode,
  NsCategory,
  NsHotPostItem,
  NsPostListItem,
  NsRotateTopic,
  SortMode,
} from '../../types/nodeseek';
import {
  cacheGet,
  cacheSet,
  dedupeInflight,
  fetchDoc,
  getCacheEntries,
  isAbortError,
  isGlobalRateLimited,
  parseIntSafe,
} from './client';

export interface FeedPageResult {
  items: NsPostListItem[];
  rotateTopics: NsRotateTopic[];
  maxPage: number;
  currentPage: number;
  categories?: NsCategory[];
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
    const isPinned = Boolean(
      titleWrap?.querySelector('[title="置顶"], .sticky, .pined, use[href="#pin"], use[href="#pushpin"]')
    );
    const isAward = Boolean(
      titleWrap?.querySelector(
        '[title="精华"], [title="推荐"], [title="推荐阅读"], use[href="#diamonds"], use[xlink\\:href="#diamonds"]'
      )
    );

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

  // Ensure genuine pinned posts always stay grouped at the top (preserving relative order)
  const pinnedItems: NsPostListItem[] = [];
  const normalItems: NsPostListItem[] = [];
  for (const it of items) {
    if (it.isPinned) pinnedItems.push(it);
    else normalItems.push(it);
  }
  const orderedItems = pinnedItems.length > 0 ? [...pinnedItems, ...normalItems] : items;

  return { items: orderedItems, maxPage, currentPage };
}

export function buildFeedUrl(
  category: string,
  page: number,
  sort: SortMode,
  searchQuery?: string,
  searchCategory?: string
): string {
  const qs = sort === 'postTime' ? 'sortBy=postTime' : '';
  if (category === 'hot') return '/#hot';
  if (category === 'lottery') return '/#lottery';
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
  return dedupeInflight(
    cacheKey,
    async () => {
      const { doc, config } = await fetchDoc(url, options?.signal);
      const parsed = parsePostListFromDoc(doc);
      const res: FeedPageResult = {
        ...parsed,
        rotateTopics: config?.rotateTopics || [],
        categories: config?.allCategory,
      };
      cacheSet(cacheKey, res, 45_000);
      return res;
    },
    { signal: options?.signal, bypass: options?.force }
  );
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
    return isAll ? { replyPages: [1, 2, 3], postPages: [1, 2] } : { replyPages: [1, 2], postPages: [1] };
  }
  if (timeRange === '24h') {
    return isAll ? { replyPages: [1, 2, 3, 5, 8], postPages: [1, 3, 7, 14] } : { replyPages: [1, 2, 3], postPages: [1, 2] };
  }
  if (timeRange === '3d') {
    return isAll ? { replyPages: [1, 2, 5, 10], postPages: [1, 8, 20, 38] } : { replyPages: [1, 2, 4, 6], postPages: [1, 3, 6] };
  }
  if (timeRange === '7d') {
    return isAll ? { replyPages: [1, 3, 8, 16], postPages: [1, 15, 40, 75] } : { replyPages: [1, 3, 6, 10], postPages: [1, 5, 10] };
  }
  return isAll ? { replyPages: [1, 3, 8, 18], postPages: [1, 25, 65] } : { replyPages: [1, 2, 5, 10], postPages: [1, 4, 10] };
}

export function computePostHeatScore(
  item: NsPostListItem,
  newestPostId: number,
  timeRange: HotTimeRange = '24h'
): number {
  const comments = Math.max(0, item.commentsCount || 0);
  const views = Math.max(0, item.views || 0);
  const replyWeight = comments * 11 + Math.sqrt(comments) * 8;
  const viewWeight = Math.sqrt(views) * 2.4 + Math.min(views, 25000) * 0.015;
  const engagement = replyWeight + viewWeight;

  let ageHours = 12;
  if (item.lastActiveIso) {
    const ts = Date.parse(item.lastActiveIso);
    if (!Number.isNaN(ts)) {
      ageHours = Math.max(0.15, (Date.now() - ts) / 3_600_000);
    }
  }
  const decayExp =
    timeRange === '6h' ? 0.55 : timeRange === '24h' ? 0.38 : timeRange === '3d' ? 0.24 : timeRange === '7d' ? 0.16 : 0.1;
  const timeFactor = 1 / Math.pow(ageHours + 2.0, decayExp);

  const idGap = Math.max(0, newestPostId - item.postId);
  const idWindow =
    timeRange === '6h' ? 900 : timeRange === '24h' ? 3600 : timeRange === '3d' ? 12000 : timeRange === '7d' ? 30000 : 120000;
  const freshnessFactor =
    idGap <= idWindow * 0.4 ? 1.08 : idGap <= idWindow ? 0.96 : idGap <= idWindow * 2.5 ? 0.78 : 0.6;

  const awardBonus = item.isAward ? 1.18 : 1;
  return Math.round(engagement * timeFactor * freshnessFactor * awardBonus);
}

export function filterHotItemsByTimeRange(items: NsHotPostItem[], timeRange: HotTimeRange): NsHotPostItem[] {
  const maxHours = HOT_TIME_RANGE_HOURS[timeRange];
  if (maxHours === null) return items;
  const cutoffMs = Date.now() - maxHours * 3_600_000;
  return items.filter((it) => {
    if (!it.lastActiveIso) return true;
    const ts = Date.parse(it.lastActiveIso);
    return Number.isNaN(ts) || ts >= cutoffMs;
  });
}

export function sortHotItems(
  items: NsHotPostItem[],
  hotSort: HotSortMode,
  filterCategory = 'all',
  timeRange: HotTimeRange = '24h'
): NsHotPostItem[] {
  let list = filterHotItemsByTimeRange(items, timeRange);
  if (hotSort === 'award') list = list.filter((it) => it.isAward);
  if (filterCategory && filterCategory !== 'all') list = list.filter((it) => it.categoryKey === filterCategory);
  const sorted = [...list].sort((a, b) => {
    if (hotSort === 'comments') return b.commentsCount - a.commentsCount || b.views - a.views;
    if (hotSort === 'views') return b.views - a.views || b.commentsCount - a.commentsCount;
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

  return dedupeInflight(
    cacheKey,
    async () => {
      const targetCat = mode === 'award' ? 'award' : category === 'all' ? 'all' : category;
      const plan = getHotRangeSamplePlan(timeRange, targetCat, mode);

      const tasks: Array<() => Promise<FeedPageResult | null>> = [];
      for (const p of plan.replyPages) {
        tasks.push(() =>
          fetchFeedPage(targetCat, p, 'replyTime', { force: options?.force, signal: options?.signal }).catch((e) => {
            if (isAbortError(e)) throw e;
            return null;
          })
        );
      }
      for (const p of plan.postPages) {
        tasks.push(() =>
          fetchFeedPage(targetCat, p, 'postTime', { force: options?.force, signal: options?.signal }).catch((e) => {
            if (isAbortError(e)) throw e;
            return null;
          })
        );
      }
      if (timeRange === 'all' && mode !== 'award' && targetCat === 'all') {
        tasks.push(() =>
          fetchFeedPage('award', 1, 'replyTime', { force: options?.force, signal: options?.signal }).catch((e) => {
            if (isAbortError(e)) throw e;
            return null;
          })
        );
      }

      // Run in polite small batches (2 at a time + 180ms gap) and abort early if rate-limited
      const results: Array<FeedPageResult | null> = [];
      for (let i = 0; i < tasks.length; i += 2) {
        if (options?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        if (i > 0) {
          if (isGlobalRateLimited()) break;
          await new Promise((r) => window.setTimeout(r, 180));
        }
        const slice = tasks.slice(i, i + 2);
        const batchRes = await Promise.all(slice.map((fn) => fn()));
        results.push(...batchRes);
      }
      if (options?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

      const byId = new Map<number, NsPostListItem>();
      let categories: NsCategory[] | undefined;
      let newestPostId = 0;

      for (const res of results) {
        if (!res) continue;
        if (!categories && res.categories && res.categories.length > 0) categories = res.categories;
        for (const it of res.items) {
          if (it.postId > newestPostId) newestPostId = it.postId;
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
        pages: results.filter(Boolean).length,
        timeRange,
        categories,
      };
      cacheSet(cacheKey, out, 120_000);
      return out;
    },
    { signal: options?.signal, bypass: options?.force }
  );
}

/* ── Dedicated Lottery (抽奖) Category Aggregator & Classifier ─────────────── */
// Zero-allocation, linear-time precompiled patterns (no extra network fetch or DOM cache).
const LOTTERY_EXCLUDE_RX =
  /(?:哪里开奖|怎么(?:抽奖|开奖)|如何(?:抽奖|开奖)|抽奖链接怎么|抽不到|中奖率|自动(?:参与|回复|抢)?抽奖|(?:为什么|请问|求助|吐槽|屏蔽|过滤|隐藏|反感|禁止).{0,8}(?:抽奖|开奖)|(?:抽奖|开奖).{0,6}(?:怎么|黑幕|骗局|泛滥|吐槽|建议|bug)|不出了\s*抽奖见新帖)/i;

const LOTTERY_EXPLICIT_RX =
  /(?:抽个|抽台|抽点|抽一台|抽几台|抽\d+\s*[台个份枚颗张套名]|送\d+\s*[台个份枚张]|免费送|免费抽|福利抽|福利贴|福利帖|回帖抽|评论抽|楼层抽|抽奖(?:送|活动|啦|了)|(?:顺便|顺手|来波|搞个|搞波|发波|办个)抽奖|已开奖|开奖(?:啦|了|完毕)|(?:黑五|周年|节点|鸡腿|迎新|国庆|新年|春节|圣诞|元旦)抽奖)/i;

const LOTTERY_BRACKET_RX =
  /[\[【(（「『]\s*(?:[^\]】)）」』]{0,12})?(?:抽奖(?!聚合|功能|模块|版块|板块|分类|专区|频道|列表|过滤|筛选|屏蔽|监控|提醒|通知|推送|助手|插件|工具|脚本|程序|系统|算法|机制|规则|页面|入口|视图|统计|记录|查询|历史|源码|代码|项目|网站|接口|机器人|链接|概率|中奖|体验|样式|逻辑|正则|bot|api|hub)|开奖(?!工具|脚本|规则|机制|算法|系统|接口|源码|机器人|页面|监控|提醒|通知|查询|统计|记录|api|bot)|福利|送鸡|送号|送福利|白嫖|免费送|抽个|抽台|抽点|抽\d+|赠送|已开奖)(?:[^\]】)）」』]{0,12})?[\]】)）」』]/i;

const LOTTERY_SOFTWARE_RX =
  /(?:油猴|脚本|主题|插件|扩展|客户端|工具箱|userscript|tampermonkey|violentmonkey|开源|重构)/i;

const LOTTERY_GENERAL_RX =
  /(?:抽奖(?!聚合|功能|模块|版块|板块|分类|专区|频道|列表|过滤|筛选|屏蔽|监控|提醒|通知|推送|助手|插件|工具|脚本|程序|系统|算法|机制|规则|页面|入口|视图|统计|记录|查询|历史|源码|代码|项目|网站|接口|机器人|链接|概率|中奖|体验|样式|逻辑|正则|bot|api|hub)|开奖(?!工具|脚本|规则|机制|算法|系统|接口|源码|机器人|页面|监控|提醒|通知|查询|统计|记录|api|bot))/i;

const LOTTERY_ENDED_RX =
  /(?:已开奖|已结束|已抽完|已送完|已领完|已发奖|已失效|已过期|开奖完毕|抽奖结束|已兑奖|已领走|已出完)/i;

export function isLotteryPost(title: string): boolean {
  const t = (title || '').trim();
  if (!t) return false;
  if (LOTTERY_EXCLUDE_RX.test(t)) return false;
  if (LOTTERY_EXPLICIT_RX.test(t) || LOTTERY_BRACKET_RX.test(t)) return true;
  if (LOTTERY_SOFTWARE_RX.test(t)) return false;
  return LOTTERY_GENERAL_RX.test(t);
}

export function isLotteryEnded(item: NsPostListItem): boolean {
  if (item.isLocked) return true;
  return LOTTERY_ENDED_RX.test(item.title || '');
}

export function filterLotteryItems(items: NsPostListItem[], status: LotteryFilterMode): NsPostListItem[] {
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

  return dedupeInflight(
    cacheKey,
    async () => {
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
      if (options?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

      let merged: NsPostListItem[];
      if (recentRes?.items?.length) {
        const byId = new Map<number, NsPostListItem>();
        const addChecked = (list: NsPostListItem[] | undefined) => {
          if (!list) return;
          for (const it of list) {
            if (it.isPinned || !isLotteryPost(it.title)) continue;
            const existing = byId.get(it.postId);
            if (!existing || it.commentsCount > existing.commentsCount) byId.set(it.postId, it);
          }
        };
        addChecked(searchRes?.items);
        addChecked(recentRes.items);
        merged = Array.from(byId.values());
      } else {
        merged = (searchRes?.items || []).filter((it) => !it.isPinned && isLotteryPost(it.title));
      }

      merged.sort((a, b) => {
        if (sort === 'postTime') return b.postId - a.postId;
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
    },
    { signal: options?.signal, bypass: options?.force }
  );
}

export function peekCachedLotteryPage(page: number, sort: SortMode): FeedPageResult | null {
  return cacheGet<FeedPageResult>(`feed:lottery:${sort}:p${page}`);
}

export function getCachedPostsPool(): NsPostListItem[] {
  const seen = new Set<number>();
  const out: NsPostListItem[] = [];
  const now = Date.now();
  for (const [key, entry] of getCacheEntries()) {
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
