import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  AppleUiSettings,
  HotSortMode,
  MainViewKind,
  NsCategory,
  NsHotPostItem,
  NsPostListItem,
  NsRotateTopic,
  SortMode,
} from '../types/nodeseek';
import type { ReadRecord } from '../services/storage';
import type { AssetTab } from './TopBar';
import { filterFeedItems } from '../services/filters';
import {
  fetchMultiPagePool,
  formatRelativeTime,
  sortHotItems,
} from '../services/nodeseek-api';
import { HighlightText } from './HighlightText';
import { SiteFooter } from './SiteFooter';
import {
  IconArrowUp,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconFlame,
  IconGlobe,
  IconRefresh,
  IconSearch,
  IconTrending,
  IconUsers,
} from './Icons';

interface FeedViewProps {
  activeCategory: string;
  categories: NsCategory[];
  searchQuery?: string;
  items: NsPostListItem[];
  hotItems: NsHotPostItem[];
  hotSort: HotSortMode;
  hotCategoryFilter: string;
  hotPages: number;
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
  focusFilterTick: number;
  onChangeSort: (sort: SortMode) => void;
  onChangeHotSort: (sort: HotSortMode) => void;
  onChangeHotCategory: (cat: string) => void;
  onChangeHotPages: (pages: number) => void;
  onRefresh: () => void;
  onLoadMore: () => void;
  onSearchPosts: (query: string) => void;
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

export function FeedView({
  activeCategory,
  categories,
  searchQuery,
  items,
  hotItems,
  hotSort,
  hotCategoryFilter,
  hotPages,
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
  focusFilterTick,
  onChangeSort,
  onChangeHotSort,
  onChangeHotCategory,
  onChangeHotPages,
  onRefresh,
  onLoadMore,
  onSearchPosts,
  onOpenCommunity,
  onOpenAssets,
  onOpenPost,
  onOpenSpace,
  onSelectCategory,
  onOpenSettings,
}: FeedViewProps) {
  const [searchBox, setSearchBox] = useState(searchQuery || '');
  const [localFuzzy, setLocalFuzzy] = useState('');
  const [deepPool, setDeepPool] = useState<NsPostListItem[] | null>(null);
  const [deepScanning, setDeepScanning] = useState(false);
  const [tempShowHidden, setTempShowHidden] = useState(false);
  const [announceIdx, setAnnounceIdx] = useState(0);
  const [announceExpanded, setAnnounceExpanded] = useState(false);
  const [showBackTop, setShowBackTop] = useState(false);

  const mainScrollRef = useRef<HTMLElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const fuzzyInputRef = useRef<HTMLInputElement>(null);
  const deepAbortRef = useRef<AbortController | null>(null);

  const isHotView = activeCategory === 'hot';

  useEffect(() => {
    setSearchBox(searchQuery || '');
  }, [searchQuery]);

  // Focus fuzzy filter input when user triggers 'F' shortcut from App
  useEffect(() => {
    if (focusFilterTick > 0) {
      fuzzyInputRef.current?.focus();
      fuzzyInputRef.current?.select();
    }
  }, [focusFilterTick]);

  // Reset scroll position and local view state immediately whenever category, sort, or search changes
  useEffect(() => {
    setAnnounceIdx(0);
    setAnnounceExpanded(false);
    setTempShowHidden(false);
    setLocalFuzzy('');
    setDeepPool(null);
    deepAbortRef.current?.abort();
    setDeepScanning(false);
    setShowBackTop(false);
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [activeCategory, sort, searchQuery]);

  useEffect(() => {
    return () => {
      deepAbortRef.current?.abort();
    };
  }, []);

  const readPostIds = useMemo(() => {
    const set = new Set<number>();
    for (const k of Object.keys(readMap)) set.add(Number(k));
    return set;
  }, [readMap]);

  // Source items for current view (Hot ranked list, deep multi-page fuzzy pool, or regular feed items)
  const sourceItems = useMemo<NsPostListItem[]>(() => {
    if (isHotView) {
      return sortHotItems(hotItems, hotSort, hotCategoryFilter);
    }
    if (deepPool && localFuzzy.trim()) {
      const byId = new Map<number, NsPostListItem>();
      for (const it of items) byId.set(it.postId, it);
      for (const it of deepPool) {
        if (!byId.has(it.postId)) byId.set(it.postId, it);
      }
      return Array.from(byId.values());
    }
    return items;
  }, [isHotView, hotItems, hotSort, hotCategoryFilter, deepPool, localFuzzy, items]);

  const filtered = useMemo(
    () =>
      filterFeedItems(sourceItems, settings, {
        activeCategory,
        officialBlockedNames,
        readPostIds,
        temporarilyShowHidden: tempShowHidden,
        localSearch: localFuzzy,
        sortByRelevance: Boolean(localFuzzy.trim()),
      }),
    [sourceItems, settings, activeCategory, officialBlockedNames, readPostIds, tempShowHidden, localFuzzy]
  );

  // Trigger multi-page deep fuzzy scan (4 pages)
  const handleDeepFuzzyScan = async () => {
    if (deepScanning) return;
    deepAbortRef.current?.abort();
    const controller = new AbortController();
    deepAbortRef.current = controller;
    setDeepScanning(true);
    try {
      const pool = await fetchMultiPagePool(activeCategory, sort, 4, controller.signal);
      if (!controller.signal.aborted) {
        setDeepPool(pool);
      }
    } catch {
      // ignore aborted or failed scan
    } finally {
      if (!controller.signal.aborted) {
        setDeepScanning(false);
      }
    }
  };

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || isHotView || !hasMore || loading || loadingMore || localFuzzy.trim()) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) onLoadMore();
      },
      { rootMargin: '260px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [isHotView, hasMore, loading, loadingMore, localFuzzy, onLoadMore]);

  const headingTitle =
    activeCategory === 'all'
      ? '全部讨论'
      : activeCategory === 'hot'
        ? '热门榜单'
        : activeCategory === 'award'
          ? '精品推荐'
          : activeCategory === 'search'
            ? `搜索「${searchQuery || ''}」`
            : categories.find((c) => c.key === activeCategory)?.cn_text || activeCategory;

  const currentAnnouncement = !isHotView
    ? rotateTopics[announceIdx % Math.max(1, rotateTopics.length)]
    : undefined;

  const hiddenParts: string[] = [];
  if (filtered.hiddenByReason.promo) hiddenParts.push(`推广 ${filtered.hiddenByReason.promo}`);
  if (filtered.hiddenByReason.sold) hiddenParts.push(`已出/已满 ${filtered.hiddenByReason.sold}`);
  if (filtered.hiddenByReason.keyword) hiddenParts.push(`关键词 ${filtered.hiddenByReason.keyword}`);
  if (filtered.hiddenByReason.user) hiddenParts.push(`屏蔽用户 ${filtered.hiddenByReason.user}`);
  if (filtered.hiddenByReason.read) hiddenParts.push(`已读 ${filtered.hiddenByReason.read}`);

  const fuzzyTrimmed = localFuzzy.trim();

  const availableHotCats = useMemo(() => {
    if (categories.length === 0) return HOT_FILTER_CATS;
    const catMap = new Map(categories.map((c) => [c.key, c.cn_text]));
    return HOT_FILTER_CATS.map((c) => ({
      key: c.key,
      label: c.key === 'all' ? '全站' : catMap.get(c.key) || c.label,
    }));
  }, [categories]);

  const hotUpdatedStr = hotFetchedAt
    ? formatRelativeTime(new Date(hotFetchedAt).toISOString(), '刚刚')
    : '';

  return (
    <main
      ref={mainScrollRef}
      class="ns-main-scroll"
      aria-label={isHotView ? '热门榜单' : '讨论列表'}
      onScroll={() => {
        const top = mainScrollRef.current?.scrollTop || 0;
        setShowBackTop(top > 480);
      }}
    >
      <div class="ns-feed-container">
        {/* Feed Header & Controls (Minimalist Apple Rhythm) */}
        <div class="ns-feed-header">
          <div class="ns-feed-title-wrap">
            <h1 class="ns-feed-title" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              {isHotView && <IconTrending size={20} class="ns-hot-heading-icon" />}
              <span>{headingTitle}</span>
            </h1>
            {!loading && filtered.visible.length > 0 && (
              <span class="ns-feed-subtitle ns-num">
                {fuzzyTrimmed
                  ? `匹配 ${filtered.visible.length} 篇`
                  : isHotView
                    ? `Top ${filtered.visible.length}${hotSampledCount ? ` · 采样 ${hotSampledCount} 帖` : ''}`
                    : `${filtered.visible.length} 篇`}
              </span>
            )}
          </div>

          <div class="ns-feed-controls">
            {/* Instant Fuzzy Filter Input (supports Pinyin initials, multi-word, typo tolerance) */}
            <div class={`ns-inline-filter ns-feed-fuzzy${fuzzyTrimmed ? ' has-value' : ''}`}>
              <IconSearch size={13} />
              <input
                ref={fuzzyInputRef}
                type="text"
                value={localFuzzy}
                placeholder="模糊筛选 (拼音/多词)…"
                title="支持多关键词、中文拼音首字母（如 bwg、js）、子序列与拼写容错，快捷键 F"
                onInput={(e) => setLocalFuzzy((e.target as HTMLInputElement).value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setLocalFuzzy('');
                    (e.target as HTMLInputElement).blur();
                  } else if (e.key === 'Enter' && fuzzyTrimmed && filtered.visible.length === 0) {
                    onSearchPosts(fuzzyTrimmed);
                  }
                }}
              />
              {fuzzyTrimmed ? (
                <button
                  type="button"
                  class="ns-filter-clear-btn"
                  onClick={() => {
                    setLocalFuzzy('');
                    fuzzyInputRef.current?.focus();
                  }}
                  aria-label="清除筛选"
                >
                  <IconClose size={11} />
                </button>
              ) : (
                <span class="ns-kbd ns-fuzzy-kbd">F</span>
              )}
            </div>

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
            ) : activeCategory !== 'search' ? (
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
            ) : null}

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

        {/* Hot List Sub-toolbar: Category Filter Pills & Sampling Scope */}
        {isHotView && (
          <div class="ns-hot-subbar">
            <div class="ns-hot-cats" role="group" aria-label="热榜版块筛选">
              {availableHotCats.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  class={`ns-chip-btn${hotCategoryFilter === c.key ? ' is-active' : ''}`}
                  style={{ height: '27px', fontSize: '12px', padding: '0 10px' }}
                  onClick={() => onChangeHotCategory(c.key)}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div class="ns-hot-meta-right ns-num">
              {hotUpdatedStr && (
                <span style={{ fontSize: '11.5px', color: 'var(--ns-text-tertiary)' }}>
                  更新于 {hotUpdatedStr}
                </span>
              )}
              <button
                type="button"
                class={`ns-chip-btn${hotPages >= 8 ? ' is-active' : ''}`}
                style={{ height: '26px', fontSize: '11.5px', padding: '0 9px' }}
                disabled={loading}
                onClick={() => onChangeHotPages(hotPages >= 8 ? 4 : 8)}
                title="切换热榜采样深度：默认 4 页快速聚合，8 页覆盖更长周期热帖"
              >
                {hotPages >= 8 ? '深度 8 页' : '扩展至 8 页'}
              </button>
            </div>
          </div>
        )}

        {/* Active Fuzzy Filter Context Banner (with One-Click Deep 4-Page Scan + Full-Site Search) */}
        {fuzzyTrimmed && !loading && (
          <div class="ns-fuzzy-banner">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span class="ns-announce-tag">模糊匹配</span>
              <span style={{ fontSize: '12.5px', color: 'var(--ns-text-secondary)' }}>
                「{fuzzyTrimmed}」命中 <strong class="ns-num">{filtered.visible.length}</strong> 条
                {deepPool ? `（已扫描 ${sourceItems.length} 篇）` : `（当前已加载 ${sourceItems.length} 篇）`}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
              {!isHotView && !deepPool && (
                <button
                  type="button"
                  class="ns-btn ns-btn-secondary ns-btn-sm"
                  style={{ height: '25px', fontSize: '11.5px' }}
                  disabled={deepScanning}
                  onClick={() => void handleDeepFuzzyScan()}
                >
                  {deepScanning ? '扫描中…' : '深度扫描 4 页'}
                </button>
              )}
              <button
                type="button"
                class="ns-btn ns-btn-ghost ns-btn-sm"
                style={{ height: '25px', fontSize: '11.5px' }}
                onClick={() => onSearchPosts(fuzzyTrimmed)}
              >
                全站搜索
              </button>
            </div>
          </div>
        )}

        {/* Dedicated Search Bar when in /search view */}
        {activeCategory === 'search' && (
          <form
            class="ns-search-bar-card"
            onSubmit={(e) => {
              e.preventDefault();
              if (searchBox.trim()) onSearchPosts(searchBox.trim());
            }}
          >
            <IconSearch size={15} />
            <input
              type="text"
              value={searchBox}
              placeholder="输入关键词重新搜索站内帖子…"
              onInput={(e) => setSearchBox((e.target as HTMLInputElement).value)}
            />
            <button type="submit" class="ns-btn ns-btn-primary ns-btn-sm">
              搜帖子
            </button>
            <button
              type="button"
              class="ns-btn ns-btn-secondary ns-btn-sm"
              onClick={() => onOpenCommunity('members', searchBox.trim())}
            >
              <IconUsers size={13} />
              <span>搜用户</span>
            </button>
            <a
              href={`https://www.google.com/search?q=${encodeURIComponent(`site:www.nodeseek.com ${searchBox.trim()}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              class="ns-btn ns-btn-ghost ns-btn-sm"
            >
              <IconGlobe size={13} />
              <span>Google</span>
            </a>
          </form>
        )}

        {/* Compact Collapsible Announcement Bar */}
        {!isHotView && rotateTopics.length > 0 && currentAnnouncement && (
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

        {!isHotView && announceExpanded && rotateTopics.length > 1 && (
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
                  <div class="ns-skel" style={{ width: '34%', height: '12px' }} />
                </div>
                <div class="ns-skel" style={{ width: '34px', height: '22px', borderRadius: '999px' }} />
              </div>
            ))}
          </div>
        )}

        {/* Grouped Inset Post List */}
        {!loading && !error && filtered.visible.length > 0 && (
          <div class="ns-grouped-list" role="list">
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
              const ranges = filtered.matchRanges.get(item.postId);

              return (
                <article
                  key={item.postId}
                  role="listitem"
                  class={`ns-post-row${isRead && unreadDelta === 0 && !isHotView ? ' is-read' : ''}${isSelected ? ' is-selected' : ''}${isHotView ? ' is-hot-row' : ''}`}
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
                    onClick={(e) => {
                      e.stopPropagation();
                      if (item.authorUid) onOpenSpace(item.authorUid);
                    }}
                    title={`查看 ${item.authorName} 的主页`}
                  />

                  <div class="ns-post-body">
                    <h2 class="ns-post-title">
                      {item.isPinned && <span class="ns-micro-badge is-pin">置顶</span>}
                      {item.isAward && <span class="ns-micro-badge is-award">精华</span>}
                      {item.isLocked && <span class="ns-micro-badge is-lock">锁定</span>}
                      {item.rankLimit ? (
                        <span class="ns-micro-badge is-lock">Lv{item.rankLimit}</span>
                      ) : null}
                      <HighlightText text={item.title} ranges={ranges} />
                    </h2>

                    <div class="ns-post-meta ns-num">
                      <span
                        class="ns-post-author"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (item.authorUid) onOpenSpace(item.authorUid);
                        }}
                      >
                        {item.authorName}
                      </span>
                      {item.categoryName &&
                        (activeCategory === 'all' ||
                          activeCategory === 'hot' ||
                          activeCategory === 'award' ||
                          activeCategory === 'search') && (
                          <span
                            class="ns-post-cat-pill"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (item.categoryKey) onSelectCategory(item.categoryKey);
                            }}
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
                          title={`综合热度指数 ${hotItem.heatScore}（基于回复数、浏览量、时效与精华加权）`}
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
                {fuzzyTrimmed ? `未找到与「${fuzzyTrimmed}」模糊匹配的讨论` : '暂无匹配的讨论'}
              </div>
              <div style={{ fontSize: '13px' }}>
                {fuzzyTrimmed
                  ? '可尝试扫描更多分页，或直接使用站内搜索检索全部历史帖子。'
                  : filtered.hiddenCount > 0
                    ? `当前有 ${filtered.hiddenCount} 条内容被屏蔽或过滤规则隐藏。`
                    : '尝试切换版块或刷新列表。'}
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
                {fuzzyTrimmed && !isHotView && !deepPool && (
                  <button
                    type="button"
                    class="ns-btn ns-btn-primary ns-btn-sm"
                    disabled={deepScanning}
                    onClick={() => void handleDeepFuzzyScan()}
                  >
                    {deepScanning ? '正在扫描 4 页…' : '深度模糊扫描 4 页'}
                  </button>
                )}
                {fuzzyTrimmed && (
                  <button
                    type="button"
                    class="ns-btn ns-btn-secondary ns-btn-sm"
                    onClick={() => onSearchPosts(fuzzyTrimmed)}
                  >
                    站内全量搜索「{fuzzyTrimmed}」
                  </button>
                )}
                {fuzzyTrimmed && (
                  <button
                    type="button"
                    class="ns-btn ns-btn-ghost ns-btn-sm"
                    onClick={() => setLocalFuzzy('')}
                  >
                    清除筛选
                  </button>
                )}
                {!fuzzyTrimmed && filtered.hiddenCount > 0 && (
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
          {loading || fuzzyTrimmed ? null : isHotView ? (
            filtered.visible.length > 0 && hotPages < 8 ? (
              <button
                type="button"
                class="ns-btn ns-btn-secondary ns-btn-sm"
                onClick={() => onChangeHotPages(8)}
              >
                扩大采样至 8 页，发现更多热帖
              </button>
            ) : filtered.visible.length > 0 ? (
              <span style={{ fontSize: '12.5px', color: 'var(--ns-text-tertiary)' }}>
                已聚合最近 {hotPages} 页共 {hotSampledCount} 篇讨论的热度排行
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
