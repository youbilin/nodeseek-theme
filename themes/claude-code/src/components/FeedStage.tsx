import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  AppleUiSettings,
  HotSortMode,
  HotTimeRange,
  LotteryFilterMode,
  NsCategory,
  NsPostListItem,
  NsRotateTopic,
  NsUser,
  SortMode,
} from '@ns-shared/types/nodeseek';
import type { ReadRecord } from '@ns-shared/services/storage';
import { filterFeedItems } from '@ns-shared/services/filters';
import { filterLotteryItems } from '@ns-shared/services/nodeseek-api';
import { requestUserBadges } from '@ns-shared/services/user-badges';
import { getAllNavCategoryOptions } from '@ns-shared/utils/categories';
import { BrandLogo } from './BrandLogo';
import { HighlightText } from './HighlightText';
import { UserBadge } from './UserBadge';
import type { ClaudeLogoConfig } from '../services/preferences';
import { IconClaudeStarburst, IconPlus, IconRefresh, IconSearch, IconTerminal } from './Icons';

export interface FeedStageProps {
  logo: ClaudeLogoConfig;
  user: NsUser | null;
  categories: NsCategory[];
  category: string;
  sort: SortMode;
  query: string;
  items: NsPostListItem[];
  rotateTopics: NsRotateTopic[];
  page: number;
  maxPage: number;
  loading: boolean;
  error: string | null;
  hotRange: HotTimeRange;
  hotMode: HotSortMode;
  lotteryMode: LotteryFilterMode;
  settings: AppleUiSettings;
  readMap: Record<string, ReadRecord>;
  officialBlockedNames: Set<string>;
  focusedIndex: number;
  onSelectCategory: (key: string) => void;
  onSwitchSort: (sort: SortMode) => void;
  onSearchSite: (q: string) => void;
  onChangeHotRange: (r: HotTimeRange) => void;
  onChangeHotMode: (m: HotSortMode) => void;
  onChangeLotteryMode: (m: LotteryFilterMode) => void;
  onReload: () => void;
  onGoPage: (page: number) => void;
  onOpenPost: (item: NsPostListItem) => void;
  onPinToSessions: (item: NsPostListItem) => void;
  onPrefetchPost: (postId: number) => void;
  onPeekUser: (uid: number) => void;
  onNewPost: () => void;
}

function getGreeting(name?: string): string {
  const h = new Date().getHours();
  const slot = h < 6 ? '夜深了' : h < 12 ? '早安' : h < 18 ? '午安' : '晚安';
  return name ? `${slot}，${name}` : `${slot}，探索社区`;
}

