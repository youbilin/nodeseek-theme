import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  AppleUiSettings,
  MainViewKind,
  NsCategory,
  NsUser,
  SpaceTab,
  ThemeMode,
} from '../types/nodeseek';
import type { AssetTab } from './TopBar';
import { apiAttendance, apiSearchMembers } from '../services/nodeseek-api';
import {
  IconBell,
  IconBookmark,
  IconExchange,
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
  IconShield,
  IconSparkles,
  IconStore,
  IconSun,
  IconTrophy,
  IconUser,
  IconUsers,
} from './Icons';

interface SpotlightProps {
  open: boolean;
  categories: NsCategory[];
  user: NsUser | null;
  settings: AppleUiSettings;
  isTier3?: boolean;
  onClose: () => void;
  onSearchPosts: (query: string) => void;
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
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function Spotlight({
  open,
  categories,
  user,
  settings,
  isTier3,
  onClose,
  onSearchPosts,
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
  onToast,
}: SpotlightProps) {
  const [query, setQuery] = useState('');
  const [members, setMembers] = useState<Array<{ uid: number; name: string; avatar: string }>>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setMembers([]);
    setTimeout(() => inputRef.current?.focus(), 20);
  }, [open]);

  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2) {
      setMembers([]);
      return;
    }
    const t = setTimeout(async () => {
      setSearchingUsers(true);
      const list = await apiSearchMembers(q);
      setMembers(list);
      setSearchingUsers(false);
    }, 350);
    return () => clearTimeout(t);
  }, [query, open]);

  const matchingCats = useMemo(() => {
    const q = query.trim().toLowerCase();
    const visible = categories.filter((c) => !c.adminOnly || user?.isAdmin);
    const list = [{ key: 'all', cn_text: '全部讨论' }, { key: 'award', cn_text: '精品推荐' }, ...visible];
    if (!q) return list;
    return list.filter((c) => c.cn_text.toLowerCase().includes(q) || c.key.toLowerCase().includes(q));
  }, [query, categories, user?.isAdmin]);

  const commands = useMemo(() => {
    const goCat = (key: string) => {
      if (isTier3) {
        location.href = key === 'all' ? '/' : key === 'award' ? '/award' : `/categories/${key}`;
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

    const items = [
      ...(user
        ? [
            {
              id: 'checkin-random',
              label: '每日随机签到',
              hint: '领取随机鸡腿',
              icon: <IconFlame size={15} />,
              run: async () => {
                const res = await apiAttendance(true);
                onToast(res.message || '签到完成', res.success ? 'success' : 'default');
              },
            },
            {
              id: 'transfer',
              label: '星辰转账',
              hint: '向指定 UID 转账星辰',
              icon: <IconExchange size={15} />,
              run: () => onOpenTransfer(null),
            },
            {
              id: 'new-post',
              label: '发布新讨论',
              hint: '打开编辑器',
              icon: <IconPlus size={15} />,
              run: () => onOpenNewPost(),
            },
            {
              id: 'inbox',
              label: '打开收件箱与私信',
              hint: '回复 / @我 / 私信',
              icon: <IconBell size={15} />,
              run: () => onOpenInbox(),
            },
            {
              id: 'collections',
              label: '我的收藏帖子',
              hint: '个人空间',
              icon: <IconBookmark size={15} />,
              run: () => onOpenSpace(user.member_id, 'collections'),
            },
            {
              id: 'credit',
              label: '鸡腿账簿与星辰流水',
              hint: '成长与资产',
              icon: <IconSparkles size={15} />,
              run: () => onOpenAssets('credit'),
            },
            {
              id: 'account-setting',
              label: '账号与安全设置',
              hint: '/setting · 头像 / 密码 / 2FA',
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
        icon: <IconScale size={15} />,
        run: () => goCommunity('ruling'),
      },
      {
        id: 'lucky',
        label: '幸运抽奖工具',
        hint: '/lucky',
        icon: <IconGift size={15} />,
        run: () => {
          location.href = '/lucky';
        },
      },
      {
        id: 'invite',
        label: '邀请好友 / 购买邀请码',
        hint: '/invite',
        icon: <IconKey size={15} />,
        run: () => {
          location.href = '/invite';
        },
      },
      {
        id: 'providers',
        label: '合作商家名录',
        hint: '/providers',
        icon: <IconStore size={15} />,
        run: () => goCommunity('providers'),
      },
      {
        id: 'friends',
        label: '友站链接',
        hint: '/friends',
        icon: <IconLink size={15} />,
        run: () => goCommunity('friends'),
      },
      {
        id: 'members',
        label: '查找社区用户',
        hint: '/member',
        icon: <IconUsers size={15} />,
        run: () => goCommunity('members'),
      },
      {
        id: 'board',
        label: '今日签到排行榜',
        hint: '/board',
        icon: <IconTrophy size={15} />,
        run: () => onOpenAssets('board'),
      },
      {
        id: 'theme-light',
        label: '切换浅色外观',
        hint: settings.theme === 'light' ? '当前' : '',
        icon: <IconSun size={15} />,
        run: () => onChangeTheme('light'),
      },
      {
        id: 'theme-dark',
        label: '切换深色外观',
        hint: settings.theme === 'dark' ? '当前' : '',
        icon: <IconMoon size={15} />,
        run: () => onChangeTheme('dark'),
      },
      {
        id: 'toggle-adblock',
        label: settings.adBlockEnabled ? '暂停广告屏蔽' : '开启广告屏蔽',
        hint: settings.adBlockEnabled ? '已开启' : '已关闭',
        icon: <IconShield size={15} />,
        run: () => onToggleSetting({ adBlockEnabled: !settings.adBlockEnabled }),
      },
      {
        id: 'customize-nav',
        label: '自定义顶部大类导航',
        hint: '增删与拖拽排序',
        icon: <IconSparkles size={15} />,
        run: () => onOpenSettings('nav'),
      },
      {
        id: 'settings',
        label: '过滤规则、广告屏蔽与 NodeImage 设置',
        hint: '偏好设置',
        icon: <IconSettings size={15} />,
        run: () => onOpenSettings('general'),
      },
      {
        id: 'original',
        label: '切回原版 NodeSeek 界面',
        hint: 'Alt+Shift+O',
        icon: <IconSparkles size={15} />,
        run: () => onToggleOriginal(),
      },
      {
        id: 'award',
        label: '浏览精品推荐',
        hint: '/award',
        icon: <IconSparkles size={15} />,
        run: () => goCat('award'),
      },
    ];
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 12);
    return items.filter((it) => it.label.toLowerCase().includes(q) || it.hint.toLowerCase().includes(q));
  }, [
    query,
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
    onToast,
  ]);

  if (!open) return null;

  const trimmed = query.trim();

  const handleCatClick = (key: string) => {
    onClose();
    if (isTier3) {
      location.href = key === 'all' ? '/' : key === 'award' ? '/award' : `/categories/${key}`;
    } else {
      onSelectCategory(key);
    }
  };

  return (
    <div class="ns-modal-layer" onClick={onClose} role="dialog" aria-modal="true" aria-label="Spotlight 搜索">
      <div class="ns-modal-card" onClick={(e) => e.stopPropagation()}>
        <div class="ns-spotlight-input-row">
          <IconSearch size={18} />
          <input
            ref={inputRef}
            type="text"
            class="ns-spotlight-input"
            value={query}
            placeholder="搜索帖子、用户、版块或跳转社区功能…"
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && trimmed) {
                e.preventDefault();
                onSearchPosts(trimmed);
                onClose();
              }
            }}
          />
          <span class="ns-kbd">ESC</span>
        </div>

        <div class="ns-spotlight-body">
          {trimmed && (
            <div style={{ marginBottom: '6px' }}>
              <div class="ns-spotlight-group-label">站内搜索</div>
              <button
                type="button"
                class="ns-menu-item is-active"
                onClick={() => {
                  onSearchPosts(trimmed);
                  onClose();
                }}
              >
                <span class="ns-menu-item-left">
                  <IconSearch size={15} />
                  <span>搜索包含「{trimmed}」的讨论</span>
                </span>
                <span class="ns-kbd">Enter</span>
              </button>
              <button
                type="button"
                class="ns-menu-item"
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
                href={`https://www.google.com/search?q=${encodeURIComponent(`site:www.nodeseek.com ${trimmed}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                class="ns-menu-item"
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

          {trimmed.length >= 2 && (members.length > 0 || searchingUsers) && (
            <div style={{ marginBottom: '6px' }}>
              <div class="ns-spotlight-group-label">
                匹配用户 {searchingUsers ? '· 搜索中…' : ''}
              </div>
              {members.map((m) => (
                <button
                  key={m.uid}
                  type="button"
                  class="ns-menu-item"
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
              ))}
            </div>
          )}

          {matchingCats.length > 0 && (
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

          {commands.length > 0 && (
            <div>
              <div class="ns-spotlight-group-label">功能入口与快捷命令</div>
              {commands.map((cmd) => (
                <button
                  key={cmd.id}
                  type="button"
                  class="ns-menu-item"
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
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
