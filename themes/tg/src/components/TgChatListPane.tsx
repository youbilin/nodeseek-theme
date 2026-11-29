import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  HotSortMode,
  HotTimeRange,
  LotteryFilterMode,
  NsCategory,
  NsHotPostItem,
  NsMessageSummary,
  NsNotificationItem,
  NsPostListItem,
  NsUnreadCounts,
  NsUser,
  SortMode,
  ThemeBaseSettings,
} from '@ns-shared/types/nodeseek';
import type { ReadRecord } from '@ns-shared/services/storage';
import { DEFAULT_CATEGORIES } from '@ns-shared/utils/categories';
import { filterFeedItems } from '@ns-shared/services/filters';
import {
  apiAtMeList,
  apiMarkAllRead,
  apiMarkOneRead,
  apiMessageList,
  apiReplyToMeList,
  filterLotteryItems,
  formatRelativeTime,
  invalidateCache,
  isLotteryEnded,
  prefetchPostPage,
  sortHotItems,
} from '@ns-shared/services/nodeseek-api';
import { requestUserBadges } from '@ns-shared/services/user-badges';
import { UserInlineBadges } from './UserInlineBadges';
import { TgAvatar } from './TgAvatar';
import {
  IconCheck,
  IconClose,
  IconDoubleCheck,
  IconEdit,
  IconExternal,
  IconFlame,
  IconGift,
  IconLock,
  IconMenu,
  IconPin,
  IconRefresh,
  IconSearch,
} from './Icons';

export interface TgChatListPaneProps {
  width: number;
  hidden?: boolean;
  inboxMode: boolean;
  inboxTab: 'message' | 'reply' | 'atMe';
  activeDmPeerUid: number | null;
  inboxRefreshSeq: number;
  unreadCounts: NsUnreadCounts;
  user: NsUser | null;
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
  onOpenDrawer: () => void;
  onChangeInboxTab: (tab: 'message' | 'reply' | 'atMe') => void;
  onSelectDmPeer: (peerUid: number, peerName: string) => void;
  onRefreshUnread: () => Promise<void> | void;
  onDecrementUnread: (channel: 'reply' | 'atMe' | 'message', delta?: number) => void;
  onClearChannelUnread: (channel: 'reply' | 'atMe' | 'message') => void;
  onChangeSort: (sort: SortMode) => void;
  onChangeSearchCategory: (cat: string) => void;
  onChangeHotSort: (sort: HotSortMode) => void;
  onChangeHotTimeRange: (range: HotTimeRange) => void;
  onChangeHotCategory: (cat: string) => void;
  onRefresh: () => void;
  onLoadMore: () => void;
  onVisibleItemsChange?: (items: NsPostListItem[]) => void;
  onSearchPosts: (query: string, cat?: string) => void;
  onOpenSpotlight: () => void;
  onOpenNewPost: () => void;
  onOpenPost: (postId: number, title?: string, targetFloor?: number, commentId?: number) => void;
  onOpenSpace: (uid: number) => void;
  onSelectCategory: (key: string) => void;
  onUpdateSettings: (patch: Partial<ThemeBaseSettings>) => void;
  onOpenSettings: () => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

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

function previewSnippet(raw: string): string {
  return raw
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '[图片]')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 56);
}

function peerColorVar(uid: number): string {
  return `var(--tg-peer-${Math.abs(uid || 0) % 7})`;
}

