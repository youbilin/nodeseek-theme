import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  AppleUiSettings,
  AssetTab,
  MainViewKind,
  NsCategory,
  NsTodayProgress,
  NsUser,
  SpaceTab,
  ThemeMode,
} from '../types/nodeseek';
import {
  DEFAULT_PRIMARY_NAV_KEYS,
  hasCheckedInToday,
  markCheckedInToday,
  subscribeCheckinStatus,
} from '../services/storage';
import { apiAttendance, apiSignOut, apiTodayProgress } from '../services/nodeseek-api';
import {
  OFFICIAL_MAIL_DESC,
  OFFICIAL_MAIL_LABEL,
  OFFICIAL_MAIL_URL,
} from '@ns-shared/utils/official-links';
import { computeLevelInfo, formatLevelTooltip } from '../utils/level';
import {
  IconBell,
  IconCheck,
  IconChevronDown,
  IconDrumstick,
  IconEdit,
  IconExchange,
  IconExternal,
  IconGift,
  IconGlobe,
  IconKey,
  IconLink,
  IconMail,
  IconMoon,
  IconPlus,
  IconScale,
  IconSearch,
  IconSettings,
  IconShield,
  IconSparkles,
  IconStore,
  IconSun,
  IconTrending,
  IconTrophy,
  IconUser,
  IconUsers,
} from './Icons';

export const PRIMARY_NAV_KEYS = DEFAULT_PRIMARY_NAV_KEYS;

export const DEFAULT_CATEGORIES: NsCategory[] = [
  { key: 'daily', cn_text: '日常' },
  { key: 'tech', cn_text: '技术' },
  { key: 'info', cn_text: '情报' },
  { key: 'review', cn_text: '测评' },
  { key: 'trade', cn_text: '交易' },
  { key: 'carpool', cn_text: '拼车' },
  { key: 'promotion', cn_text: '推广' },
  { key: 'life', cn_text: '生活' },
  { key: 'dev', cn_text: 'Dev' },
  { key: 'photo-share', cn_text: '贴图' },
  { key: 'expose', cn_text: '曝光' },
  { key: 'inside', cn_text: '内版' },
  { key: 'meaningless', cn_text: '无意义', adminOnly: true },
  { key: 'sandbox', cn_text: '沙盒' },
];

export interface NavCategoryOption {
  key: string;
  label: string;
  fullLabel: string;
}

export function getAllNavCategoryOptions(
  categories: NsCategory[],
  isAdmin?: boolean
): NavCategoryOption[] {
  const baseCats = categories.length > 0 ? categories : DEFAULT_CATEGORIES;
  const visible = baseCats.filter((c) => !c.adminOnly || isAdmin);
  const out: NavCategoryOption[] = [
    { key: 'all', label: '全部', fullLabel: '全部讨论' },
    { key: 'hot', label: '热榜', fullLabel: '热门榜单' },
    { key: 'lottery', label: '抽奖', fullLabel: '抽奖福利' },
    { key: 'award', label: '精品', fullLabel: '精品推荐' },
  ];
  const seen = new Set<string>(['all', 'hot', 'lottery', 'award']);
  for (const c of visible) {
    if (!c.key || seen.has(c.key)) continue;
    seen.add(c.key);
    out.push({ key: c.key, label: c.cn_text, fullLabel: c.cn_text });
  }
  return out;
}

export function getCategoryHref(key: string): string {
  if (key === 'all') return '/';
  if (key === 'hot') return '/#hot';
  if (key === 'lottery') return '/#lottery';
  if (key === 'award') return '/award';
  return `/categories/${key}`;
}

export type { AssetTab } from '../types/nodeseek';

