import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  AppleUiSettings,
  MainViewKind,
  NsCategory,
  NsPostListItem,
  NsRotateTopic,
  SortMode,
} from '../types/nodeseek';
import type { ReadRecord } from '../services/storage';
import type { AssetTab } from './TopBar';
import { filterFeedItems } from '../services/filters';
import { formatRelativeTime } from '../services/nodeseek-api';
import { SiteFooter } from './SiteFooter';
import {
  IconChevronLeft,
  IconChevronRight,
  IconFilter,
  IconGlobe,
  IconRefresh,
  IconSearch,
  IconShield,
  IconUsers,
} from './Icons';

interface FeedViewProps {
  activeCategory: string;
  categories: NsCategory[];
  searchQuery?: string;
  items: NsPostListItem[];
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
  onChangeSort: (sort: SortMode) => void;
  onRefresh: () => void;
  onLoadMore: () => void;
  onSearchPosts: (query: string) => void;
  onOpenCommunity: (view: Exclude<MainViewKind, 'feed'>, query?: string) => void;
  onOpenAssets: (tab: AssetTab) => void;
  onOpenPost: (postId: number, title?: string, targetFloor?: number) => void;
  onOpenSpace: (uid: number) => void;
  onSelectCategory: (key: string) => void;
  onToggleSetting: (patch: Partial<AppleUiSettings>) => void;
  onOpenSettings: () => void;
}

