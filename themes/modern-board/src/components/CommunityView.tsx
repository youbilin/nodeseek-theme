import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  MainViewKind,
  NsCategory,
  NsFriendItem,
  NsMemberCardItem,
  NsProviderItem,
  NsRulingItem,
  NsUser,
} from '@ns-shared/types/nodeseek';
import {
  apiRulingById,
  apiRulingList,
  apiSearchMemberCards,
  apiToggleFollow,
  fetchFriendsPage,
  fetchProvidersPage,
  formatExactTime,
  formatRulingAction,
  parseFriendsFromDoc,
  parseProvidersFromDoc,
} from '@ns-shared/services/nodeseek-api';
import { SiteFooter } from './SiteFooter';
import { fuzzyMatch } from '@ns-shared/utils/fuzzy';
import { computeLevelInfo, formatLevelTooltip } from '@ns-shared/utils/level';
import {
  IconChevronLeft,
  IconExchange,
  IconExternal,
  IconMessage,
  IconRefresh,
  IconSearch,
} from './Icons';

interface CommunityViewProps {
  view: Exclude<MainViewKind, 'feed'>;
  initialQuery?: string;
  initialRulingId?: number | null;
  categories: NsCategory[];
  user: NsUser | null;
  extendedLevelEnabled?: boolean;
  onChangeView: (view: Exclude<MainViewKind, 'feed'>, query?: string) => void;
  onBackToFeed: () => void;
  onOpenPost: (postId: number, title?: string, floor?: number) => void;
  onOpenSpace: (uid: number) => void;
  onMessageUser: (uid: number) => void;
  onTransferUser: (uid: number, name?: string) => void;
  onOpenAssets: (tab: 'progress' | 'credit' | 'stardust' | 'fans' | 'board') => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function CommunityView({
  view,
  initialQuery = '',
  initialRulingId = null,
  categories,
  user,
  extendedLevelEnabled = true,
  onChangeView,
  onBackToFeed,
  onOpenPost,
  onOpenSpace,
  onMessageUser,
  onTransferUser,
  onOpenAssets,
  onToast,
}: CommunityViewProps) {
  // Ruling state
  const [rulings, setRulings] = useState<NsRulingItem[]>([]);
  const [rulingPage, setRulingPage] = useState(1);
  const [rulingTotalPages, setRulingTotalPages] = useState(1);
  const [rulingSearch, setRulingSearch] = useState('');
  const [rulingQuerySubmitted, setRulingQuerySubmitted] = useState('');
  const [singleRulingId, setSingleRulingId] = useState<number | null>(initialRulingId);

  // Providers state
  const [providers, setProviders] = useState<NsProviderItem[]>(() =>
    location.pathname.startsWith('/providers') ? parseProvidersFromDoc(document) : []
  );
  const [providerFilter, setProviderFilter] = useState('');

  // Friends state
  const [friends, setFriends] = useState<NsFriendItem[]>(() =>
    location.pathname.startsWith('/friends') ? parseFriendsFromDoc(document) : []
  );
  const [friendFilter, setFriendFilter] = useState('');
  const [failedFriendIcons, setFailedFriendIcons] = useState<Record<string, boolean>>({});

  // Member search state
  const [memberInput, setMemberInput] = useState(initialQuery);
  const [memberQuery, setMemberQuery] = useState(initialQuery);
  const [members, setMembers] = useState<NsMemberCardItem[]>([]);
  const [followBusyUid, setFollowBusyUid] = useState<number | null>(null);

  const [loading, setLoading] = useState(false);
  const [loadedKey, setLoadedKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLElement>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    if (view === 'members' && initialQuery !== memberQuery) {
      setMemberInput(initialQuery);
      setMemberQuery(initialQuery);
    }
  }, [view, initialQuery]);

  useEffect(() => {
    if (view === 'ruling') setSingleRulingId(initialRulingId);
  }, [view, initialRulingId]);

  const currentKey =
    view === 'ruling'
      ? `ruling:${rulingPage}:${rulingQuerySubmitted}:${singleRulingId || ''}:${user?.member_id || 0}`
      : view === 'providers'
        ? 'providers'
        : view === 'friends'
          ? 'friends'
          : `members:${memberQuery.trim()}`;

