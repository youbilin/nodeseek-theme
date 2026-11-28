import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  AssetTab,
  MainViewKind,
  NsCategory,
  NsUser,
  SpaceTab,
  ThemeBaseSettings,
  ThemeMode,
} from '@ns-shared/types/nodeseek';
import { DEFAULT_CATEGORIES, getCategoryHref } from '@ns-shared/utils/categories';
import {
  hasCheckedInToday,
  markCheckedInToday,
  subscribeCheckinStatus,
} from '@ns-shared/services/storage';
import { apiAttendance, apiSignOut } from '@ns-shared/services/nodeseek-api';
import { computeLevelInfo, formatLevelTooltip } from '@ns-shared/utils/level';
import {
  IconBell,
  IconCheck,
  IconClose,
  IconDrumstick,
  IconExchange,
  IconExternal,
  IconFlame,
  IconGift,
  IconGlobe,
  IconKey,
  IconLink,
  IconMoon,
  IconPlus,
  IconScale,
  IconSearch,
  IconSettings,
  IconSparkles,
  IconStore,
  IconSun,
  IconTrending,
  IconTrophy,
  IconUser,
  IconUsers,
} from './Icons';

interface AppRailProps {
  activeView: MainViewKind;
  activeCategory: string;
  categories: NsCategory[];
  user: NsUser | null;
  unreadTotal: number;
  settings: ThemeBaseSettings;
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onClickBrand: () => void;
  onSelectCategory: (key: string) => void;
  onOpenCommunity: (view: Exclude<MainViewKind, 'feed'>) => void;
  onOpenSpotlight: () => void;
  onOpenInbox: () => void;
  onOpenNewPost: () => void;
  onOpenSpace: (uid: number, tab?: SpaceTab) => void;
  onOpenAssets: (tab: AssetTab) => void;
  onOpenTransfer: () => void;
  onOpenSettings: (section?: 'general' | 'nav') => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onToggleOriginal: () => void;
  onUpdateUser: (patch: Partial<NsUser>) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

const CAT_DOT_COLORS: Record<string, string> = {
  daily: '#3b82f6',
  tech: '#6366f1',
  info: '#14b8a6',
  review: '#f59e0b',
  trade: '#10b981',
  carpool: '#8b5cf6',
  promotion: '#ec4899',
  life: '#84cc16',
  dev: '#2563eb',
  'photo-share': '#f97316',
  expose: '#ef4444',
  inside: '#64748b',
  sandbox: '#94a3b8',
};

export function AppRail({
  activeView,
  activeCategory,
  categories,
  user,
  unreadTotal,
  settings,
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
  onClickBrand,
  onSelectCategory,
  onOpenCommunity,
  onOpenSpotlight,
  onOpenInbox,
  onOpenNewPost,
  onOpenSpace,
  onOpenAssets,
  onOpenTransfer,
  onOpenSettings,
  onChangeTheme,
  onToggleOriginal,
  onUpdateUser,
  onToast,
}: AppRailProps) {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkedInToday, setCheckedInToday] = useState(() => hasCheckedInToday(user?.member_id));
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = () => setCheckedInToday(hasCheckedInToday(user?.member_id));
    sync();
    return subscribeCheckinStatus(sync);
  }, [user?.member_id]);

  useEffect(() => {
    if (!userMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [userMenuOpen]);

  const boardCategories = useMemo(() => {
    const base = categories.length > 0 ? categories : DEFAULT_CATEGORIES;
    return base.filter((c) => c.key && (!c.adminOnly || user?.isAdmin));
  }, [categories, user?.isAdmin]);

  const levelInfo = useMemo(
    () => (user ? computeLevelInfo(user.coin, user.rank, settings.extendedLevelEnabled) : null),
    [user?.coin, user?.rank, settings.extendedLevelEnabled]
  );

  const resolvedIsDark =
    settings.theme === 'dark' ||
    (settings.theme === 'auto' &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  const handleCatClick = (e: MouseEvent, key: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onSelectCategory(key);
    onCloseMobile();
  };

  const handleCheckIn = async (random: boolean) => {
    if (!user || checkingIn || checkedInToday) return;
    setCheckingIn(true);
    try {
      const res = await apiAttendance(random);
      onToast(res.message || (res.success ? '签到成功' : '今天已经签到过了'), res.success ? 'success' : 'default');
      if (res.success || res.alreadyCheckedIn) {
        markCheckedInToday(user.member_id);
        setCheckedInToday(true);
      }
      if (typeof res.current === 'number') onUpdateUser({ coin: res.current });
      else if (res.success && typeof res.gain === 'number') onUpdateUser({ coin: user.coin + res.gain });
    } catch (e) {
      onToast(e instanceof Error ? e.message : '签到失败', 'error');
    } finally {
      setCheckingIn(false);
    }
  };

  const handleSignOut = async () => {
    setUserMenuOpen(false);
    try {
      const ok = await apiSignOut();
      if (ok) {
        onToast('已安全退出登录', 'success');
        window.setTimeout(() => {
          location.href = '/';
        }, 260);
      } else {
        onToast('退出登录失败，请稍后重试', 'error');
      }
    } catch {
      onToast('退出登录请求异常', 'error');
    }
  };

  const renderRailBody = (isMobileDrawer: boolean) => {
    const isCompact = !isMobileDrawer && collapsed;
    return (
      <div class={`wb-rail-inner${isCompact ? ' is-compact' : ''}`}>
        {/* Brand & Collapse Header */}
        <div class="wb-rail-head">
          <a
            href="/"
            class="wb-brand"
            title="NodeSeek 工作台（点击回首页刷新）"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              onClickBrand();
              onCloseMobile();
            }}
          >
            <span class="wb-brand-mark" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                <rect x="3" y="3" width="7" height="18" rx="1.5" fill="currentColor" opacity="0.45" />
                <rect x="12" y="3" width="9" height="18" rx="1.5" fill="currentColor" />
              </svg>
            </span>
            {!isCompact && (
              <span class="wb-brand-text">
                <strong>NodeSeek</strong>
                <em>Studio</em>
              </span>
            )}
          </a>

          {isMobileDrawer ? (
            <button type="button" class="wb-rail-toggle" onClick={onCloseMobile} aria-label="关闭导航">
              <IconClose size={15} />
            </button>
          ) : (
            <button
              type="button"
              class="wb-rail-toggle"
              onClick={onToggleCollapse}
              title={isCompact ? '展开左侧导航栏' : '收起为极简图标栏'}
              aria-label={isCompact ? '展开导航栏' : '收起导航栏'}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <path d="M9 4v16" />
              </svg>
            </button>
          )}
        </div>

        {/* Quick Command & Compose Strip */}
        <div class="wb-rail-actions">
          {user && (
            <button
              type="button"
              class="wb-rail-compose"
              onClick={() => {
                onCloseMobile();
                onOpenNewPost();
              }}
              title="发布新讨论"
            >
              <IconPlus size={14} />
              {!isCompact && <span>发新讨论</span>}
            </button>
          )}
          <button
            type="button"
            class="wb-rail-search"
            onClick={() => {
              onCloseMobile();
              onOpenSpotlight();
            }}
            title="全局搜索与命令面板 (⌘K)"
          >
            <IconSearch size={14} />
            {!isCompact && (
              <>
                <span>命令与搜索</span>
                <kbd class="wb-kbd">⌘K</kbd>
              </>
            )}
          </button>
        </div>

        {/* Scrollable Channels & Categories */}
        <div class="wb-rail-scroll">
          <div class="wb-rail-group">
            {!isCompact && <div class="wb-rail-group-title">频道</div>}
            <a
              href="/"
              class={`wb-rail-item${activeView === 'feed' && activeCategory === 'all' ? ' is-active' : ''}`}
              title="全部讨论"
              onClick={(e) => handleCatClick(e, 'all')}
            >
              <IconGlobe size={15} class="wb-rail-ico" />
              {!isCompact && <span class="wb-rail-label">全部讨论</span>}
            </a>
            <a
              href="/#hot"
              class={`wb-rail-item${activeView === 'feed' && activeCategory === 'hot' ? ' is-active' : ''}`}
              title="热门榜单 (H)"
              onClick={(e) => handleCatClick(e, 'hot')}
            >
              <IconFlame size={15} class="wb-rail-ico is-hot" />
              {!isCompact && (
                <>
                  <span class="wb-rail-label">热门榜单</span>
                  <span class="wb-rail-badge is-hot">热</span>
                </>
              )}
            </a>
            <a
              href="/#lottery"
              class={`wb-rail-item${activeView === 'feed' && activeCategory === 'lottery' ? ' is-active' : ''}`}
              title="抽奖福利 (L)"
              onClick={(e) => handleCatClick(e, 'lottery')}
            >
              <IconGift size={15} class="wb-rail-ico is-warn" />
              {!isCompact && <span class="wb-rail-label">抽奖福利</span>}
            </a>
            <a
              href="/award"
              class={`wb-rail-item${activeView === 'feed' && activeCategory === 'award' ? ' is-active' : ''}`}
              title="精品推荐"
              onClick={(e) => handleCatClick(e, 'award')}
            >
              <IconSparkles size={15} class="wb-rail-ico is-accent" />
              {!isCompact && <span class="wb-rail-label">精品推荐</span>}
            </a>
          </div>

          <div class="wb-rail-sep" />

          <div class="wb-rail-group">
            {!isCompact && <div class="wb-rail-group-title">版块</div>}
            {boardCategories.map((cat) => {
              const isActive = activeView === 'feed' && activeCategory === cat.key;
              const dotColor = CAT_DOT_COLORS[cat.key] || '#2f5bea';
              return (
                <a
                  key={cat.key}
                  href={getCategoryHref(cat.key)}
                  class={`wb-rail-item${isActive ? ' is-active' : ''}`}
                  title={cat.cn_text}
                  onClick={(e) => handleCatClick(e, cat.key)}
                >
                  {isCompact ? (
                    <span class="wb-cat-mono" style={{ borderColor: dotColor }}>
                      {cat.cn_text.slice(0, 1)}
                    </span>
                  ) : (
                    <>
                      <span class="wb-cat-dot" style={{ backgroundColor: dotColor }} aria-hidden="true" />
                      <span class="wb-rail-label">{cat.cn_text}</span>
                    </>
                  )}
                </a>
              );
            })}
          </div>

          <div class="wb-rail-sep" />

          <div class="wb-rail-group">
            {!isCompact && <div class="wb-rail-group-title">广场</div>}
            <button
              type="button"
              class={`wb-rail-item${activeView === 'ruling' ? ' is-active' : ''}`}
              title="管理记录"
              onClick={() => {
                onOpenCommunity('ruling');
                onCloseMobile();
              }}
            >
              <IconScale size={15} class="wb-rail-ico" />
              {!isCompact && <span class="wb-rail-label">管理记录</span>}
            </button>
            <button
              type="button"
              class={`wb-rail-item${activeView === 'providers' ? ' is-active' : ''}`}
              title="合作商家"
              onClick={() => {
                onOpenCommunity('providers');
                onCloseMobile();
              }}
            >
              <IconStore size={15} class="wb-rail-ico" />
              {!isCompact && <span class="wb-rail-label">合作商家</span>}
            </button>
            <button
              type="button"
              class={`wb-rail-item${activeView === 'friends' ? ' is-active' : ''}`}
              title="友站链接"
              onClick={() => {
                onOpenCommunity('friends');
                onCloseMobile();
              }}
            >
              <IconLink size={15} class="wb-rail-ico" />
              {!isCompact && <span class="wb-rail-label">友站链接</span>}
            </button>
            <button
              type="button"
              class={`wb-rail-item${activeView === 'members' ? ' is-active' : ''}`}
              title="查找用户"
              onClick={() => {
                onOpenCommunity('members');
                onCloseMobile();
              }}
            >
              <IconUsers size={15} class="wb-rail-ico" />
              {!isCompact && <span class="wb-rail-label">查找用户</span>}
            </button>
            <button
              type="button"
              class="wb-rail-item"
              title="今日签到榜"
              onClick={() => {
                onOpenAssets('board');
                onCloseMobile();
              }}
            >
              <IconTrophy size={15} class="wb-rail-ico" />
              {!isCompact && <span class="wb-rail-label">今日签到榜</span>}
            </button>
            <a href="/lucky" class="wb-rail-item" title="幸运抽奖工具">
              <IconTrending size={15} class="wb-rail-ico" />
              {!isCompact && (
                <>
                  <span class="wb-rail-label">抽奖工具</span>
                  <IconExternal size={11} class="wb-rail-ext" />
                </>
              )}
            </a>
          </div>
        </div>

        {/* Bottom Dock: Inbox, Theme, Settings, User */}
        <div class="wb-rail-foot">
          <div class="wb-rail-utils">
            {user && (
              <button
                type="button"
                class={`wb-util-btn${unreadTotal > 0 ? ' has-unread' : ''}`}
                onClick={() => {
                  onCloseMobile();
                  onOpenInbox();
                }}
                title={unreadTotal > 0 ? `未读消息 (${unreadTotal})` : '通知与私信收件箱'}
                aria-label="通知与私信"
              >
                <IconBell size={15} />
                {unreadTotal > 0 && (
                  <span class="wb-unread-badge ns-num">{unreadTotal > 99 ? '99+' : unreadTotal}</span>
                )}
              </button>
            )}
            <button
              type="button"
              class="wb-util-btn"
              onClick={() => onChangeTheme(resolvedIsDark ? 'light' : 'dark')}
              title={resolvedIsDark ? '切换为浅色工作室纸感' : '切换为深色石墨工作台'}
              aria-label="切换深浅色主题"
            >
              {resolvedIsDark ? <IconSun size={15} /> : <IconMoon size={15} />}
            </button>
            <button
              type="button"
              class="wb-util-btn"
              onClick={() => {
                onCloseMobile();
                onOpenSettings('general');
              }}
              title="工作台偏好设置"
              aria-label="偏好设置"
            >
              <IconSettings size={15} />
            </button>
          </div>

          {user ? (
            <div class="wb-user-anchor" ref={!isMobileDrawer ? menuRef : undefined}>
              <button
                type="button"
                class={`wb-user-trigger${userMenuOpen ? ' is-open' : ''}`}
                onClick={() => setUserMenuOpen((v) => !v)}
                title={levelInfo ? `${user.member_name} · ${formatLevelTooltip(levelInfo)}` : user.member_name}
                aria-expanded={userMenuOpen}
              >
                <img src={`/avatar/${user.member_id}.png`} alt={user.member_name} class="wb-user-avatar" />
                {!isCompact && (
                  <div class="wb-user-brief">
                    <span class="wb-user-name">{user.member_name}</span>
                    {levelInfo && (
                      <span class="wb-user-sub ns-num">
                        Lv{levelInfo.displayLevel} · {user.coin.toLocaleString()}
                      </span>
                    )}
                  </div>
                )}
              </button>

              {userMenuOpen && (
                <div class="wb-user-popover" role="menu">
                  <div class="wb-pop-head">
                    <img src={`/avatar/${user.member_id}.png`} alt="" class="wb-pop-avatar" />
                    <div class="wb-pop-meta">
                      <div class="wb-pop-name">{user.member_name}</div>
                      <div class="wb-pop-nums ns-num">
                        <span>🍗 {user.coin.toLocaleString()}</span>
                        <span>✦ {user.stardust.toLocaleString()}</span>
                      </div>
                    </div>
                  </div>

                  <div class="wb-pop-checkin">
                    {checkedInToday ? (
                      <div class="wb-pop-checked">
                        <IconCheck size={13} /> 今日已签到
                      </div>
                    ) : (
                      <div class="wb-pop-checkin-row">
                        <button
                          type="button"
                          class="wb-btn is-primary"
                          disabled={checkingIn}
                          onClick={() => handleCheckIn(true)}
                        >
                          <IconDrumstick size={13} /> 随机签到
                        </button>
                        <button
                          type="button"
                          class="wb-btn"
                          disabled={checkingIn}
                          onClick={() => handleCheckIn(false)}
                        >
                          固定 +5
                        </button>
                      </div>
                    )}
                  </div>

                  <div class="wb-pop-sep" />

                  <button
                    type="button"
                    class="wb-pop-item"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onCloseMobile();
                      onOpenSpace(user.member_id, 'discussions');
                    }}
                  >
                    <IconUser size={14} /> 个人空间
                  </button>
                  <button
                    type="button"
                    class="wb-pop-item"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onCloseMobile();
                      onOpenAssets('progress');
                    }}
                  >
                    <IconTrophy size={14} /> 今日进度与等级
                  </button>
                  <button
                    type="button"
                    class="wb-pop-item"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onCloseMobile();
                      onOpenAssets('credit');
                    }}
                  >
                    <IconDrumstick size={14} /> 鸡腿与星辰账簿
                  </button>
                  <button
                    type="button"
                    class="wb-pop-item"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onCloseMobile();
                      onOpenTransfer();
                    }}
                  >
                    <IconExchange size={14} /> 星辰转账
                  </button>
                  <button
                    type="button"
                    class="wb-pop-item"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onCloseMobile();
                      onOpenAssets('fans');
                    }}
                  >
                    <IconUsers size={14} /> 关注与粉丝
                  </button>

                  <div class="wb-pop-sep" />

                  <a href="/setting" class="wb-pop-item" onClick={() => setUserMenuOpen(false)}>
                    <IconKey size={14} /> 官方账号设置
                    <IconExternal size={11} class="wb-rail-ext" />
                  </a>
                  <a href="/invite" class="wb-pop-item" onClick={() => setUserMenuOpen(false)}>
                    <IconGift size={14} /> 邀请好友
                    <IconExternal size={11} class="wb-rail-ext" />
                  </a>
                  <button
                    type="button"
                    class="wb-pop-item"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onToggleOriginal();
                    }}
                  >
                    <IconSparkles size={14} /> 临时切回原版
                  </button>

                  <div class="wb-pop-sep" />

                  <button type="button" class="wb-pop-item is-danger" onClick={handleSignOut}>
                    退出登录
                  </button>
                </div>
              )}
            </div>
          ) : (
            <a href="/signIn.html" class="wb-login-pill" title="登录 NodeSeek">
              <IconUser size={14} />
              {!isCompact && <span>登录账号</span>}
            </a>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside class={`wb-app-rail${collapsed ? ' is-collapsed' : ''}`} aria-label="工作台导航栏">
        {renderRailBody(false)}
      </aside>
      {mobileOpen && (
        <div
          class="wb-drawer-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseMobile();
          }}
        >
          <aside class="wb-drawer-panel" aria-label="移动端导航栏">
            {renderRailBody(true)}
          </aside>
        </div>
      )}
    </>
  );
}