export function TgChatListPane({
  width,
  hidden = false,
  inboxMode,
  inboxTab,
  activeDmPeerUid,
  inboxRefreshSeq,
  unreadCounts,
  user,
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
  onOpenDrawer,
  onChangeInboxTab,
  onSelectDmPeer,
  onRefreshUnread,
  onDecrementUnread,
  onClearChannelUnread,
  onChangeSort,
  onChangeSearchCategory,
  onChangeHotSort,
  onChangeHotTimeRange,
  onChangeHotCategory,
  onRefresh,
  onLoadMore,
  onVisibleItemsChange,
  onSearchPosts,
  onOpenSpotlight,
  onOpenNewPost,
  onOpenPost,
  onOpenSpace,
  onSelectCategory,
  onUpdateSettings,
  onOpenSettings,
  onToast,
}: TgChatListPaneProps) {
  const [showHidden, setShowHidden] = useState(false);
  const [lotteryFilter, setLotteryFilter] = useState<LotteryFilterMode>('all');
  const [quickInput, setQuickInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const prefetchTimerRef = useRef<number | null>(null);

  // Native Inbox state (when inboxMode === true)
  const [inboxLoading, setInboxLoading] = useState(false);
  const [conversations, setConversations] = useState<NsMessageSummary[]>([]);
  const [replies, setReplies] = useState<NsNotificationItem[]>([]);
  const [mentions, setMentions] = useState<NsNotificationItem[]>([]);
  const [activeNotifId, setActiveNotifId] = useState<number | null>(null);
  const inboxReqIdRef = useRef(0);

  const isHotView = !inboxMode && activeCategory === 'hot';
  const isLotteryView = !inboxMode && activeCategory === 'lottery';
  const isSearchView = !inboxMode && activeCategory === 'search';

  const loadInboxList = async (tab: 'message' | 'reply' | 'atMe') => {
    if (!user) return;
    const reqId = ++inboxReqIdRef.current;
    setInboxLoading(true);
    try {
      if (tab === 'message') {
        const list = await apiMessageList();
        if (reqId !== inboxReqIdRef.current) return;
        setConversations(list);
      } else if (tab === 'reply') {
        const data = await apiReplyToMeList();
        if (reqId !== inboxReqIdRef.current) return;
        setReplies(data);
      } else {
        const data = await apiAtMeList();
        if (reqId !== inboxReqIdRef.current) return;
        setMentions(data);
      }
    } catch (e) {
      if (reqId !== inboxReqIdRef.current) return;
      onToast(e instanceof Error ? e.message : '加载消息列表失败', 'error');
    } finally {
      if (reqId === inboxReqIdRef.current) setInboxLoading(false);
    }
  };

  useEffect(() => {
    if (!inboxMode || !user) return;
    void loadInboxList(inboxTab);
  }, [inboxMode, inboxTab, inboxRefreshSeq, user?.member_id]);

  // Mark conversation row as read locally when opened in DM canvas
  useEffect(() => {
    if (!activeDmPeerUid || !user) return;
    setConversations((prev) =>
      prev.map((c) => {
        const cid = c.sender_id === user.member_id ? c.receiver_id : c.sender_id;
        return cid === activeDmPeerUid ? { ...c, viewed: 1 } : c;
      })
    );
  }, [activeDmPeerUid, user?.member_id]);

  const markSingleNotifRead = async (channel: 'reply-to-me' | 'at-me', item: NsNotificationItem) => {
    if (item.viewed) return;
    const countKey = channel === 'at-me' ? 'atMe' : 'reply';
    if (channel === 'at-me') {
      setMentions((prev) => prev.map((it) => (it.id === item.id ? { ...it, viewed: 1 } : it)));
    } else {
      setReplies((prev) => prev.map((it) => (it.id === item.id ? { ...it, viewed: 1 } : it)));
    }
    onDecrementUnread(countKey, 1);
    const ok = await apiMarkOneRead(channel, item.id);
    if (!ok) {
      if (channel === 'at-me') {
        setMentions((prev) => prev.map((it) => (it.id === item.id ? { ...it, viewed: 0 } : it)));
      } else {
        setReplies((prev) => prev.map((it) => (it.id === item.id ? { ...it, viewed: 0 } : it)));
      }
    }
    void onRefreshUnread();
  };

  const handleMarkAllInboxRead = async () => {
    const channel = inboxTab === 'reply' ? 'reply-to-me' : inboxTab === 'atMe' ? 'at-me' : 'message';
    try {
      const ok = await apiMarkAllRead(channel);
      if (ok) {
        onClearChannelUnread(inboxTab);
        if (inboxTab === 'reply') setReplies((prev) => prev.map((it) => ({ ...it, viewed: 1 })));
        else if (inboxTab === 'atMe') setMentions((prev) => prev.map((it) => ({ ...it, viewed: 1 })));
        else setConversations((prev) => prev.map((c) => ({ ...c, viewed: 1 })));
        onToast('已全部标为已读', 'success');
        void onRefreshUnread();
      } else {
        onToast('标记已读失败', 'error');
      }
    } catch {
      onToast('标记已读失败', 'error');
    }
  };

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

  const filterCategoryOptions = useMemo(() => {
    const base = categories.length > 0 ? categories : DEFAULT_CATEGORIES;
    return [
      { key: 'all', label: '全站' },
      ...base.filter((c) => c.key && !c.adminOnly).map((c) => ({ key: c.key, label: c.cn_text })),
    ];
  }, [categories]);

  const folderTitle = useMemo(() => {
    if (inboxMode) return '消息与私信';
    if (activeCategory === 'all') return '全部讨论';
    if (activeCategory === 'hot') return '热门榜单';
    if (activeCategory === 'lottery') return '抽奖福利';
    if (activeCategory === 'award') return '精品推荐';
    if (activeCategory === 'search') return searchQuery ? `搜索 "${searchQuery}"` : '站内搜索';
    return catNameMap.get(activeCategory) || activeCategory;
  }, [inboxMode, activeCategory, searchQuery, catNameMap]);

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

  const { visible: baseVisible, hiddenCount, hiddenByReason } = useMemo(
    () =>
      filterFeedItems(activeItems, settings, {
        activeCategory,
        officialBlockedNames,
        readPostIds,
        temporarilyShowHidden: showHidden,
      }),
    [activeItems, settings, activeCategory, officialBlockedNames, readPostIds, showHidden]
  );

  // Instant local filter inside the chat list when typing in the Telegram search pill
  const localFilterText = quickInput.trim().toLowerCase();
  const visible = useMemo(() => {
    if (!localFilterText || inboxMode) return baseVisible;
    return baseVisible.filter(
      (it) =>
        it.title.toLowerCase().includes(localFilterText) ||
        it.authorName.toLowerCase().includes(localFilterText) ||
        (it.categoryName || '').toLowerCase().includes(localFilterText)
    );
  }, [baseVisible, localFilterText, inboxMode]);

  useEffect(() => {
    if (!inboxMode) onVisibleItemsChange?.(visible);
  }, [visible, inboxMode, onVisibleItemsChange]);

  useEffect(() => {
    if (inboxMode || visible.length === 0) return;
    const uids = visible
      .slice(0, 32)
      .map((it) => it.authorUid)
      .filter((u) => u > 0);
    if (uids.length > 0) requestUserBadges(uids, 'high');
  }, [visible, inboxMode]);

  useEffect(() => {
    if (scrollTopSeq <= 0) return;
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [scrollTopSeq]);

  useEffect(() => {
    if (inboxMode || selectedIndex < 0) return;
    const row = scrollRef.current?.querySelector<HTMLElement>(`[data-stream-idx="${selectedIndex}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, inboxMode]);

  useEffect(() => {
    const el = sentinelRef.current;
    const root = scrollRef.current;
    if (inboxMode || !el || !root || !hasMore || loading || loadingMore || isHotView || localFilterText) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) onLoadMore();
      },
      { root, rootMargin: '280px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [inboxMode, hasMore, loading, loadingMore, isHotView, localFilterText, onLoadMore]);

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

  const filteredConversations = useMemo(() => {
    if (!localFilterText) return conversations;
    return conversations.filter((c) => {
      const peerName = user && c.sender_id === user.member_id ? c.receiver_name : c.sender_name;
      return (
        peerName.toLowerCase().includes(localFilterText) ||
        (c.content || '').toLowerCase().includes(localFilterText)
      );
    });
  }, [conversations, localFilterText, user]);

  const filteredNotifs = useMemo(() => {
    const list = inboxTab === 'atMe' ? mentions : replies;
    if (!localFilterText) return list;
    return list.filter(
      (n) =>
        n.title.toLowerCase().includes(localFilterText) ||
        n.commenter_name.toLowerCase().includes(localFilterText)
    );
  }, [inboxTab, mentions, replies, localFilterText]);

  return (
    <section
      class={`tg-list-pane${hidden ? ' is-hidden' : ''}`}
      style={{ '--tg-list-w': `${width}px` } as Record<string, string>}
      aria-label={inboxMode ? '消息与私信列表' : '讨论列表'}
    >
      {/* 56px Authentic Telegram Top Search Header */}
      <div class="tg-list-header">
        <button
          type="button"
          class="tg-hdr-btn tg-mobile-only"
          onClick={onOpenDrawer}
          aria-label="打开主菜单"
        >
          <IconMenu size={19} />
        </button>

        <div class="tg-search-pill">
          <IconSearch size={15} class="tg-search-ico" />
          <input
            type="text"
            class="tg-search-input"
            value={quickInput}
            placeholder={inboxMode ? '筛选会话或通知…' : `搜索 ${folderTitle}（回车全站搜）`}
            onInput={(e) => setQuickInput((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setQuickInput('');
                (e.target as HTMLInputElement).blur();
              } else if (e.key === 'Enter' && !inboxMode && quickInput.trim()) {
                e.preventDefault();
                onSearchPosts(quickInput.trim(), 'all');
              }
            }}
          />
          {quickInput ? (
            <button
              type="button"
              class="tg-search-clear"
              onClick={() => setQuickInput('')}
              aria-label="清除搜索词"
            >
              <IconClose size={13} />
            </button>
          ) : (
            <button
              type="button"
              class="tg-search-kbd"
              onClick={onOpenSpotlight}
              title="打开全局命令面板 (⌘K)"
            >
              ⌘K
            </button>
          )}
        </div>

        {user && !inboxMode && (
          <button
            type="button"
            class="tg-hdr-btn"
            onClick={onOpenNewPost}
            title="发布新讨论"
            aria-label="发布新讨论"
          >
            <IconEdit size={16} />
          </button>
        )}

        <button
          type="button"
          class={`tg-hdr-btn${(inboxMode ? inboxLoading : loading) ? ' is-spinning' : ''}`}
          onClick={() => {
            if (inboxMode) {
              void loadInboxList(inboxTab);
              void onRefreshUnread();
            } else {
              onRefresh();
            }
          }}
          title="刷新 (R)"
          aria-label="刷新列表"
        >
          <IconRefresh size={16} />
        </button>
      </div>

      {/* Contextual Folder Sub-Header / Tabs */}
      {inboxMode ? (
        <div class="tg-list-subbar is-inbox">
          <div class="tg-inbox-tabs" role="tablist">
            {(
              [
                { id: 'message', label: '私信', count: unreadCounts.message },
                { id: 'reply', label: '回复', count: unreadCounts.reply },
                { id: 'atMe', label: '@我', count: unreadCounts.atMe },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={inboxTab === t.id}
                class={`tg-inbox-tab${inboxTab === t.id ? ' is-active' : ''}`}
                onClick={() => onChangeInboxTab(t.id)}
              >
                <span>{t.label}</span>
                {t.count > 0 && <span class="tg-tab-pill ns-num">{t.count > 99 ? '99+' : t.count}</span>}
              </button>
            ))}
          </div>
          {user && (
            <button
              type="button"
              class="tg-sub-link"
              onClick={() => void handleMarkAllInboxRead()}
              title="将当前分类全部标为已读"
            >
              <IconCheck size={13} />
              <span>全读</span>
            </button>
          )}
        </div>
      ) : (
        <div class="tg-list-subbar">
          <div class="tg-sub-top">
            <div class="tg-folder-heading">
              {isHotView && <IconFlame size={14} class="tg-ico-hot" />}
              {isLotteryView && <IconGift size={14} class="tg-ico-warn" />}
              {isSearchView && <IconSearch size={13} />}
              <span class="tg-folder-title-text">{folderTitle}</span>
              {visible.length > 0 && <span class="tg-folder-count ns-num">{visible.length}</span>}
            </div>

            {!isHotView && !isLotteryView && (
              <div class="tg-sort-seg" role="tablist" aria-label="排序方式">
                <button
                  type="button"
                  role="tab"
                  aria-selected={sort === 'replyTime'}
                  class={`tg-sort-btn${sort === 'replyTime' ? ' is-active' : ''}`}
                  onClick={() => onChangeSort('replyTime')}
                >
                  回复
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sort === 'postTime'}
                  class={`tg-sort-btn${sort === 'postTime' ? ' is-active' : ''}`}
                  onClick={() => onChangeSort('postTime')}
                >
                  发布
                </button>
              </div>
            )}
          </div>

          {isHotView ? (
            <div class="tg-filter-stack">
              <div class="tg-chip-strip is-wrap">
                {HOT_TIME_RANGES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    class={`tg-chip${hotTimeRange === r.id ? ' is-active' : ''}`}
                    onClick={() => onChangeHotTimeRange(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <div class="tg-chip-strip is-wrap">
                {([
                  ['composite', '综合'],
                  ['comments', '热议'],
                  ['views', '浏览'],
                  ['award', '精华'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    class={`tg-chip${hotSort === id ? ' is-active' : ''}`}
                    onClick={() => onChangeHotSort(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div class="tg-chip-strip is-wrap">
                {filterCategoryOptions.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    class={`tg-chip${hotCategoryFilter === c.key ? ' is-active' : ''}`}
                    onClick={() => onChangeHotCategory(c.key)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              {hotSampledCount > 0 && (
                <div class="tg-sub-meta ns-num">
                  采样 {hotSampledCount} 帖
                  {hotFetchedAt ? ` · ${formatRelativeTime(new Date(hotFetchedAt).toISOString())}更新` : ''}
                </div>
              )}
            </div>
          ) : isLotteryView ? (
            <div class="tg-chip-strip is-between">
              <div class="tg-chip-strip">
                <button
                  type="button"
                  class={`tg-chip${lotteryFilter === 'all' ? ' is-active' : ''}`}
                  onClick={() => setLotteryFilter('all')}
                >
                  全部 <span class="ns-num">{lotteryCounts.all}</span>
                </button>
                <button
                  type="button"
                  class={`tg-chip${lotteryFilter === 'active' ? ' is-active' : ''}`}
                  onClick={() => setLotteryFilter('active')}
                >
                  进行中 <span class="ns-num">{lotteryCounts.active}</span>
                </button>
                <button
                  type="button"
                  class={`tg-chip${lotteryFilter === 'ended' ? ' is-active' : ''}`}
                  onClick={() => setLotteryFilter('ended')}
                >
                  已开奖 <span class="ns-num">{lotteryCounts.ended}</span>
                </button>
              </div>
              <a href="/lucky" class="tg-sub-link">
                开奖 <IconExternal size={11} />
              </a>
            </div>
          ) : isSearchView ? (
            <div class="tg-chip-strip is-wrap">
              {filterCategoryOptions.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  class={`tg-chip${searchCategory === c.key ? ' is-active' : ''}`}
                  onClick={() => onChangeSearchCategory(c.key)}
                >
                  {c.label}
                </button>
              ))}
              <button type="button" class="tg-chip" onClick={onOpenSpotlight}>
                改词
              </button>
            </div>
          ) : (
            <div class="tg-chip-strip is-between">
              <div class="tg-chip-strip">
                {(activeCategory === 'all' || activeCategory === 'award') && (
                  <button
                    type="button"
                    class={`tg-chip${settings.hidePromotionInAll ? ' is-active' : ''}`}
                    onClick={() => onUpdateSettings({ hidePromotionInAll: !settings.hidePromotionInAll })}
                  >
                    藏推广
                  </button>
                )}
                <button
                  type="button"
                  class={`tg-chip${settings.hideSoldPosts ? ' is-active' : ''}`}
                  onClick={() => onUpdateSettings({ hideSoldPosts: !settings.hideSoldPosts })}
                >
                  藏已出
                </button>
                <button
                  type="button"
                  class={`tg-chip${settings.hideReadPosts ? ' is-active' : ''}`}
                  onClick={() => onUpdateSettings({ hideReadPosts: !settings.hideReadPosts })}
                >
                  未读
                </button>
              </div>
              {hiddenCount > 0 && (
                <button
                  type="button"
                  class={`tg-chip is-muted-pill${showHidden ? ' is-active' : ''}`}
                  onClick={() => setShowHidden((v) => !v)}
                  title={`已过滤：推广 ${hiddenByReason.promo} / 已出 ${hiddenByReason.sold} / 关键词 ${hiddenByReason.keyword} / 屏蔽 ${hiddenByReason.user} / 已读 ${hiddenByReason.read}`}
                >
                  {showHidden ? '恢复' : `过滤 ${hiddenCount}`}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Scrollable Chat List */}
      <div class="tg-list-scroll" ref={scrollRef} role="feed" aria-busy={inboxMode ? inboxLoading : loading}>
        {inboxMode ? (
          !user ? (
            <div class="tg-list-empty">
              <div class="tg-empty-title">请先登录查看私信与通知</div>
              <a href="/signIn.html" class="tg-btn is-primary">
                前往登录
              </a>
            </div>
          ) : inboxTab === 'message' ? (
            inboxLoading && conversations.length === 0 ? (
              <div class="tg-skel-list" aria-hidden="true">
                {Array.from({ length: 8 }, (_, i) => (
                  <div key={i} class="tg-skel-row">
                    <div class="tg-skel-avatar" />
                    <div class="tg-skel-body">
                      <div class="tg-skel-line" style={{ width: '52%' }} />
                      <div class="tg-skel-line is-sm" style={{ width: '78%' }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredConversations.length === 0 ? (
              <div class="tg-list-empty">
                <div class="tg-empty-title">暂无私信会话</div>
                <div class="tg-empty-desc">可在帖子或个人空间向站友发起私信。</div>
              </div>
            ) : (
              <div class="tg-chat-rows">
                {filteredConversations.map((conv) => {
                  const isFromMe = conv.sender_id === user.member_id;
                  const peerUid = isFromMe ? conv.receiver_id : conv.sender_id;
                  const peerName = isFromMe ? conv.receiver_name : conv.sender_name;
                  const active = activeDmPeerUid === peerUid;
                  const hasUnread = !isFromMe && conv.viewed === 0;
                  return (
                    <button
                      key={conv.max_id}
                      type="button"
                      class={`tg-chat-row${active ? ' is-active' : ''}`}
                      onClick={() => onSelectDmPeer(peerUid, peerName)}
                    >
                      <div class="tg-chat-avatar-wrap">
                        <TgAvatar uid={peerUid} name={peerName} class="tg-chat-avatar" />
                      </div>
                      <div class="tg-chat-body">
                        <div class="tg-chat-top">
                          <span class="tg-chat-name">{peerName}</span>
                          <span class="tg-chat-time ns-num">
                            {isFromMe && <IconDoubleCheck size={13} class="tg-read-ticks" />}
                            {formatRelativeTime(conv.created_at)}
                          </span>
                        </div>
                        <div class="tg-chat-bottom">
                          <span class="tg-chat-snippet">
                            {isFromMe && <span class="tg-snippet-me">我: </span>}
                            {previewSnippet(conv.content || '')}
                          </span>
                          {hasUnread && <span class="tg-unread-pill is-dot" aria-label="未读" />}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : inboxLoading && filteredNotifs.length === 0 ? (
            <div class="tg-skel-list" aria-hidden="true">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} class="tg-skel-row">
                  <div class="tg-skel-avatar" />
                  <div class="tg-skel-body">
                    <div class="tg-skel-line" style={{ width: '64%' }} />
                    <div class="tg-skel-line is-sm" style={{ width: '84%' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredNotifs.length === 0 ? (
            <div class="tg-list-empty">
              <div class="tg-empty-title">暂无{inboxTab === 'atMe' ? ' @我 ' : '回复'}通知</div>
            </div>
          ) : (
            <div class="tg-chat-rows">
              {filteredNotifs.map((n) => {
                const channel = inboxTab === 'atMe' ? 'at-me' : 'reply-to-me';
                const isOpen = activeNotifId === n.id && activePostId === Number(n.post_id);
                return (
                  <article
                    key={n.id}
                    class={`tg-chat-row${isOpen ? ' is-active' : ''}${n.viewed ? ' is-read' : ''}`}
                    onClick={() => {
                      setActiveNotifId(n.id);
                      if (!n.viewed) void markSingleNotifRead(channel, n);
                      invalidateCache(`post:${n.post_id}:`);
                      const targetFloor = Number(n.floor_id);
                      const targetCid = Number(n.comment_id);
                      onOpenPost(
                        Number(n.post_id),
                        n.title,
                        Number.isFinite(targetFloor) && targetFloor >= 0 ? targetFloor : undefined,
                        Number.isFinite(targetCid) && targetCid > 0 ? targetCid : undefined
                      );
                    }}
                  >
                    <div class="tg-chat-avatar-wrap">
                      <TgAvatar
                        uid={n.commenter_id}
                        name={n.commenter_name}
                        class="tg-chat-avatar"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenSpace(n.commenter_id);
                        }}
                      />
                    </div>
                    <div class="tg-chat-body">
                      <div class="tg-chat-top">
                        <span class="tg-chat-name">
                          {n.commenter_name}
                          <span class="tg-notif-verb">
                            {inboxTab === 'atMe' ? ' @了你 ' : ' 回复了你 '}#{n.floor_id}
                          </span>
                        </span>
                        <span class="tg-chat-time ns-num">{formatRelativeTime(n.created_at)}</span>
                      </div>
                      <div class="tg-chat-bottom">
                        <span class="tg-chat-snippet">{n.title}</span>
                        {!n.viewed && (
                          <button
                            type="button"
                            class="tg-unread-pill is-dot"
                            title="标为已读"
                            aria-label="标为已读"
                            onClick={(e) => {
                              e.stopPropagation();
                              void markSingleNotifRead(channel, n);
                            }}
                          />
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : (
          <>
            {error && (
              <div class="tg-list-error">
                <span>{error}</span>
                <button type="button" class="tg-btn" onClick={onRefresh}>
                  重试
                </button>
              </div>
            )}

            {loading && visible.length === 0 ? (
              <div class="tg-skel-list" aria-hidden="true">
                {Array.from({ length: 12 }, (_, i) => (
                  <div key={i} class="tg-skel-row">
                    <div class="tg-skel-avatar" />
                    <div class="tg-skel-body">
                      <div class="tg-skel-line" style={{ width: `${65 + (i % 4) * 8}%` }} />
                      <div class="tg-skel-line is-sm" style={{ width: `${44 + (i % 3) * 12}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : visible.length === 0 ? (
              <div class="tg-list-empty">
                <div class="tg-empty-title">暂无符合条件的讨论</div>
                <div class="tg-empty-desc">
                  {localFilterText
                    ? `当前列表未匹配「${quickInput}」，按回车可搜索全站。`
                    : hiddenCount > 0
                      ? `有 ${hiddenCount} 条帖子被本地过滤规则隐藏。`
                      : '尝试刷新或切换其他版块文件夹。'}
                </div>
                <div class="tg-empty-btns">
                  {localFilterText && (
                    <button
                      type="button"
                      class="tg-btn is-primary"
                      onClick={() => onSearchPosts(quickInput.trim(), 'all')}
                    >
                      全站搜索「{quickInput.trim()}」
                    </button>
                  )}
                  {hiddenCount > 0 && !localFilterText && (
                    <button type="button" class="tg-btn" onClick={() => setShowHidden(true)}>
                      临时显示
                    </button>
                  )}
                  <button type="button" class="tg-btn" onClick={onRefresh}>
                    刷新
                  </button>
                  <button type="button" class="tg-btn" onClick={onOpenSettings}>
                    过滤规则
                  </button>
                </div>
              </div>
            ) : (
              <div class="tg-chat-rows">
                {visible.map((item, idx) => {
                  const readRec = readMap[String(item.postId)];
                  const isRead = Boolean(readRec);
                  const newReplies =
                    readRec && item.commentsCount > readRec.comments
                      ? item.commentsCount - readRec.comments
                      : 0;
                  const isOpen = activePostId === item.postId;
                  const isSelected = idx === selectedIndex;
                  const endedLottery = isLotteryView && isLotteryEnded(item);

                  return (
                    <article
                      key={item.postId}
                      data-stream-idx={idx}
                      class={`tg-chat-row${isOpen ? ' is-active' : ''}${isSelected && !isOpen ? ' is-kbd' : ''}${isRead && !isOpen ? ' is-read' : ''}`}
                      onMouseEnter={() => schedulePrefetch(item.postId)}
                      onMouseLeave={cancelPrefetch}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('button, a')) return;
                        onOpenPost(item.postId, item.title);
                      }}
                    >
                      {/* Circular Telegram Avatar */}
                      <button
                        type="button"
                        class="tg-chat-avatar-wrap"
                        title={`查看 ${item.authorName} 的个人空间`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (item.authorUid) onOpenSpace(item.authorUid);
                        }}
                      >
                        <TgAvatar
                          uid={item.authorUid}
                          name={item.authorName}
                          src={item.authorAvatar}
                          class="tg-chat-avatar"
                        />
                        {isHotView && idx < 3 && (
                          <span class={`tg-avatar-rank is-top-${idx + 1} ns-num`}>{idx + 1}</span>
                        )}
                      </button>

                      {/* Two-Row Telegram Chat Cell */}
                      <div class="tg-chat-body">
                        <div class="tg-chat-top">
                          <a
                            href={item.href || `/post-${item.postId}-1`}
                            class="tg-chat-title"
                            onClick={(e) => {
                              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                              e.preventDefault();
                              onOpenPost(item.postId, item.title);
                            }}
                          >
                            {item.isPinned && (
                              <span class="tg-inline-tag is-pin" title="置顶">
                                <IconPin size={10} />
                              </span>
                            )}
                            {item.isAward && <span class="tg-inline-tag is-award">精</span>}
                            {endedLottery && <span class="tg-inline-tag is-muted">已开</span>}
                            {item.rankLimit && item.rankLimit > 0 && (
                              <span class="tg-inline-tag is-lv ns-num">Lv{item.rankLimit}+</span>
                            )}
                            {item.isLocked && (
                              <span class="tg-inline-tag is-muted" title="已锁定">
                                <IconLock size={9} />
                              </span>
                            )}
                            <span>{item.title}</span>
                          </a>

                          <span class="tg-chat-time ns-num">
                            {isRead && <IconDoubleCheck size={13} class="tg-read-ticks" />}
                            <span>{item.lastActiveRel}</span>
                          </span>
                        </div>

                        <div class="tg-chat-bottom">
                          <div class="tg-chat-subline">
                            <span
                              class="tg-chat-author"
                              style={isOpen ? undefined : { color: peerColorVar(item.authorUid) }}
                            >
                              {item.authorName}
                            </span>
                            <UserInlineBadges
                              uid={item.authorUid}
                              extendedLevelEnabled={settings.extendedLevelEnabled}
                              compact
                            />
                            {item.categoryName && activeCategory !== item.categoryKey && (
                              <button
                                type="button"
                                class="tg-chat-cat"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectCategory(item.categoryKey);
                                }}
                              >
                                {item.categoryName}
                              </button>
                            )}
                            <span class="tg-chat-views ns-num">{formatCompact(item.views)}阅</span>
                          </div>

                          <div class="tg-chat-badges ns-num">
                            {newReplies > 0 ? (
                              <span
                                class="tg-unread-pill is-accent"
                                title={`${item.commentsCount} 回复（新增 +${newReplies}）`}
                              >
                                +{newReplies}
                              </span>
                            ) : item.commentsCount > 0 ? (
                              <span class="tg-unread-pill is-muted" title={`${item.commentsCount} 条回复`}>
                                {formatCompact(item.commentsCount)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {!isHotView && !localFilterText && visible.length > 0 && (
              <div class="tg-list-more">
                <div ref={sentinelRef} class="tg-sentinel" aria-hidden="true" />
                {hasMore ? (
                  <button
                    type="button"
                    class="tg-load-btn"
                    disabled={loadingMore}
                    onClick={onLoadMore}
                  >
                    {loadingMore ? '加载中…' : '加载更多讨论'}
                  </button>
                ) : (
                  <span class="tg-end-hint">已加载全部讨论</span>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
