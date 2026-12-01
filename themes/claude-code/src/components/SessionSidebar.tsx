import { useEffect, useRef, useState } from 'preact/hooks';
import type { AssetTab, MainViewKind, NsCategory, NsUser } from '@ns-shared/types/nodeseek';
import { getAllNavCategoryOptions } from '@ns-shared/utils/categories';
import { computeLevelInfo } from '@ns-shared/utils/level';
import { OFFICIAL_MAIL_LABEL, openOfficialMail } from '@ns-shared/utils/official-links';
import type { ClaudeSessionItem } from '../services/preferences';
import {
  IconChevron,
  IconClose,
  IconCompass,
  IconDrumstick,
  IconExternal,
  IconFlame,
  IconGift,
  IconLayers,
  IconPin,
  IconPlus,
  IconSettings,
  IconSparkle,
  IconUser,
  IconWallet,
} from './Icons';

export interface SessionSidebarProps {
  collapsed: boolean;
  sessionsCollapsed: boolean;
  user: NsUser | null;
  extendedLevel: boolean;
  categories: NsCategory[];
  activeView: MainViewKind;
  activeCategory: string;
  activePostId: number | null;
  sessions: ClaudeSessionItem[];
  onToggleSessionsCollapsed: () => void;
  onNewPost: () => void;
  onSelectCategory: (key: string) => void;
  onSelectCommunity: (view: MainViewKind) => void;
  onOpenSession: (session: ClaudeSessionItem) => void;
  onPrefetchPost: (postId: number) => void;
  onTogglePinSession: (postId: number) => void;
  onArchiveSession: (postId: number) => void;
  onClearUnpinned: () => void;
  onOpenAssets: (tab: AssetTab) => void;
  onOpenSpace: (uid: number) => void;
  onOpenSettings: () => void;
}

