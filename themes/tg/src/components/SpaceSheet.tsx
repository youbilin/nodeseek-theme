import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  AssetTab,
  NsSpaceCollectionItem,
  NsSpaceCommentItem,
  NsSpaceDiscussionItem,
  NsSpaceProfile,
  NsUser,
  SpaceTab,
} from '@ns-shared/types/nodeseek';
import {
  apiToggleFollow,
  apiUserCollections,
  apiUserComments,
  apiUserDiscussions,
  apiUserInfo,
  formatRelativeTime,
  peekCachedUserCollections,
  peekCachedUserComments,
  peekCachedUserDiscussions,
  peekCachedUserInfo,
  prefetchPostPage,
  renderBasicMarkdown,
} from '@ns-shared/services/nodeseek-api';
import {
  computeJoinDays,
  computeLevelInfo,
  formatJoinDate,
  formatJoinDaysTooltip,
  formatLevelTooltip,
  resolveDaysTier,
  resolveLevelTier,
} from '@ns-shared/utils/level';
import { getRoleTagClass } from '@ns-shared/services/user-badges';
import { openUserRulingModal } from '@ns-shared/services/user-ruling-modal';
import '@ns-shared/styles/badges.css';
import {
  IconClose,
  IconExchange,
  IconExternal,
  IconLock,
  IconMessage,
  IconSettings,
  IconSparkles,
} from './Icons';

interface SpaceSheetProps {
  uid: number | null;
  initialTab?: SpaceTab;
  me: NsUser | null;
  extendedLevelEnabled?: boolean;
  onClose: () => void;
  onOpenPost: (postId: number, title?: string, floor?: number, commentId?: number) => void;
  onOpenLightbox: (images: string[], index: number) => void;
  onMessageUser: (uid: number) => void;
  onTransferUser: (uid: number, name?: string) => void;
  onOpenAssets: (tab: AssetTab) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

function renderRankPermissionBadge(
  rank: number | undefined,
  options: { isOwner: boolean; myOfficialRank: number }
) {
  if (!rank || rank <= 0) return null;
  if (rank >= 255) {
    return (
      <span
        class="ns-micro-badge is-private"
        title={options.isOwner ? '私有帖子（仅自己与管理员可见）' : '该帖已被作者设为私有，仅作者可见'}
      >
        <IconLock size={10} />
        <span>私有</span>
      </span>
    );
  }
  const lockedForMe = !options.isOwner && options.myOfficialRank < rank;
  return (
    <span
      class={`ns-micro-badge ${lockedForMe ? 'is-private' : 'is-rank-limit'}`}
      title={
        lockedForMe
          ? `需要 Lv${rank} 及以上权限阅读（当前 Lv${options.myOfficialRank}）`
          : `阅读权限限制：Lv${rank} 及以上可见`
      }
    >
      <IconLock size={10} />
      <span>Lv{rank}</span>
    </span>
  );
}

export function SpaceSheet({
  uid,
  initialTab = 'discussions',
  me,
  extendedLevelEnabled = true,
  onClose,
  onOpenPost,
  onOpenLightbox,
  onMessageUser,
  onTransferUser,
  onOpenAssets,
  onToast,
}: SpaceSheetProps) {
  const [profile, setProfile] = useState<NsSpaceProfile | null>(null);
  const [tab, setTab] = useState<SpaceTab>(initialTab);
  const [discussions, setDiscussions] = useState<NsSpaceDiscussionItem[]>([]);
  const [comments, setComments] = useState<NsSpaceCommentItem[]>([]);
  const [collections, setCollections] = useState<NsSpaceCollectionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadedListKey, setLoadedListKey] = useState('');
  const [page, setPage] = useState(1);

  const scrollRef = useRef<HTMLDivElement>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const profileReqIdRef = useRef(0);
  const listReqIdRef = useRef(0);

