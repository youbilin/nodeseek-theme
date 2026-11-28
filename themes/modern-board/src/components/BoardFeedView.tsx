import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  AssetTab,
  HotSortMode,
  HotTimeRange,
  LotteryFilterMode,
  MainViewKind,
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
import { SiteFooter } from './SiteFooter';
import {
  IconArrowUp,
  IconExternal,
  IconFlame,
  IconGift,
  IconLock,
  IconRefresh,
  IconSearch,
} from './Icons';

interface BoardFeedViewProps {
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

const HOT_TIME_RANGES: Array<{ id: HotTimeRange; label: string; title: string }> = [
  { id: '6h', label: '6小时', title: '近 6 小时实时飙升热帖' },
  { id: '24h', label: '24小时', title: '近 24 小时今日热榜' },
  { id: '3d', label: '3天', title: '近 3 天热门讨论' },
  { id: '7d', label: '7天', title: '近 7 天周榜精选' },
  { id: 'all', label: '全部', title: '综合近期与历史精品热帖' },
];

function formatCompactCount(n: number): string {
  if (n >= 10_000) return `${(n / 10_000).toFixed(1)}w`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function BoardFeedView({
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
  onUpdateSettings,
  onOpenSettings,
}: BoardFeedViewProps) {
  const [showHidden, setShowHidden] = useState(false);
  const [lotteryFilter, setLotteryFilter] = useState<LotteryFilterMode>('all');
  const [showBackTop, setShowBackTop] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const prefetchTimerRef = useRef<number | null>(null);
  const backTopVisibleRef = useRef(false);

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

  const categoryTitle = useMemo(() => {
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

  // Hydrate author level & role badges in background (first 36 visible rows prioritized)
  useEffect(() => {
    if (visible.length === 0) return;
    const uids = visible
      .slice(0, 36)
      .map((it) => it.authorUid)
      .filter((u) => u > 0);
    if (uids.length > 0) {
      requestUserBadges(uids, 'high');
    }
  }, [visible]);

  // Infinite scroll sentinel
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || loading || loadingMore || isHotView) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          onLoadMore();
        }
      },
      { rootMargin: '320px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loading, loadingMore, isHotView, onLoadMore]);

  // Scroll to top when requested by parent (category/brand click)
  useEffect(() => {
    if (scrollTopSeq <= 0) return;
    const scroller = document.querySelector<HTMLElement>('.nsb-shell-scroll');
    if (scroller) scroller.scrollTo({ top: 0, behavior: 'smooth' });
  }, [scrollTopSeq]);

  // Track back-to-top button visibility on the shell scroller
  useEffect(() => {
    const scroller = document.querySelector<HTMLElement>('.nsb-shell-scroll');
    if (!scroller) return;
    let rafId: number | null = null;
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const next = scroller.scrollTop > 520;
        if (next !== backTopVisibleRef.current) {
          backTopVisibleRef.current = next;
          setShowBackTop(next);
        }
      });
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  const schedulePrefetch = (postId: number) => {
    if (prefetchTimerRef.current !== null) window.clearTimeout(prefetchTimerRef.current);
    prefetchTimerRef.current = window.setTimeout(() => {
      prefetchTimerRef.current = null;
      prefetchPostPage(postId);
    }, 90);
  };

  const cancelPrefetch = () => {
    if (prefetchTimerRef.current !== null) {
      window.clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
  };

  const scrollToTop = () => {
    const scroller = document.querySelector<HTMLElement>('.nsb-shell-scroll');
    scroller?.scrollTo({ top: 0, behavior: 'smooth' });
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
    <div class="nsb-feed-col">
      {/* Board Header Card */}
      <div class="nsb-board-head-card">
        <div class="nsb-board-head-top">
          <div class="nsb-board-title-group">
            <h1 class="nsb-board-title">
              {isHotView && <IconFlame size={19} class="nsb-title-ico is-hot" />}
              {isLotteryView && <IconGift size={19} class="nsb-title-ico is-lottery" />}
              {isSearchView && <IconSearch size={18} class="nsb-title-ico" />}
              <span>{categoryTitle}</span>
            </h1>
            {isHotView && hotSampledCount > 0 && (
              <span class="nsb-board-sub ns-num">
                采样 {hotSampledCount} 帖{hotFetchedAt ? ` · ${formatRelativeTime(new Date(hotFetchedAt).toISOString())}更新` : ''}
              </span>
            )}
            {isLotteryView && (
              <a href="/lucky" class="nsb-lucky-link">
                官方开奖工具 <IconExternal size={12} />
              </a>
            )}
          </div>

          <div class="nsb-board-head-actions">
            {!isHotView && !isLotteryView && (
              <div class="nsb-seg-control" role="tablist" aria-label="排序方式">
                <button
                  type="button"
                  role="tab"
                  aria-selected={sort === 'replyTime'}
                  class={`nsb-seg-btn${sort === 'replyTime' ? ' is-active' : ''}`}
                  onClick={() => onChangeSort('replyTime')}
                >
                  最新回复
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sort === 'postTime'}
                  class={`nsb-seg-btn${sort === 'postTime' ? ' is-active' : ''}`}
                  onClick={() => onChangeSort('postTime')}
                >
                  最新发布
                </button>
              </div>
            )}

            <button
              type="button"
              class={`nsb-refresh-btn${loading ? ' is-spinning' : ''}`}
              onClick={onRefresh}
              title="刷新列表 (R)"
              aria-label="刷新列表"
            >
              <IconRefresh size={15} />
            </button>
          </div>
        </div>

        {/* Sub-toolbar: Quick Filter Chips (or Hot/Lottery/Search controls) */}
        {isHotView ? (
          <div class="nsb-hot-controls">
            <div class="nsb-hot-row">
              <div class="nsb-pill-group">
                {HOT_TIME_RANGES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    class={`nsb-filter-chip${hotTimeRange === r.id ? ' is-active' : ''}`}
                    title={r.title}
                    onClick={() => onChangeHotTimeRange(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <div class="nsb-seg-control is-compact">
                {([
                  ['composite', '综合'],
                  ['comments', '热议'],
                  ['views', '浏览'],
                  ['award', '精华'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    class={`nsb-seg-btn${hotSort === id ? ' is-active' : ''}`}
                    onClick={() => onChangeHotSort(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div class="nsb-hot-cats">
              {HOT_FILTER_CATS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  class={`nsb-cat-chip${hotCategoryFilter === c.key ? ' is-active' : ''}`}
                  onClick={() => onChangeHotCategory(c.key)}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        ) : isLotteryView ? (
          <div class="nsb-filter-bar">
            <div class="nsb-pill-group">
              <button
                type="button"
                class={`nsb-filter-chip${lotteryFilter === 'all' ? ' is-active' : ''}`}
                onClick={() => setLotteryFilter('all')}
              >
                全部 <span class="ns-num">{lotteryCounts.all}</span>
              </button>
              <button
                type="button"
                class={`nsb-filter-chip${lotteryFilter === 'active' ? ' is-active' : ''}`}
                onClick={() => setLotteryFilter('active')}
              >
                进行中 <span class="ns-num">{lotteryCounts.active}</span>
              </button>
              <button
                type="button"
                class={`nsb-filter-chip${lotteryFilter === 'ended' ? ' is-active' : ''}`}
                onClick={() => setLotteryFilter('ended')}
              >
                已开奖 <span class="ns-num">{lotteryCounts.ended}</span>
              </button>
            </div>
          </div>
        ) : isSearchView ? (
          <div class="nsb-filter-bar">
            <div class="nsb-pill-group">
              {HOT_FILTER_CATS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  class={`nsb-cat-chip${searchCategory === c.key ? ' is-active' : ''}`}
                  onClick={() => onChangeSearchCategory(c.key)}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <button type="button" class="nsb-filter-chip" onClick={onOpenSpotlight}>
              修改搜索词
            </button>
          </div>
        ) : (
          <div class="nsb-filter-bar">
            <div class="nsb-pill-group">
              {(activeCategory === 'all' || activeCategory === 'award') && (
                <button
                  type="button"
                  class={`nsb-filter-chip${settings.hidePromotionInAll ? ' is-active' : ''}`}
                  onClick={() => onUpdateSettings({ hidePromotionInAll: !settings.hidePromotionInAll })}
                  title="隐藏全部讨论中的推广版块帖子"
                >
                  隐藏推广
                </button>
              )}
              <button
                type="button"
                class={`nsb-filter-chip${settings.hideSoldPosts ? ' is-active' : ''}`}
                onClick={() => onUpdateSettings({ hideSoldPosts: !settings.hideSoldPosts })}
                title="自动隐藏标题含已出/已收/已满的帖子"
              >
                隐藏已出
              </button>
              <button
                type="button"
                class={`nsb-filter-chip${settings.hideReadPosts ? ' is-active' : ''}`}
                onClick={() => onUpdateSettings({ hideReadPosts: !settings.hideReadPosts })}
                title="仅看未读帖子"
              >
                只看未读
              </button>
            </div>

            {hiddenCount > 0 && (
              <button
                type="button"
                class={`nsb-hidden-pill${showHidden ? ' is-showing' : ''}`}
                onClick={() => setShowHidden((v) => !v)}
                title={`已过滤：推广 ${hiddenByReason.promo} / 已出 ${hiddenByReason.sold} / 关键词 ${hiddenByReason.keyword} / 屏蔽 ${hiddenByReason.user} / 已读 ${hiddenByReason.read}`}
              >
                {showHidden ? '恢复过滤' : `已过滤 ${hiddenCount} 帖`}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Error State */}
      {error && (
        <div class="nsb-state-card is-error">
          <div>{error}</div>
          <button type="button" class="nsb-state-btn" onClick={onRefresh}>
            重试加载
          </button>
        </div>
      )}

      {/* Main Discussion Feed Card */}
      <div class="nsb-feed-card" role="feed" aria-busy={loading}>
        {loading && visible.length === 0 ? (
          <div class="nsb-skeleton-list" aria-hidden="true">
            {Array.from({ length: 10 }, (_, idx) => (
              <div key={idx} class="nsb-skeleton-row">
                <div class="nsb-skel-avatar" />
                <div class="nsb-skel-body">
                  <div class="nsb-skel-line" style={{ width: `${62 + (idx % 4) * 9}%` }} />
                  <div class="nsb-skel-line is-sm" style={{ width: `${32 + (idx % 3) * 11}%` }} />
                </div>
                <div class="nsb-skel-stat" />
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div class="nsb-empty-state">
            <div class="nsb-empty-title">暂无符合条件的讨论</div>
            <div class="nsb-empty-desc">
              {hiddenCount > 0
                ? `当前共有 ${hiddenCount} 条帖子被本地过滤规则隐藏。`
                : '可以尝试刷新列表或切换其他版块查看。'}
            </div>
            <div class="nsb-empty-actions">
              {hiddenCount > 0 && (
                <button type="button" class="nsb-state-btn" onClick={() => setShowHidden(true)}>
                  临时显示被过滤帖子
                </button>
              )}
              <button type="button" class="nsb-state-btn is-primary" onClick={onRefresh}>
                刷新列表
              </button>
              <button type="button" class="nsb-state-btn" onClick={onOpenSettings}>
                管理过滤规则
              </button>
            </div>
          </div>
        ) : (
          visible.map((item, idx) => {
            const readRec = readMap[String(item.postId)];
            const isRead = Boolean(readRec);
            const newReplies =
              readRec && item.commentsCount > readRec.comments
                ? item.commentsCount - readRec.comments
                : 0;
            const isSelected = idx === selectedIndex;
            const isCurrentOpen = activePostId === item.postId;
            const endedLottery = isLotteryView && isLotteryEnded(item);

            return (
              <article
                key={item.postId}
                class={`nsb-post-row${isRead ? ' is-read' : ''}${isSelected ? ' is-selected' : ''}${isCurrentOpen ? ' is-open' : ''}${item.isPinned ? ' is-pinned' : ''}`}
                onMouseEnter={() => schedulePrefetch(item.postId)}
                onMouseLeave={cancelPrefetch}
              >
                {isHotView && (
                  <div class={`nsb-row-rank ns-num${idx < 3 ? ` is-top-${idx + 1}` : ''}`}>
                    {idx + 1}
                  </div>
                )}

                <a
                  href={`/space/${item.authorUid}`}
                  class="nsb-row-avatar-link"
                  title={item.authorName}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (item.authorUid) onOpenSpace(item.authorUid);
                  }}
                >
                  <img
                    src={item.authorAvatar || `/avatar/${item.authorUid}.png`}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    class="nsb-row-avatar"
                  />
                </a>

                <div class="nsb-row-main">
                  <div class="nsb-row-title-line">
                    {item.isPinned && <span class="nsb-tag is-pin">置顶</span>}
                    {item.isAward && <span class="nsb-tag is-award">精华</span>}
                    {endedLottery && <span class="nsb-tag is-ended">已开奖</span>}
                    {item.rankLimit && item.rankLimit > 0 && (
                      <span class="nsb-tag is-lv-limit ns-num" title={`需 Lv${item.rankLimit} 及以上可访问`}>
                        Lv{item.rankLimit}+
                      </span>
                    )}
                    {item.isLocked && (
                      <span class="nsb-tag is-lock" title="帖子已锁定">
                        <IconLock size={11} />
                      </span>
                    )}
                    <a
                      href={item.href || `/post-${item.postId}-1`}
                      class="nsb-row-title"
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                        e.preventDefault();
                        onOpenPost(item.postId, item.title);
                      }}
                    >
                      {item.title}
                    </a>
                  </div>

                  <div class="nsb-row-meta">
                    <button
                      type="button"
                      class="nsb-meta-author"
                      onClick={() => {
                        if (item.authorUid) onOpenSpace(item.authorUid);
                      }}
                    >
                      {item.authorName}
                    </button>
                    <UserInlineBadges
                      uid={item.authorUid}
                      extendedLevelEnabled={settings.extendedLevelEnabled}
                      compact
                    />
                    {item.categoryName && activeCategory !== item.categoryKey && (
                      <button
                        type="button"
                        class="nsb-meta-cat"
                        onClick={() => onSelectCategory(item.categoryKey)}
                      >
                        {item.categoryName}
                      </button>
                    )}
                    {item.lastCommenterName && item.lastCommenterName !== item.authorName && (
                      <span class="nsb-meta-replier">
                        最新回复 {item.lastCommenterName}
                      </span>
                    )}
                    <span class="nsb-meta-time">{item.lastActiveRel}</span>
                  </div>
                </div>

                <div class="nsb-row-stats ns-num">
                  <button
                    type="button"
                    class={`nsb-stat-comments${item.commentsCount > 0 ? ' has-replies' : ''}${newReplies > 0 ? ' has-new' : ''}`}
                    title={
                      newReplies > 0
                        ? `共 ${item.commentsCount} 条回复，上次阅读后新增 ${newReplies} 条`
                        : `${item.commentsCount} 条回复`
                    }
                    onClick={() => onOpenPost(item.postId, item.title)}
                  >
                    <span>{formatCompactCount(item.commentsCount)}</span>
                    {newReplies > 0 && <span class="nsb-new-delta">+{newReplies}</span>}
                  </button>
                  <span class="nsb-stat-views" title={`${item.views} 次浏览`}>
                    {formatCompactCount(item.views)} 浏览
                  </span>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Pagination / Infinite Scroll */}
      {!isHotView && visible.length > 0 && (
        <div class="nsb-load-more-wrap">
          <div ref={sentinelRef} class="nsb-sentinel" aria-hidden="true" />
          {hasMore ? (
            <button
              type="button"
              class="nsb-load-more-btn"
              disabled={loadingMore}
              onClick={onLoadMore}
            >
              {loadingMore ? '正在加载更多讨论...' : '加载更多讨论'}
            </button>
          ) : (
            <div class="nsb-end-label">已加载全部内容</div>
          )}
        </div>
      )}

      <SiteFooter
        onOpenCommunity={onOpenCommunity}
        onOpenPost={onOpenPost}
        onOpenAssets={onOpenAssets}
      />

      {showBackTop && (
        <button
          type="button"
          class="nsb-backtop-btn"
          onClick={scrollToTop}
          title="回到顶部"
          aria-label="回到顶部"
        >
          <IconArrowUp size={17} />
        </button>
      )}
    </div>
  );
}
