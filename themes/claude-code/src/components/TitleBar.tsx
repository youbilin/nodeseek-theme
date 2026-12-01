import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { NsUnreadCounts, NsUser } from '@ns-shared/types/nodeseek';
import { hasCheckedInToday, subscribeCheckinStatus } from '@ns-shared/services/storage';
import type { ClaudeLogoConfig } from '../services/preferences';
import { BrandLogo } from './BrandLogo';
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconClaudeStarburst,
  IconInbox,
  IconLayers,
  IconMoon,
  IconPanelRight,
  IconSearch,
  IconSidebar,
  IconSun,
  IconTerminal,
} from './Icons';

export type WorkspaceMode = 'feed' | 'session' | 'inbox';

export interface TitleBarProps {
  logo: ClaudeLogoConfig;
  mode: WorkspaceMode;
  busy: boolean;
  hasActiveSession: boolean;
  sidebarCollapsed: boolean;
  inspectorOpen: boolean;
  artifactCount: number;
  unreadCounts: NsUnreadCounts;
  themeScheme: 'light' | 'dark';
  user: NsUser | null;
  onBrandClick: () => void;
  onToggleSidebar: () => void;
  onHistoryBack: () => void;
  onHistoryForward: () => void;
  onSwitchMode: (mode: WorkspaceMode) => void;
  onOpenPalette: () => void;
  onCheckinClick: () => void;
  onToggleInspector: () => void;
  onToggleTheme: () => void;
}