interface Tier3WorkbenchBarProps {
  tier3Label?: string;
  user: NsUser | null;
  settings: ThemeBaseSettings;
  onOpenSpotlight: () => void;
  onOpenSettings: (section?: 'general' | 'nav') => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onToggleOriginal: () => void;
}

export function Tier3WorkbenchBar({
  tier3Label,
  user,
  settings,
  onOpenSpotlight,
  onOpenSettings,
  onChangeTheme,
  onToggleOriginal,
}: Tier3WorkbenchBarProps) {
  const resolvedIsDark =
    settings.theme === 'dark' ||
    (settings.theme === 'auto' &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  return (
    <header class="wb-tier3-bar" role="banner">
      <div class="wb-tier3-left">
        <a href="/" class="wb-brand">
          <span class="wb-brand-mark" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
              <rect x="3" y="3" width="7" height="18" rx="1.5" fill="currentColor" opacity="0.45" />
              <rect x="12" y="3" width="9" height="18" rx="1.5" fill="currentColor" />
            </svg>
          </span>
          <span class="wb-brand-text">
            <strong>NodeSeek</strong>
            <em>Studio</em>
          </span>
        </a>
        {tier3Label && (
          <span class="wb-tier3-crumb">
            <span>/</span>
            <strong>{tier3Label}</strong>
          </span>
        )}
        <a href="/" class="wb-btn">返回工作台</a>
      </div>

      <div class="wb-tier3-right">
        <button type="button" class="wb-btn" onClick={onOpenSpotlight}>
          <IconSearch size={13} /> 搜索 <kbd class="wb-kbd">⌘K</kbd>
        </button>
        <button
          type="button"
          class="wb-util-btn"
          onClick={() => onChangeTheme(resolvedIsDark ? 'light' : 'dark')}
          title="切换深浅色主题"
        >
          {resolvedIsDark ? <IconSun size={15} /> : <IconMoon size={15} />}
        </button>
        <button type="button" class="wb-util-btn" onClick={() => onOpenSettings('general')} title="偏好设置">
          <IconSettings size={15} />
        </button>
        <button type="button" class="wb-btn" onClick={onToggleOriginal}>
          原版
        </button>
        {user && (
          <a href={`/space/${user.member_id}`} class="wb-tier3-user">
            <img src={`/avatar/${user.member_id}.png`} alt={user.member_name} class="wb-user-avatar" />
          </a>
        )}
      </div>
    </header>
  );
}
