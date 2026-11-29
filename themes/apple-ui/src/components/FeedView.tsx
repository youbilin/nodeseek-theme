import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  AppleUiSettings,
  HotSortMode,
  HotTimeRange,
  LotteryFilterMode,
  MainViewKind,
  NsCategory,
  NsHotPostItem,
  NsPostListItem,
  NsRotateTopic,
  SortMode,
} from '../types/nodeseek';
import type { ReadRecord } from '../services/storage';
import type { AssetTab } from '../types/nodeseek';
import { DEFAULT_CATEGORIES } from './TopBar';
import { filterFeedItems } from '../services/filters';
import {
  filterLotteryItems,
  formatRelativeTime,
  isLotteryEnded,
  prefetchPostPage,
  sortHotItems,
} from '../services/nodeseek-api';
import { requestUserBadges } from '../services/user-badges';
import { OFFICIAL_MAIL_DESC, OFFICIAL_MAIL_LABEL, OFFICIAL_MAIL_URL } from '@ns-shared/utils/official-links';
import { UserInlineBadges } from './UserInlineBadges';
import { SiteFooter } from './SiteFooter';
import {
  IconArrowUp,
  IconChevronLeft,
  IconChevronRight,
  IconExternal,
  IconFlame,
  IconGift,
  IconGlobe,
  IconLock,
  IconMail,
  IconRefresh,
  IconSearch,
  IconTrending,
  IconUsers,
} from './Icons';

