import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import type {
  AppleUiSettings,
  AssetTab,
  MainViewKind,
  NsCategory,
  NsHotPostItem,
  NsPostListItem,
  NsUser,
  ReadingHistoryItem,
  SpaceTab,
  ThemeMode,
} from '../types/nodeseek';
import { DEFAULT_CATEGORIES, getCategoryHref } from './TopBar';
import {
  apiAttendance,
  apiSearchMembers,
  formatRelativeTime,
  getCachedPostsPool,
} from '../services/nodeseek-api';
import { hasCheckedInToday, markCheckedInToday } from '../services/storage';
import { OFFICIAL_MAIL_URL } from '@ns-shared/utils/official-links';
import {
  fuzzyMatch,
  fuzzyMatchMultiField,
  type HighlightRange,
} from '../utils/fuzzy';
import { HighlightText } from './HighlightText';
import {
  IconBell,
  IconBookmark,
  IconDrumstick,
  IconExchange,
  IconGift,
  IconGlobe,
  IconHistory,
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

interface SpotlightProps {
  open: boolean;
  activeCategory?: string;
  initialSearchCategory?: string;
  categories: NsCategory[];
  feedItems: NsPostListItem[];
  hotItems: NsHotPostItem[];
  readingHistory: ReadingHistoryItem[];
  user: NsUser | null;
  settings: AppleUiSettings;
  isTier3?: boolean;
  onClose: () => void;
  onSearchPosts: (query: string, category?: string) => void;
  onOpenPost: (postId: number, title?: string) => void;
  onSelectCategory: (key: string) => void;
  onOpenCommunity: (view: Exclude<MainViewKind, 'feed'>, query?: string) => void;
  onOpenSpace: (uid: number, tab?: SpaceTab) => void;
  onOpenInbox: () => void;
  onOpenNewPost: () => void;
  onOpenAssets: (tab: AssetTab) => void;
  onOpenTransfer: (uid?: number | null) => void;
  onOpenSettings: (section?: 'general' | 'nav') => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onToggleSetting: (patch: Partial<AppleUiSettings>) => void;
  onToggleOriginal: () => void;
  onUpdateUser: (patch: Partial<NsUser>) => void;
  onClearHistory: () => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

interface SearchablePost {
  postId: number;
  title: string;
  authorName: string;
  categoryKey: string;
  categoryName: string;
  commentsCount?: number;
  isHistory?: boolean;
}

interface NavAction {
  key: string;
  run: () => void;
}

export function Spotlight({
  open,
  activeCategory,
  initialSearchCategory = 'all',
  categories,
  feedItems,
  hotItems,
  readingHistory,
  user,
  settings,
  isTier3,
  onClose,
  onSearchPosts,
  onOpenPost,
  onSelectCategory,
  onOpenCommunity,
  onOpenSpace,
  onOpenInbox,
  onOpenNewPost,
  onOpenAssets,
  onOpenTransfer,
  onOpenSettings,
  onChangeTheme,
  onToggleSetting,
  onToggleOriginal,
  onUpdateUser,
  onClearHistory,
  onToast,
}: SpotlightProps) {
  const [query, setQuery] = useState('');
  const [scopeCat, setScopeCat] = useState<string>('all');
  const [members, setMembers] = useState<Array<{ uid: number; name: string; avatar: string }>>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const backdropMouseDownRef = useRef(false);

  const searchableCats = useMemo(() => {
    const base = categories.length > 0 ? categories : DEFAULT_CATEGORIES;
    const visible = base.filter((c) => !c.adminOnly || user?.isAdmin);
    return [{ key: 'all', cn_text: '全站' }, ...visible];
  }, [categories, user?.isAdmin]);

  const scopeCatLabel = useMemo(() => {
    if (scopeCat === 'all') return '全站';
    return searchableCats.find((c) => c.key === scopeCat)?.cn_text || scopeCat;
  }, [scopeCat, searchableCats]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    // Preserve current search scope if already searching, or default to 'all' (quick chip switches to current category in 1 click)
    const validInit =
      initialSearchCategory &&
      initialSearchCategory !== 'all' &&
      searchableCats.some((c) => c.key === initialSearchCategory)
        ? initialSearchCategory
        : 'all';
    setScopeCat(validInit);
    setMembers([]);
    setActiveIdx(0);
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [open, initialSearchCategory]);

  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2) {
      setMembers([]);
      setSearchingUsers(false);
      return;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      setSearchingUsers(true);
      try {
        const list = await apiSearchMembers(q);
        if (!cancelled) setMembers(list);
      } catch {
        if (!cancelled) setMembers([]);
      } finally {
        if (!cancelled) setSearchingUsers(false);
      }
    }, 320);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, open]);

  // Unified local fuzzy search pool: current feed + hot list + all cached pages + reading history
  const localPostPool = useMemo<SearchablePost[]>(() => {
    if (!open) return [];
    const byId = new Map<number, SearchablePost>();
    for (const h of readingHistory) {
      byId.set(h.postId, {
        postId: h.postId,
        title: h.title,
        authorName: h.authorName,
        categoryKey: h.categoryKey || '',
        categoryName: h.categoryName,
        isHistory: true,
      });
    }
    const addFeed = (list: NsPostListItem[]) => {
      for (const it of list) {
        const prev = byId.get(it.postId);
        byId.set(it.postId, {
          postId: it.postId,
          title: it.title,
          authorName: it.authorName,
          categoryKey: it.categoryKey || prev?.categoryKey || '',
          categoryName: it.categoryName,
          commentsCount: it.commentsCount,
          isHistory: prev?.isHistory,
        });
      }
    };
    addFeed(getCachedPostsPool());
    addFeed(hotItems);
    addFeed(feedItems);
    return Array.from(byId.values());
  }, [open, feedItems, hotItems, readingHistory]);

  const trimmed = query.trim();

  // Instant fuzzy post hits (respects selected category scope!)
  const fuzzyPostHits = useMemo(() => {
    if (!trimmed) return [] as Array<{ post: SearchablePost; ranges: HighlightRange[]; score: number }>;
    const hits: Array<{ post: SearchablePost; ranges: HighlightRange[]; score: number }> = [];
    for (const post of localPostPool) {
      if (scopeCat !== 'all') {
        const matchesScope = post.categoryKey
          ? post.categoryKey === scopeCat
          : post.categoryName === scopeCatLabel;
        if (!matchesScope) continue;
      }
      const m = fuzzyMatchMultiField(
        [
          { text: post.title, weight: 1.0 },
          { text: post.authorName, weight: 0.72 },
          { text: post.categoryName, weight: 0.55 },
          { text: String(post.postId), weight: 0.5 },
        ],
        trimmed
      );
      if (m) {
        hits.push({
          post,
          ranges: m.primaryRanges,
          score: m.score + (post.isHistory ? 6 : 0),
        });
      }
    }
    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, 6);
  }, [trimmed, localPostPool, scopeCat]);

  const matchingCats = useMemo(() => {
    const visible = categories.filter((c) => !c.adminOnly || user?.isAdmin);
    const list = [
      { key: 'all', cn_text: '全部讨论' },
      { key: 'hot', cn_text: '热门榜单' },
      { key: 'lottery', cn_text: '抽奖福利' },
      { key: 'award', cn_text: '精品推荐' },
      ...visible,
    ];
    if (!trimmed) return list;
    return list
      .map((c) => {
        const hit = fuzzyMatch(`${c.cn_text} ${c.key}`, trimmed);
        return hit ? { cat: c, score: hit.score } : null;
      })
      .filter((x): x is { cat: { key: string; cn_text: string }; score: number } => Boolean(x))
      .sort((a, b) => b.score - a.score)
      .map((x) => x.cat);
  }, [trimmed, categories, user?.isAdmin]);

  const commands = useMemo(() => {
    const goCat = (key: string) => {
      if (isTier3) {
        location.href =
          key === 'all'
            ? '/'
            : key === 'hot'
              ? '/#hot'
              : key === 'lottery'
                ? '/#lottery'
                : key === 'award'
                  ? '/award'
                  : `/categories/${key}`;
      } else {
        onSelectCategory(key);
      }
    };
    const goCommunity = (v: Exclude<MainViewKind, 'feed'>) => {
      if (isTier3) {
        location.href = v === 'members' ? '/member' : `/${v}`;
      } else {
        onOpenCommunity(v);
      }
    };

    const items: Array<{ id: string; label: string; hint: string; keywords: string; icon: JSX.Element; run: () => void | Promise<void> }> = [
      {
        id: 'hot-list',
        label: '查看热门榜单（热榜）',
        hint: '快捷键 H',
        keywords: 'hot rb 热门 榜单 趋势',
        icon: <IconTrending size={15} />,
        run: () => goCat('hot'),
      },
      {
        id: 'lottery-list',
        label: '查看抽奖福利大类（抽奖帖聚合）',
        hint: '快捷键 L',
        keywords: 'lottery cj fl 抽奖 福利 开奖 白嫖',
        icon: <IconGift size={15} />,
        run: () => goCat('lottery'),
      },
      ...(user
        ? [
            {
              id: 'checkin-random',
              label: hasCheckedInToday(user.member_id) ? '每日随机签到（今日已签）' : '每日随机签到',
              hint: hasCheckedInToday(user.member_id) ? '已完成' : '领取随机鸡腿',
              keywords: 'qd checkin 签到 鸡腿',
              icon: <IconDrumstick size={15} />,
              run: async () => {
                if (hasCheckedInToday(user.member_id)) {
                  onToast('今天已经签到过了', 'default');
                  return;
                }
                try {
                  const res = await apiAttendance(true);
                  if (res.success || res.alreadyCheckedIn) {
                    markCheckedInToday(user.member_id);
                  }
                  if (typeof res.current === 'number') {
                    onUpdateUser({ coin: res.current });
                  } else if (res.success && typeof res.gain === 'number') {
                    onUpdateUser({ coin: user.coin + res.gain });
                  }
                  onToast(res.message || (res.success ? '签到成功' : '今天已经签到过了'), res.success ? 'success' : 'default');
                } catch (e) {
                  onToast(e instanceof Error ? e.message : '签到失败', 'error');
                }
              },
            },
            {
              id: 'transfer',
              label: '星辰转账',
              hint: '向指定 UID 转账星辰',
              keywords: 'xc zz stardust transfer 转账',
              icon: <IconExchange size={15} />,
              run: () => onOpenTransfer(null),
            },
            {
              id: 'new-post',
              label: '发布新讨论',
              hint: '打开编辑器',
              keywords: 'ft post 发帖 新帖',
              icon: <IconPlus size={15} />,
              run: () => onOpenNewPost(),
            },
            {
              id: 'inbox',
              label: '打开收件箱与私信',
              hint: '回复 / @我 / 私信',
              keywords: 'sx xx inbox dm 私信 消息 通知',
              icon: <IconBell size={15} />,
              run: () => onOpenInbox(),
            },
            {
              id: 'collections',
              label: '我的收藏帖子',
              hint: '个人空间',
              keywords: 'sc fav 收藏',
              icon: <IconBookmark size={15} />,
              run: () => onOpenSpace(user.member_id, 'collections'),
            },
            {
              id: 'progress',
              label: '实时等级进度与里程碑',
              hint: 'Lv7+ 超限续算',
              keywords: 'dj jd lv rank 等级 鸡腿 进度',
              icon: <IconSparkles size={15} />,
              run: () => onOpenAssets('progress'),
            },
            {
              id: 'credit',
              label: '鸡腿账簿与星辰流水',
              hint: '成长与资产',
              keywords: 'jt zb credit 鸡腿 账簿 流水',
              icon: <IconSparkles size={15} />,
              run: () => onOpenAssets('credit'),
            },
            {
              id: 'account-setting',
              label: '账号与安全设置',
              hint: '/setting · 头像 / 密码 / 2FA',
              keywords: 'zh aq setting 账号 安全',
              icon: <IconSettings size={15} />,
              run: () => {
                location.href = '/setting';
              },
            },
          ]
        : []),
      {
        id: 'ruling',
        label: '管理记录',
        hint: '/ruling',
        keywords: 'gl ruling 管理 小黑屋',
        icon: <IconScale size={15} />,
        run: () => goCommunity('ruling'),
      },
      {
        id: 'official-mail',
        label: '官方邮箱（NodeSeek Mail）',
        hint: 'seek.li',
        keywords: 'yxyx mail seek.li 邮箱 邮件 别名 imap smtp',
        icon: <IconMail size={15} />,
        run: () => {
          window.open(OFFICIAL_MAIL_URL, '_blank', 'noopener,noreferrer');
        },
      },
      {
        id: 'lucky',
        label: '幸运抽奖工具',
        hint: '/lucky',
        keywords: 'cj lucky 抽奖 幸运',
        icon: <IconGift size={15} />,
        run: () => {
          location.href = '/lucky';
        },
      },
      {
        id: 'invite',
        label: '邀请好友 / 购买邀请码',
        hint: '/invite',
        keywords: 'yq invite 邀请 邀请码',
        icon: <IconKey size={15} />,
        run: () => {
          location.href = '/invite';
        },
      },
      {
        id: 'providers',
        label: '合作商家名录',
        hint: '/providers',
        keywords: 'sj vps provider 商家',
        icon: <IconStore size={15} />,
        run: () => goCommunity('providers'),
      },
      {
        id: 'friends',
        label: '友站链接',
        hint: '/friends',
        keywords: 'yz friends 友链 友站',
        icon: <IconLink size={15} />,
        run: () => goCommunity('friends'),
      },
      {
        id: 'members',
        label: '查找社区用户',
        hint: '/member',
        keywords: 'yh member 用户 查找',
        icon: <IconUsers size={15} />,
        run: () => goCommunity('members'),
      },
      {
        id: 'board',
        label: '今日签到排行榜',
        hint: '/board',
        keywords: 'qdb board 签到榜 排行',
        icon: <IconTrophy size={15} />,
        run: () => onOpenAssets('board'),
      },
      {
        id: 'theme-light',
        label: '切换浅色外观',
        hint: settings.theme === 'light' ? '当前' : '',
        keywords: 'qs light 白天 浅色 主题',
        icon: <IconSun size={15} />,
        run: () => onChangeTheme('light'),
      },
      {
        id: 'theme-dark',
        label: '切换深色外观',
        hint: settings.theme === 'dark' ? '当前' : '',
        keywords: 'ss dark 暗黑 深色 夜间 主题',
        icon: <IconMoon size={15} />,
        run: () => onChangeTheme('dark'),
      },
      {
        id: 'toggle-auto-checkin',
        label: settings.autoCheckinEnabled ? '关闭每日自动签到' : '开启每日自动签到',
        hint: settings.autoCheckinEnabled
          ? `已开启（${settings.autoCheckinMode === 'fixed' ? '固定 +5' : '随机'}）`
          : '已关闭',
        keywords: 'zdqd auto checkin 自动 签到 鸡腿',
        icon: <IconDrumstick size={15} />,
        run: () => {
          const next = !settings.autoCheckinEnabled;
          onToggleSetting({ autoCheckinEnabled: next });
          onToast(
            next
              ? `已开启每日自动签到（${settings.autoCheckinMode === 'fixed' ? '固定 +5' : '随机'}）`
              : '已关闭每日自动签到',
            next ? 'success' : 'default'
          );
        },
      },
      {
        id: 'toggle-adblock',
        label: settings.adBlockEnabled ? '暂停广告屏蔽' : '开启广告屏蔽',
        hint: settings.adBlockEnabled ? '已开启' : '已关闭',
        keywords: 'gg pb adblock 广告 屏蔽',
        icon: <IconShield size={15} />,
        run: () => onToggleSetting({ adBlockEnabled: !settings.adBlockEnabled }),
      },
      {
        id: 'customize-nav',
        label: '自定义顶部大类导航',
        hint: '增删与拖拽排序',
        keywords: 'dh nav 导航 顶栏 自定义',
        icon: <IconSparkles size={15} />,
        run: () => onOpenSettings('nav'),
      },
      {
        id: 'settings',
        label: '偏好设置（等级 / MD 导出 / 过滤 / 图床）',
        hint: '偏好设置',
        keywords: 'sz settings 设置 导出 过滤 图床 md',
        icon: <IconSettings size={15} />,
        run: () => onOpenSettings('general'),
      },
      {
        id: 'original',
        label: '切回原版 NodeSeek 界面',
        hint: 'Alt+Shift+O',
        keywords: 'yb original 原版 还原',
        icon: <IconSparkles size={15} />,
        run: () => onToggleOriginal(),
      },
      {
        id: 'award',
        label: '浏览精品推荐',
        hint: '/award',
        keywords: 'jp award 精品 精华',
        icon: <IconSparkles size={15} />,
        run: () => goCat('award'),
      },
    ];
    if (!trimmed) return items.slice(0, 10);
    return items
      .map((it) => {
        const hit = fuzzyMatchMultiField(
          [
            { text: it.label, weight: 1.0 },
            { text: it.hint, weight: 0.7 },
            { text: it.keywords, weight: 0.85 },
          ],
          trimmed
        );
        return hit ? { item: it, score: hit.score } : null;
      })
      .filter((x): x is { item: (typeof items)[number]; score: number } => Boolean(x))
      .sort((a, b) => b.score - a.score)
      .map((x) => x.item);
  }, [
    trimmed,
    user,
    settings,
    isTier3,
    onSelectCategory,
    onOpenCommunity,
    onOpenNewPost,
    onOpenInbox,
    onOpenSpace,
    onOpenAssets,
    onOpenTransfer,
    onChangeTheme,
    onToggleSetting,
    onOpenSettings,
    onToggleOriginal,
    onUpdateUser,
    onToast,
  ]);

  const recentHistory = useMemo(() => readingHistory.slice(0, 5), [readingHistory]);

  // Flat navigable action registry for full Up/Down + Enter keyboard control
  const flatActions = useMemo<NavAction[]>(() => {
    const list: NavAction[] = [];
    if (trimmed) {
      for (const hit of fuzzyPostHits) {
        list.push({
          key: `post:${hit.post.postId}`,
          run: () => {
            onOpenPost(hit.post.postId, hit.post.title);
            onClose();
          },
        });
      }
      list.push({
        key: 'search:posts',
        run: () => {
          onSearchPosts(trimmed, scopeCat);
          onClose();
        },
      });
      list.push({
        key: 'search:members',
        run: () => {
          onClose();
          if (isTier3) location.href = `/member?q=${encodeURIComponent(trimmed)}`;
          else onOpenCommunity('members', trimmed);
        },
      });
      list.push({
        key: 'search:google',
        run: () => {
          window.open(
            `https://www.google.com/search?q=${encodeURIComponent(`site:www.nodeseek.com ${trimmed}`)}`,
            '_blank',
            'noopener,noreferrer'
          );
          onClose();
        },
      });
      for (const m of members) {
        list.push({
          key: `member:${m.uid}`,
          run: () => {
            onOpenSpace(m.uid);
            onClose();
          },
        });
      }
    } else {
      for (const h of recentHistory) {
        list.push({
          key: `hist:${h.postId}`,
          run: () => {
            onOpenPost(h.postId, h.title);
            onClose();
          },
        });
      }
    }
    for (const cmd of commands) {
      list.push({
        key: `cmd:${cmd.id}`,
        run: () => {
          onClose();
          void cmd.run();
        },
      });
    }
    return list;
  }, [
    trimmed,
    scopeCat,
    fuzzyPostHits,
    members,
    recentHistory,
    commands,
    isTier3,
    onOpenPost,
    onClose,
    onSearchPosts,
    onOpenCommunity,
    onOpenSpace,
  ]);

  const actionIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < flatActions.length; i++) {
      map.set(flatActions[i].key, i);
    }
    return map;
  }, [flatActions]);

  useEffect(() => {
    setActiveIdx(0);
  }, [trimmed, open]);

  const activeKey = flatActions[activeIdx]?.key || '';

  useEffect(() => {
    if (!open || !activeKey || !bodyRef.current) return;
    const el = bodyRef.current.querySelector<HTMLElement>(`[data-spot-key="${CSS.escape(activeKey)}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [open, activeKey]);

  if (!open) return null;

  const handleCatClick = (key: string) => {
    onClose();
    if (isTier3) {
      location.href = getCategoryHref(key);
    } else {
      onSelectCategory(key);
    }
  };

  return (
    <div
      class="ns-modal-layer"
      onMouseDown={(e) => {
        backdropMouseDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropMouseDownRef.current && e.target === e.currentTarget) onClose();
        backdropMouseDownRef.current = false;
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Spotlight 模糊搜索"
    >
      <div class="ns-modal-card">
        <div class="ns-spotlight-input-row">
          <IconSearch size={18} />
          <input
            ref={inputRef}
            type="text"
            class="ns-spotlight-input"
            value={query}
            placeholder="模糊搜索帖子、拼音首字母 (如 bwg/rb/qd)、用户、版块或命令…"
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (flatActions.length > 0) setActiveIdx((i) => (i + 1) % flatActions.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (flatActions.length > 0) setActiveIdx((i) => (i - 1 + flatActions.length) % flatActions.length);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                if (flatActions[activeIdx]) {
                  flatActions[activeIdx].run();
                } else if (trimmed) {
                  onSearchPosts(trimmed, scopeCat);
                  onClose();
                }
              }
            }}
          />
          <span class="ns-kbd">ESC</span>
        </div>

        {/* Category Scope Selector Bar — Always accessible inside single top Spotlight search */}
        <div class="ns-spotlight-scope-bar" role="group" aria-label="按版块限定搜索范围">
          <span class="ns-spotlight-scope-label">搜索范围</span>
          <div class="ns-spotlight-scope-chips">
            {searchableCats.map((c) => {
              const isCurrentBoard = activeCategory === c.key && c.key !== 'all';
              return (
                <button
                  key={c.key}
                  type="button"
                  class={`ns-chip-btn ns-scope-chip${scopeCat === c.key ? ' is-active' : ''}`}
                  onClick={() => {
                    setScopeCat(c.key);
                    inputRef.current?.focus();
                  }}
                  title={c.key === 'all' ? '全站范围搜索' : `仅在「${c.cn_text}」版块内搜索`}
                >
                  <span>{c.cn_text}</span>
                  {isCurrentBoard && scopeCat !== c.key && <span class="ns-scope-dot" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>

        <div class="ns-spotlight-body" ref={bodyRef}>
          {/* Instant Local Fuzzy Post Matches */}
          {trimmed && fuzzyPostHits.length > 0 && (
            <div style={{ marginBottom: '6px' }}>
              <div class="ns-spotlight-group-label">
                即时模糊匹配帖子（{fuzzyPostHits.length}）
              </div>
              {fuzzyPostHits.map(({ post, ranges }) => {
                const key = `post:${post.postId}`;
                const idx = actionIndexMap.get(key) ?? -1;
                return (
                  <button
                    key={key}
                    type="button"
                    data-spot-key={key}
                    class={`ns-menu-item${activeKey === key ? ' is-active' : ''}`}
                    onMouseEnter={() => idx >= 0 && setActiveIdx(idx)}
                    onClick={() => {
                      onOpenPost(post.postId, post.title);
                      onClose();
                    }}
                  >
                    <span class="ns-menu-item-left" style={{ minWidth: 0, flex: 1 }}>
                      {post.isHistory ? <IconHistory size={14} /> : <IconSearch size={14} />}
                      <span class="ns-spot-post-title">
                        <HighlightText text={post.title} ranges={ranges} />
                      </span>
                    </span>
                    <span class="ns-spot-post-meta ns-num">
                      {post.categoryName && <span>{post.categoryName}</span>}
                      {post.commentsCount !== undefined && <span>{post.commentsCount}评</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Full-Site / Scoped Category & External Search Actions */}
          {trimmed && (
            <div style={{ marginBottom: '6px' }}>
              <div class="ns-spotlight-group-label">
                {scopeCat === 'all' ? '全站搜索' : `在「${scopeCatLabel}」版块中搜索`}
              </div>
              <button
                type="button"
                data-spot-key="search:posts"
                class={`ns-menu-item${activeKey === 'search:posts' ? ' is-active' : ''}`}
                onMouseEnter={() => {
                  const idx = actionIndexMap.get('search:posts') ?? -1;
                  if (idx >= 0) setActiveIdx(idx);
                }}
                onClick={() => {
                  onSearchPosts(trimmed, scopeCat);
                  onClose();
                }}
              >
                <span class="ns-menu-item-left">
                  <IconSearch size={15} />
                  <span>
                    {scopeCat === 'all'
                      ? `站内全量搜索「${trimmed}」`
                      : `在「${scopeCatLabel}」搜索「${trimmed}」`}
                  </span>
                </span>
                <span class="ns-kbd">Enter</span>
              </button>
              <button
                type="button"
                data-spot-key="search:members"
                class={`ns-menu-item${activeKey === 'search:members' ? ' is-active' : ''}`}
                onMouseEnter={() => {
                  const idx = actionIndexMap.get('search:members') ?? -1;
                  if (idx >= 0) setActiveIdx(idx);
                }}
                onClick={() => {
                  onClose();
                  if (isTier3) {
                    location.href = `/member?q=${encodeURIComponent(trimmed)}`;
                  } else {
                    onOpenCommunity('members', trimmed);
                  }
                }}
              >
                <span class="ns-menu-item-left">
                  <IconUsers size={15} />
                  <span>按用户名查找「{trimmed}」</span>
                </span>
                <span style={{ fontSize: '12px', color: 'var(--ns-text-tertiary)' }}>/member</span>
              </button>
              <a
                data-spot-key="search:google"
                href={`https://www.google.com/search?q=${encodeURIComponent(`site:www.nodeseek.com ${trimmed}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                class={`ns-menu-item${activeKey === 'search:google' ? ' is-active' : ''}`}
                onMouseEnter={() => {
                  const idx = actionIndexMap.get('search:google') ?? -1;
                  if (idx >= 0) setActiveIdx(idx);
                }}
                onClick={onClose}
              >
                <span class="ns-menu-item-left">
                  <IconGlobe size={15} />
                  <span>使用 Google 站内搜索「{trimmed}」</span>
                </span>
                <span style={{ fontSize: '12px', color: 'var(--ns-text-tertiary)' }}>Google</span>
              </a>
            </div>
          )}

          {/* Reading History (shown when query is empty) */}
          {!trimmed && recentHistory.length > 0 && (
            <div style={{ marginBottom: '6px' }}>
              <div class="ns-mega-section-head">
                <span class="ns-spotlight-group-label">最近阅读</span>
                <button
                  type="button"
                  class="ns-mega-customize-btn"
                  onClick={onClearHistory}
                  title="清空最近阅读记录"
                >
                  清空
                </button>
              </div>
              {recentHistory.map((h) => {
                const key = `hist:${h.postId}`;
                const idx = actionIndexMap.get(key) ?? -1;
                return (
                  <button
                    key={key}
                    type="button"
                    data-spot-key={key}
                    class={`ns-menu-item${activeKey === key ? ' is-active' : ''}`}
                    onMouseEnter={() => idx >= 0 && setActiveIdx(idx)}
                    onClick={() => {
                      onOpenPost(h.postId, h.title);
                      onClose();
                    }}
                  >
                    <span class="ns-menu-item-left" style={{ minWidth: 0, flex: 1 }}>
                      <IconHistory size={14} />
                      <span class="ns-spot-post-title">{h.title}</span>
                    </span>
                    <span class="ns-spot-post-meta ns-num">
                      {h.categoryName && <span>{h.categoryName}</span>}
                      <span>{formatRelativeTime(new Date(h.visitedAt).toISOString(), '刚刚')}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Matching Users */}
          {trimmed.length >= 2 && (members.length > 0 || searchingUsers) && (
            <div style={{ marginBottom: '6px' }}>
              <div class="ns-spotlight-group-label">
                匹配用户 {searchingUsers ? '· 搜索中…' : ''}
              </div>
              {members.map((m) => {
                const key = `member:${m.uid}`;
                const idx = actionIndexMap.get(key) ?? -1;
                return (
                  <button
                    key={key}
                    type="button"
                    data-spot-key={key}
                    class={`ns-menu-item${activeKey === key ? ' is-active' : ''}`}
                    onMouseEnter={() => idx >= 0 && setActiveIdx(idx)}
                    onClick={() => {
                      onOpenSpace(m.uid);
                      onClose();
                    }}
                  >
                    <span class="ns-menu-item-left">
                      <img class="ns-avatar" src={m.avatar} alt={m.name} width={22} height={22} />
                      <span>{m.name}</span>
                    </span>
                    <span style={{ fontSize: '12px', color: 'var(--ns-text-tertiary)' }}>
                      <IconUser size={13} />
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Quick Categories (only shown when no query typed yet, keeping scope bar distinct) */}
          {!trimmed && matchingCats.length > 0 && (
            <div style={{ marginBottom: '6px' }}>
              <div class="ns-spotlight-group-label">快速跳转版块</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', padding: '4px 8px 6px' }}>
                {matchingCats.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    class="ns-chip-btn"
                    onClick={() => handleCatClick(c.key)}
                  >
                    {c.cn_text}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Commands */}
          {commands.length > 0 && (
            <div>
              <div class="ns-spotlight-group-label">功能入口与快捷命令</div>
              {commands.map((cmd) => {
                const key = `cmd:${cmd.id}`;
                const idx = actionIndexMap.get(key) ?? -1;
                return (
                  <button
                    key={key}
                    type="button"
                    data-spot-key={key}
                    class={`ns-menu-item${activeKey === key ? ' is-active' : ''}`}
                    onMouseEnter={() => idx >= 0 && setActiveIdx(idx)}
                    onClick={() => {
                      onClose();
                      void cmd.run();
                    }}
                  >
                    <span class="ns-menu-item-left">
                      {cmd.icon}
                      <span>{cmd.label}</span>
                    </span>
                    {cmd.hint && (
                      <span style={{ fontSize: '12px', color: 'var(--ns-text-tertiary)' }}>{cmd.hint}</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