export function FeedStage(props: FeedStageProps) {
  const {
    logo,
    user,
    categories,
    category,
    sort,
    query,
    items,
    rotateTopics,
    page,
    maxPage,
    loading,
    error,
    hotRange,
    hotMode,
    lotteryMode,
    settings,
    readMap,
    officialBlockedNames,
    focusedIndex,
    onSelectCategory,
    onSwitchSort,
    onSearchSite,
    onChangeHotRange,
    onChangeHotMode,
    onChangeLotteryMode,
    onReload,
    onGoPage,
    onOpenPost,
    onPinToSessions,
    onPrefetchPost,
    onPeekUser,
    onNewPost,
  } = props;

  const [localInput, setLocalInput] = useState(category === 'search' ? query : '');
  const [showHidden, setShowHidden] = useState(false);
  const [showDelayedSkeleton, setShowDelayedSkeleton] = useState(false);
  const hoverTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (category === 'search') setLocalInput(query);
    else setLocalInput('');
    setShowHidden(false);
  }, [category, query]);

  // 120ms delayed loading state prevents jarring skeleton flash on fast/warm responses
  useEffect(() => {
    if (!loading || items.length > 0) {
      setShowDelayedSkeleton(false);
      return;
    }
    const t = window.setTimeout(() => setShowDelayedSkeleton(true), 120);
    return () => window.clearTimeout(t);
  }, [loading, items.length]);

  const readPostIds = useMemo(() => {
    const s = new Set<number>();
    for (const k of Object.keys(readMap)) s.add(Number(k));
    return s;
  }, [readMap]);

  const baseItems = useMemo(() => {
    if (category === 'lottery') return filterLotteryItems(items, lotteryMode);
    return items;
  }, [items, category, lotteryMode]);

  const filtered = useMemo(
    () =>
      filterFeedItems(baseItems, settings, {
        activeCategory: category,
        officialBlockedNames,
        readPostIds,
        temporarilyShowHidden: showHidden,
        localSearch: category === 'search' ? '' : localInput,
      }),
    [baseItems, settings, category, officialBlockedNames, readPostIds, showHidden, localInput]
  );

  // Batch-hydrate author Lv badges for visible feed rows
  useEffect(() => {
    const uids = filtered.visible.slice(0, 30).map((it) => it.authorUid).filter((u) => u > 0);
    if (uids.length > 0) requestUserBadges(uids, 'high');
  }, [filtered.visible]);

  const catOptions = useMemo(
    () => getAllNavCategoryOptions(categories, user?.isAdmin),
    [categories, user?.isAdmin]
  );
  const activeCatLabel =
    category === 'search'
      ? `站内搜索：${query}`
      : catOptions.find((c) => c.key === category)?.fullLabel || category;

  const schedulePrefetch = (postId: number) => {
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => onPrefetchPost(postId), 80);
  };

  const cancelPrefetch = () => {
    if (hoverTimerRef.current) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  useEffect(() => cancelPrefetch, []);

  return (
    <section className="ns-claude-code-feed-wrap">
      <div className="ns-claude-code-feed-hero">
        <h1 className="ns-claude-code-feed-greeting">
          {logo.mode === 'claude-code' || logo.mode === 'claude-spark' ? (
            <span className="ns-claude-code-hero-starburst" aria-hidden="true">
              <IconClaudeStarburst
                size={28}
                className={loading ? 'ns-claude-code-spark-busy' : undefined}
              />
            </span>
          ) : (
            <BrandLogo config={logo} size={28} showWordmark={false} busy={loading} />
          )}
          <span>{category === 'all' ? getGreeting(user?.member_name) : activeCatLabel}</span>
        </h1>
        <span className="ns-claude-code-feed-sub">
          {filtered.visible.length} 主题 · 第 {page}/{maxPage} 页
        </span>
      </div>

      {/* Claude Code Signature Elevated Command / Search / Filter Card */}
      <div className="ns-claude-code-launcher-card">
        <div className="ns-claude-code-launcher-input-row">
          <IconSearch size={16} />
          <input
            type="text"
            className="ns-claude-code-launcher-input"
            value={localInput}
            placeholder="即时过滤当前列表（支持拼音首字母如 bwg / nq），或按回车全站搜索…"
            onInput={(e) => setLocalInput((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const kw = localInput.trim();
                if (kw) onSearchSite(kw);
              }
            }}
          />
          {localInput && (
            <button
              type="button"
              className="ns-claude-code-btn is-ghost is-sm"
              onClick={() => setLocalInput('')}
            >
              清空
            </button>
          )}
          <button
            type="button"
            className="ns-claude-code-btn is-primary is-sm"
            onClick={() => {
              const kw = localInput.trim();
              if (kw) onSearchSite(kw);
              else onNewPost();
            }}
          >
            {localInput.trim() ? (
              <span>站内搜</span>
            ) : (
              <>
                <IconPlus size={13} />
                <span>发新帖</span>
              </>
            )}
          </button>
        </div>

        <div className="ns-claude-code-launcher-bar">
          <div className="ns-claude-code-launcher-pills">
            {catOptions.slice(0, 7).map((c) => (
              <button
                key={c.key}
                type="button"
                className={`ns-claude-code-pill${category === c.key ? ' is-active' : ''}`}
                onClick={() => onSelectCategory(c.key)}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="ns-claude-code-launcher-pills">
            {category === 'hot' ? (
              <>
                {(['6h', '24h', '3d', '7d'] as HotTimeRange[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={`ns-claude-code-pill${hotRange === r ? ' is-active' : ''}`}
                    onClick={() => onChangeHotRange(r)}
                  >
                    {r}
                  </button>
                ))}
                {(['composite', 'comments', 'views'] as HotSortMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`ns-claude-code-pill${hotMode === m ? ' is-active' : ''}`}
                    onClick={() => onChangeHotMode(m)}
                  >
                    {m === 'composite' ? '综合' : m === 'comments' ? '热议' : '高览'}
                  </button>
                ))}
              </>
            ) : category === 'lottery' ? (
              (['all', 'active', 'ended'] as LotteryFilterMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`ns-claude-code-pill${lotteryMode === m ? ' is-active' : ''}`}
                  onClick={() => onChangeLotteryMode(m)}
                >
                  {m === 'all' ? '全部' : m === 'active' ? '进行中' : '已开奖'}
                </button>
              ))
            ) : (
              <>
                <button
                  type="button"
                  className={`ns-claude-code-pill${sort === 'replyTime' ? ' is-active' : ''}`}
                  onClick={() => onSwitchSort('replyTime')}
                >
                  最新回复
                </button>
                <button
                  type="button"
                  className={`ns-claude-code-pill${sort === 'postTime' ? ' is-active' : ''}`}
                  onClick={() => onSwitchSort('postTime')}
                >
                  最新发布
                </button>
              </>
            )}

            <button
              type="button"
              className="ns-claude-code-btn is-ghost is-icon"
              title="刷新列表 (R)"
              aria-label="刷新列表"
              onClick={onReload}
            >
              <IconRefresh size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Rotate Topics Strip */}
      {rotateTopics.length > 0 && category === 'all' && !localInput && (
        <div className="ns-claude-code-rotate-strip" aria-label="置顶轮播热议">
          {rotateTopics.slice(0, 6).map((rt) => (
            <button
              key={rt.postId}
              type="button"
              className="ns-claude-code-rotate-pill"
              title={rt.titleText}
              onClick={() =>
                onOpenPost({
                  postId: rt.postId,
                  title: rt.titleText,
                  href: rt.titleLink || `/post-${rt.postId}-1`,
                  authorUid: rt.op.uid,
                  authorName: rt.op.name,
                  authorAvatar: rt.op.avatar,
                  views: Number(rt.views || 0),
                  commentsCount: rt.comments,
                  lastActiveRel: rt.lastCommentDateRel || '',
                  categoryKey: rt.category,
                  categoryName: rt.categoryWord,
                  isAward: rt.award,
                  isPinned: rt.pined,
                })
              }
            >
              <span className="ns-claude-code-tag is-award">推荐</span>
              <span className="ns-claude-code-rotate-text">{rt.titleText}</span>
            </button>
          ))}
        </div>
      )}

      {filtered.hiddenCount > 0 && (
        <div className="ns-claude-code-filter-banner">
          <span>
            本地过滤已隐藏 {filtered.hiddenCount} 条讨论
            {filtered.hiddenByReason.sold ? `（已出 ${filtered.hiddenByReason.sold}）` : ''}
            {filtered.hiddenByReason.promo ? `（推广 ${filtered.hiddenByReason.promo}）` : ''}
            {filtered.hiddenByReason.keyword ? `（关键词 ${filtered.hiddenByReason.keyword}）` : ''}
          </span>
          <button
            type="button"
            className="ns-claude-code-btn is-ghost is-sm"
            onClick={() => setShowHidden((v) => !v)}
          >
            {showHidden ? '恢复过滤' : '临时显示'}
          </button>
        </div>
      )}

      {error && (
        <div className="ns-claude-code-state">
          <div className="ns-claude-code-state-title">{error}</div>
          <button type="button" className="ns-claude-code-btn is-sm" onClick={onReload}>
            重新加载
          </button>
        </div>
      )}

      {showDelayedSkeleton && (
        <div className="ns-claude-code-skel-stack" aria-busy="true" aria-label="正在同步讨论流">
          {[76, 62, 84, 58, 70].map((w, i) => (
            <div key={i} className="ns-claude-code-skel-row">
              <div className="ns-claude-code-skel-bar" style={{ width: `${w}%`, height: '14px' }} />
              <div className="ns-claude-code-skel-bar" style={{ width: `${Math.max(28, w - 34)}%`, height: '10px' }} />
            </div>
          ))}
        </div>
      )}

      {!loading && !error && filtered.visible.length === 0 && (
        <div className="ns-claude-code-state">
          <div className="ns-claude-code-state-title">当前条件下暂无讨论</div>
          <p>可以清空过滤关键词，或按回车执行全站搜索。</p>
        </div>
      )}

      {filtered.visible.length > 0 && (
        <ul className="ns-claude-code-feed-list">
          {filtered.visible.map((item, idx) => {
            const readRec = readMap[String(item.postId)];
            const newReplies = readRec ? Math.max(0, item.commentsCount - readRec.comments) : 0;
            const ranges = filtered.matchRanges.get(item.postId);

            return (
              <li
                key={item.postId}
                className={`ns-claude-code-feed-row${readRec ? ' is-read' : ''}${idx === focusedIndex ? ' is-focused' : ''}`}
                onMouseEnter={() => schedulePrefetch(item.postId)}
                onMouseLeave={cancelPrefetch}
              >
                <div
                  className="ns-claude-code-row-main"
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenPost(item)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onOpenPost(item);
                  }}
                >
                  <div className="ns-claude-code-row-head">
                    {item.isPinned && <span className="ns-claude-code-tag is-pin">置顶</span>}
                    {item.isAward && <span className="ns-claude-code-tag is-award">精品</span>}
                    {item.isLocked && <span className="ns-claude-code-tag is-lock">锁定</span>}
                    {item.rankLimit && item.rankLimit > 0 && (
                      <span className="ns-claude-code-tag">Lv{item.rankLimit}+</span>
                    )}
                    <span className="ns-claude-code-row-title">
                      <HighlightText text={item.title} ranges={ranges} />
                    </span>
                    {newReplies > 0 && (
                      <span className="ns-claude-code-tag is-new">+{newReplies}新</span>
                    )}
                  </div>

                  <div className="ns-claude-code-row-meta">
                    {item.categoryName && (
                      <span className="ns-claude-code-tag">{item.categoryName}</span>
                    )}
                    <button
                      type="button"
                      className="ns-claude-code-author-trigger"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (item.authorUid) onPeekUser(item.authorUid);
                      }}
                    >
                      {item.authorAvatar && (
                        <img
                          src={item.authorAvatar}
                          alt=""
                          className="ns-claude-code-avatar is-sm"
                          loading="lazy"
                          decoding="async"
                        />
                      )}
                      <span>{item.authorName}</span>
                    </button>
                    {item.authorUid > 0 && (
                      <UserBadge uid={item.authorUid} extendedLevel={settings.extendedLevelEnabled} />
                    )}
                    <span>· {item.lastActiveRel || '刚刚'}</span>
                    {item.lastCommenterName && <span>最后回复 {item.lastCommenterName}</span>}
                  </div>
                </div>

                <div className="ns-claude-code-row-stats">
                  <span>{item.commentsCount} 回 · {item.views} 览</span>
                  <div className="ns-claude-code-row-quick">
                    <button
                      type="button"
                      className="ns-claude-code-btn is-ghost is-sm"
                      title="加入左侧并行 Sessions 列表"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPinToSessions(item);
                      }}
                    >
                      <IconTerminal size={12} />
                      <span>会话</span>
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {maxPage > 1 && (
        <div className="ns-claude-code-pager">
          <button
            type="button"
            className="ns-claude-code-btn is-sm"
            disabled={page <= 1}
            onClick={() => onGoPage(page - 1)}
          >
            上一页
          </button>
          <span className="ns-claude-code-feed-sub">
            第 {page} / {maxPage} 页
          </span>
          <button
            type="button"
            className="ns-claude-code-btn is-sm"
            disabled={page >= maxPage}
            onClick={() => onGoPage(page + 1)}
          >
            下一页
          </button>
        </div>
      )}
    </section>
  );
}