interface FeedViewProps {
  activeCategory: string;
  categories: NsCategory[];
  searchQuery?: string;
  searchCategory?: string;
  items: NsPostListItem[];
  hotItems: NsHotPostItem[];
  hotSort: HotSortMode;
  hotTimeRange: HotTimeRange;
  hotCategoryFilter: string;
  hotSampledCount: number;
  hotFetchedAt: number | null;
  rotateTopics: NsRotateTopic[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  sort: SortMode;
  selectedIndex: number;
  activePostId: number | null;
  readMap: Record<string, ReadRecord>;
  officialBlockedNames: Set<string>;
  settings: AppleUiSettings;
  scrollTopSeq?: number;
  onChangeSort: (sort: SortMode) => void;
  onChangeSearchCategory: (cat: string) => void;
  onChangeHotSort: (sort: HotSortMode) => void;
  onChangeHotTimeRange: (range: HotTimeRange) => void;
  onChangeHotCategory: (cat: string) => void;
  onRefresh: () => void;
  onLoadMore: () => void;
  onVisibleItemsChange?: (items: NsPostListItem[]) => void;
  onOpenSpotlight: () => void;
  onOpenCommunity: (view: Exclude<MainViewKind, 'feed'>, query?: string) => void;
  onOpenAssets: (tab: AssetTab) => void;
  onOpenPost: (postId: number, title?: string, targetFloor?: number) => void;
  onOpenSpace: (uid: number) => void;
  onSelectCategory: (key: string) => void;
  onOpenSettings: () => void;
}

const HOT_FILTER_CATS = [
  { key: 'all', label: '全站' },
  { key: 'daily', label: '日常' },
  { key: 'tech', label: '技术' },
  { key: 'info', label: '情报' },
  { key: 'review', label: '测评' },
  { key: 'trade', label: '交易' },
  { key: 'carpool', label: '拼车' },
  { key: 'dev', label: 'Dev' },
  { key: 'life', label: '生活' },
];

const HOT_TIME_RANGES: Array<{ id: HotTimeRange; label: string; title: string }> = [
  { id: '6h', label: '6小时', title: '近 6 小时实时飙升热帖' },
  { id: '24h', label: '24小时', title: '近 24 小时今日热榜' },
  { id: '3d', label: '3天', title: '近 3 天热门讨论' },
  { id: '7d', label: '7天', title: '近 7 天周榜精选' },
  { id: 'all', label: '全部', title: '综合近期与历史精品热帖' },
];

export function FeedView({
  activeCategory,
  categories,
  searchQuery,
  searchCategory = 'all',
  items,
  hotItems,
  hotSort,
  hotTimeRange,
  hotCategoryFilter,
  hotSampledCount,
  hotFetchedAt,
  rotateTopics,
  loading,
  loadingMore,
  hasMore,
  error,
  sort,
  selectedIndex,
  activePostId,
  readMap,
  officialBlockedNames,
  settings,
  scrollTopSeq = 0,
  onChangeSort,
  onChangeSearchCategory,
  onChangeHotSort,
  onChangeHotTimeRange,
  onChangeHotCategory,
  onRefresh,
  onLoadMore,
  onVisibleItemsChange,
  onOpenSpotlight,
  onOpenCommunity,
  onOpenAssets,
  onOpenPost,
  onOpenSpace,
  onSelectCategory,
  onOpenSettings,
}: FeedViewProps) {
  const [lotteryStatus, setLotteryStatus] = useState<LotteryFilterMode>('all');
  const [tempShowHidden, setTempShowHidden] = useState(false);
  const [announceIdx, setAnnounceIdx] = useState(0);
  const [announceExpanded, setAnnounceExpanded] = useState(false);
  const [showBackTop, setShowBackTop] = useState(false);

  const mainScrollRef = useRef<HTMLElement>(null);
  const listContainerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const scrollRafRef = useRef<number | null>(null);

  const isHotView = activeCategory === 'hot';
  const isLotteryView = activeCategory === 'lottery';
  const isSearchView = activeCategory === 'search';

  // Always show all searchable categories cleanly (fall back to DEFAULT_CATEGORIES if SSR categories haven't populated yet)
  const searchableCats = useMemo(() => {
    const base = categories.length > 0 ? categories : DEFAULT_CATEGORIES;
    const visible = base.filter((c) => !c.adminOnly);
    return [{ key: 'all', cn_text: '全站' }, ...visible];
  }, [categories]);

  // Reset scroll position and local view state whenever category, sort, search, or explicit brand refresh changes
  useEffect(() => {
    setAnnounceIdx(0);
    setAnnounceExpanded(false);
    setTempShowHidden(false);
    setLotteryStatus('all');
    setShowBackTop(false);
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTo({ top: 0, behavior: scrollTopSeq > 0 ? 'smooth' : 'auto' });
    }
  }, [activeCategory, sort, searchQuery, searchCategory, scrollTopSeq]);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
    };
  }, []);

  const readPostIds = useMemo(() => {
    const set = new Set<number>();
    for (const k of Object.keys(readMap)) set.add(Number(k));
    return set;
  }, [readMap]);

  // Source items for current view (Hot ranked list, Lottery filtered list, or regular feed items)
  const sourceItems = useMemo<NsPostListItem[]>(() => {
    if (isHotView) {
      return sortHotItems(hotItems, hotSort, hotCategoryFilter, hotTimeRange);
    }
    if (isLotteryView) {
      return filterLotteryItems(items, lotteryStatus);
    }
    return items;
  }, [isHotView, isLotteryView, hotItems, hotSort, hotCategoryFilter, hotTimeRange, items, lotteryStatus]);

  const filtered = useMemo(
    () =>
      filterFeedItems(sourceItems, settings, {
        activeCategory,
        officialBlockedNames,
        readPostIds,
        temporarilyShowHidden: tempShowHidden,
      }),
    [sourceItems, settings, activeCategory, officialBlockedNames, readPostIds, tempShowHidden]
  );

  useEffect(() => {
    onVisibleItemsChange?.(filtered.visible);
  }, [filtered.visible, onVisibleItemsChange]);

  // Hydrate author level & role titles: first batch immediately + viewport-prioritized via IntersectionObserver
  useEffect(() => {
    if (loading || filtered.visible.length === 0) return;

    // Immediately prioritize top 14 visible rows so above-the-fold authors get Lv & titles right away
    const initialUids = filtered.visible
      .slice(0, 14)
      .map((it) => it.authorUid)
      .filter((uid) => uid > 0);
    if (initialUids.length > 0) {
      requestUserBadges(initialUids, 'high');
    }

    const listEl = listContainerRef.current;
    if (!listEl || typeof IntersectionObserver === 'undefined') return;

    const io = new IntersectionObserver(
      (entries) => {
        const visibleUids: number[] = [];
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const uidAttr = (entry.target as HTMLElement).dataset.authorUid;
          if (uidAttr) {
            const uid = Number(uidAttr);
            if (uid > 0) visibleUids.push(uid);
          }
          io.unobserve(entry.target);
        }
        if (visibleUids.length > 0) {
          requestUserBadges(visibleUids, 'high');
        }
      },
      { root: mainScrollRef.current, rootMargin: '120px 0px' }
    );

    listEl.querySelectorAll<HTMLElement>('[data-author-uid]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [loading, filtered.visible]);

  // Smooth keyboard J/K selected row tracking
  useEffect(() => {
    if (selectedIndex < 0 || !listContainerRef.current) return;
    const row = listContainerRef.current.querySelector<HTMLElement>(`[data-row-idx="${selectedIndex}"]`);
    row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selectedIndex]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || isHotView || !hasMore || loading || loadingMore) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) onLoadMore();
      },
      { root: mainScrollRef.current, rootMargin: '320px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [isHotView, hasMore, loading, loadingMore, onLoadMore]);

  const headingTitle =
    activeCategory === 'all'
      ? '全部讨论'
      : activeCategory === 'hot'
        ? '热门榜单'
        : activeCategory === 'lottery'
          ? '抽奖福利'
          : activeCategory === 'award'
            ? '精品推荐'
            : activeCategory === 'search'
              ? searchCategory && searchCategory !== 'all'
                ? `搜索「${searchQuery || ''}」· ${categories.find((c) => c.key === searchCategory)?.cn_text || searchCategory}`
                : `搜索「${searchQuery || ''}」`
              : categories.find((c) => c.key === activeCategory)?.cn_text || activeCategory;

  const currentAnnouncement =
    !isHotView && !isLotteryView && !isSearchView
      ? rotateTopics[announceIdx % Math.max(1, rotateTopics.length)]
      : undefined;

  const hiddenParts: string[] = [];
  if (filtered.hiddenByReason.promo) hiddenParts.push(`推广 ${filtered.hiddenByReason.promo}`);
  if (filtered.hiddenByReason.sold) hiddenParts.push(`已出/已满 ${filtered.hiddenByReason.sold}`);
  if (filtered.hiddenByReason.keyword) hiddenParts.push(`关键词 ${filtered.hiddenByReason.keyword}`);
  if (filtered.hiddenByReason.user) hiddenParts.push(`屏蔽用户 ${filtered.hiddenByReason.user}`);
  if (filtered.hiddenByReason.read) hiddenParts.push(`已读 ${filtered.hiddenByReason.read}`);

  const availableHotCats = useMemo(() => {
    if (categories.length === 0) return HOT_FILTER_CATS;
    const catMap = new Map(categories.map((c) => [c.key, c.cn_text]));
    return HOT_FILTER_CATS.map((c) => ({
      key: c.key,
      label: c.key === 'all' ? '全站' : catMap.get(c.key) || c.label,
    }));
  }, [categories]);

  const lotteryCounts = useMemo(() => {
    if (!isLotteryView) return { total: 0, active: 0, ended: 0 };
    let ended = 0;
    for (const it of items) {
      if (isLotteryEnded(it)) ended++;
    }
    return { total: items.length, active: items.length - ended, ended };
  }, [isLotteryView, items]);

  const hotUpdatedStr = hotFetchedAt
    ? formatRelativeTime(new Date(hotFetchedAt).toISOString(), '刚刚')
    : '';

  const schedulePrefetch = (postId: number) => {
    if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => {
      prefetchPostPage(postId);
    }, 95);
  };

  const cancelPrefetch = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  return (
    <main
      ref={mainScrollRef}
      class="ns-main-scroll"
      aria-label={isHotView ? '热门榜单' : isLotteryView ? '抽奖福利' : '讨论列表'}
        onScroll={() => {
        if (scrollRafRef.current !== null) return;
        scrollRafRef.current = requestAnimationFrame(() => {
          scrollRafRef.current = null;
          const top = mainScrollRef.current?.scrollTop || 0;
          const next = top > 480;
          setShowBackTop((prev) => (prev === next ? prev : next));
        });
      }}
    >
      <div class="ns-feed-container">
        {/* Feed Header & Controls — Clean Apple Rhythm (Single Global Search in TopBar) */}
        <div class="ns-feed-header">
          <div class="ns-feed-title-wrap">
            <h1 class="ns-feed-title" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              {isHotView && <IconTrending size={20} class="ns-hot-heading-icon" />}
              {isLotteryView && <IconGift size={20} class="ns-lottery-heading-icon" />}
              <span>{headingTitle}</span>
            </h1>
            {!loading && filtered.visible.length > 0 && (
              <span class="ns-feed-subtitle ns-num">
                {isHotView
                  ? `Top ${filtered.visible.length}${hotSampledCount ? ` · 采样 ${hotSampledCount} 帖` : ''}`
                  : `${filtered.visible.length} 篇`}
              </span>
            )}
          </div>

          <div class="ns-feed-controls">
            {isHotView ? (
              <div class="ns-seg-inline" role="group" aria-label="热榜维度">
                {(
                  [
                    { id: 'composite', label: '综合热度' },
                    { id: 'comments', label: '热议' },
                    { id: 'views', label: '浏览' },
                    { id: 'award', label: '精华' },
                  ] as Array<{ id: HotSortMode; label: string }>
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    class={`ns-seg-inline-btn${hotSort === s.id ? ' is-active' : ''}`}
                    onClick={() => onChangeHotSort(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            ) : activeCategory === 'search' ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <div class="ns-seg-inline" role="group" aria-label="搜索结果排序">
                  {(
                    [
                      { id: 'replyTime', label: '最新回复' },
                      { id: 'postTime', label: '最新发布' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      class={`ns-seg-inline-btn${sort === s.id ? ' is-active' : ''}`}
                      onClick={() => onChangeSort(s.id)}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  class="ns-btn ns-btn-secondary ns-btn-sm"
                  onClick={onOpenSpotlight}
                >
                  <IconSearch size={13} />
                  <span>修改搜索</span>
                </button>
                {searchQuery && (
                  <>
                    <button
                      type="button"
                      class="ns-btn ns-btn-secondary ns-btn-sm"
                      onClick={() => onOpenCommunity('members', searchQuery)}
                    >
                      <IconUsers size={13} />
                      <span>搜用户</span>
                    </button>
                    <a
                      href={`https://www.google.com/search?q=${encodeURIComponent(`site:www.nodeseek.com ${searchQuery}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="ns-btn ns-btn-ghost ns-btn-sm"
                    >
                      <IconGlobe size={13} />
                      <span>Google</span>
                    </a>
                  </>
                )}
              </div>
            ) : (
              <div class="ns-seg-inline" role="group" aria-label="排序方式">
                {(
                  [
                    { id: 'replyTime', label: '最新回复' },
                    { id: 'postTime', label: '最新发布' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    class={`ns-seg-inline-btn${sort === s.id ? ' is-active' : ''}`}
                    onClick={() => onChangeSort(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}

            <a
              href={OFFICIAL_MAIL_URL}
              target="_blank"
              rel="noopener noreferrer"
              class="ns-icon-btn ns-feed-mail-btn"
              title={`${OFFICIAL_MAIL_LABEL} · ${OFFICIAL_MAIL_DESC}`}
              aria-label="打开官方邮箱 seek.li"
            >
              <IconMail size={15} />
            </a>

            <button
              type="button"
              class={`ns-icon-btn ns-feed-refresh-btn${loading ? ' is-spinning' : ''}`}
              disabled={loading}
              onClick={onRefresh}
              title="刷新当前列表 (快捷键 R)"
              aria-label="刷新列表"
            >
              <IconRefresh size={15} />
            </button>
          </div>
        </div>

        {/* Search Results Category Filter Bar (re-queries native /search?q=...&category=...) */}
        {isSearchView && (
          <div class="ns-hot-panel" style={{ gap: '6px' }}>
              <div class="ns-hot-cats" role="group" aria-label="按版块筛选搜索结果">
                <span class="ns-hot-range-label" style={{ marginRight: '4px' }}>按版块</span>
                {searchableCats.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    class={`ns-chip-btn${searchCategory === c.key ? ' is-active' : ''}`}
                    style={{ height: '26px', fontSize: '12px', padding: '0 10px' }}
                    onClick={() => onChangeSearchCategory(c.key)}
                  >
                    {c.cn_text}
                  </button>
                ))}
              </div>
          </div>
        )}

        {/* Hot List Sub-toolbar: Time Range Picker + Category Filter Pills */}
        {isHotView && (
          <div class="ns-hot-panel">
            <div class="ns-hot-range-row">
              <div class="ns-hot-range-group">
                <span class="ns-hot-range-label">时间范围</span>
                <div class="ns-seg-inline" role="group" aria-label="热榜时间范围">
                  {HOT_TIME_RANGES.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      class={`ns-seg-inline-btn${hotTimeRange === r.id ? ' is-active' : ''}`}
                      disabled={loading && hotTimeRange === r.id}
                      onClick={() => onChangeHotTimeRange(r.id)}
                      title={r.title}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
              {hotUpdatedStr && (
                <span class="ns-num" style={{ fontSize: '11.5px', color: 'var(--ns-text-tertiary)' }}>
                  更新于 {hotUpdatedStr}
                </span>
              )}
            </div>

            <div class="ns-hot-cats" role="group" aria-label="热榜版块筛选">
              {availableHotCats.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  class={`ns-chip-btn${hotCategoryFilter === c.key ? ' is-active' : ''}`}
                  style={{ height: '26px', fontSize: '12px', padding: '0 10px' }}
                  onClick={() => onChangeHotCategory(c.key)}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Lottery Category Sub-toolbar: Status Filter + Quick Link to /lucky Tool */}
        {isLotteryView && (
          <div class="ns-hot-subbar" style={{ marginBottom: '12px' }}>
            <div class="ns-hot-cats ns-num" role="group" aria-label="抽奖状态筛选">
              {(
                [
                  { id: 'all', label: `全部抽奖 (${lotteryCounts.total})` },
                  { id: 'active', label: `进行中 (${lotteryCounts.active})` },
                  { id: 'ended', label: `已开奖 (${lotteryCounts.ended})` },
                ] as Array<{ id: LotteryFilterMode; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  class={`ns-chip-btn${lotteryStatus === tab.id ? ' is-active' : ''}`}
                  style={{ height: '27px', fontSize: '12px', padding: '0 10px' }}
                  onClick={() => setLotteryStatus(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <a
              href="/lucky"
              class="ns-chip-btn"
              style={{ height: '27px', fontSize: '12px', padding: '0 10px' }}
              title="前往官方幸运抽奖开奖工具"
            >
              <IconGift size={12} />
              <span>官方开奖工具</span>
              <IconExternal size={11} />
            </a>
          </div>
        )}

        {/* Compact Collapsible Announcement Bar */}
        {!isHotView && !isLotteryView && rotateTopics.length > 0 && currentAnnouncement && (
          <div class="ns-announce-bar">
            <div class="ns-announce-main">
              <span class="ns-announce-tag">公告</span>
              <span
                class="ns-announce-link"
                onClick={() => onOpenPost(currentAnnouncement.postId, currentAnnouncement.titleText)}
                title={currentAnnouncement.titleText}
              >
                {currentAnnouncement.titleText}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '2px', flexShrink: 0 }}>
              {rotateTopics.length > 1 && (
                <>
                  <button
                    type="button"
                    class="ns-icon-btn"
                    style={{ width: '24px', height: '24px' }}
                    onClick={() => setAnnounceIdx((i) => (i - 1 + rotateTopics.length) % rotateTopics.length)}
                    aria-label="上一条公告"
                  >
                    <IconChevronLeft size={13} />
                  </button>
                  <span class="ns-num" style={{ fontSize: '11.5px', color: 'var(--ns-text-tertiary)' }}>
                    {(announceIdx % rotateTopics.length) + 1}/{rotateTopics.length}
                  </span>
                  <button
                    type="button"
                    class="ns-icon-btn"
                    style={{ width: '24px', height: '24px' }}
                    onClick={() => setAnnounceIdx((i) => (i + 1) % rotateTopics.length)}
                    aria-label="下一条公告"
                  >
                    <IconChevronRight size={13} />
                  </button>
                  <button
                    type="button"
                    class="ns-btn ns-btn-ghost ns-btn-sm"
                    style={{ height: '24px', padding: '0 8px' }}
                    onClick={() => setAnnounceExpanded((v) => !v)}
                  >
                    {announceExpanded ? '收起' : '全部'}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {!isHotView && !isLotteryView && announceExpanded && rotateTopics.length > 1 && (
          <div class="ns-grouped-list" style={{ marginBottom: '12px' }}>
            {rotateTopics.map((rt) => (
              <div
                key={rt.postId}
                class="ns-post-row"
                style={{ padding: '9px 14px' }}
                onClick={() => onOpenPost(rt.postId, rt.titleText)}
              >
                <span class="ns-micro-badge is-pin">置顶</span>
                <div class="ns-post-body">
                  <div class="ns-post-title" style={{ fontSize: '13.5px' }}>{rt.titleText}</div>
                </div>
                <span class="ns-post-time ns-num">{rt.comments} 回复</span>
              </div>
            ))}
          </div>
        )}

        {/* Error State */}
        {error && (
          <div class="ns-grouped-list">
            <div class="ns-empty">
              <div style={{ fontWeight: 600, color: 'var(--ns-text-primary)' }}>
                {error === 'CF_CHALLENGE' ? '触发了 Cloudflare 安全校验' : '加载列表失败'}
              </div>
              <div style={{ fontSize: '13px' }}>
                {error === 'CF_CHALLENGE'
                  ? '请点击下方按钮在原页面刷新通过校验即可恢复流畅浏览。'
                  : error}
              </div>
              <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                <button type="button" class="ns-btn ns-btn-primary ns-btn-sm" onClick={onRefresh}>
                  重试加载
                </button>
                {error === 'CF_CHALLENGE' && (
                  <button
                    type="button"
                    class="ns-btn ns-btn-secondary ns-btn-sm"
                    onClick={() => location.reload()}
                  >
                    刷新页面通过验证
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Loading Skeleton — ALWAYS replaces list during category/sort fetch so stale posts never flash */}
        {loading && !error && (
          <div class="ns-grouped-list">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div key={idx} class="ns-skeleton-row">
                <div class="ns-skel" style={{ width: '38px', height: '38px', borderRadius: '999px' }} />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div class="ns-skel" style={{ width: `${58 + (idx % 4) * 9}%`, height: '16px' }} />
                  <div class="ns-skel" style={{ width: '38%', height: '12px' }} />
                </div>
                <div class="ns-skel" style={{ width: '34px', height: '22px', borderRadius: '999px' }} />
              </div>
            ))}
          </div>
        )}

        {/* Grouped Inset Post List */}
        {!loading && !error && filtered.visible.length > 0 && (
          <div ref={listContainerRef} class="ns-grouped-list" role="list">
            {filtered.visible.map((item, idx) => {
              const hotItem = isHotView ? (item as NsHotPostItem) : null;
              const rankNo = isHotView ? (hotItem?.rankNo ?? idx + 1) : 0;
              const readRec = readMap[String(item.postId)];
              const isRead = Boolean(readRec);
              const unreadDelta =
                readRec && item.commentsCount > readRec.comments
                  ? item.commentsCount - readRec.comments
                  : 0;
              const isSelected = idx === selectedIndex || item.postId === activePostId;
              const endedLottery = isLotteryView && isLotteryEnded(item);

              return (
                <article
                  key={item.postId}
                  role="listitem"
                  data-row-idx={idx}
                  data-author-uid={item.authorUid || undefined}
                  class={`ns-post-row${isRead && unreadDelta === 0 && !isHotView ? ' is-read' : ''}${isSelected ? ' is-selected' : ''}${isHotView ? ' is-hot-row' : ''}${endedLottery ? ' is-ended-lottery' : ''}`}
                  onMouseEnter={() => schedulePrefetch(item.postId)}
                  onMouseLeave={cancelPrefetch}
                  onClick={() => onOpenPost(item.postId, item.title)}
                >
                  {isHotView && (
                    <span
                      class={`ns-hot-rank ns-num${
                        rankNo === 1
                          ? ' is-top1'
                          : rankNo === 2
                            ? ' is-top2'
                            : rankNo === 3
                              ? ' is-top3'
                              : ''
                      }`}
                    >
                      {rankNo}
                    </span>
                  )}

                  <img
                    class="ns-avatar"
                    src={item.authorAvatar || `/avatar/${item.authorUid}.png`}
                    alt={item.authorName}
                    width={38}
                    height={38}
                    loading="lazy"
                    decoding="async"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (item.authorUid) onOpenSpace(item.authorUid);
                    }}
                    title={`查看 ${item.authorName} 的主页`}
                  />

                  <div class="ns-post-body">
                    <h2 class="ns-post-title">
                      {item.isPinned && <span class="ns-micro-badge is-pin">置顶</span>}
                      {isLotteryView && (
                        <span class={`ns-micro-badge ${endedLottery ? 'is-lock' : 'is-lottery'}`}>
                          {endedLottery ? '已开奖' : '进行中'}
                        </span>
                      )}
                      {item.isAward && <span class="ns-micro-badge is-award">精华</span>}
                      {item.isLocked && (
                        <span class="ns-micro-badge is-lock" title="该帖子已锁定，暂不支持回复">
                          <IconLock size={10} />
                          <span>锁定</span>
                        </span>
                      )}
                      {item.rankLimit && item.rankLimit >= 255 ? (
                        <span class="ns-micro-badge is-private" title="该帖子已被作者设为私有">
                          <IconLock size={10} />
                          <span>私有</span>
                        </span>
                      ) : item.rankLimit ? (
                        <span class="ns-micro-badge is-rank-limit" title={`需要 Lv${item.rankLimit} 及以上权限阅读`}>
                          <IconLock size={10} />
                          <span>Lv{item.rankLimit}</span>
                        </span>
                      ) : null}
                      <span>{item.title}</span>
                    </h2>

                    <div class="ns-post-meta ns-num">
                      <span
                        class="ns-post-author-wrap"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (item.authorUid) onOpenSpace(item.authorUid);
                        }}
                      >
                        <span class="ns-post-author">{item.authorName}</span>
                        <UserInlineBadges
                          uid={item.authorUid}
                          extendedLevelEnabled={settings.extendedLevelEnabled}
                          compact
                        />
                      </span>
                      {item.categoryName &&
                        (activeCategory === 'all' ||
                          activeCategory === 'hot' ||
                          activeCategory === 'lottery' ||
                          activeCategory === 'award' ||
                          activeCategory === 'search') && (
                          <span
                            class="ns-post-cat-pill"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (activeCategory === 'search' && item.categoryKey) {
                                onChangeSearchCategory(item.categoryKey);
                              } else if (item.categoryKey) {
                                onSelectCategory(item.categoryKey);
                              }
                            }}
                            title={
                              activeCategory === 'search'
                                ? `仅在「${item.categoryName}」版块搜索「${searchQuery || ''}」`
                                : `进入「${item.categoryName}」版块`
                            }
                          >
                            {item.categoryName}
                          </span>
                        )}
                      {item.views > 0 && (
                        <>
                          <span class="ns-meta-dot" aria-hidden="true">·</span>
                          <span>{item.views.toLocaleString()} 浏览</span>
                        </>
                      )}
                      {item.lastCommenterName && item.commentsCount > 0 && (
                        <span class="ns-meta-last">
                          <span class="ns-meta-dot" aria-hidden="true">·</span>
                          <span>最后回复 {item.lastCommenterName}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div class="ns-post-right">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                      {isHotView && hotItem && hotItem.heatScore > 0 && (
                        <span
                          class="ns-heat-pill ns-num"
                          title={`综合热度指数 ${hotItem.heatScore}（基于回复数、浏览量、时间窗口衰减与精华加权）`}
                        >
                          <IconFlame size={11} />
                          <span>{hotItem.heatScore}</span>
                        </span>
                      )}
                      <span
                        class={`ns-reply-pill${unreadDelta > 0 ? ' has-unread' : ''}`}
                        title={
                          unreadDelta > 0
                            ? `上次阅读后新增 ${unreadDelta} 条回复（共 ${item.commentsCount} 条）`
                            : `${item.commentsCount} 条回复`
                        }
                      >
                        {unreadDelta > 0 ? `+${unreadDelta}` : item.commentsCount}
                      </span>
                    </div>
                    <span class="ns-post-time">
                      {formatRelativeTime(item.lastActiveIso, item.lastActiveRel)}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && filtered.visible.length === 0 && (
          <div class="ns-grouped-list">
            <div class="ns-empty">
              <div style={{ fontWeight: 600, color: 'var(--ns-text-primary)' }}>
                {isHotView
                  ? `所选时间范围（${HOT_TIME_RANGES.find((r) => r.id === hotTimeRange)?.label || hotTimeRange}）内暂无热帖`
                  : isLotteryView && lotteryStatus !== 'all'
                    ? lotteryStatus === 'active'
                      ? '当前页暂无进行中的抽奖帖'
                      : '当前页暂无已开奖帖子'
                    : '暂无匹配的讨论'}
              </div>
              <div style={{ fontSize: '13px' }}>
                {isHotView
                  ? '可尝试放宽时间范围或切换至「全站」查看全部热帖。'
                  : isLotteryView && lotteryStatus !== 'all'
                    ? '可切换回「全部抽奖」或点击下方加载下一页查看更多。'
                    : filtered.hiddenCount > 0
                      ? `当前有 ${filtered.hiddenCount} 条内容被屏蔽或过滤规则隐藏。`
                      : '尝试切换版块或刷新列表。'}
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
                {isHotView && hotTimeRange !== 'all' && (
                  <button
                    type="button"
                    class="ns-btn ns-btn-primary ns-btn-sm"
                    onClick={() => onChangeHotTimeRange(hotTimeRange === '6h' ? '24h' : hotTimeRange === '24h' ? '3d' : 'all')}
                  >
                    扩大时间范围
                  </button>
                )}
                {isLotteryView && lotteryStatus !== 'all' && (
                  <button
                    type="button"
                    class="ns-btn ns-btn-primary ns-btn-sm"
                    onClick={() => setLotteryStatus('all')}
                  >
                    查看全部抽奖
                  </button>
                )}
                {filtered.hiddenCount > 0 && (
                  <button
                    type="button"
                    class="ns-btn ns-btn-secondary ns-btn-sm"
                    onClick={() => setTempShowHidden(true)}
                  >
                    临时显示全部内容
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Muted / Ad-Blocked Notice Bar */}
        {!loading && (filtered.hiddenCount > 0 || tempShowHidden) && (
          <div class="ns-muted-bar">
            <span>
              {tempShowHidden
                ? '正在临时显示被规则过滤的内容'
                : `已静默过滤 ${filtered.hiddenCount} 条${hiddenParts.length ? `（${hiddenParts.join(' / ')}）` : ''}`}
            </span>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                class="ns-btn ns-btn-ghost ns-btn-sm"
                onClick={() => setTempShowHidden((v) => !v)}
              >
                {tempShowHidden ? '恢复隐藏' : '临时查看'}
              </button>
              <button type="button" class="ns-btn ns-btn-ghost ns-btn-sm" onClick={onOpenSettings}>
                管理规则
              </button>
            </div>
          </div>
        )}

        {/* Load More / Infinite Scroll Sentinel */}
        <div ref={sentinelRef} class="ns-load-more">
          {loading ? null : isHotView ? (
            filtered.visible.length > 0 ? (
              <span style={{ fontSize: '12.5px', color: 'var(--ns-text-tertiary)' }}>
                已按「{HOT_TIME_RANGES.find((r) => r.id === hotTimeRange)?.label}」范围聚合 {hotSampledCount} 篇讨论并筛选出 {filtered.visible.length} 条热榜
              </span>
            ) : null
          ) : loadingMore ? (
            <span style={{ fontSize: '13px', color: 'var(--ns-text-tertiary)' }}>正在加载更多讨论...</span>
          ) : hasMore && items.length > 0 ? (
            <button type="button" class="ns-btn ns-btn-secondary ns-btn-sm" onClick={onLoadMore}>
              加载下一页
            </button>
          ) : items.length > 0 ? (
            <span style={{ fontSize: '12.5px', color: 'var(--ns-text-tertiary)' }}>已到达底部</span>
          ) : null}
        </div>

        <SiteFooter
          onOpenCommunity={(v) => onOpenCommunity(v)}
          onOpenPost={onOpenPost}
          onOpenAssets={onOpenAssets}
        />
      </div>

      {/* Floating Back-to-Top Glass Pill */}
      {showBackTop && (
        <button
          type="button"
          class="ns-fab-top"
          onClick={() => mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          title="回到顶部"
          aria-label="回到顶部"
        >
          <IconArrowUp size={16} />
        </button>
      )}
    </main>
  );
}