export function SessionSidebar(props: SessionSidebarProps) {
  const {
    collapsed,
    sessionsCollapsed,
    user,
    extendedLevel,
    categories,
    activeView,
    activeCategory,
    activePostId,
    sessions,
    onToggleSessionsCollapsed,
    onNewPost,
    onSelectCategory,
    onSelectCommunity,
    onOpenSession,
    onPrefetchPost,
    onTogglePinSession,
    onArchiveSession,
    onClearUnpinned,
    onOpenAssets,
    onOpenSpace,
    onOpenSettings,
  } = props;

  const [catsOpen, setCatsOpen] = useState(true);
  const [communityOpen, setCommunityOpen] = useState(false);
  const hoverTimerRef = useRef<number | null>(null);
  const sessionsOpen = !sessionsCollapsed;

  const navOptions = getAllNavCategoryOptions(categories, user?.isAdmin);
  const boardCategories = navOptions.filter(
    (c) => c.key !== 'all' && c.key !== 'hot' && c.key !== 'lottery' && c.key !== 'award'
  );

  const userLv = user ? computeLevelInfo(user.coin, user.rank, extendedLevel) : null;

  const schedulePrefetch = (postId: number) => {
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => {
      onPrefetchPost(postId);
    }, 80);
  };

  const cancelPrefetch = () => {
    if (hoverTimerRef.current) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  useEffect(() => cancelPrefetch, []);

  return (
    <aside className={`ns-claude-code-sidebar${collapsed ? ' is-collapsed' : ''}`} aria-label="会话与工作区侧栏">
      <div className="ns-claude-code-sidebar-inner">
        <div className="ns-claude-code-sidebar-top">
          <button type="button" className="ns-claude-code-new-session-btn" onClick={onNewPost}>
            <span className="ns-claude-code-new-session-left">
              <span className="ns-claude-code-new-session-icon" aria-hidden="true">
                <IconPlus size={13} />
              </span>
              <span>新讨论</span>
            </span>
            <span className="ns-claude-code-kbd">N</span>
          </button>
        </div>

      <div className="ns-claude-code-sidebar-scroll">
        {/* Workspace primary views */}
        <div className="ns-claude-code-side-group">
          <button
            type="button"
            className={`ns-claude-code-nav-item${!activePostId && activeView === 'feed' && activeCategory === 'all' ? ' is-active' : ''}`}
            onClick={() => onSelectCategory('all')}
          >
            <span className="ns-claude-code-nav-item-left">
              <IconLayers size={14} />
              <span>全部讨论</span>
            </span>
          </button>
          <button
            type="button"
            className={`ns-claude-code-nav-item${!activePostId && activeView === 'feed' && activeCategory === 'hot' ? ' is-active' : ''}`}
            onClick={() => onSelectCategory('hot')}
          >
            <span className="ns-claude-code-nav-item-left">
              <IconFlame size={14} />
              <span>热门榜单</span>
            </span>
          </button>
          <button
            type="button"
            className={`ns-claude-code-nav-item${!activePostId && activeView === 'feed' && activeCategory === 'lottery' ? ' is-active' : ''}`}
            onClick={() => onSelectCategory('lottery')}
          >
            <span className="ns-claude-code-nav-item-left">
              <IconGift size={14} />
              <span>抽奖福利</span>
            </span>
          </button>
          <button
            type="button"
            className={`ns-claude-code-nav-item${!activePostId && activeView === 'feed' && activeCategory === 'award' ? ' is-active' : ''}`}
            onClick={() => onSelectCategory('award')}
          >
            <span className="ns-claude-code-nav-item-left">
              <IconCompass size={14} />
              <span>精品推荐</span>
            </span>
          </button>
        </div>

        {/* Parallel Sessions Rail (Claude Code Desktop Core Metaphor — Collapsible) */}
        <div className="ns-claude-code-side-group">
          <div className="ns-claude-code-side-heading">
            <button
              type="button"
              className="ns-claude-code-side-heading-btn"
              aria-expanded={sessionsOpen}
              onClick={onToggleSessionsCollapsed}
            >
              <IconChevron
                size={12}
                className={sessionsOpen ? undefined : 'ns-claude-code-chev-closed'}
              />
              <span>最近浏览 ({sessions.length})</span>
            </button>
            {sessions.some((s) => !s.pinned) && (
              <button
                type="button"
                className="ns-claude-code-side-mini-btn"
                title="清空未置顶会话"
                onClick={onClearUnpinned}
              >
                清理
              </button>
            )}
          </div>

          {sessionsOpen &&
            (sessions.length === 0 ? (
              <div className="ns-claude-code-sessions-empty">
                点开任意帖子即会驻留于此，支持并行切换并自动保留滚动位置与草稿。
              </div>
            ) : (
              sessions.map((s) => {
                const isActive = activePostId === s.postId;
                return (
                  <div
                    key={s.postId}
                    className={`ns-claude-code-session-item${isActive ? ' is-active' : ''}${s.pinned ? ' is-pinned' : ''}${s.hasDraft ? ' has-draft' : ''}`}
                    role="button"
                    tabIndex={0}
                    onMouseEnter={() => schedulePrefetch(s.postId)}
                    onMouseLeave={cancelPrefetch}
                    onClick={() => onOpenSession(s)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenSession(s);
                      }
                    }}
                  >
                    <span className="ns-claude-code-session-dot" />
                    <div className="ns-claude-code-session-body">
                      <span className="ns-claude-code-session-title" title={s.title}>
                        {s.title}
                      </span>
                      <span className="ns-claude-code-session-meta">
                        <span>{s.categoryKey || 'post'}</span>
                        <span>·</span>
                        <span>{s.commentsCount}回</span>
                        {s.hasDraft && <span className="ns-claude-code-session-draft-tag">草稿</span>}
                      </span>
                    </div>
                    <div className="ns-claude-code-session-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className={`ns-claude-code-session-act-btn${s.pinned ? ' is-pinned' : ''}`}
                        title={s.pinned ? '取消钉选' : '钉选常驻'}
                        onClick={() => onTogglePinSession(s.postId)}
                      >
                        <IconPin size={12} />
                      </button>
                      <button
                        type="button"
                        className="ns-claude-code-session-act-btn"
                        title="归档移除"
                        onClick={() => onArchiveSession(s.postId)}
                      >
                        <IconClose size={12} />
                      </button>
                    </div>
                  </div>
                );
              })
            ))}
        </div>

        {/* Collapsible Categories */}
        <div className="ns-claude-code-side-group">
          <div className="ns-claude-code-side-heading">
            <button
              type="button"
              className="ns-claude-code-side-heading-btn"
              onClick={() => setCatsOpen((v) => !v)}
            >
              <IconChevron
                size={12}
                className={catsOpen ? undefined : 'ns-claude-code-chev-closed'}
              />
              <span>版块通道</span>
            </button>
          </div>
          {catsOpen && (
            <div className="ns-claude-code-cat-chips">
              {boardCategories.map((c) => {
                const active = !activePostId && activeView === 'feed' && activeCategory === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    className={`ns-claude-code-cat-chip${active ? ' is-active' : ''}`}
                    onClick={() => onSelectCategory(c.key)}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Collapsible Community & Official Services */}
        <div className="ns-claude-code-side-group">
          <div className="ns-claude-code-side-heading">
            <button
              type="button"
              className="ns-claude-code-side-heading-btn"
              onClick={() => setCommunityOpen((v) => !v)}
            >
              <IconChevron
                size={12}
                className={communityOpen ? undefined : 'ns-claude-code-chev-closed'}
              />
              <span>社区与工具</span>
            </button>
          </div>
          {communityOpen && (
            <>
              <button
                type="button"
                className={`ns-claude-code-nav-item${activeView === 'ruling' ? ' is-active' : ''}`}
                onClick={() => onSelectCommunity('ruling')}
              >
                <span className="ns-claude-code-nav-item-left">管理记录</span>
              </button>
              <button
                type="button"
                className={`ns-claude-code-nav-item${activeView === 'providers' ? ' is-active' : ''}`}
                onClick={() => onSelectCommunity('providers')}
              >
                <span className="ns-claude-code-nav-item-left">合作商家</span>
              </button>
              <button
                type="button"
                className={`ns-claude-code-nav-item${activeView === 'friends' ? ' is-active' : ''}`}
                onClick={() => onSelectCommunity('friends')}
              >
                <span className="ns-claude-code-nav-item-left">友情链接</span>
              </button>
              <button
                type="button"
                className={`ns-claude-code-nav-item${activeView === 'members' ? ' is-active' : ''}`}
                onClick={() => onSelectCommunity('members')}
              >
                <span className="ns-claude-code-nav-item-left">查找坛友</span>
              </button>
              <button
                type="button"
                className="ns-claude-code-nav-item"
                onClick={() => onOpenAssets('board')}
              >
                <span className="ns-claude-code-nav-item-left">签到排行榜</span>
              </button>
              <button
                type="button"
                className="ns-claude-code-nav-item"
                onClick={openOfficialMail}
              >
                <span className="ns-claude-code-nav-item-left">
                  <span>{OFFICIAL_MAIL_LABEL}</span>
                  <IconExternal size={11} />
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Bottom Account / Assets / Settings Dock */}
      <div className="ns-claude-code-sidebar-footer">
        {user ? (
          <button
            type="button"
            className="ns-claude-code-user-chip"
            title="打开个人空间（右侧侧窥）"
            onClick={() => onOpenSpace(user.member_id)}
          >
            <img
              src={`/avatar/${user.member_id}.png`}
              alt={user.member_name}
              className="ns-claude-code-avatar"
              loading="lazy"
            />
            <span className="ns-claude-code-user-meta">
              <span className="ns-claude-code-user-name">{user.member_name}</span>
              <span className="ns-claude-code-user-sub">
                <span>Lv{userLv?.displayLevel ?? user.rank}</span>
                <span>·</span>
                <span className="ns-claude-code-inline-stat">
                  <IconDrumstick size={11} />
                  {user.coin}
                </span>
                <span>·</span>
                <span className="ns-claude-code-inline-stat">
                  <IconSparkle size={11} />
                  {user.stardust}
                </span>
              </span>
            </span>
          </button>
        ) : (
          <a href="/signIn.html" className="ns-claude-code-user-chip">
            <IconUser size={16} />
            <span className="ns-claude-code-user-meta">
              <span className="ns-claude-code-user-name">未登录</span>
              <span className="ns-claude-code-user-sub">点击前往登录</span>
            </span>
          </a>
        )}

        <div className="ns-claude-code-footer-icons">
          {user && (
            <button
              type="button"
              className="ns-claude-code-btn is-ghost is-icon"
              title="账户资产与账簿"
              aria-label="账户资产与账簿"
              onClick={() => onOpenAssets('progress')}
            >
              <IconWallet size={15} />
            </button>
          )}
          <button
            type="button"
            className="ns-claude-code-btn is-ghost is-icon"
            title="主题与 Logo 设置"
            aria-label="主题与 Logo 设置"
            onClick={onOpenSettings}
          >
            <IconSettings size={15} />
          </button>
        </div>
      </div>
      </div>
    </aside>
  );
}