  const isMe = Boolean(me && uid === me.member_id);
  const myOfficialRank = me?.rank ?? 0;
  const isMeAdmin = Boolean(me?.isAdmin);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!uid) {
      profileReqIdRef.current++;
      listReqIdRef.current++;
      const t = setTimeout(() => {
        setProfile(null);
        setDiscussions([]);
        setComments([]);
        setCollections([]);
        setLoadedListKey('');
      }, 260);
      return () => clearTimeout(t);
    }
    const nextTab = initialTab === 'collections' && !isMe ? 'discussions' : initialTab;
    setTab(nextTab);
    setPage(1);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;

    // 0ms synchronous cache hit when reopening a recently visited user profile
    const cachedProfile = peekCachedUserInfo(uid);
    if (cachedProfile) {
      setProfile(cachedProfile);
      return;
    }

    setProfile(null);
    const reqId = ++profileReqIdRef.current;
    apiUserInfo(uid)
      .then((p) => {
        if (reqId === profileReqIdRef.current) setProfile(p);
      })
      .catch(() => {
        if (reqId === profileReqIdRef.current) onToast('加载用户信息失败', 'error');
      });
  }, [uid, initialTab, isMe]);

  useEffect(() => {
    if (!uid) return;
    if (tab === 'collections' && !isMe) return;
    const key = `${uid}:${tab}:${page}`;
    const reqId = ++listReqIdRef.current;
    if (scrollRef.current) scrollRef.current.scrollTop = 0;

    // 0ms synchronous cache hit for tab/page switches
    if (tab === 'discussions') {
      const cached = peekCachedUserDiscussions(uid, page);
      if (cached) {
        setDiscussions(cached);
        setLoadedListKey(key);
        setLoading(false);
        return;
      }
    } else if (tab === 'comments') {
      const cached = peekCachedUserComments(uid, page);
      if (cached) {
        setComments(cached);
        setLoadedListKey(key);
        setLoading(false);
        return;
      }
    } else if (tab === 'collections' && isMe) {
      const cached = peekCachedUserCollections(page);
      if (cached) {
        setCollections(cached);
        setLoadedListKey(key);
        setLoading(false);
        return;
      }
    }

    setLoading(true);
    const load = async () => {
      try {
        if (tab === 'discussions') {
          const data = await apiUserDiscussions(uid, page);
          if (reqId !== listReqIdRef.current) return;
          setDiscussions(data);
        } else if (tab === 'comments') {
          const data = await apiUserComments(uid, page);
          if (reqId !== listReqIdRef.current) return;
          setComments(data);
        } else if (tab === 'collections' && isMe) {
          const data = await apiUserCollections(page);
          if (reqId !== listReqIdRef.current) return;
          setCollections(data);
        }
        if (reqId === listReqIdRef.current) setLoadedListKey(key);
      } catch (e) {
        if (reqId !== listReqIdRef.current) return;
        onToast(e instanceof Error ? e.message : '加载列表失败', 'error');
      } finally {
        if (reqId === listReqIdRef.current) setLoading(false);
      }
    };
    void load();
  }, [uid, tab, page, isMe]);

  const activeProfile = profile && uid !== null && profile.member_id === uid ? profile : null;
  const currentListKey = uid ? `${uid}:${tab}:${page}` : '';
  const listLoading = Boolean(uid && (loading || loadedListKey !== currentListKey));

  const handleFollow = async () => {
    if (!uid || !profile || !me) return;
    try {
      const res = await apiToggleFollow(uid, Boolean(profile.followed));
      if (res.success) {
        const nextFollowed = !profile.followed;
        setProfile({
          ...profile,
          followed: nextFollowed,
          fans: Math.max(0, (profile.fans ?? 0) + (nextFollowed ? 1 : -1)),
        });
        onToast(nextFollowed ? '已关注' : '已取消关注', 'success');
      } else {
        onToast(res.message || '操作失败', 'error');
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '关注操作失败', 'error');
    }
  };

  const handleOpenItem = (postId: number, title: string, rank?: number, floor?: number, commentId?: number) => {
    const isPrivateBlocked = Boolean(rank && rank >= 255 && !isMe && !isMeAdmin);
    if (isPrivateBlocked) {
      onToast('该帖子已被作者设为私有，仅作者本人可见', 'warning');
      return;
    }
    if (rank && rank > 0 && rank < 255 && !isMe && !isMeAdmin && myOfficialRank < rank) {
      onToast(`该帖子需要 Lv${rank} 及以上权限阅读`, 'warning');
      return;
    }
    onClose();
    onOpenPost(postId, title, floor, commentId);
  };

  const scheduleSpacePrefetch = (postId: number, rank?: number) => {
    if (rank && rank >= 255 && !isMe && !isMeAdmin) return;
    if (rank && rank > 0 && rank < 255 && !isMe && !isMeAdmin && myOfficialRank < rank) return;
    if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => {
      prefetchPostPage(postId);
    }, 260);
  };

  const cancelSpacePrefetch = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  const joinDays = useMemo(
    () => computeJoinDays(activeProfile?.created_at || activeProfile?.created_at_str),
    [activeProfile?.created_at, activeProfile?.created_at_str]
  );
  const joinDateStr = useMemo(
    () => formatJoinDate(activeProfile?.created_at || activeProfile?.created_at_str),
    [activeProfile?.created_at, activeProfile?.created_at_str]
  );

  const profileLevel = useMemo(
    () =>
      activeProfile
        ? computeLevelInfo(activeProfile.coin, activeProfile.rank, extendedLevelEnabled)
        : null,
    [activeProfile?.coin, activeProfile?.rank, extendedLevelEnabled]
  );

  const currentItemsCount =
    tab === 'discussions'
      ? discussions.length
      : tab === 'comments'
        ? comments.length
        : collections.length;
  const hasNextPage = currentItemsCount >= 15;

  const readmeHtml = useMemo(() => {
    const raw = (activeProfile?.readme || '').trim();
    if (!raw) return '';
    // Avoid duplicating identical single-line plain bio if readme === bio
    if (activeProfile?.bio && raw === activeProfile.bio.trim()) return '';
    return renderBasicMarkdown(raw);
  }, [activeProfile?.readme, activeProfile?.bio]);

  const isOpen = uid !== null;

  return (
    <div class={`ns-sheet-layer${isOpen ? ' is-open' : ''}`} aria-hidden={!isOpen}>
      <div class="ns-sheet-scrim" onClick={onClose} />
      <section class="ns-sheet-panel is-narrow" role="dialog" aria-modal="true" aria-label="用户主页">
        <div class="ns-sheet-header">
          <div class="ns-sheet-header-left">
            <button type="button" class="ns-icon-btn" onClick={onClose} aria-label="关闭">
              <IconClose size={17} />
            </button>
            <strong style={{ fontSize: '15px' }}>{activeProfile?.member_name || '用户资料'}</strong>
          </div>
          {uid && (
            <a
              href={`/space/${uid}`}
              target="_blank"
              rel="noopener noreferrer"
              class="ns-icon-btn"
              title="在新标签打开原主页"
              aria-label="在新标签打开原主页"
            >
              <IconExternal size={15} />
            </a>
          )}
        </div>

        <div ref={scrollRef} class="ns-sheet-scroll" style={{ padding: '20px' }}>
          {uid && (
            <div style={{ textAlign: 'center', marginBottom: '20px' }}>
              <img
                class="ns-avatar ns-space-avatar"
                src={`/avatar/${uid}.png`}
                alt={activeProfile?.member_name || ''}
                width={72}
                height={72}
                onClick={() => onOpenLightbox([`/avatar/${uid}.png`], 0)}
                title="点击放大查看头像"
              />
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', justifyContent: 'center' }}>
                <span style={{ fontSize: '19px', fontWeight: 700, letterSpacing: '-0.02em' }}>
                  {activeProfile?.member_name || `UID ${uid}`}
                </span>
                {(activeProfile?.roles || []).map((r) => (
                  <span key={r.name} class={`ns-role-tag ${getRoleTagClass(r.name)}`}>
                    {r.display_text}
                  </span>
                ))}
              </div>
              <div
                style={{
                  fontSize: '12.5px',
                  color: 'var(--ns-text-secondary)',
                  marginTop: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '10px',
                  flexWrap: 'wrap',
                }}
                class="ns-num"
              >
                {(profileLevel || joinDays) && (
                  <span class={`ns-badge-pair${profileLevel && joinDays ? ' has-days' : ''}`}>
                    {profileLevel && (
                      <span
                        class="ns-user-lv-tag is-profile ns-num"
                        data-ns-lv-tier={resolveLevelTier(profileLevel.displayLevel)}
                        data-ns-ext-lv-tier={resolveLevelTier(profileLevel.displayLevel)}
                        title={formatLevelTooltip(profileLevel)}
                      >
                        Lv {profileLevel.displayLevel}
                      </span>
                    )}
                    {joinDays && (
                      <span
                        class={`ns-join-days-tag is-profile ns-num${!profileLevel ? ' is-standalone' : ''}`}
                        data-ns-days-tier={resolveDaysTier(joinDays)}
                        data-ns-ext-days-tier={resolveDaysTier(joinDays)}
                        title={formatJoinDaysTooltip(joinDays, joinDateStr)}
                      >
                        {joinDays}天
                      </span>
                    )}
                  </span>
                )}
                {uid && (
                  <button
                    type="button"
                    class="ns-ruling-trigger-btn is-profile"
                    title={`查看 ${activeProfile?.member_name || `UID ${uid}`} 的管理记录`}
                    onClick={() => openUserRulingModal({ uid, name: activeProfile?.member_name })}
                  >
                    管理记录
                  </button>
                )}
                {activeProfile?.coin !== undefined && <span>鸡腿 {activeProfile.coin.toLocaleString()}</span>}
                {activeProfile?.stardust !== undefined && <span>星辰 {activeProfile.stardust}</span>}
              </div>
              {profileLevel && profileLevel.hasExactCoin && (
                <div
                  class="ns-space-level-bar ns-num"
                  title={formatLevelTooltip(profileLevel)}
                >
                  <div class="ns-progress-bar" style={{ marginBottom: '4px' }}>
                    <div
                      class={`ns-progress-fill${profileLevel.isExtended ? ' is-extended' : ''}`}
                      style={{ width: `${profileLevel.barPct}%` }}
                    />
                  </div>
                  <div class="ns-space-level-sub">
                    <span>Lv{profileLevel.displayLevel} → Lv{profileLevel.nextLevel}</span>
                    <span>
                      {profileLevel.remainingToNext > 0
                        ? `还差 ${profileLevel.remainingToNext.toLocaleString()} 鸡腿 (${profileLevel.progressPct.toFixed(0)}%)`
                        : '已达成'}
                    </span>
                  </div>
                </div>
              )}
              {activeProfile?.bio && (
                <p style={{ fontSize: '13px', color: 'var(--ns-text-secondary)', margin: '8px auto 0', maxWidth: '42ch' }}>
                  {activeProfile.bio}
                </p>
              )}

              {readmeHtml && (
                <div
                  class="ns-space-readme ns-prose"
                  onClick={(e) => {
                    const t = e.target as HTMLElement | null;
                    if (!t) return;
                    // Only open lightbox for standalone images (let clickable badge links navigate normally)
                    if (t.tagName === 'IMG' && !t.classList.contains('sticker') && !t.closest('a')) {
                      e.preventDefault();
                      onOpenLightbox([(t as HTMLImageElement).src], 0);
                      return;
                    }
                    const link = t.closest('a');
                    if (!link) return;
                    const href = link.getAttribute('href') || '';
                    const pm = /^(?:https?:\/\/(?:www\.)?nodeseek\.com)?\/post-(\d+)-\d+(?:#(\d+))?/.exec(href);
                    if (pm) {
                      e.preventDefault();
                      onClose();
                      onOpenPost(parseInt(pm[1], 10), undefined, pm[2] ? parseInt(pm[2], 10) : undefined);
                    }
                  }}
                  dangerouslySetInnerHTML={{ __html: readmeHtml }}
                />
              )}

              {!isMe && me && (
                <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '14px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    class="ns-btn ns-btn-primary ns-btn-sm"
                    onClick={() => onMessageUser(uid)}
                  >
                    <IconMessage size={14} />
                    <span>发私信</span>
                  </button>
                  <button
                    type="button"
                    class="ns-btn ns-btn-secondary ns-btn-sm"
                    onClick={() => void handleFollow()}
                  >
                    {activeProfile?.followed ? '已关注' : '关注'}
                  </button>
                  <button
                    type="button"
                    class="ns-btn ns-btn-secondary ns-btn-sm"
                    onClick={() => onTransferUser(uid, activeProfile?.member_name)}
                  >
                    <IconExchange size={14} />
                    <span>星辰转账</span>
                  </button>
                </div>
              )}

              {isMe && (
                <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '14px', flexWrap: 'wrap' }}>
                  <a href="/setting" class="ns-btn ns-btn-secondary ns-btn-sm">
                    <IconSettings size={14} />
                    <span>账号与资料设置</span>
                  </a>
                  <button
                    type="button"
                    class="ns-btn ns-btn-secondary ns-btn-sm"
                    onClick={() => onOpenAssets('credit')}
                  >
                    <IconSparkles size={14} />
                    <span>鸡腿与星辰账簿</span>
                  </button>
                </div>
              )}

              {activeProfile && (
                <div class="ns-mini-stats ns-num" style={{ marginTop: '16px', gridTemplateColumns: 'repeat(4, 1fr)' }}>
                  <button
                    type="button"
                    class="ns-mini-stat"
                    onClick={() => {
                      setTab('discussions');
                      setPage(1);
                    }}
                  >
                    <strong>{activeProfile.nPost ?? 0}</strong>
                    <span>主题帖</span>
                  </button>
                  <button
                    type="button"
                    class="ns-mini-stat"
                    onClick={() => {
                      setTab('comments');
                      setPage(1);
                    }}
                  >
                    <strong>{activeProfile.nComment ?? 0}</strong>
                    <span>评论</span>
                  </button>
                  <div class="ns-mini-stat">
                    <strong>{activeProfile.follows ?? 0}</strong>
                    <span>关注</span>
                  </div>
                  <div class="ns-mini-stat">
                    <strong>{activeProfile.fans ?? 0}</strong>
                    <span>粉丝</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Segmented Tabs */}
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '14px' }}>
            <div class="ns-seg-inline">
              {(
                [
                  { id: 'discussions', label: '主题帖' },
                  { id: 'comments', label: '评论' },
                  ...(isMe ? [{ id: 'collections', label: '收藏' }] : []),
                ] as Array<{ id: SpaceTab; label: string }>
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  class={`ns-seg-inline-btn${tab === t.id ? ' is-active' : ''}`}
                  onClick={() => {
                    setTab(t.id);
                    setPage(1);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {listLoading ? (
            <div class="ns-grouped-list">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} class="ns-skeleton-row">
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '7px' }}>
                    <div class="ns-skel" style={{ width: `${60 + (idx % 3) * 12}%`, height: '14px' }} />
                    <div class="ns-skel" style={{ width: '32%', height: '11px' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : tab === 'discussions' ? (
            discussions.length === 0 ? (
              <div class="ns-empty">暂无主题帖</div>
            ) : (
              <div class="ns-grouped-list">
                {discussions.map((d) => {
                  const isPrivate = Boolean(d.rank && d.rank >= 255);
                  const isRestricted = Boolean(isPrivate && !isMe && !isMeAdmin);
                  const hasMeta = Boolean(d.created_at || d.comments !== undefined || d.category);
                  return (
                    <div
                      key={d.post_id}
                      class={`ns-post-row ns-space-row${isRestricted ? ' is-private-locked' : ''}`}
                      onMouseEnter={() => scheduleSpacePrefetch(d.post_id, d.rank)}
                      onMouseLeave={cancelSpacePrefetch}
                      onClick={() => handleOpenItem(d.post_id, d.title, d.rank)}
                    >
                      <div class="ns-post-body">
                        <div class="ns-post-title" style={{ fontSize: '14px', marginBottom: hasMeta ? '3px' : 0 }}>
                          {renderRankPermissionBadge(d.rank, { isOwner: isMe, myOfficialRank })}
                          <span>{d.title}</span>
                        </div>
                        {hasMeta && (
                          <div class="ns-post-meta ns-num">
                            {d.created_at && <span>{formatRelativeTime(d.created_at)}</span>}
                            {d.comments !== undefined && <span>{d.comments} 回复</span>}
                          </div>
                        )}
                      </div>
                      <span class="ns-space-post-id ns-num">#{d.post_id}</span>
                    </div>
                  );
                })}
              </div>
            )
          ) : tab === 'comments' ? (
            comments.length === 0 ? (
              <div class="ns-empty">暂无评论</div>
            ) : (
              <div class="ns-grouped-list">
                {comments.map((c, idx) => {
                  const isPrivate = Boolean(c.rank && c.rank >= 255);
                  const isRestricted = Boolean(isPrivate && !isMe && !isMeAdmin);
                  return (
                    <div
                      key={c.comment_id ?? `${c.post_id}-${c.floor_id}-${idx}`}
                      class={`ns-post-row ns-space-row${isRestricted ? ' is-private-locked' : ''}`}
                      style={{ flexDirection: 'column', alignItems: 'stretch', gap: '4px' }}
                      onClick={() => handleOpenItem(c.post_id, c.title, c.rank, c.floor_id, c.comment_id)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '12px', color: 'var(--ns-text-tertiary)' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', minWidth: 0, flex: 1 }}>
                          {renderRankPermissionBadge(c.rank, { isOwner: isMe, myOfficialRank })}
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {c.title}
                          </span>
                        </span>
                        <span class="ns-num" style={{ flexShrink: 0 }}>
                          #{c.floor_id}
                          {c.created_at ? ` · ${formatRelativeTime(c.created_at)}` : ''}
                        </span>
                      </div>
                      <div style={{ fontSize: '13.5px', color: 'var(--ns-text-primary)', lineHeight: 1.5 }}>
                        {(c.text || '').slice(0, 140)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : collections.length === 0 ? (
            <div class="ns-empty">暂无收藏</div>
          ) : (
            <div class="ns-grouped-list">
              {collections.map((c) => {
                const isPrivate = Boolean(c.rank && c.rank >= 255);
                return (
                  <div
                    key={c.post_id}
                    class={`ns-post-row ns-space-row${isPrivate ? ' is-private-locked' : ''}`}
                    onMouseEnter={() => scheduleSpacePrefetch(c.post_id, c.rank)}
                    onMouseLeave={cancelSpacePrefetch}
                    onClick={() => handleOpenItem(c.post_id, c.title, c.rank)}
                  >
                    <div class="ns-post-body">
                      <div class="ns-post-title" style={{ fontSize: '14px', marginBottom: c.author ? '3px' : 0 }}>
                        {renderRankPermissionBadge(c.rank, { isOwner: false, myOfficialRank })}
                        <span>{c.title}</span>
                      </div>
                      {c.author && (
                        <div class="ns-post-meta">
                          <span>{c.author}</span>
                        </div>
                      )}
                    </div>
                    <span class="ns-space-post-id ns-num">#{c.post_id}</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Simple Pager */}
          <div class="ns-pager-bar">
            <button
              type="button"
              class="ns-btn ns-btn-secondary ns-btn-sm"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              上一页
            </button>
            <span class="ns-num" style={{ display: 'inline-flex', alignItems: 'center', fontSize: '12.5px', color: 'var(--ns-text-secondary)' }}>
              第 {page} 页
            </span>
            <button
              type="button"
              class="ns-btn ns-btn-secondary ns-btn-sm"
              disabled={loading || !hasNextPage}
              onClick={() => setPage((p) => p + 1)}
            >
              下一页
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