export function TitleBar(props: TitleBarProps) {
  const {
    logo,
    mode,
    busy,
    hasActiveSession,
    sidebarCollapsed,
    inspectorOpen,
    artifactCount,
    unreadCounts,
    themeScheme,
    user,
    onBrandClick,
    onToggleSidebar,
    onHistoryBack,
    onHistoryForward,
    onSwitchMode,
    onOpenPalette,
    onCheckinClick,
    onToggleInspector,
    onToggleTheme,
  } = props;

  const [checkedIn, setCheckedIn] = useState(() => hasCheckedInToday(user?.member_id));
  const switchRef = useRef<HTMLElement>(null);
  const btnRefs = useRef<Record<WorkspaceMode, HTMLButtonElement | null>>({
    feed: null,
    session: null,
    inbox: null,
  });
  const [thumbStyle, setThumbStyle] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  useEffect(() => {
    setCheckedIn(hasCheckedInToday(user?.member_id));
    return subscribeCheckinStatus(() => setCheckedIn(hasCheckedInToday(user?.member_id)));
  }, [user?.member_id]);

  // Measure active segmented pill for buttery spring-sliding indicator
  useLayoutEffect(() => {
    const updateThumb = () => {
      const btn = btnRefs.current[mode];
      if (!btn) return;
      setThumbStyle({ left: btn.offsetLeft, width: btn.offsetWidth, ready: true });
    };
    updateThumb();
    const el = switchRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateThumb);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mode, unreadCounts.all]);

  return (
    <header className="ns-claude-code-titlebar">
      <div className="ns-claude-code-tb-left">
        <button
          type="button"
          className={`ns-claude-code-btn is-ghost is-icon${!sidebarCollapsed ? ' is-active' : ''}`}
          title="切换侧边栏 (⌘\)"
          aria-label="切换侧边栏"
          onClick={onToggleSidebar}
        >
          <IconSidebar size={15} />
        </button>

        <div className="ns-claude-code-history-group">
          <button
            type="button"
            className="ns-claude-code-btn is-ghost is-icon"
            title="后退"
            aria-label="后退"
            onClick={onHistoryBack}
          >
            <IconArrowLeft size={14} />
          </button>
          <button
            type="button"
            className="ns-claude-code-btn is-ghost is-icon"
            title="前进"
            aria-label="前进"
            onClick={onHistoryForward}
          >
            <IconArrowRight size={14} />
          </button>
        </div>

        <button
          type="button"
          className="ns-claude-code-brand-btn"
          title="返回广场首页"
          onClick={onBrandClick}
        >
          <BrandLogo config={logo} size={23} busy={busy} />
        </button>
      </div>

      {/* Centered Claude Desktop Segmented Mode Switcher with Spring-Sliding Thumb */}
      <nav ref={switchRef} className="ns-claude-code-mode-switch" aria-label="工作模式">
        {thumbStyle.ready && (
          <span
            className="ns-claude-code-mode-thumb"
            aria-hidden="true"
            style={{
              width: `${thumbStyle.width}px`,
              transform: `translate3d(${thumbStyle.left}px, 0, 0)`,
            }}
          />
        )}
        <button
          ref={(el) => {
            btnRefs.current.feed = el;
          }}
          type="button"
          className={`ns-claude-code-mode-btn${mode === 'feed' ? ' is-active' : ''}`}
          onClick={() => onSwitchMode('feed')}
        >
          <IconLayers size={13} />
          <span>广场</span>
        </button>
        <button
          ref={(el) => {
            btnRefs.current.session = el;
          }}
          type="button"
          className={`ns-claude-code-mode-btn${mode === 'session' ? ' is-active' : ''}`}
          disabled={!hasActiveSession && mode !== 'session'}
          title={hasActiveSession ? '回到当前阅读会话' : '点开任意帖子即可创建阅读会话'}
          onClick={() => onSwitchMode('session')}
        >
          <IconTerminal size={13} />
          <span>会话</span>
        </button>
        <button
          ref={(el) => {
            btnRefs.current.inbox = el;
          }}
          type="button"
          className={`ns-claude-code-mode-btn${mode === 'inbox' ? ' is-active' : ''}`}
          onClick={() => onSwitchMode('inbox')}
        >
          <IconInbox size={13} />
          <span>消息</span>
          {unreadCounts.all > 0 && (
            <span className="ns-claude-code-unread-dot">{unreadCounts.all > 99 ? '99+' : unreadCounts.all}</span>
          )}
        </button>
      </nav>

      <div className="ns-claude-code-tb-right">
        <button
          type="button"
          className="ns-claude-code-cmd-trigger"
          title="全局命令面板 (⌘K / Ctrl+K)"
          onClick={onOpenPalette}
        >
          <IconSearch size={13} />
          <span className="ns-claude-code-cmd-label">搜索 / 命令</span>
          <span className="ns-claude-code-kbd">⌘K</span>
        </button>

        {user && (
          <button
            type="button"
            className={`ns-claude-code-checkin-pill${checkedIn ? ' is-done' : ''}`}
            title={checkedIn ? '今日已完成签到，点击查看今日进度' : '立即每日签到'}
            onClick={onCheckinClick}
          >
            {checkedIn ? <IconCheck size={13} /> : <IconClaudeStarburst size={13} />}
            <span>{checkedIn ? '已签' : '签到'}</span>
          </button>
        )}

        <button
          type="button"
          className={`ns-claude-code-btn is-ghost is-sm${inspectorOpen ? ' is-active' : ''}`}
          title="展开/收起右侧 Artifact & 侧窥面板 (⌘;)"
          onClick={onToggleInspector}
        >
          <IconPanelRight size={15} />
          {artifactCount > 0 && (
            <span className="ns-claude-code-tag is-award" style={{ marginLeft: 1 }}>
              {artifactCount}
            </span>
          )}
        </button>

        <button
          type="button"
          className="ns-claude-code-btn is-ghost is-icon"
          title={themeScheme === 'dark' ? '切换暖羊皮纸浅色' : '切换暖炭石深色'}
          aria-label="切换深浅主题"
          onClick={onToggleTheme}
        >
          {themeScheme === 'dark' ? <IconSun size={15} /> : <IconMoon size={15} />}
        </button>
      </div>
    </header>
  );
}
