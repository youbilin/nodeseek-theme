import { useEffect, useMemo, useState } from 'preact/hooks';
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
  OFFICIAL_MAIL_DESC,
  OFFICIAL_MAIL_LABEL,
  OFFICIAL_MAIL_URL,
} from '@ns-shared/utils/official-links';
import {
  IconBell,
  IconChats,
  IconCheck,
  IconClose,
  IconDrumstick,
  IconEdit,
  IconExchange,
  IconExternal,
  IconFlame,
  IconFolder,
  IconGift,
  IconKey,
  IconMail,
  IconMenu,
  IconMoon,
  IconPaperPlane,
  IconScale,
  IconSearch,
  IconSettings,
  IconSparkles,
  IconSun,
  IconTrophy,
  IconUser,
  IconUsers,
} from './Icons';

export interface TgFolderRailProps {
  activeView: MainViewKind;
  activeCategory: string;
  inboxMode: boolean;
  categories: NsCategory[];
  user: NsUser | null;
  unreadTotal: number;
  settings: ThemeBaseSettings;
  drawerOpen: boolean;
  onOpenDrawer: () => void;
  onCloseDrawer: () => void;
  onClickBrand: () => void;
  onSelectCategory: (key: string) => void;
  onOpenInboxFolder: () => void;
  onOpenCommunity: (view: Exclude<MainViewKind, 'feed'>) => void;
  onOpenSpotlight: () => void;
  onOpenNewPost: () => void;
  onOpenSpace: (uid: number, tab?: SpaceTab) => void;
  onOpenAssets: (tab: AssetTab) => void;
  onOpenTransfer: () => void;
  onOpenSettings: (section?: 'general' | 'nav' | 'report') => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onToggleOriginal: () => void;
  onUpdateUser: (patch: Partial<NsUser>) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

const FOLDER_MONO_COLORS: Record<string, string> = {
  daily: '#5eb5f7',
  tech: '#7c69e8',
  info: '#26a69a',
  review: '#f5a623',
  trade: '#4dcd5e',
  carpool: '#ab7ef7',
  promotion: '#ec6091',
  life: '#8bc34a',
  dev: '#42a5f5',
  'photo-share': '#ff8a65',
  expose: '#ef5350',
  inside: '#78909c',
  sandbox: '#90a4ae',
};

export function TgFolderRail({
  activeView,
  activeCategory,
  inboxMode,
  categories,
  user,
  unreadTotal,
  settings,
  drawerOpen,
  onOpenDrawer,
  onCloseDrawer,
  onClickBrand,
  onSelectCategory,
  onOpenInboxFolder,
  onOpenCommunity,
  onOpenSpotlight,
  onOpenNewPost,
  onOpenSpace,
  onOpenAssets,
  onOpenTransfer,
  onOpenSettings,
  onChangeTheme,
  onToggleOriginal,
  onUpdateUser,
  onToast,
}: TgFolderRailProps) {
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkedInToday, setCheckedInToday] = useState(() => hasCheckedInToday(user?.member_id));

  useEffect(() => {
    const sync = () => setCheckedInToday(hasCheckedInToday(user?.member_id));
    sync();
    return subscribeCheckinStatus(sync);
  }, [user?.member_id]);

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
    onCloseDrawer();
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
    onCloseDrawer();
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

  const isFeedActive = activeView === 'feed' && !inboxMode;

