import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  HotSortMode,
  HotTimeRange,
  LotteryFilterMode,
  NsCategory,
  NsHotPostItem,
  NsPostListItem,
  SortMode,
  ThemeBaseSettings,
} from '@ns-shared/types/nodeseek';
import type { ReadRecord } from '@ns-shared/services/storage';
import { DEFAULT_CATEGORIES } from '@ns-shared/utils/categories';
import { filterFeedItems } from '@ns-shared/services/filters';
import {
  filterLotteryItems,
  formatRelativeTime,
  isLotteryEnded,
  prefetchPostPage,
  sortHotItems,
} from '@ns-shared/services/nodeseek-api';
import { requestUserBadges } from '@ns-shared/services/user-badges';
import { UserInlineBadges } from './UserInlineBadges';
import {
  IconExternal,
  IconFlame,
  IconGift,
  IconLock,
  IconRefresh,
  IconSearch,
} from './Icons';

interface StreamPaneProps {
  width: number;
  hidden?: boolean;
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
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  sort: SortMode;
  selectedIndex: number;
  activePostId: number | null;
  readMap: Record<string, ReadRecord>;
  officialBlockedNames: Set<string>;
  settings: ThemeBaseSettings;
  scrollTopSeq?: number;
  onToggleMobileMenu: () => void;
  onChangeSort: (sort: SortMode) => void;
  onChangeSearchCategory: (cat: string) => void;
  onChangeHotSort: (sort: HotSortMode) => void;
  onChangeHotTimeRange: (range: HotTimeRange) => void;
  onChangeHotCategory: (cat: string) => void;
  onRefresh: () => void;
  onLoadMore: () => void;
  onVisibleItemsChange?: (items: NsPostListItem[]) => void;
  onOpenSpotlight: () => void;
  onOpenPost: (postId: number, title?: string, targetFloor?: number) => void;
  onOpenSpace: (uid: number) => void;
  onSelectCategory: (key: string) => void;
  onUpdateSettings: (patch: Partial<ThemeBaseSettings>) => void;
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

const HOT_TIME_RANGES: Array<{ id: HotTimeRange; label: string }> = [
  { id: '6h', label: '6h' },
  { id: '24h', label: '24h' },
  { id: '3d', label: '3天' },
  { id: '7d', label: '7天' },
  { id: 'all', label: '全部' },
];

function formatCompact(n: number): string {
  if (n >= 10_000) return `${(n / 10_000).toFixed(1)}w`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function StreamPane({
  width,
  hidden = false,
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
  onToggleMobileMenu,
  onChangeSort,
  onChangeSearchCategory,
  onChangeHotSort,
  onChangeHotTimeRange,
  onChangeHotCategory,
  onRefresh,
  onLoadMore,
  onVisibleItemsChange,
  onOpenSpotlight,
  onOpenPost,
  onOpenSpace,
  onSelectCategory,
  onUpdateSettings,
  onOpenSettings,
}: StreamPaneProps) {
  const [showHidden, setShowHidden] = useState(false);
  const [lotteryFilter, setLotteryFilter] = useState<LotteryFilterMode>('all');
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const prefetchTimerRef = useRef<number | null>(null);

  const isHotView = activeCategory === 'hot';
  const isLotteryView = activeCategory === 'lottery';
  const isSearchView = activeCategory === 'search';

  const readPostIds = useMemo(
    () => new Set(Object.keys(readMap).map((k) => Number(k)).filter(Boolean)),
    [readMap]
  );

  const catNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of DEFAULT_CATEGORIES) m.set(c.key, c.cn_text);
    for (const c of categories) m.set(c.key, c.cn_text);
    return m;
  }, [categories]);

  const streamTitle = useMemo(() => {
    if (activeCategory === 'all') return '全部讨论';
    if (activeCategory === 'hot') return '热门榜单';
    if (activeCategory === 'lottery') return '抽奖福利';
    if (activeCategory === 'award') return '精品推荐';
    if (activeCategory === 'search') return searchQuery ? `搜索 "${searchQuery}"` : '站内搜索';
    return catNameMap.get(activeCategory) || activeCategory;
  }, [activeCategory, searchQuery, catNameMap]);

  const activeItems = useMemo(() => {
    if (isHotView) {
      const byCat =
        hotCategoryFilter === 'all'
          ? hotItems
          : hotItems.filter((it) => it.categoryKey === hotCategoryFilter);
      return sortHotItems(byCat, hotSort);
    }
    if (isLotteryView) {
      return filterLotteryItems(items, lotteryFilter);
    }
    return items;
  }, [isHotView, isLotteryView, hotItems, hotCategoryFilter, hotSort, items, lotteryFilter]);

  const { visible, hiddenCount, hiddenByReason } = useMemo(
    () =>
      filterFeedItems(activeItems, settings, {
        activeCategory,
        officialBlockedNames,
        readPostIds,
        temporarilyShowHidden: showHidden,
      }),
    [activeItems, settings, activeCategory, officialBlockedNames, readPostIds, showHidden]
  );

  useEffect(() => {
    onVisibleItemsChange?.(visible);
  }, [visible, onVisibleItemsChange]);

  useEffect(() => {
    if (visible.length === 0) return;
    const uids = visible
      .slice(0, 32)
      .map((it) => it.authorUid)
      .filter((u) => u > 0);
    if (uids.length > 0) requestUserBadges(uids, 'high');
  }, [visible]);

  useEffect(() => {
    if (scrollTopSeq <= 0) return;
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [scrollTopSeq]);

  // Keep keyboard-selected row smoothly visible inside the stream pane
  useEffect(() => {
    if (selectedIndex < 0) return;
    const row = scrollRef.current?.querySelector<HTMLElement>(`[data-stream-idx="${selectedIndex}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  // Infinite scroll inside stream pane
  useEffect(() => {
    const el = sentinelRef.current;
    const root = scrollRef.current;
    if (!el || !root || !hasMore || loading || loadingMore || isHotView) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) onLoadMore();
      },
      { root, rootMargin: '280px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loading, loadingMore, isHotView, onLoadMore]);

  const schedulePrefetch = (postId: number) => {
    if (prefetchTimerRef.current !== null) window.clearTimeout(prefetchTimerRef.current);
    prefetchTimerRef.current = window.setTimeout(() => {
      prefetchTimerRef.current = null;
      prefetchPostPage(postId);
    }, 85);
  };

  const cancelPrefetch = () => {
    if (prefetchTimerRef.current !== null) {
      window.clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
  };

  const lotteryCounts = useMemo(() => {
    if (!isLotteryView) return { all: 0, active: 0, ended: 0 };
    let ended = 0;
    for (const it of items) {
      if (isLotteryEnded(it)) ended++;
    }
    return { all: items.length, active: items.length - ended, ended };
  }, [isLotteryView, items]);

  return (
    <section
      class={`wb-stream-pane${hidden ? ' is-hidden' : ''}`}
      style={{ '--wb-stream-w': `${width}px` } as Record<string, string>}
      aria-label="讨论流列表"
    >
      {/* 46px Crisp Stream Header */}
      <div class="wb-pane-header">
        <div class="wb-pane-header-left">
          <button
            type="button"
            class="wb-mobile-burger"
            onClick={onToggleMobileMenu}
            aria-label="展开版块导航"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <h1 class="wb-pane-title">
            {isHotView && <IconFlame size={15} class="wb-ico-hot" />}
            {isLotteryView && <IconGift size={15} class="wb-ico-warn" />}
            {isSearchView && <IconSearch size={14} />}
            <span>{streamTitle}</span>
          </h1>
          {visible.length > 0 && <span class="wb-count-tag ns-num">{visible.length}</span>}
        </div>

        <div class="wb-pane-header-right">
          {!isHotView && !isLotteryView && (
            <div class="wb-seg" role="tablist" aria-label="排序方式">
              <button
                type="button"
                role="tab"
                aria-selected={sort === 'replyTime'}
                class={`wb-seg-btn${sort === 'replyTime' ? ' is-active' : ''}`}
                onClick={() => onChangeSort('replyTime')}
              >
                回复
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sort === 'postTime'}
                class={`wb-seg-btn${sort === 'postTime' ? ' is-active' : ''}`}
                onClick={() => onChangeSort('postTime')}
              >
                发布
              </button>
            </div>
          )}
          <button
            type="button"
            class={`wb-hdr-icon-btn${loading ? ' is-spinning' : ''}`}
            onClick={onRefresh}
            title="刷新列表 (R)"
            aria-label="刷新列表"
          >
            <IconRefresh size={14} />
          </button>
        </div>
      </div>

      {/* Contextual Compact Sub-Bar */}
      <div class="wb-stream-toolbar">
        {isHotView ? (
          <div class="wb-toolbar-stack">
            <div class="wb-toolbar-row">
              <div class="wb-chip-row">
                {HOT_TIME_RANGES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    class={`wb-chip${hotTimeRange === r.id ? ' is-active' : ''}`}
                    onClick={() => onChangeHotTimeRange(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <div class="wb-chip-row">
                {([
                  ['composite', '综合'],
                  ['comments', '热议'],
                  ['views', '浏览'],
                  ['award', '精华'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    class={`wb-chip${hotSort === id ? ' is-active' : ''}`}
                    onClick={() => onChangeHotSort(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div class="wb-toolbar-row is-scroll">
              {HOT_FILTER_CATS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  class={`wb-chip${hotCategoryFilter === c.key ? ' is-active' : ''}`}
                  onClick={() => onChangeHotCategory(c.key)}
                >
                  {c.label}
                </button>
              ))}
              {hotSampledCount > 0 && (
                <span class="wb-toolbar-meta ns-num">
                  采样 {hotSampledCount}
                  {hotFetchedAt ? ` · ${formatRelativeTime(new Date(hotFetchedAt).toISOString())}` : ''}
                </span>
              )}
            </div>
          </div>
        ) : isLotteryView ? (
          <div class="wb-toolbar-row">
            <div class="wb-chip-row">
              <button
                type="button"
                class={`wb-chip${lotteryFilter === 'all' ? ' is-active' : ''}`}
                onClick={() => setLotteryFilter('all')}
              >
                全部 <span class="ns-num">{lotteryCounts.all}</span>
              </button>
              <button
                type="button"
                class={`wb-chip${lotteryFilter === 'active' ? ' is-active' : ''}`}
                onClick={() => setLotteryFilter('active')}
              >
                进行中 <span class="ns-num">{lotteryCounts.active}</span>
              </button>
              <button
                type="button"
                class={`wb-chip${lotteryFilter === 'ended' ? ' is-active' : ''}`}
                onClick={() => setLotteryFilter('ended')}
              >
                已开奖 <span class="ns-num">{lotteryCounts.ended}</span>
              </button>
            </div>
            <a href="/lucky" class="wb-toolbar-link">
              开奖工具 <IconExternal size={11} />
            </a>
          </div>
        ) : isSearchView ? (
          <div class="wb-toolbar-row is-scroll">
            {HOT_FILTER_CATS.map((c) => (
              <button
                key={c.key}
                type="button"
                class={`wb-chip${searchCategory === c.key ? ' is-active' : ''}`}
                onClick={() => onChangeSearchCategory(c.key)}
              >
                {c.label}
              </button>
            ))}
            <button type="button" class="wb-chip" onClick={onOpenSpotlight}>
              改词
            </button>
          </div>
        ) : (
          <div class="wb-toolbar-row">
            <div class="wb-chip-row">
              {(activeCategory === 'all' || activeCategory === 'award') && (
                <button
                  type="button"
                  class={`wb-chip${settings.hidePromotionInAll ? ' is-active' : ''}`}
                  onClick={() => onUpdateSettings({ hidePromotionInAll: !settings.hidePromotionInAll })}
                  title="隐藏全部讨论中的推广版块帖子"
                >
                  藏推广
                </button>
              )}
              <button
                type="button"
                class={`wb-chip${settings.hideSoldPosts ? ' is-active' : ''}`}
                onClick={() => onUpdateSettings({ hideSoldPosts: !settings.hideSoldPosts })}
                title="自动隐藏已出/已收/已满帖子"
              >
                藏已出
              </button>
              <button
                type="button"
                class={`wb-chip${settings.hideReadPosts ? ' is-active' : ''}`}
                onClick={() => onUpdateSettings({ hideReadPosts: !settings.hideReadPosts })}
                title="只看未读帖子"
              >
                只看未读
              </button>
            </div>
            {hiddenCount > 0 && (
              <button
                type="button"
                class={`wb-hidden-badge${showHidden ? ' is-showing' : ''}`}
                onClick={() => setShowHidden((v) => !v)}
                title={`已过滤：推广 ${hiddenByReason.promo} / 已出 ${hiddenByReason.sold} / 关键词 ${hiddenByReason.keyword} / 屏蔽 ${hiddenByReason.user} / 已读 ${hiddenByReason.read}`}
              >
                {showHidden ? '恢复过滤' : `过滤 ${hiddenCount}`}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Thread Stream */}
      <div class="wb-stream-scroll" ref={scrollRef} role="feed" aria-busy={loading}>
        {error && (
          <div class="wb-stream-error">
            <span>{error}</span>
            <button type="button" class="wb-btn" onClick={onRefresh}>
              重试
            </button>
          </div>
        )}

        {loading && visible.length === 0 ? (
          <div class="wb-skel-list" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} class="wb-skel-row">
                <div class="wb-skel-top">
                  <span class="wb-skel-pill" />
                  <span class="wb-skel-pill is-xs" />
                </div>
                <div class="wb-skel-line" style={{ width: `${68 + (i % 4) * 8}%` }} />
                <div class="wb-skel-line is-sm" style={{ width: `${38 + (i % 3) * 10}%` }} />
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div class="wb-stream-empty">
            <div class="wb-empty-title">暂无符合条件的讨论</div>
            <div class="wb-empty-desc">
              {hiddenCount > 0 ? `有 ${hiddenCount} 条帖子被本地过滤规则隐藏。` : '尝试刷新或切换其他版块。'}
            </div>
            <div class="wb-empty-btns">
              {hiddenCount > 0 && (
                <button type="button" class="wb-btn" onClick={() => setShowHidden(true)}>
                  临时显示
                </button>
              )}
              <button type="button" class="wb-btn is-primary" onClick={onRefresh}>
                刷新
              </button>
              <button type="button" class="wb-btn" onClick={onOpenSettings}>
                过滤规则
              </button>
            </div>
          </div>
        ) : (
          <>
            {visible.map((item, idx) => {
              const readRec = readMap[String(item.postId)];
              const isRead = Boolean(readRec);
              const newReplies =
                readRec && item.commentsCount > readRec.comments
                  ? item.commentsCount - readRec.comments
                  : 0;
              const isCurrentOpen = activePostId === item.postId;
              const isSelected = idx === selectedIndex;
              const endedLottery = isLotteryView && isLotteryEnded(item);

              return (
                <article
                  key={item.postId}
                  data-stream-idx={idx}
                  class={`wb-thread-row${isCurrentOpen ? ' is-open' : ''}${isSelected ? ' is-selected' : ''}${isRead ? ' is-read' : ''}${item.isPinned ? ' is-pinned' : ''}`}
                  onMouseEnter={() => schedulePrefetch(item.postId)}
                  onMouseLeave={cancelPrefetch}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('button, a')) return;
                    onOpenPost(item.postId, item.title);
                  }}
                >
                  {/* Top Metadata Row */}
                  <div class="wb-row-top">
                    <div class="wb-row-flags">
                      {isHotView && (
                        <span class={`wb-rank-num ns-num${idx < 3 ? ` is-top-${idx + 1}` : ''}`}>
                          #{idx + 1}
                        </span>
                      )}
                      {item.isPinned && <span class="wb-tag is-pin">置顶</span>}
                      {item.isAward && <span class="wb-tag is-award">精华</span>}
                      {endedLottery && <span class="wb-tag is-muted">已开奖</span>}
                      {item.rankLimit && item.rankLimit > 0 && (
                        <span class="wb-tag is-lv ns-num">Lv{item.rankLimit}+</span>
                      )}
                      {item.isLocked && (
                        <span class="wb-tag is-muted" title="已锁定">
                          <IconLock size={10} />
                        </span>
                      )}
                      {item.categoryName && activeCategory !== item.categoryKey && (
                        <button
                          type="button"
                          class="wb-row-cat"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectCategory(item.categoryKey);
                          }}
                        >
                          {item.categoryName}
                        </button>
                      )}
                    </div>

                    <div class="wb-row-top-right ns-num">
                      <span class="wb-row-time">{item.lastActiveRel}</span>
                      <span
                        class={`wb-reply-count${item.commentsCount > 0 ? ' has-val' : ''}${newReplies > 0 ? ' has-new' : ''}`}
                        title={
                          newReplies > 0
                            ? `${item.commentsCount} 回复（新增 +${newReplies}）`
                            : `${item.commentsCount} 条回复`
                        }
                      >
                        {formatCompact(item.commentsCount)}
                        {newReplies > 0 && <em>+{newReplies}</em>}
                      </span>
                    </div>
                  </div>

                  {/* Thread Title */}
                  <a
                    href={item.href || `/post-${item.postId}-1`}
                    class="wb-row-title"
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                      e.preventDefault();
                      onOpenPost(item.postId, item.title);
                    }}
                  >
                    {item.title}
                  </a>

                  {/* Bottom Author & Views Row */}
                  <div class="wb-row-foot">
                    <button
                      type="button"
                      class="wb-row-author"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (item.authorUid) onOpenSpace(item.authorUid);
                      }}
                    >
                      <img
                        src={item.authorAvatar || `/avatar/${item.authorUid}.png`}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        class="wb-row-avatar"
                      />
                      <span>{item.authorName}</span>
                    </button>
                    <UserInlineBadges
                      uid={item.authorUid}
                      extendedLevelEnabled={settings.extendedLevelEnabled}
                      compact
                    />
                    <span class="wb-row-views ns-num">{formatCompact(item.views)} 阅</span>
                  </div>
                </article>
              );
            })}

            {!isHotView && (
              <div class="wb-stream-more">
                <div ref={sentinelRef} class="wb-sentinel" aria-hidden="true" />
                {hasMore ? (
                  <button
                    type="button"
                    class="wb-load-btn"
                    disabled={loadingMore}
                    onClick={onLoadMore}
                  >
                    {loadingMore ? '加载中...' : '加载更多讨论'}
                  </button>
                ) : (
                  <span class="wb-end-hint">已到底部</span>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