  const loadData = async (force = false) => {
    const reqId = ++reqIdRef.current;
    const key = currentKey;
    setError(null);
    if (view === 'ruling') {
      if (!user) {
        setRulings([]);
        setError('请先登录后查看管理记录');
        return;
      }
      setLoading(true);
      try {
        if (singleRulingId) {
          const data = await apiRulingById(singleRulingId);
          if (reqId !== reqIdRef.current) return;
          setRulings(data);
          setRulingTotalPages(1);
        } else {
          const res = await apiRulingList(rulingPage, rulingQuerySubmitted);
          if (reqId !== reqIdRef.current) return;
          setRulings(res.items);
          setRulingTotalPages(res.totalPages);
        }
        if (reqId === reqIdRef.current) setLoadedKey(key);
      } catch (e) {
        if (reqId !== reqIdRef.current) return;
        setError(e instanceof Error ? e.message : '加载管理记录失败');
      } finally {
        if (reqId === reqIdRef.current) setLoading(false);
      }
      return;
    }

    if (view === 'providers') {
      if (!force && providers.length > 0) {
        setLoadedKey(key);
        return;
      }
      setLoading(true);
      try {
        const data = await fetchProvidersPage(force);
        if (reqId !== reqIdRef.current) return;
        setProviders(data);
        setLoadedKey(key);
      } catch (e) {
        if (reqId !== reqIdRef.current) return;
        setError(e instanceof Error ? e.message : '加载合作商家失败');
      } finally {
        if (reqId === reqIdRef.current) setLoading(false);
      }
      return;
    }

    if (view === 'friends') {
      if (!force && friends.length > 0) {
        setLoadedKey(key);
        return;
      }
      setLoading(true);
      try {
        const data = await fetchFriendsPage(force);
        if (reqId !== reqIdRef.current) return;
        setFriends(data);
        setLoadedKey(key);
      } catch (e) {
        if (reqId !== reqIdRef.current) return;
        setError(e instanceof Error ? e.message : '加载友站链接失败');
      } finally {
        if (reqId === reqIdRef.current) setLoading(false);
      }
      return;
    }

    if (view === 'members') {
      if (!memberQuery.trim()) {
        setMembers([]);
        setLoadedKey(key);
        return;
      }
      setLoading(true);
      try {
        const data = await apiSearchMemberCards(memberQuery, force);
        if (reqId !== reqIdRef.current) return;
        setMembers(data);
        setLoadedKey(key);
      } catch (e) {
        if (reqId !== reqIdRef.current) return;
        setError(e instanceof Error ? e.message : '搜索用户失败');
      } finally {
        if (reqId === reqIdRef.current) setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    void loadData(false);
  }, [view, rulingPage, rulingQuerySubmitted, singleRulingId, memberQuery, user?.member_id]);

  const needsAsyncLoad =
    (view === 'ruling' && Boolean(user)) ||
    (view === 'providers' && providers.length === 0) ||
    (view === 'friends' && friends.length === 0) ||
    (view === 'members' && Boolean(memberQuery.trim()));
  const viewLoading = Boolean((loading || (needsAsyncLoad && loadedKey !== currentKey)) && !error);

  const filteredProviders = useMemo(() => {
    const q = providerFilter.trim();
    if (!q) return providers;
    return providers
      .map((p) => {
        const hit = fuzzyMatch(`${p.name} ${p.uid}`, q);
        return hit ? { item: p, score: hit.score } : null;
      })
      .filter((x): x is { item: NsProviderItem; score: number } => Boolean(x))
      .sort((a, b) => b.score - a.score)
      .map((x) => x.item);
  }, [providers, providerFilter]);

  const filteredFriends = useMemo(() => {
    const q = friendFilter.trim();
    if (!q) return friends;
    return friends
      .map((f) => {
        const hit = fuzzyMatch(`${f.name} ${f.href}`, q);
        return hit ? { item: f, score: hit.score } : null;
      })
      .filter((x): x is { item: NsFriendItem; score: number } => Boolean(x))
      .sort((a, b) => b.score - a.score)
      .map((x) => x.item);
  }, [friends, friendFilter]);

  const titles: Record<Exclude<MainViewKind, 'feed'>, { title: string; subtitle: string }> = {
    ruling: { title: '管理记录', subtitle: '社区公开治理与违规处理日志' },
    providers: { title: '合作商家', subtitle: providers.length ? `共 ${providers.length} 家认证商家` : 'NodeSeek 官方认证商家名录' },
    friends: { title: '友站链接', subtitle: friends.length ? `共 ${friends.length} 个社区友站` : 'NodeSeek 友好站点与技术社区' },
    members: { title: '查找用户', subtitle: memberQuery ? `「${memberQuery}」的匹配结果` : '按用户名搜索社区成员' },
  };

  const meta = titles[view];

  const extractDomain = (href: string) => {
    try {
      return new URL(href).hostname.replace(/^www\./, '');
    } catch {
      return href;
    }
  };

  return (
    <main ref={scrollRef} class="ns-main-scroll" aria-label={meta.title}>
      <div class="ns-community-container">
        {/* Top Breadcrumb + Unified Switcher */}
        <div class="ns-community-top">
          <button type="button" class="ns-btn ns-btn-secondary ns-btn-sm" onClick={onBackToFeed}>
            <IconChevronLeft size={14} />
            <span>返回讨论列表</span>
          </button>

          <div class="ns-seg-inline" role="tablist" aria-label="社区功能切换">
            {(
              [
                { id: 'ruling', label: '管理记录' },
                { id: 'providers', label: '合作商家' },
                { id: 'friends', label: '友站链接' },
                { id: 'members', label: '查找用户' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={view === tab.id}
                class={`ns-seg-inline-btn${view === tab.id ? ' is-active' : ''}`}
                onClick={() => onChangeView(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            class="ns-icon-btn"
            onClick={() => void loadData(true)}
            title="刷新"
            aria-label="刷新"
          >
            <IconRefresh size={15} />
          </button>
        </div>

        {/* Heading & Search Controls */}
        <div class="ns-feed-header" style={{ marginBottom: '16px' }}>
          <div class="ns-feed-title-wrap">
            <h1 class="ns-feed-title">{meta.title}</h1>
            <span class="ns-feed-subtitle">{meta.subtitle}</span>
          </div>

          <div class="ns-feed-controls">
            {view === 'ruling' && (
              <form
                style={{ display: 'flex', gap: '6px', alignItems: 'center' }}
                onSubmit={(e) => {
                  e.preventDefault();
                  setSingleRulingId(null);
                  setRulingPage(1);
                  setRulingQuerySubmitted(rulingSearch.trim());
                }}
              >
                <div class="ns-inline-filter" style={{ width: '210px' }}>
                  <IconSearch size={13} />
                  <input
                    type="text"
                    style={{ width: '100%' }}
                    value={rulingSearch}
                    placeholder="搜索用户、理由或 #ID…"
                    onInput={(e) => setRulingSearch((e.target as HTMLInputElement).value)}
                  />
                </div>
                <button type="submit" class="ns-btn ns-btn-primary ns-btn-sm">
                  检索
                </button>
                {(rulingQuerySubmitted || singleRulingId) && (
                  <button
                    type="button"
                    class="ns-btn ns-btn-ghost ns-btn-sm"
                    onClick={() => {
                      setRulingSearch('');
                      setRulingQuerySubmitted('');
                      setSingleRulingId(null);
                      setRulingPage(1);
                    }}
                  >
                    重置
                  </button>
                )}
              </form>
            )}

            {view === 'providers' && (
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <div class="ns-inline-filter" style={{ width: '200px' }}>
                  <IconSearch size={13} />
                  <input
                    type="text"
                    style={{ width: '100%' }}
                    value={providerFilter}
                    placeholder="筛选商家名称…"
                    onInput={(e) => setProviderFilter((e.target as HTMLInputElement).value)}
                  />
                </div>
                <button
                  type="button"
                  class="ns-btn ns-btn-secondary ns-btn-sm"
                  onClick={() => onOpenPost(6797, '商家会员申请规则')}
                >
                  商家申请规则
                </button>
              </div>
            )}

            {view === 'friends' && (
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <div class="ns-inline-filter" style={{ width: '200px' }}>
                  <IconSearch size={13} />
                  <input
                    type="text"
                    style={{ width: '100%' }}
                    value={friendFilter}
                    placeholder="筛选友站名称或域名…"
                    onInput={(e) => setFriendFilter((e.target as HTMLInputElement).value)}
                  />
                </div>
                <a
                  href="https://t.me/nodeseek"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="ns-btn ns-btn-secondary ns-btn-sm"
                >
                  <span>申请友链</span>
                  <IconExternal size={12} />
                </a>
              </div>
            )}

            {view === 'members' && (
              <form
                style={{ display: 'flex', gap: '6px', alignItems: 'center' }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const q = memberInput.trim();
                  if (!q) {
                    onToast('请输入要查找的用户名', 'warning');
                    return;
                  }
                  setMemberQuery(q);
                  onChangeView('members', q);
                }}
              >
                <div class="ns-inline-filter" style={{ width: '230px' }}>
                  <IconSearch size={13} />
                  <input
                    type="text"
                    style={{ width: '100%' }}
                    value={memberInput}
                    placeholder="输入用户名搜索…"
                    onInput={(e) => setMemberInput((e.target as HTMLInputElement).value)}
                  />
                </div>
                <button type="submit" class="ns-btn ns-btn-primary ns-btn-sm">
                  查找用户
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Error */}
        {error && (
          <div class="ns-grouped-list">
            <div class="ns-empty">
              <div style={{ fontWeight: 600, color: 'var(--ns-text-primary)' }}>{error}</div>
              {!user && view === 'ruling' ? (
                <a href="/signIn.html" class="ns-btn ns-btn-primary ns-btn-sm">
                  前往登录
                </a>
              ) : (
                <button type="button" class="ns-btn ns-btn-primary ns-btn-sm" onClick={() => void loadData(true)}>
                  重试
                </button>
              )}
            </div>
          </div>
        )}

        {/* Loading */}
        {viewLoading && (
          <div class="ns-grouped-list">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} class="ns-skeleton-row">
                <div class="ns-skel" style={{ width: '36px', height: '36px', borderRadius: '999px' }} />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '7px' }}>
                  <div class="ns-skel" style={{ width: `${55 + (idx % 3) * 12}%`, height: '15px' }} />
                  <div class="ns-skel" style={{ width: '36%', height: '12px' }} />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* VIEW 1: 管理记录 (Ruling) */}
        {!viewLoading && !error && view === 'ruling' && (
          <>
            {rulings.length === 0 ? (
              <div class="ns-grouped-list">
                <div class="ns-empty">暂无匹配的管理记录</div>
              </div>
            ) : (
              <div class="ns-grouped-list">
                {rulings.map((item) => {
                  const actions = formatRulingAction(item.request, categories);
                  const hasPost = item.post_id > 0;
                  return (
                    <div key={item.id} class="ns-ruling-row">
                      <img
                        class="ns-avatar"
                        src={`/avatar/${item.target_member_id}.png`}
                        alt={item.target_member_name}
                        width={36}
                        height={36}
                        loading="lazy"
                        style={{ cursor: 'pointer' }}
                        onClick={() => onOpenSpace(item.target_member_id)}
                      />

                      <div class="ns-ruling-main">
                        <div class="ns-ruling-top">
                          <button
                            type="button"
                            class="ns-ruling-user"
                            onClick={() => onOpenSpace(item.target_member_id)}
                          >
                            {item.target_member_name}
                          </button>
                          {hasPost && (
                            <button
                              type="button"
                              class="ns-chip-btn"
                              style={{ height: '22px', fontSize: '11.5px', padding: '0 8px' }}
                              onClick={() =>
                                onOpenPost(
                                  item.post_id,
                                  undefined,
                                  item.floor_index >= 0 ? item.floor_index : undefined
                                )
                              }
                            >
                              查看关联{item.floor_index > 0 ? ` #${item.floor_index} 楼` : '帖子'}
                            </button>
                          )}
                          <span class="ns-ruling-id ns-num">#{item.id}</span>
                        </div>

                        <div class="ns-ruling-actions">
                          {actions.map((line, i) => (
                            <span
                              key={i}
                              class={`ns-ruling-pill${
                                line.includes('禁言') || line.includes('隐藏') || line.includes('-')
                                  ? ' is-warn'
                                  : ''
                              }`}
                            >
                              {line}
                            </span>
                          ))}
                        </div>

                        <div class="ns-ruling-meta ns-num">
                          <span>
                            处理人：
                            <button
                              type="button"
                              class="ns-post-author"
                              onClick={() => onOpenSpace(item.admin_member_id)}
                            >
                              {item.admin_member_name}
                            </button>
                          </span>
                          <span>{formatExactTime(item.created_at)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {!singleRulingId && rulings.length > 0 && (
              <div class="ns-pager-bar">
                <button
                  type="button"
                  class="ns-btn ns-btn-secondary ns-btn-sm"
                  disabled={rulingPage <= 1}
                  onClick={() => setRulingPage((p) => Math.max(1, p - 1))}
                >
                  上一页
                </button>
                <span class="ns-num" style={{ fontSize: '12.5px', color: 'var(--ns-text-secondary)' }}>
                  第 {rulingPage} / {rulingTotalPages} 页
                </span>
                <button
                  type="button"
                  class="ns-btn ns-btn-secondary ns-btn-sm"
                  disabled={rulingPage >= rulingTotalPages}
                  onClick={() => setRulingPage((p) => Math.min(rulingTotalPages, p + 1))}
                >
                  下一页
                </button>
              </div>
            )}
          </>
        )}

        {/* VIEW 2: 合作商家 (Providers) */}
        {!viewLoading && !error && view === 'providers' && (
          filteredProviders.length === 0 ? (
            <div class="ns-grouped-list">
              <div class="ns-empty">未找到匹配的合作商家</div>
            </div>
          ) : (
            <div class="ns-provider-grid">
              {filteredProviders.map((p, idx) => (
                <button
                  key={`${p.uid}-${idx}`}
                  type="button"
                  class="ns-provider-card"
                  onClick={() => {
                    if (p.uid) onOpenSpace(p.uid);
                  }}
                  title={`查看 ${p.name} 主页`}
                >
                  <div class="ns-provider-logo-box">
                    {p.logo ? (
                      <img src={p.logo} alt={p.name} loading="lazy" />
                    ) : (
                      <span style={{ fontWeight: 600, fontSize: '14px' }}>{p.name}</span>
                    )}
                  </div>
                  <div class="ns-provider-name">{p.name}</div>
                </button>
              ))}
            </div>
          )
        )}

        {/* VIEW 3: 友站链接 (Friends) */}
        {!viewLoading && !error && view === 'friends' && (
          filteredFriends.length === 0 ? (
            <div class="ns-grouped-list">
              <div class="ns-empty">未找到匹配的友站</div>
            </div>
          ) : (
            <div class="ns-friend-grid">
              {filteredFriends.map((f) => (
                <a
                  key={f.href}
                  href={f.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="ns-friend-card"
                >
                  {failedFriendIcons[f.href] || !f.icon ? (
                    <div class="ns-friend-icon-fallback" aria-hidden="true">
                      {(f.name.trim()[0] || 'N').toUpperCase()}
                    </div>
                  ) : (
                    <img
                      class="ns-friend-icon"
                      src={f.icon}
                      alt={f.name}
                      width={44}
                      height={44}
                      loading="lazy"
                      onError={() =>
                        setFailedFriendIcons((prev) => ({ ...prev, [f.href]: true }))
                      }
                    />
                  )}
                  <div class="ns-friend-info">
                    <div class="ns-friend-name">{f.name}</div>
                    <div class="ns-friend-domain">{extractDomain(f.href)}</div>
                  </div>
                  <IconExternal size={14} class="ns-friend-ext" />
                </a>
              ))}
            </div>
          )
        )}

        {/* VIEW 4: 查找用户 (Members) */}
        {!viewLoading && !error && view === 'members' && (
          !memberQuery.trim() ? (
            <div class="ns-grouped-list">
              <div class="ns-empty">
                <div style={{ fontWeight: 600, color: 'var(--ns-text-primary)' }}>输入用户名查找社区成员</div>
                <div style={{ fontSize: '13px' }}>支持查看等级、鸡腿、星辰、主题帖，并直接发起关注、私信或星辰转账。</div>
              </div>
            </div>
          ) : members.length === 0 ? (
            <div class="ns-grouped-list">
              <div class="ns-empty">未找到与「{memberQuery}」匹配的用户</div>
            </div>
          ) : (
            <div class="ns-member-grid">
              {members.map((m) => {
                const mLv =
                  m.coin !== undefined || m.rank !== undefined
                    ? computeLevelInfo(m.coin, m.rank, extendedLevelEnabled)
                    : null;
                return (
                <div key={m.uid} class="ns-member-card">
                  <div
                    class="ns-member-card-head"
                    onClick={() => onOpenSpace(m.uid)}
                  >
                    <img class="ns-avatar" src={m.avatar} alt={m.name} width={48} height={48} loading="lazy" />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <strong style={{ fontSize: '15px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {m.name}
                        </strong>
                        {mLv && (
                          <span
                            class={`ns-micro-badge ${mLv.isExtended ? 'is-amber' : 'is-pin'}`}
                            title={formatLevelTooltip(mLv)}
                          >
                            Lv{mLv.displayLevel}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--ns-text-tertiary)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {m.bio || `UID ${m.uid}`}
                      </div>
                    </div>
                  </div>

                  <div class="ns-member-card-stats ns-num">
                    {m.coin !== undefined && <span>鸡腿 {m.coin}</span>}
                    {m.stardust !== undefined && <span>星辰 {m.stardust}</span>}
                    {m.nPost !== undefined && <span>主题 {m.nPost}</span>}
                    {m.nComment !== undefined && <span>评论 {m.nComment}</span>}
                    {m.fans !== undefined && <span>粉丝 {m.fans}</span>}
                  </div>

                  <div class="ns-member-card-actions">
                    <button
                      type="button"
                      class="ns-btn ns-btn-secondary ns-btn-sm"
                      onClick={() => onOpenSpace(m.uid)}
                    >
                      查看主页
                    </button>
                    {user && user.member_id !== m.uid && (
                      <>
                        <button
                          type="button"
                          class={`ns-btn ns-btn-sm ${m.followed ? 'ns-btn-primary' : 'ns-btn-secondary'}`}
                          disabled={followBusyUid === m.uid}
                          onClick={async () => {
                            setFollowBusyUid(m.uid);
                            try {
                              const res = await apiToggleFollow(m.uid, Boolean(m.followed));
                              if (res.success) {
                                const next = !m.followed;
                                setMembers((prev) =>
                                  prev.map((x) =>
                                    x.uid === m.uid
                                      ? {
                                          ...x,
                                          followed: next,
                                          fans: Math.max(0, (x.fans ?? 0) + (next ? 1 : -1)),
                                        }
                                      : x
                                  )
                                );
                                onToast(next ? `已关注 ${m.name}` : `已取消关注 ${m.name}`, 'success');
                              } else {
                                onToast(res.message || '操作失败', 'error');
                              }
                            } catch (err) {
                              onToast(err instanceof Error ? err.message : '操作失败', 'error');
                            } finally {
                              setFollowBusyUid(null);
                            }
                          }}
                        >
                          {m.followed ? '已关注' : '关注'}
                        </button>
                        <button
                          type="button"
                          class="ns-btn ns-btn-secondary ns-btn-sm"
                          onClick={() => onMessageUser(m.uid)}
                        >
                          <IconMessage size={13} />
                          <span>私信</span>
                        </button>
                        <button
                          type="button"
                          class="ns-btn ns-btn-secondary ns-btn-sm"
                          onClick={() => onTransferUser(m.uid, m.name)}
                        >
                          <IconExchange size={13} />
                          <span>转账</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
              })}
            </div>
          )
        )}

        <SiteFooter
          onOpenCommunity={(v) => onChangeView(v)}
          onOpenPost={onOpenPost}
          onOpenAssets={onOpenAssets}
        />
      </div>
    </main>
  );
}
