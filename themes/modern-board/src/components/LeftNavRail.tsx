import { useMemo } from 'preact/hooks';
import type { AssetTab, MainViewKind, NsCategory } from '@ns-shared/types/nodeseek';
import { DEFAULT_CATEGORIES, getCategoryHref } from '@ns-shared/utils/categories';
import {
  IconClose,
  IconExternal,
  IconFlame,
  IconGift,
  IconGlobe,
  IconLink,
  IconScale,
  IconSparkles,
  IconStore,
  IconTrending,
  IconTrophy,
  IconUsers,
} from './Icons';

interface LeftNavRailProps {
  activeView: MainViewKind;
  activeCategory: string;
  categories: NsCategory[];
  isAdmin?: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectCategory: (key: string) => void;
  onOpenCommunity: (view: Exclude<MainViewKind, 'feed'>) => void;
  onOpenAssets: (tab: AssetTab) => void;
  onOpenSpotlight: () => void;
}

const CAT_ACCENT_COLOR: Record<string, string> = {
  daily: '#0ea5e9',
  tech: '#6366f1',
  info: '#14b8a6',
  review: '#f59e0b',
  trade: '#10b981',
  carpool: '#8b5cf6',
  promotion: '#ec4899',
  life: '#84cc16',
  dev: '#3b82f6',
  'photo-share': '#f97316',
  expose: '#ef4444',
  inside: '#64748b',
  sandbox: '#94a3b8',
};

export function LeftNavRail({
  activeView,
  activeCategory,
  categories,
  isAdmin,
  mobileOpen,
  onCloseMobile,
  onSelectCategory,
  onOpenCommunity,
  onOpenAssets,
  onOpenSpotlight,
}: LeftNavRailProps) {
  const boardCategories = useMemo(() => {
    const base = categories.length > 0 ? categories : DEFAULT_CATEGORIES;
    return base.filter((c) => c.key && (!c.adminOnly || isAdmin));
  }, [categories, isAdmin]);

  const handleCatClick = (e: MouseEvent, key: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onSelectCategory(key);
    onCloseMobile();
  };

  const handleCommunityClick = (view: Exclude<MainViewKind, 'feed'>) => {
    onOpenCommunity(view);
    onCloseMobile();
  };

  const navContent = (
    <nav class="nsb-left-nav" aria-label="版块与社区导航">
      <div class="nsb-left-mobile-head">
        <span class="nsb-left-mobile-title">版块导航</span>
        <button type="button" class="nsb-icon-btn" onClick={onCloseMobile} aria-label="关闭导航">
          <IconClose size={16} />
        </button>
      </div>

      <section class="nsb-nav-section">
        <div class="nsb-nav-heading">讨论频道</div>
        <a
          href="/"
          class={`nsb-nav-item${activeView === 'feed' && activeCategory === 'all' ? ' is-active' : ''}`}
          onClick={(e) => handleCatClick(e, 'all')}
        >
          <IconGlobe size={15} class="nsb-nav-ico" />
          <span class="nsb-nav-label">全部讨论</span>
        </a>
        <a
          href="/#hot"
          class={`nsb-nav-item${activeView === 'feed' && activeCategory === 'hot' ? ' is-active' : ''}`}
          onClick={(e) => handleCatClick(e, 'hot')}
        >
          <IconFlame size={15} class="nsb-nav-ico is-hot" />
          <span class="nsb-nav-label">热门榜单</span>
          <span class="nsb-nav-pill is-hot">热</span>
        </a>
        <a
          href="/#lottery"
          class={`nsb-nav-item${activeView === 'feed' && activeCategory === 'lottery' ? ' is-active' : ''}`}
          onClick={(e) => handleCatClick(e, 'lottery')}
        >
          <IconGift size={15} class="nsb-nav-ico is-lottery" />
          <span class="nsb-nav-label">抽奖福利</span>
        </a>
        <a
          href="/award"
          class={`nsb-nav-item${activeView === 'feed' && activeCategory === 'award' ? ' is-active' : ''}`}
          onClick={(e) => handleCatClick(e, 'award')}
        >
          <IconSparkles size={15} class="nsb-nav-ico is-award" />
          <span class="nsb-nav-label">精品推荐</span>
        </a>
      </section>

      <section class="nsb-nav-section">
        <div class="nsb-nav-heading">全部版块</div>
        <div class="nsb-cat-list">
          {boardCategories.map((cat) => {
            const isActive = activeView === 'feed' && activeCategory === cat.key;
            const dotColor = CAT_ACCENT_COLOR[cat.key] || '#0d7a6f';
            return (
              <a
                key={cat.key}
                href={getCategoryHref(cat.key)}
                class={`nsb-nav-item${isActive ? ' is-active' : ''}`}
                onClick={(e) => handleCatClick(e, cat.key)}
              >
                <span class="nsb-cat-dot" style={{ backgroundColor: dotColor }} aria-hidden="true" />
                <span class="nsb-nav-label">{cat.cn_text}</span>
              </a>
            );
          })}
        </div>
      </section>

      <section class="nsb-nav-section">
        <div class="nsb-nav-heading">社区广场</div>
        <button
          type="button"
          class={`nsb-nav-item${activeView === 'ruling' ? ' is-active' : ''}`}
          onClick={() => handleCommunityClick('ruling')}
        >
          <IconScale size={15} class="nsb-nav-ico" />
          <span class="nsb-nav-label">管理记录</span>
        </button>
        <button
          type="button"
          class={`nsb-nav-item${activeView === 'providers' ? ' is-active' : ''}`}
          onClick={() => handleCommunityClick('providers')}
        >
          <IconStore size={15} class="nsb-nav-ico" />
          <span class="nsb-nav-label">合作商家</span>
        </button>
        <button
          type="button"
          class={`nsb-nav-item${activeView === 'friends' ? ' is-active' : ''}`}
          onClick={() => handleCommunityClick('friends')}
        >
          <IconLink size={15} class="nsb-nav-ico" />
          <span class="nsb-nav-label">友站链接</span>
        </button>
        <button
          type="button"
          class={`nsb-nav-item${activeView === 'members' ? ' is-active' : ''}`}
          onClick={() => handleCommunityClick('members')}
        >
          <IconUsers size={15} class="nsb-nav-ico" />
          <span class="nsb-nav-label">查找用户</span>
        </button>
        <button
          type="button"
          class="nsb-nav-item"
          onClick={() => {
            onOpenAssets('board');
            onCloseMobile();
          }}
        >
          <IconTrophy size={15} class="nsb-nav-ico" />
          <span class="nsb-nav-label">今日签到榜</span>
        </button>
        <a href="/lucky" class="nsb-nav-item">
          <IconTrending size={15} class="nsb-nav-ico" />
          <span class="nsb-nav-label">幸运抽奖工具</span>
          <IconExternal size={12} class="nsb-nav-ext" />
        </a>
      </section>

      <div class="nsb-left-footer">
        <button
          type="button"
          class="nsb-shortcut-hint"
          onClick={() => {
            onCloseMobile();
            onOpenSpotlight();
          }}
        >
          <span>快捷搜索与指令</span>
          <kbd class="nsb-kbd">⌘K</kbd>
        </button>
      </div>
    </nav>
  );

  return (
    <>
      <aside class="nsb-left-rail" aria-label="左侧版块栏">
        {navContent}
      </aside>
      {mobileOpen && (
        <div
          class="nsb-mobile-drawer-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseMobile();
          }}
        >
          <aside class="nsb-mobile-drawer" aria-label="移动端版块栏">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