interface TopBarProps {
  activeView: MainViewKind;
  activeCategory: string;
  categories: NsCategory[];
  user: NsUser | null;
  unreadTotal: number;
  settings: AppleUiSettings;
  isTier3?: boolean;
  tier3Label?: string;
  onClickBrand: () => void;
  onSelectCategory: (key: string) => void;
  onOpenCommunity: (view: Exclude<MainViewKind, 'feed'>) => void;
  onOpenPost: (postId: number, title?: string) => void;
  onOpenSpotlight: () => void;
  onOpenInbox: () => void;
  onOpenNewPost: () => void;
  onOpenSpace: (uid: number, tab?: SpaceTab) => void;
  onOpenAssets: (tab: AssetTab) => void;
  onOpenTransfer: (uid?: number | null, name?: string) => void;
  onOpenSettings: (section?: 'general' | 'nav') => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onToggleOriginal: () => void;
  onUpdateUser: (patch: Partial<NsUser>) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

const COMMUNITY_LABELS: Record<Exclude<MainViewKind, 'feed'>, string> = {
  ruling: '管理记录',
  providers: '合作商家',
  friends: '友站链接',
  members: '查找用户',
};

export function TopBar({
  activeView,
  activeCategory,
  categories,
  user,
  unreadTotal,
  settings,
  isTier3,
  tier3Label,
  onClickBrand,
  onSelectCategory,
  onOpenCommunity,
  onOpenPost,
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
}: TopBarProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [morePos, setMorePos] = useState<{ top: number; left: number }>({ top: 56, left: 320 });
  const [accountPos, setAccountPos] = useState<{ top: number; right: number }>({ top: 56, right: 16 });
  const [progress, setProgress] = useState<NsTodayProgress | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [checkedInToday, setCheckedInToday] = useState<boolean>(() => hasCheckedInToday(user?.member_id));

  useEffect(() => {
    const sync = () => setCheckedInToday(hasCheckedInToday(user?.member_id));
    sync();
    return subscribeCheckinStatus(sync);
  }, [user?.member_id]);

  const segRef = useRef<HTMLDivElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const avatarBtnRef = useRef<HTMLButtonElement>(null);
  const [indicator, setIndicator] = useState<{ left: number; width: number; visible: boolean }>({
    left: 0,
    width: 0,
    visible: false,
  });

  const allNavOptions = useMemo(
    () => getAllNavCategoryOptions(categories, user?.isAdmin),
    [categories, user?.isAdmin]
  );

  const navOptionMap = useMemo(() => {
    const map = new Map<string, NavCategoryOption>();
    for (const opt of allNavOptions) map.set(opt.key, opt);
    return map;
  }, [allNavOptions]);

  const primaryCats = useMemo(() => {
    const requested =
      Array.isArray(settings.primaryNavKeys) && settings.primaryNavKeys.length > 0
        ? settings.primaryNavKeys
        : DEFAULT_PRIMARY_NAV_KEYS;
    const out: NavCategoryOption[] = [];
    const seen = new Set<string>();
    for (const key of requested) {
      if (seen.has(key)) continue;
      const opt = navOptionMap.get(key);
      if (opt) {
        seen.add(key);
        out.push(opt);
      }
    }
    if (out.length === 0 && allNavOptions.length > 0) {
      out.push(allNavOptions[0]);
    }
    return out;
  }, [settings.primaryNavKeys, navOptionMap, allNavOptions]);

  const primaryKeySet = useMemo(() => new Set(primaryCats.map((c) => c.key)), [primaryCats]);
  const primaryNavSig = useMemo(() => primaryCats.map((c) => c.key).join(','), [primaryCats]);

  const secondaryCats = useMemo(
    () => allNavOptions.filter((c) => !primaryKeySet.has(c.key)),
    [allNavOptions, primaryKeySet]
  );
  const secondaryHot = secondaryCats.find((c) => c.key === 'hot');
  const secondaryLottery = secondaryCats.find((c) => c.key === 'lottery');
  const secondaryAward = secondaryCats.find((c) => c.key === 'award');
  const secondaryGridCats = secondaryCats.filter((c) => c.key !== 'award' && c.key !== 'hot' && c.key !== 'lottery');

  const isFeedView = !isTier3 && activeView === 'feed';
  const isSecondaryCatActive =
    isFeedView && !primaryKeySet.has(activeCategory) && activeCategory !== 'search';
  const isMoreHighlighted = isSecondaryCatActive || (!isTier3 && activeView !== 'feed') || Boolean(isTier3 && tier3Label);

  const moreButtonText = isTier3 && tier3Label
    ? tier3Label
    : !isTier3 && activeView !== 'feed'
      ? COMMUNITY_LABELS[activeView]
      : isSecondaryCatActive
        ? navOptionMap.get(activeCategory)?.label || '更多'
        : '探索';

  const mobileNavLabel = isTier3 && tier3Label
    ? tier3Label
    : !isTier3 && activeView !== 'feed'
      ? COMMUNITY_LABELS[activeView]
      : activeCategory === 'search'
        ? '搜索'
        : navOptionMap.get(activeCategory)?.label || '探索';

  const updateIndicator = () => {
    const wrap = segRef.current;
    if (!wrap) return;
    const activeEl = wrap.querySelector<HTMLElement>('.ns-seg-item.is-active');
    if (!activeEl) {
      setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const nextLeft = activeEl.offsetLeft;
    const nextWidth = activeEl.offsetWidth;
    setIndicator((prev) =>
      prev.visible && prev.left === nextLeft && prev.width === nextWidth
        ? prev
        : { left: nextLeft, width: nextWidth, visible: true }
    );
    // Gently keep active pill inside horizontal scroll viewport when user pins many categories
    const pad = 16;
    const itemLeft = activeEl.offsetLeft;
    const itemRight = itemLeft + activeEl.offsetWidth;
    if (itemLeft < wrap.scrollLeft + pad) {
      wrap.scrollTo({ left: Math.max(0, itemLeft - pad), behavior: 'smooth' });
    } else if (itemRight > wrap.scrollLeft + wrap.clientWidth - pad) {
      wrap.scrollTo({ left: itemRight - wrap.clientWidth + pad, behavior: 'smooth' });
    }
  };

  useLayoutEffect(() => {
    updateIndicator();
    const wrap = segRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateIndicator);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [activeView, activeCategory, primaryNavSig, isTier3]);

  useEffect(() => {
    if (!accountOpen || !user) return;
    let cancelled = false;
    apiTodayProgress()
      .then((p) => {
        if (!cancelled && p) setProgress(p);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [accountOpen, user?.member_id]);

  // Close popovers on Escape
  useEffect(() => {
    if (!moreOpen && !accountOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
        setAccountOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen, accountOpen]);

  const openMoreMenu = () => {
    const rect = moreBtnRef.current?.getBoundingClientRect();
    const popWidth = Math.min(436, window.innerWidth - 24);
    if (rect) {
      const idealLeft = rect.left + rect.width / 2 - popWidth / 2;
      setMorePos({
        top: rect.bottom + 8,
        left: Math.max(12, Math.min(idealLeft, window.innerWidth - popWidth - 12)),
      });
    }
    setAccountOpen(false);
    setMoreOpen((v) => !v);
  };

  const openAccountMenu = () => {
    const rect = avatarBtnRef.current?.getBoundingClientRect();
    if (rect) {
      setAccountPos({
        top: rect.bottom + 8,
        right: Math.max(12, window.innerWidth - rect.right),
      });
    }
    setMoreOpen(false);
    setAccountOpen((v) => !v);
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const ok = await apiSignOut();
      if (ok) {
        setAccountOpen(false);
        location.href = '/';
      } else {
        onToast('退出登录失败，请稍后重试', 'error');
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '退出登录失败', 'error');
    } finally {
      setSigningOut(false);
    }
  };

  const handleCheckIn = async (random: boolean) => {
    if (checkingIn || checkedInToday) return;
    setCheckingIn(true);
    try {
      const res = await apiAttendance(random);
      if (res.success) {
        if (user) markCheckedInToday(user.member_id);
        setCheckedInToday(true);
        onToast(res.message || `签到成功${res.gain ? `，获得 ${res.gain} 鸡腿` : ''}`, 'success');
        if (typeof res.current === 'number') {
          onUpdateUser({ coin: res.current });
        } else if (typeof res.gain === 'number' && user) {
          onUpdateUser({ coin: user.coin + res.gain });
        }
      } else {
        if (user && res.alreadyCheckedIn) {
          markCheckedInToday(user.member_id);
          setCheckedInToday(true);
        }
        onToast(res.message || '今天已经签到过了', 'default');
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '签到失败', 'error');
    } finally {
      setCheckingIn(false);
    }
  };

  const levelInfo = useMemo(
    () =>
      user
        ? computeLevelInfo(user.coin, user.rank, settings.extendedLevelEnabled)
        : null,
    [user?.coin, user?.rank, settings.extendedLevelEnabled]
  );
  const levelTooltip = levelInfo ? formatLevelTooltip(levelInfo) : '';

  return (
    <>
      <header class="ns-topbar" role="banner">
        <div class="ns-topbar-left">
          <button
            type="button"
            class="ns-brand"
            onClick={() => {
              setMoreOpen(false);
              setAccountOpen(false);
              if (isTier3) {
                location.href = '/';
              } else {
                onClickBrand();
              }
            }}
            title="返回首页并刷新列表"
          >
            <img
              class="ns-brand-logo"
              src="/static/image/favicon/android-chrome-192x192.png"
              alt="NodeSeek"
            />
            <span class="ns-brand-text">NodeSeek</span>
          </button>
        </div>

        {/* Center Nav: Scrollable primary pills + ALWAYS-VISIBLE pinned "探索/更多" button */}
        <div class="ns-nav-center">
          <nav
            class="ns-seg-wrap"
            ref={segRef}
            aria-label="版块导航"
            onWheel={(e) => {
              const el = segRef.current;
              if (!el || el.scrollWidth <= el.clientWidth) return;
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                e.preventDefault();
                el.scrollLeft += e.deltaY;
              }
            }}
          >
            <div
              class="ns-seg-indicator"
              style={{
                width: `${indicator.width}px`,
                transform: `translate3d(${indicator.left}px, 0, 0)`,
                opacity: indicator.visible ? 1 : 0,
              }}
            />
            {primaryCats.map((cat) => (
              <button
                key={cat.key}
                type="button"
                class={`ns-seg-item${isFeedView && activeCategory === cat.key ? ' is-active' : ''}`}
                onClick={() => {
                  if (isTier3) {
                    location.href = getCategoryHref(cat.key);
                  } else {
                    onSelectCategory(cat.key);
                  }
                }}
              >
                {cat.label}
              </button>
            ))}
          </nav>

          <button
            ref={moreBtnRef}
            type="button"
            class={`ns-more-pill${isMoreHighlighted || moreOpen ? ' is-active' : ''}`}
            onClick={openMoreMenu}
            aria-expanded={moreOpen}
            aria-label="更多版块与社区功能"
            title="更多版块、管理记录、抽奖、邀请、合作商家与友站"
          >
            <span class="ns-more-label-desktop">{moreButtonText}</span>
            <span class="ns-more-label-mobile">{mobileNavLabel}</span>
            <IconChevronDown size={13} />
          </button>
        </div>

        <div class="ns-topbar-right">
          <button
            type="button"
            class="ns-search-pill"
            onClick={onOpenSpotlight}
            title="全局模糊搜索（支持拼音/多词/用户/命令，快捷键 Ctrl+K 或 / 或 F）"
            aria-label="打开搜索面板"
          >
            <IconSearch size={14} />
            <span class="ns-search-text">搜索</span>
            <span class="ns-kbd">⌘K</span>
          </button>

          {user && (
            <>
              <button
                type="button"
                class="ns-icon-btn"
                onClick={onOpenInbox}
                title="收件箱（回复、@我、私信）"
                aria-label="打开收件箱"
              >
                <IconBell size={17} />
                {unreadTotal > 0 && (
                  <span class="ns-badge-dot ns-num">{unreadTotal > 99 ? '99+' : unreadTotal}</span>
                )}
              </button>

              <button
                type="button"
                class="ns-btn ns-btn-primary ns-btn-sm ns-newpost-btn"
                onClick={onOpenNewPost}
                title="发布新讨论"
                aria-label="发布新讨论"
              >
                <IconPlus size={15} />
                <span class="ns-newpost-text">发帖</span>
              </button>
            </>
          )}

          <button
            type="button"
            class={`ns-icon-btn${user ? ' ns-topbar-gear-logged' : ''}`}
            onClick={() => onOpenSettings('general')}
            title="Apple UI 偏好设置（自定义顶栏、屏蔽规则、图床、外观）"
            aria-label="界面偏好设置"
          >
            <IconSettings size={17} />
          </button>

          {user ? (
            <>
              {settings.showTopBarLevel && levelInfo && (
                <button
                  type="button"
                  class={`ns-level-pill ns-num${levelInfo.isExtended ? ' is-extended' : ''}`}
                  onClick={() => onOpenAssets('progress')}
                  title={levelTooltip}
                  aria-label={`当前等级 Lv${levelInfo.displayLevel}，点击查看成长进度`}
                >
                  <span class="ns-level-pill-row">
                    <span class="ns-level-pill-lv">Lv{levelInfo.displayLevel}</span>
                    <span class="ns-level-pill-coin">{levelInfo.coin.toLocaleString()}</span>
                  </span>
                  <span class="ns-level-mini-track" aria-hidden="true">
                    <span
                      class="ns-level-mini-fill"
                      style={{ width: `${levelInfo.barPct}%` }}
                    />
                  </span>
                </button>
              )}

              <button
                ref={avatarBtnRef}
                type="button"
                class="ns-avatar-btn"
                onClick={openAccountMenu}
                title={`${user.member_name} · ${levelTooltip || '个人中心、签到与转账'}`}
                aria-label="账户菜单"
                aria-expanded={accountOpen}
              >
                <img
                  class="ns-avatar"
                  src={`/avatar/${user.member_id}.png`}
                  alt={user.member_name}
                  width={32}
                  height={32}
                />
              </button>
            </>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <a href="/signIn.html" class="ns-btn ns-btn-primary ns-btn-sm">
                登录
              </a>
              <a href="/register.html" class="ns-btn ns-btn-secondary ns-btn-sm ns-register-btn">
                注册
              </a>
            </div>
          )}
        </div>
      </header>

      {/* Mega-Popover: All Categories + Community Tools (never overflows viewport) */}
      {moreOpen && (
        <>
          <div class="ns-popover-backdrop" onClick={() => setMoreOpen(false)} />
          <div
            class="ns-popover ns-mega-popover"
            style={{ top: `${morePos.top}px`, left: `${morePos.left}px` }}
            role="menu"
          >
            <div class="ns-mega-grid">
              {/* Left Column: Primary (mobile only) + More Categories + External Links */}
              <div class="ns-mega-col">
                <div class="ns-mega-mobile-primary">
                  <div class="ns-mega-section-head">
                    <span class="ns-spotlight-group-label">固定版块</span>
                    <button
                      type="button"
                      class="ns-mega-customize-btn"
                      onClick={() => {
                        setMoreOpen(false);
                        onOpenSettings('nav');
                      }}
                    >
                      <IconEdit size={11} />
                      <span>自定义</span>
                    </button>
                  </div>
                  <div class="ns-cat-mini-grid">
                    {primaryCats.map((cat) => (
                      <button
                        key={`m-${cat.key}`}
                        type="button"
                        class={`ns-menu-item${isFeedView && activeCategory === cat.key ? ' is-active' : ''}`}
                        onClick={() => {
                          setMoreOpen(false);
                          if (isTier3) location.href = getCategoryHref(cat.key);
                          else onSelectCategory(cat.key);
                        }}
                      >
                        <span>{cat.label}</span>
                        {isFeedView && activeCategory === cat.key && <IconCheck size={13} />}
                      </button>
                    ))}
                  </div>
                  <div class="ns-menu-divider" />
                </div>

                <div class="ns-mega-section-head">
                  <span class="ns-spotlight-group-label">更多版块</span>
                  <button
                    type="button"
                    class="ns-mega-customize-btn ns-mega-customize-desktop"
                    onClick={() => {
                      setMoreOpen(false);
                      onOpenSettings('nav');
                    }}
                    title="自定义顶部大类导航的版块与顺序"
                  >
                    <IconEdit size={11} />
                    <span>自定义顶栏</span>
                  </button>
                </div>

                {secondaryHot && (
                  <button
                    type="button"
                    class={`ns-menu-item${isFeedView && activeCategory === 'hot' ? ' is-active' : ''}`}
                    onClick={() => {
                      setMoreOpen(false);
                      if (isTier3) location.href = '/#hot';
                      else onSelectCategory('hot');
                    }}
                  >
                    <span class="ns-menu-item-left">
                      <IconTrending size={15} />
                      <span>热门榜单</span>
                    </span>
                    {isFeedView && activeCategory === 'hot' && <IconCheck size={14} />}
                  </button>
                )}

                {secondaryLottery && (
                  <button
                    type="button"
                    class={`ns-menu-item${isFeedView && activeCategory === 'lottery' ? ' is-active' : ''}`}
                    onClick={() => {
                      setMoreOpen(false);
                      if (isTier3) location.href = '/#lottery';
                      else onSelectCategory('lottery');
                    }}
                  >
                    <span class="ns-menu-item-left">
                      <IconGift size={15} />
                      <span>抽奖福利</span>
                    </span>
                    {isFeedView && activeCategory === 'lottery' && <IconCheck size={14} />}
                  </button>
                )}

                {secondaryAward && (
                  <button
                    type="button"
                    class={`ns-menu-item${isFeedView && activeCategory === 'award' ? ' is-active' : ''}`}
                    onClick={() => {
                      setMoreOpen(false);
                      if (isTier3) location.href = '/award';
                      else onSelectCategory('award');
                    }}
                  >
                    <span class="ns-menu-item-left">
                      <IconSparkles size={15} />
                      <span>精品推荐</span>
                    </span>
                    {isFeedView && activeCategory === 'award' && <IconCheck size={14} />}
                  </button>
                )}

                {secondaryGridCats.length > 0 ? (
                  <div class="ns-cat-mini-grid">
                    {secondaryGridCats.map((cat) => (
                      <button
                        key={cat.key}
                        type="button"
                        class={`ns-menu-item${isFeedView && activeCategory === cat.key ? ' is-active' : ''}`}
                        onClick={() => {
                          setMoreOpen(false);
                          if (isTier3) location.href = getCategoryHref(cat.key);
                          else onSelectCategory(cat.key);
                        }}
                      >
                        <span>{cat.label}</span>
                        {isFeedView && activeCategory === cat.key && <IconCheck size={13} />}
                      </button>
                    ))}
                  </div>
                ) : !secondaryAward && !secondaryHot && !secondaryLottery ? (
                  <div class="ns-mega-all-pinned">全部版块均已固定到顶部导航栏</div>
                ) : null}

                <div class="ns-menu-divider" />
                <div class="ns-spotlight-group-label">关于与外链</div>
                <a
                  href={OFFICIAL_MAIL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="ns-menu-item"
                  onClick={() => setMoreOpen(false)}
                  title={OFFICIAL_MAIL_DESC}
                >
                  <span class="ns-menu-item-left">
                    <IconMail size={15} />
                    <span>{OFFICIAL_MAIL_LABEL}</span>
                  </span>
                  <IconExternal size={12} />
                </a>
                <a
                  href="https://www.deepflood.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="ns-menu-item"
                  onClick={() => setMoreOpen(false)}
                >
                  <span class="ns-menu-item-left">
                    <IconGlobe size={15} />
                    <span>DeepFlood</span>
                  </span>
                  <IconExternal size={12} />
                </a>
                <button
                  type="button"
                  class="ns-menu-item"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenPost(68, '关于 NodeSeek');
                  }}
                >
                  <span class="ns-menu-item-left">
                    <IconSparkles size={15} />
                    <span>关于本站与条款</span>
                  </span>
                </button>
              </div>

              {/* Right Column: Community Pages & Tools */}
              <div class="ns-mega-col ns-mega-col-sep">
                <div class="ns-spotlight-group-label">社区功能</div>
                <button
                  type="button"
                  class={`ns-menu-item${!isTier3 && activeView === 'ruling' ? ' is-active' : ''}`}
                  onClick={() => {
                    setMoreOpen(false);
                    if (isTier3) location.href = '/ruling';
                    else onOpenCommunity('ruling');
                  }}
                >
                  <span class="ns-menu-item-left">
                    <IconScale size={15} />
                    <span>管理记录</span>
                  </span>
                  {!isTier3 && activeView === 'ruling' && <IconCheck size={14} />}
                </button>

                <a href="/lucky" class="ns-menu-item" onClick={() => setMoreOpen(false)}>
                  <span class="ns-menu-item-left">
                    <IconGift size={15} />
                    <span>幸运抽奖</span>
                  </span>
                  <IconExternal size={12} />
                </a>

                <a href="/invite" class="ns-menu-item" onClick={() => setMoreOpen(false)}>
                  <span class="ns-menu-item-left">
                    <IconKey size={15} />
                    <span>邀请好友</span>
                  </span>
                  <IconExternal size={12} />
                </a>

                <button
                  type="button"
                  class={`ns-menu-item${!isTier3 && activeView === 'providers' ? ' is-active' : ''}`}
                  onClick={() => {
                    setMoreOpen(false);
                    if (isTier3) location.href = '/providers';
                    else onOpenCommunity('providers');
                  }}
                >
                  <span class="ns-menu-item-left">
                    <IconStore size={15} />
                    <span>合作商家</span>
                  </span>
                  {!isTier3 && activeView === 'providers' && <IconCheck size={14} />}
                </button>

                <button
                  type="button"
                  class={`ns-menu-item${!isTier3 && activeView === 'friends' ? ' is-active' : ''}`}
                  onClick={() => {
                    setMoreOpen(false);
                    if (isTier3) location.href = '/friends';
                    else onOpenCommunity('friends');
                  }}
                >
                  <span class="ns-menu-item-left">
                    <IconLink size={15} />
                    <span>友站链接</span>
                  </span>
                  {!isTier3 && activeView === 'friends' && <IconCheck size={14} />}
                </button>

                <button
                  type="button"
                  class={`ns-menu-item${!isTier3 && activeView === 'members' ? ' is-active' : ''}`}
                  onClick={() => {
                    setMoreOpen(false);
                    if (isTier3) location.href = '/member';
                    else onOpenCommunity('members');
                  }}
                >
                  <span class="ns-menu-item-left">
                    <IconUsers size={15} />
                    <span>查找用户</span>
                  </span>
                </button>

                <button
                  type="button"
                  class="ns-menu-item"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenAssets('board');
                  }}
                >
                  <span class="ns-menu-item-left">
                    <IconTrophy size={15} />
                    <span>今日签到榜</span>
                  </span>
                </button>

                <div class="ns-menu-divider" />
                <a
                  href="https://rss.nodeseek.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="ns-menu-item"
                  onClick={() => setMoreOpen(false)}
                >
                  <span class="ns-menu-item-left">
                    <IconLink size={15} />
                    <span>RSS 订阅</span>
                  </span>
                  <IconExternal size={12} />
                </a>
                <a
                  href="https://t.me/nodeseekc"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="ns-menu-item"
                  onClick={() => setMoreOpen(false)}
                >
                  <span class="ns-menu-item-left">
                    <IconGlobe size={15} />
                    <span>电报频道</span>
                  </span>
                  <IconExternal size={12} />
                </a>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Account & Quick Actions Popover (Complete 2x4 Stats + Check-in + Transfer + All Links) */}
      {accountOpen && user && (
        <>
          <div class="ns-popover-backdrop" onClick={() => setAccountOpen(false)} />
          <div
            class="ns-popover ns-account-card"
            style={{ top: `${accountPos.top}px`, right: `${accountPos.right}px` }}
            role="menu"
          >
            <div class="ns-account-head">
              <img
                class="ns-avatar"
                src={`/avatar/${user.member_id}.png`}
                alt={user.member_name}
                width={42}
                height={42}
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  setAccountOpen(false);
                  onOpenSpace(user.member_id, 'discussions');
                }}
              />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  class="ns-account-name"
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    setAccountOpen(false);
                    onOpenSpace(user.member_id, 'discussions');
                  }}
                >
                  {user.member_name}
                </div>
                <div class="ns-account-sub ns-num">
                  <span
                    class={levelInfo?.isExtended ? 'ns-level-badge is-extended' : undefined}
                    title={levelTooltip}
                  >
                    Lv {levelInfo?.displayLevel ?? user.rank}
                  </span>
                  <span>鸡腿 {user.coin.toLocaleString()}</span>
                  <span>星辰 {user.stardust}</span>
                </div>
              </div>
              <button
                type="button"
                class="ns-icon-btn"
                title="查看个人空间"
                onClick={() => {
                  setAccountOpen(false);
                  onOpenSpace(user.member_id, 'discussions');
                }}
              >
                <IconUser size={16} />
              </button>
            </div>

            <div class="ns-progress-box">
              <div
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  setAccountOpen(false);
                  onOpenAssets('progress');
                }}
                title="查看每日进度与等级里程碑"
              >
                <div class="ns-progress-row ns-num">
                  <span>
                    升级进度 Lv{levelInfo?.displayLevel ?? user.rank} → Lv{levelInfo?.nextLevel ?? user.rank + 1}
                  </span>
                  <span>
                    {(levelInfo?.coin ?? user.coin).toLocaleString()} / {(levelInfo?.nextLevelCoin ?? (user.rank + 1) ** 2 * 100).toLocaleString()}
                  </span>
                </div>
                <div class="ns-progress-bar">
                  <div
                    class={`ns-progress-fill${levelInfo?.isExtended ? ' is-extended' : ''}`}
                    style={{ width: `${levelInfo?.barPct ?? 4}%` }}
                  />
                </div>
                {levelInfo && (
                  <div class="ns-progress-row ns-num" style={{ marginBottom: '6px', fontSize: '11.5px' }}>
                    <span>
                      {levelInfo.remainingToNext > 0
                        ? `还差 ${levelInfo.remainingToNext.toLocaleString()} 鸡腿`
                        : '已达当前目标'}
                    </span>
                    <span>{levelInfo.progressPct.toFixed(1)}%</span>
                  </div>
                )}
                {progress && (
                  <div class="ns-progress-row ns-num" style={{ marginBottom: '6px', fontSize: '11.5px' }}>
                    <span>发帖 {progress.postBonusCount}/{progress.maxPostBonusCount}</span>
                    <span>评论 {progress.commentBonusCount}/{progress.maxCommentBonusCount}</span>
                    <span>免腿 {progress.maxFreeLike - progress.freeLikeUsed}/{progress.maxFreeLike}</span>
                  </div>
                )}
              </div>

              {/* Complete 2x4 Stats Grid matching EVERY stat in original NodeSeek user card */}
              <div class="ns-mini-stats-4 ns-num">
                <button
                  type="button"
                  class="ns-mini-stat"
                  onClick={() => {
                    setAccountOpen(false);
                    onOpenAssets('credit');
                  }}
                >
                  <strong>{user.coin}</strong>
                  <span>鸡腿</span>
                </button>
                <button
                  type="button"
                  class="ns-mini-stat"
                  onClick={() => {
                    setAccountOpen(false);
                    onOpenAssets('stardust');
                  }}
                >
                  <strong>{user.stardust}</strong>
                  <span>星辰</span>
                </button>
                <button
                  type="button"
                  class="ns-mini-stat"
                  onClick={() => {
                    setAccountOpen(false);
                    onOpenSpace(user.member_id, 'discussions');
                  }}
                >
                  <strong>{user.nPost ?? 0}</strong>
                  <span>主题帖</span>
                </button>
                <button
                  type="button"
                  class="ns-mini-stat"
                  onClick={() => {
                    setAccountOpen(false);
                    onOpenSpace(user.member_id, 'comments');
                  }}
                >
                  <strong>{user.nComment ?? 0}</strong>
                  <span>评论</span>
                </button>
                <button
                  type="button"
                  class="ns-mini-stat"
                  onClick={() => {
                    setAccountOpen(false);
                    onOpenSpace(user.member_id, 'collections');
                  }}
                >
                  <strong>{user.collectionCount ?? 0}</strong>
                  <span>收藏</span>
                </button>
                <button
                  type="button"
                  class="ns-mini-stat"
                  onClick={() => {
                    setAccountOpen(false);
                    onOpenAssets('fans');
                  }}
                >
                  <strong>{user.follows ?? 0}/{user.fans ?? 0}</strong>
                  <span>关注/粉丝</span>
                </button>
                <button
                  type="button"
                  class="ns-mini-stat"
                  onClick={() => {
                    setAccountOpen(false);
                    onOpenAssets('progress');
                  }}
                >
                  <strong>Lv{levelInfo?.displayLevel ?? user.rank}</strong>
                  <span>{levelInfo?.isExtended ? '超限等级' : '进度'}</span>
                </button>
                <button
                  type="button"
                  class="ns-mini-stat"
                  onClick={() => {
                    setAccountOpen(false);
                    onOpenAssets('board');
                  }}
                >
                  <strong>榜</strong>
                  <span>签到榜</span>
                </button>
              </div>
            </div>

            {/* Quick Actions: Random Check-in, Fixed +5, Stardust Transfer */}
            <div class="ns-checkin-row-3">
              <button
                type="button"
                class={`ns-btn ${checkedInToday ? 'ns-btn-secondary' : 'ns-btn-primary'} ns-btn-sm`}
                disabled={checkingIn || checkedInToday}
                onClick={() => void handleCheckIn(true)}
                title={checkedInToday ? '今日已完成签到' : '随机领取今日鸡腿'}
              >
                {checkedInToday ? <IconCheck size={13} /> : <IconDrumstick size={13} />}
                <span>{checkingIn ? '签到中' : checkedInToday ? '今日已签' : '随机签到'}</span>
              </button>
              <button
                type="button"
                class="ns-btn ns-btn-secondary ns-btn-sm"
                disabled={checkingIn || checkedInToday}
                onClick={() => void handleCheckIn(false)}
                title={checkedInToday ? '今日已完成签到' : '每日固定领取 +5 鸡腿'}
              >
                <span>{checkedInToday ? '已签到' : '固定 +5'}</span>
              </button>
              <button
                type="button"
                class="ns-btn ns-btn-secondary ns-btn-sm"
                onClick={() => {
                  setAccountOpen(false);
                  onOpenTransfer(null);
                }}
              >
                <IconExchange size={13} />
                <span>转账</span>
              </button>
            </div>

            <div class="ns-menu-divider" />

            {/* Theme quick toggle */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '5px 8px' }}>
              <span style={{ fontSize: '12.5px', color: 'var(--ns-text-secondary)', fontWeight: 500 }}>外观</span>
              <div class="ns-seg-inline">
                {(
                  [
                    { id: 'auto', label: '自动' },
                    { id: 'light', label: '浅色', icon: <IconSun size={12} /> },
                    { id: 'dark', label: '深色', icon: <IconMoon size={12} /> },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    class={`ns-seg-inline-btn${settings.theme === t.id ? ' is-active' : ''}`}
                    onClick={() => onChangeTheme(t.id)}
                  >
                    {'icon' in t ? t.icon : null}
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              class="ns-menu-item"
              onClick={() => {
                setAccountOpen(false);
                onOpenSettings('general');
              }}
            >
              <span class="ns-menu-item-left">
                <IconShield size={15} />
                <span>顶栏自定义、屏蔽与图床设置</span>
              </span>
            </button>

            <a
              href={OFFICIAL_MAIL_URL}
              target="_blank"
              rel="noopener noreferrer"
              class="ns-menu-item"
              onClick={() => setAccountOpen(false)}
              title={OFFICIAL_MAIL_DESC}
            >
              <span class="ns-menu-item-left">
                <IconMail size={15} />
                <span>{OFFICIAL_MAIL_LABEL} · seek.li</span>
              </span>
              <IconExternal size={13} />
            </a>

            <a href="/invite" class="ns-menu-item" onClick={() => setAccountOpen(false)}>
              <span class="ns-menu-item-left">
                <IconKey size={15} />
                <span>邀请好友 / 兑换邀请码</span>
              </span>
              <IconExternal size={13} />
            </a>

            <a href="/setting" class="ns-menu-item" onClick={() => setAccountOpen(false)}>
              <span class="ns-menu-item-left">
                <IconSettings size={15} />
                <span>账号与安全设置</span>
              </span>
              <IconExternal size={13} />
            </a>

            <div class="ns-menu-divider" />

            <button
              type="button"
              class="ns-menu-item"
              onClick={() => {
                setAccountOpen(false);
                onToggleOriginal();
              }}
            >
              <span>切回原版 NodeSeek</span>
              <span class="ns-kbd">Alt+Shift+O</span>
            </button>

            <button
              type="button"
              class="ns-menu-item is-danger"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
            >
              <span>{signingOut ? '正在退出登录…' : '退出登录'}</span>
            </button>
          </div>
        </>
      )}
    </>
  );
}