  return (
    <>
      <aside class="tg-folder-rail" aria-label="Telegram 文件夹导航栏">
        {/* Top Hamburger Menu Trigger */}
        <div class="tg-rail-top">
          <button
            type="button"
            class="tg-rail-burger"
            onClick={onOpenDrawer}
            title="主菜单与个人账户"
            aria-label="打开主菜单"
          >
            <IconMenu size={20} />
          </button>
        </div>

        {/* Scrollable Vertical Folder Icons */}
        <nav class="tg-rail-folders" aria-label="频道与版块文件夹">
          <a
            href="/"
            class={`tg-folder-btn${isFeedActive && activeCategory === 'all' ? ' is-active' : ''}`}
            title="全部讨论"
            onClick={(e) => handleCatClick(e, 'all')}
          >
            <span class="tg-folder-ico">
              <IconChats size={21} />
            </span>
            <span class="tg-folder-label">全部</span>
          </a>

          <a
            href="/#hot"
            class={`tg-folder-btn${isFeedActive && activeCategory === 'hot' ? ' is-active' : ''}`}
            title="热门榜单 (H)"
            onClick={(e) => handleCatClick(e, 'hot')}
          >
            <span class="tg-folder-ico">
              <IconFlame size={21} />
            </span>
            <span class="tg-folder-label">热门</span>
          </a>

          <a
            href="/#lottery"
            class={`tg-folder-btn${isFeedActive && activeCategory === 'lottery' ? ' is-active' : ''}`}
            title="抽奖福利 (L)"
            onClick={(e) => handleCatClick(e, 'lottery')}
          >
            <span class="tg-folder-ico">
              <IconGift size={20} />
            </span>
            <span class="tg-folder-label">抽奖</span>
          </a>

          <a
            href="/award"
            class={`tg-folder-btn${isFeedActive && activeCategory === 'award' ? ' is-active' : ''}`}
            title="精品推荐"
            onClick={(e) => handleCatClick(e, 'award')}
          >
            <span class="tg-folder-ico">
              <IconSparkles size={20} />
            </span>
            <span class="tg-folder-label">精华</span>
          </a>

          {user && (
            <button
              type="button"
              class={`tg-folder-btn${inboxMode ? ' is-active' : ''}`}
              title={unreadTotal > 0 ? `私信与通知 (${unreadTotal} 条未读)` : '私信与通知'}
              onClick={onOpenInboxFolder}
            >
              <span class="tg-folder-ico">
                <IconBell size={20} />
                {unreadTotal > 0 && (
                  <span class="tg-folder-badge ns-num">{unreadTotal > 99 ? '99+' : unreadTotal}</span>
                )}
              </span>
              <span class="tg-folder-label">消息</span>
            </button>
          )}

          <div class="tg-rail-divider" aria-hidden="true" />

          {boardCategories.map((cat) => {
            const active = isFeedActive && activeCategory === cat.key;
            const dotColor = FOLDER_MONO_COLORS[cat.key] || '#5eb5f7';
            return (
              <a
                key={cat.key}
                href={getCategoryHref(cat.key)}
                class={`tg-folder-btn${active ? ' is-active' : ''}`}
                title={cat.cn_text}
                onClick={(e) => handleCatClick(e, cat.key)}
              >
                <span class="tg-folder-ico">
                  <IconFolder size={20} />
                  <span
                    class="tg-folder-dot"
                    style={{ backgroundColor: dotColor }}
                    aria-hidden="true"
                  />
                </span>
                <span class="tg-folder-label">{cat.cn_text.slice(0, 3)}</span>
              </a>
            );
          })}

          <div class="tg-rail-divider" aria-hidden="true" />

          <button
            type="button"
            class={`tg-folder-btn${activeView !== 'feed' && !inboxMode ? ' is-active' : ''}`}
            title="社区广场（管理记录 / 商家 / 友站 / 找人）"
            onClick={() => onOpenCommunity('ruling')}
          >
            <span class="tg-folder-ico">
              <IconScale size={20} />
            </span>
            <span class="tg-folder-label">广场</span>
          </button>
        </nav>

        {/* Bottom Utility Actions */}
        <div class="tg-rail-foot">
          <button
            type="button"
            class="tg-rail-util"
            onClick={() => onChangeTheme(resolvedIsDark ? 'light' : 'dark')}
            title={resolvedIsDark ? '切换为 Telegram 日间经典' : '切换为 Telegram 夜间深蓝'}
            aria-label="切换日夜间模式"
          >
            {resolvedIsDark ? <IconSun size={18} /> : <IconMoon size={18} />}
          </button>
          <button
            type="button"
            class="tg-rail-util"
            onClick={() => onOpenSettings('general')}
            title="TG 客户端偏好设置"
            aria-label="偏好设置"
          >
            <IconSettings size={18} />
          </button>
        </div>
      </aside>

      {/* Authentic Telegram Desktop Slide-Over Left Navigation Drawer */}
      {drawerOpen && (
        <div
          class="tg-drawer-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseDrawer();
          }}
        >
          <aside class="tg-drawer-panel" role="dialog" aria-modal="true" aria-label="Telegram 主菜单">
            {/* Telegram Profile Banner */}
            <div class="tg-drawer-head">
              <div class="tg-drawer-head-top">
                {user ? (
                  <button
                    type="button"
                    class="tg-drawer-avatar-btn"
                    onClick={() => {
                      onCloseDrawer();
                      onOpenSpace(user.member_id, 'discussions');
                    }}
                    title="打开我的个人空间"
                  >
                    <img
                      src={`/avatar/${user.member_id}.png`}
                      alt={user.member_name}
                      class="tg-drawer-avatar"
                    />
                  </button>
                ) : (
                  <div class="tg-drawer-brand-orb">
                    <IconPaperPlane size={24} />
                  </div>
                )}

                <div class="tg-drawer-head-actions">
                  <button
                    type="button"
                    class="tg-drawer-head-ico"
                    onClick={() => onChangeTheme(resolvedIsDark ? 'light' : 'dark')}
                    title={resolvedIsDark ? '日间模式' : '夜间模式'}
                    aria-label="切换深浅色"
                  >
                    {resolvedIsDark ? <IconSun size={17} /> : <IconMoon size={17} />}
                  </button>
                  <button
                    type="button"
                    class="tg-drawer-head-ico"
                    onClick={onCloseDrawer}
                    aria-label="关闭菜单"
                  >
                    <IconClose size={17} />
                  </button>
                </div>
              </div>

              {user ? (
                <div class="tg-drawer-user-info">
                  <div class="tg-drawer-user-name">
                    <span>{user.member_name}</span>
                    {levelInfo && (
                      <span class="tg-drawer-lv ns-num" title={formatLevelTooltip(levelInfo)}>
                        Lv{levelInfo.displayLevel}
                      </span>
                    )}
                  </div>
                  <div class="tg-drawer-user-meta ns-num">
                    <span>🍗 {user.coin.toLocaleString()}</span>
                    <span>✦ {user.stardust.toLocaleString()}</span>
                  </div>
                </div>
              ) : (
                <div class="tg-drawer-user-info">
                  <div class="tg-drawer-user-name">NodeSeek TG</div>
                  <a href="/signIn.html" class="tg-drawer-login-link">
                    点击登录 NodeSeek 账号 →
                  </a>
                </div>
              )}
            </div>

            {/* Daily Check-in Strip */}
            {user && (
              <div class="tg-drawer-checkin">
                {checkedInToday ? (
                  <div class="tg-drawer-checked">
                    <IconCheck size={14} /> 今日已完成每日签到
                  </div>
                ) : (
                  <div class="tg-drawer-checkin-btns">
                    <button
                      type="button"
                      class="tg-btn is-primary"
                      disabled={checkingIn}
                      onClick={() => void handleCheckIn(true)}
                    >
                      <IconDrumstick size={14} />
                      <span>随机签到</span>
                    </button>
                    <button
                      type="button"
                      class="tg-btn"
                      disabled={checkingIn}
                      onClick={() => void handleCheckIn(false)}
                    >
                      固定 +5
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Menu List */}
            <div class="tg-drawer-scroll">
              {user && (
                <button
                  type="button"
                  class="tg-drawer-item"
                  onClick={() => {
                    onCloseDrawer();
                    onOpenNewPost();
                  }}
                >
                  <IconEdit size={18} class="tg-drawer-ico" />
                  <span>发布新讨论</span>
                </button>
              )}

              <button
                type="button"
                class="tg-drawer-item"
                onClick={() => {
                  onCloseDrawer();
                  onOpenSpotlight();
                }}
              >
                <IconSearch size={18} class="tg-drawer-ico" />
                <span>全局搜索与命令</span>
                <kbd class="tg-kbd">⌘K</kbd>
              </button>

              {user && (
                <>
                  <button
                    type="button"
                    class="tg-drawer-item"
                    onClick={() => {
                      onCloseDrawer();
                      onOpenInboxFolder();
                    }}
                  >
                    <IconBell size={18} class="tg-drawer-ico" />
                    <span>私信与通知</span>
                    {unreadTotal > 0 && (
                      <span class="tg-pill-badge ns-num">{unreadTotal > 99 ? '99+' : unreadTotal}</span>
                    )}
                  </button>
                  <button
                    type="button"
                    class="tg-drawer-item"
                    onClick={() => {
                      onCloseDrawer();
                      onOpenSpace(user.member_id, 'discussions');
                    }}
                  >
                    <IconUser size={18} class="tg-drawer-ico" />
                    <span>个人空间与收藏</span>
                  </button>
                  <button
                    type="button"
                    class="tg-drawer-item"
                    onClick={() => {
                      onCloseDrawer();
                      onOpenAssets('progress');
                    }}
                  >
                    <IconTrophy size={18} class="tg-drawer-ico" />
                    <span>今日进度与等级</span>
                  </button>
                  <button
                    type="button"
                    class="tg-drawer-item"
                    onClick={() => {
                      onCloseDrawer();
                      onOpenAssets('credit');
                    }}
                  >
                    <IconDrumstick size={18} class="tg-drawer-ico" />
                    <span>鸡腿与星辰账簿</span>
                  </button>
                  <button
                    type="button"
                    class="tg-drawer-item"
                    onClick={() => {
                      onCloseDrawer();
                      onOpenTransfer();
                    }}
                  >
                    <IconExchange size={18} class="tg-drawer-ico" />
                    <span>星辰转账</span>
                  </button>
                  <button
                    type="button"
                    class="tg-drawer-item"
                    onClick={() => {
                      onCloseDrawer();
                      onOpenAssets('fans');
                    }}
                  >
                    <IconUsers size={18} class="tg-drawer-ico" />
                    <span>关注与粉丝</span>
                  </button>
                </>
              )}

              <div class="tg-drawer-sep" />

              {/* Mobile Quick Folder Switcher */}
              <div class="tg-drawer-section-label">快捷频道</div>
              <div class="tg-drawer-folder-grid">
                {[
                  { key: 'all', label: '全部' },
                  { key: 'hot', label: '热门' },
                  { key: 'lottery', label: '抽奖' },
                  { key: 'award', label: '精华' },
                  ...boardCategories.map((c) => ({ key: c.key, label: c.cn_text })),
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    class={`tg-drawer-folder-chip${isFeedActive && activeCategory === f.key ? ' is-active' : ''}`}
                    onClick={() => {
                      onSelectCategory(f.key);
                      onCloseDrawer();
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div class="tg-drawer-sep" />

              <button
                type="button"
                class="tg-drawer-item"
                onClick={() => {
                  onCloseDrawer();
                  onOpenCommunity('ruling');
                }}
              >
                <IconScale size={18} class="tg-drawer-ico" />
                <span>社区广场</span>
              </button>

              <button
                type="button"
                class="tg-drawer-item"
                onClick={() => {
                  onCloseDrawer();
                  onOpenSettings('general');
                }}
              >
                <IconSettings size={18} class="tg-drawer-ico" />
                <span>TG 客户端设置</span>
              </button>

              {user && (
                <>
                  <a
                    href={OFFICIAL_MAIL_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="tg-drawer-item"
                    onClick={onCloseDrawer}
                    title={OFFICIAL_MAIL_DESC}
                  >
                    <IconMail size={18} class="tg-drawer-ico" />
                    <span>{OFFICIAL_MAIL_LABEL}</span>
                    <IconExternal size={13} class="tg-drawer-ext" />
                  </a>
                  <a href="/setting" class="tg-drawer-item" onClick={onCloseDrawer}>
                    <IconKey size={18} class="tg-drawer-ico" />
                    <span>官方账号设置</span>
                    <IconExternal size={13} class="tg-drawer-ext" />
                  </a>
                  <a href="/invite" class="tg-drawer-item" onClick={onCloseDrawer}>
                    <IconGift size={18} class="tg-drawer-ico" />
                    <span>邀请好友</span>
                    <IconExternal size={13} class="tg-drawer-ext" />
                  </a>
                </>
              )}

              <button
                type="button"
                class="tg-drawer-item"
                onClick={() => {
                  onCloseDrawer();
                  onToggleOriginal();
                }}
              >
                <IconSparkles size={18} class="tg-drawer-ico" />
                <span>临时切回原版 NodeSeek</span>
              </button>

              {user && (
                <>
                  <div class="tg-drawer-sep" />
                  <button type="button" class="tg-drawer-item is-danger" onClick={() => void handleSignOut()}>
                    <IconClose size={18} class="tg-drawer-ico" />
                    <span>退出登录</span>
                  </button>
                </>
              )}
            </div>

            <div class="tg-drawer-foot">
              <button
                type="button"
                class="tg-drawer-brand-foot"
                onClick={() => {
                  onCloseDrawer();
                  onClickBrand();
                }}
              >
                <IconPaperPlane size={14} />
                <span>NodeSeek TG Client · v1.0</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

interface Tier3TgBarProps {
  tier3Label?: string;
  user: NsUser | null;
  settings: ThemeBaseSettings;
  onOpenSpotlight: () => void;
  onOpenSettings: (section?: 'general' | 'nav' | 'report') => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onToggleOriginal: () => void;
}

export function Tier3TgBar({
  tier3Label,
  user,
  settings,
  onOpenSpotlight,
  onOpenSettings,
  onChangeTheme,
  onToggleOriginal,
}: Tier3TgBarProps) {
  const resolvedIsDark =
    settings.theme === 'dark' ||
    (settings.theme === 'auto' &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  return (
    <div class="tg-tier3-bar" role="banner">
      <div class="tg-tier3-left">
        <a href="/" class="tg-tier3-brand">
          <span class="tg-tier3-orb">
            <IconPaperPlane size={15} />
          </span>
          <span class="tg-tier3-name">NodeSeek TG</span>
        </a>
        {tier3Label && (
          <span class="tg-tier3-crumb">
            <span>/</span>
            <strong>{tier3Label}</strong>
          </span>
        )}
        <a href="/" class="tg-btn">
          返回聊天客户端
        </a>
      </div>

      <div class="tg-tier3-right">
        <button type="button" class="tg-btn" onClick={onOpenSpotlight}>
          <IconSearch size={14} />
          <span>搜索</span>
          <kbd class="tg-kbd">⌘K</kbd>
        </button>
        <button
          type="button"
          class="tg-hdr-btn"
          onClick={() => onChangeTheme(resolvedIsDark ? 'light' : 'dark')}
          title="切换日夜间模式"
        >
          {resolvedIsDark ? <IconSun size={17} /> : <IconMoon size={17} />}
        </button>
        <button type="button" class="tg-hdr-btn" onClick={() => onOpenSettings('general')} title="偏好设置">
          <IconSettings size={17} />
        </button>
        <button type="button" class="tg-btn" onClick={onToggleOriginal}>
          原版
        </button>
        {user && (
          <a href={`/space/${user.member_id}`} class="tg-tier3-user">
            <img src={`/avatar/${user.member_id}.png`} alt={user.member_name} />
          </a>
        )}
      </div>
    </div>
  );
}
