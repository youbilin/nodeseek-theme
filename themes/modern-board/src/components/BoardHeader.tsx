import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  AssetTab,
  NsUser,
  SpaceTab,
  ThemeBaseSettings,
  ThemeMode,
} from '@ns-shared/types/nodeseek';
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
  IconChevronDown,
  IconDrumstick,
  IconExchange,
  IconExternal,
  IconGift,
  IconKey,
  IconMoon,
  IconPlus,
  IconSearch,
  IconSettings,
  IconSparkles,
  IconSun,
  IconTrophy,
  IconUser,
  IconUsers,
} from './Icons';

interface BoardHeaderProps {
  user: NsUser | null;
  unreadTotal: number;
  settings: ThemeBaseSettings;
  isTier3?: boolean;
  tier3Label?: string;
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
  onClickBrand: () => void;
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

export function BoardHeader({
  user,
  unreadTotal,
  settings,
  isTier3 = false,
  tier3Label,
  mobileMenuOpen,
  onToggleMobileMenu,
  onClickBrand,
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
}: BoardHeaderProps) {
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

  const levelInfo = useMemo(
    () => (user ? computeLevelInfo(user.coin, user.rank, settings.extendedLevelEnabled) : null),
    [user?.coin, user?.rank, settings.extendedLevelEnabled]
  );

  const resolvedIsDark =
    settings.theme === 'dark' ||
    (settings.theme === 'auto' &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  const handleQuickThemeToggle = () => {
    onChangeTheme(resolvedIsDark ? 'light' : 'dark');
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

  return (
    <header class="nsb-header" role="banner">
      <div class="nsb-header-inner">
        <div class="nsb-header-left">
          {!isTier3 && (
            <button
              type="button"
              class={`nsb-mobile-menu-btn${mobileMenuOpen ? ' is-open' : ''}`}
              aria-label="展开版块导航"
              aria-expanded={mobileMenuOpen}
              onClick={onToggleMobileMenu}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>
          )}

          <a
            href="/"
            class="nsb-brand"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              if (isTier3) {
                location.href = '/';
              } else {
                onClickBrand();
              }
            }}
          >
            <span class="nsb-brand-mark" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <rect x="3" y="4" width="5" height="16" rx="1.5" fill="currentColor" opacity="0.45" />
                <rect x="10" y="4" width="11" height="9" rx="1.5" fill="currentColor" />
                <rect x="10" y="15" width="11" height="5" rx="1.5" fill="currentColor" opacity="0.72" />
              </svg>
            </span>
            <span class="nsb-brand-name">NodeSeek</span>
            <span class="nsb-brand-tag">Board</span>
          </a>

          {isTier3 && tier3Label && (
            <div class="nsb-tier3-crumb">
              <span class="nsb-crumb-sep">/</span>
              <span class="nsb-crumb-label">{tier3Label}</span>
              <a href="/" class="nsb-crumb-back">返回讨论板</a>
            </div>
          )}
        </div>

        <div class="nsb-header-center">
          <button
            type="button"
            class="nsb-search-bar"
            onClick={onOpenSpotlight}
            aria-label="全局搜索与命令面板"
          >
            <IconSearch size={15} class="nsb-search-icon" />
            <span class="nsb-search-placeholder">搜索讨论、版块、用户或快捷指令...</span>
            <kbd class="nsb-kbd">⌘K</kbd>
          </button>
        </div>

        <div class="nsb-header-right">
          {user && (
            <button
              type="button"
              class="nsb-newpost-btn"
              onClick={onOpenNewPost}
              title="发布新讨论"
            >
              <IconPlus size={15} />
              <span>发帖</span>
            </button>
          )}

          {user && (
            <button
              type="button"
              class={`nsb-icon-btn${unreadTotal > 0 ? ' has-unread' : ''}`}
              onClick={onOpenInbox}
              title={unreadTotal > 0 ? `未读消息 (${unreadTotal})` : '通知与私信收件箱'}
              aria-label="通知与私信"
            >
              <IconBell size={17} />
              {unreadTotal > 0 && (
                <span class="nsb-unread-dot ns-num">{unreadTotal > 99 ? '99+' : unreadTotal}</span>
              )}
            </button>
          )}

          <button
            type="button"
            class="nsb-icon-btn"
            onClick={handleQuickThemeToggle}
            title={resolvedIsDark ? '切换为浅色石板白' : '切换为深色午夜岩'}
            aria-label="切换深浅色主题"
          >
            {resolvedIsDark ? <IconSun size={17} /> : <IconMoon size={17} />}
          </button>

          <button
            type="button"
            class="nsb-icon-btn"
            onClick={() => onOpenSettings('general')}
            title="Modern Board 偏好设置"
            aria-label="偏好设置"
          >
            <IconSettings size={17} />
          </button>

          {user ? (
            <div class="nsb-user-menu-wrap" ref={menuRef}>
              <button
                type="button"
                class={`nsb-user-btn${userMenuOpen ? ' is-open' : ''}`}
                onClick={() => setUserMenuOpen((v) => !v)}
                aria-expanded={userMenuOpen}
                title={levelInfo ? formatLevelTooltip(levelInfo) : user.member_name}
              >
                <img
                  src={`/avatar/${user.member_id}.png`}
                  alt={user.member_name}
                  class="nsb-user-avatar"
                />
                <span class="nsb-user-name">{user.member_name}</span>
                {settings.showTopBarLevel && levelInfo && (
                  <span class={`nsb-user-lv ns-num${levelInfo.isExtended ? ' is-ext' : ''}`}>
                    Lv{levelInfo.displayLevel}
                  </span>
                )}
                <IconChevronDown size={13} class="nsb-user-caret" />
              </button>

              {userMenuOpen && (
                <div class="nsb-popover" role="menu">
                  <div class="nsb-popover-head">
                    <img src={`/avatar/${user.member_id}.png`} alt="" class="nsb-popover-avatar" />
                    <div class="nsb-popover-info">
                      <div class="nsb-popover-name">{user.member_name}</div>
                      <div class="nsb-popover-stats ns-num">
                        <span>🍗 {user.coin.toLocaleString()}</span>
                        <span>✦ {user.stardust.toLocaleString()}</span>
                      </div>
                    </div>
                  </div>

                  <div class="nsb-popover-checkin">
                    {checkedInToday ? (
                      <div class="nsb-checkin-done">
                        <IconCheck size={14} /> 今日已完成签到
                      </div>
                    ) : (
                      <div class="nsb-checkin-btns">
                        <button
                          type="button"
                          class="nsb-mini-btn is-primary"
                          disabled={checkingIn}
                          onClick={() => handleCheckIn(true)}
                        >
                          <IconDrumstick size={13} /> 随机签到
                        </button>
                        <button
                          type="button"
                          class="nsb-mini-btn"
                          disabled={checkingIn}
                          onClick={() => handleCheckIn(false)}
                        >
                          固定 +5
                        </button>
                      </div>
                    )}
                  </div>

                  <div class="nsb-popover-sep" />

                  <button
                    type="button"
                    class="nsb-menu-item"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onOpenSpace(user.member_id, 'discussions');
                    }}
                  >
                    <IconUser size={15} /> 个人空间
                  </button>
                  <button
                    type="button"
                    class="nsb-menu-item"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onOpenAssets('progress');
                    }}
                  >
                    <IconTrophy size={15} /> 今日进度与等级
                  </button>
                  <button
                    type="button"
                    class="nsb-menu-item"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onOpenAssets('credit');
                    }}
                  >
                    <IconDrumstick size={15} /> 鸡腿与星辰账簿
                  </button>
                  <button
                    type="button"
                    class="nsb-menu-item"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onOpenTransfer();
                    }}
                  >
                    <IconExchange size={15} /> 星辰转账
                  </button>
                  <button
                    type="button"
                    class="nsb-menu-item"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onOpenAssets('fans');
                    }}
                  >
                    <IconUsers size={15} /> 关注与粉丝
                  </button>

                  <div class="nsb-popover-sep" />

                  <a href="/setting" class="nsb-menu-item" onClick={() => setUserMenuOpen(false)}>
                    <IconKey size={15} /> 官方账号设置
                    <IconExternal size={12} class="nsb-menu-ext" />
                  </a>
                  <a href="/invite" class="nsb-menu-item" onClick={() => setUserMenuOpen(false)}>
                    <IconGift size={15} /> 邀请好友
                    <IconExternal size={12} class="nsb-menu-ext" />
                  </a>
                  <button
                    type="button"
                    class="nsb-menu-item"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onToggleOriginal();
                    }}
                  >
                    <IconSparkles size={15} /> 临时切回原版界面
                  </button>

                  <div class="nsb-popover-sep" />

                  <button
                    type="button"
                    class="nsb-menu-item is-danger"
                    onClick={handleSignOut}
                  >
                    退出登录
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div class="nsb-auth-links">
              <a href="/signIn.html" class="nsb-login-btn">登录</a>
              <a href="/register.html" class="nsb-reg-btn">注册</a>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