export function FeedView({
  activeCategory,
  categories,
  searchQuery,
  items,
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
  onChangeSort,
  onRefresh,
  onLoadMore,
  onSearchPosts,
  onOpenCommunity,
  onOpenAssets,
  onOpenPost,
  onOpenSpace,
  onSelectCategory,
  onToggleSetting,
  onOpenSettings,
}: FeedViewProps) {
  const [localFilter, setLocalFilter] = useState('');
  const [searchBox, setSearchBox] = useState(searchQuery || '');
  const [tempShowHidden, setTempShowHidden] = useState(false);
  const [announceIdx, setAnnounceIdx] = useState(0);
  const [announceExpanded, setAnnounceExpanded] = useState(false);
  const mainScrollRef = useRef<HTMLElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSearchBox(searchQuery || '');
  }, [searchQuery]);

  // Reset scroll position and local view filters immediately whenever category, sort, or search changes
  useEffect(() => {
    setAnnounceIdx(0);
    setLocalFilter('');
    setTempShowHidden(false);
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [activeCategory, sort, searchQuery]);

  const readPostIds = useMemo(() => {
    const set = new Set<number>();
    for (const k of Object.keys(readMap)) set.add(Number(k));
    return set;
  }, [readMap]);

  const filtered = useMemo(
    () =>
      filterFeedItems(items, settings, {
        activeCategory,
        officialBlockedNames,
        readPostIds,
        temporarilyShowHidden: tempShowHidden,
        localSearch: localFilter,
      }),
    [items, settings, activeCategory, officialBlockedNames, readPostIds, tempShowHidden, localFilter]
  );

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || loading || loadingMore) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) onLoadMore();
      },
      { rootMargin: '260px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loading, loadingMore, onLoadMore]);

  const headingTitle =
    activeCategory === 'all'
      ? '全部讨论'
      : activeCategory === 'award'
        ? '精品推荐'
        : activeCategory === 'search'
          ? `搜索「${searchQuery || ''}」`
          : categories.find((c) => c.key === activeCategory)?.cn_text || activeCategory;

  const currentAnnouncement = rotateTopics[announceIdx % Math.max(1, rotateTopics.length)];

  const hiddenParts: string[] = [];
  if (filtered.hiddenByReason.promo) hiddenParts.push(`推广 ${filtered.hiddenByReason.promo}`);
  if (filtered.hiddenByReason.sold) hiddenParts.push(`已出/已满 ${filtered.hiddenByReason.sold}`);
  if (filtered.hiddenByReason.keyword) hiddenParts.push(`关键词 ${filtered.hiddenByReason.keyword}`);
  if (filtered.hiddenByReason.user) hiddenParts.push(`屏蔽用户 ${filtered.hiddenByReason.user}`);
  if (filtered.hiddenByReason.read) hiddenParts.push(`已读 ${filtered.hiddenByReason.read}`);

  return (
    <main ref={mainScrollRef} class="ns-main-scroll" aria-label="讨论列表">
      <div class="ns-feed-container">
        {/* Feed Header & Controls */}
        <div class="ns-feed-header">
          <div class="ns-feed-title-wrap">
            <h1 class="ns-feed-title">{headingTitle}</h1>
            {!loading && filtered.visible.length > 0 && (
              <span class="ns-feed-subtitle ns-num">{filtered.visible.length} 篇</span>
            )}
          </div>

          <div class="ns-feed-controls">
            <div class="ns-inline-filter" title="过滤当前已加载列表">
              <IconSearch size={13} />
              <input
                type="text"
                value={localFilter}
                placeholder="筛选当前页..."
                onInput={(e) => setLocalFilter((e.target as HTMLInputElement).value)}
              />
            </div>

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

            <button
              type="button"
              class={`ns-chip-btn${settings.hideSoldPosts ? ' is-active' : ''}`}
              onClick={() => onToggleSetting({ hideSoldPosts: !settings.hideSoldPosts })}
              title="隐藏标题含[已出]/[已满]/[已售]的帖子"
            >
              <IconFilter size={13} />
              <span>藏已出</span>
            </button>

            <button
              type="button"
              class="ns-chip-btn"
              onClick={onOpenSettings}
              title="配置关键词屏蔽与广告屏蔽"
            >
              <IconShield size={13} />
              <span>屏蔽规则</span>
            </button>

            <button
              type="button"
              class="ns-icon-btn"
              onClick={onRefresh}
              title="刷新当前列表"
              aria-label="刷新列表"
            >
              <IconRefresh size={15} />
            </button>
          </div>
        </div>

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
        {rotateTopics.length > 0 && currentAnnouncement && (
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

        {announceExpanded && rotateTopics.length > 1 && (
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
              const readRec = readMap[String(item.postId)];
              const isRead = Boolean(readRec);
              const unreadDelta =
                readRec && item.commentsCount > readRec.comments
                  ? item.commentsCount - readRec.comments
                  : 0;
              const isSelected = idx === selectedIndex || item.postId === activePostId;

              return (
                <article
                  key={item.postId}
                  role="listitem"
                  class={`ns-post-row${isRead && unreadDelta === 0 ? ' is-read' : ''}${isSelected ? ' is-selected' : ''}`}
                  onClick={() => onOpenPost(item.postId, item.title)}
                >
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
                    <div class="ns-post-title-line">
                      {item.isPinned && <span class="ns-micro-badge is-pin">置顶</span>}
                      {item.isAward && <span class="ns-micro-badge is-award">精华</span>}
                      {item.isLocked && <span class="ns-micro-badge is-lock">锁定</span>}
                      {item.rankLimit ? (
                        <span class="ns-micro-badge is-lock">Lv{item.rankLimit}</span>
                      ) : null}
                      <h2 class="ns-post-title">{item.title}</h2>
                    </div>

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
                      {item.categoryName && (
                        <span
                          class="ns-post-cat"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (item.categoryKey) onSelectCategory(item.categoryKey);
                          }}
                        >
                          {item.categoryName}
                        </span>
                      )}
                      {item.views > 0 && <span>{item.views} 浏览</span>}
                      {item.lastCommenterName && item.commentsCount > 0 && (
                        <span>最后回复 {item.lastCommenterName}</span>
                      )}
                    </div>
                  </div>

                  <div class="ns-post-right">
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
              <div style={{ fontWeight: 600, color: 'var(--ns-text-primary)' }}>暂无匹配的讨论</div>
              <div style={{ fontSize: '13px' }}>
                {filtered.hiddenCount > 0
                  ? `当前有 ${filtered.hiddenCount} 条内容被屏蔽或过滤规则隐藏。`
                  : '尝试切换版块、清除筛选词或刷新列表。'}
              </div>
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
          {loading ? null : loadingMore ? (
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
    </main>
  );
}
