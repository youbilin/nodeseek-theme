import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { NsCategory, NsPostListItem } from '@ns-shared/types/nodeseek';
import { getCachedPostsPool } from '@ns-shared/services/nodeseek-api';
import { getAllNavCategoryOptions } from '@ns-shared/utils/categories';
import { fuzzyMatch } from '@ns-shared/utils/fuzzy';
import { OFFICIAL_LINKS } from '@ns-shared/utils/official-links';
import type { ClaudeSessionItem } from '../services/preferences';
import { IconSearch } from './Icons';

interface PaletteEntry {
  id: string;
  section: string;
  label: string;
  sub?: string;
  run: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  categories: NsCategory[];
  sessions: ClaudeSessionItem[];
  isAdmin?: boolean;
  onClose: () => void;
  onSelectCategory: (key: string) => void;
  onOpenPost: (postId: number, title?: string) => void;
  onSearchSite: (kw: string) => void;
  onNewPost: () => void;
  onToggleTheme: () => void;
  onToggleSerif: () => void;
  onToggleSidebar: () => void;
  onOpenSettings: () => void;
  onOpenInbox: () => void;
}

export function CommandPalette(props: CommandPaletteProps) {
  const {
    open,
    categories,
    sessions,
    isAdmin,
    onClose,
    onSelectCategory,
    onOpenPost,
    onSearchSite,
    onNewPost,
    onToggleTheme,
    onToggleSerif,
    onToggleSidebar,
    onOpenSettings,
    onOpenInbox,
  } = props;

  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelected(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  const entries = useMemo<PaletteEntry[]>(() => {
    if (!open) return [];
    const q = query.trim();
    const out: Array<{ entry: PaletteEntry; score: number }> = [];

    const pushIfMatch = (entry: PaletteEntry, searchText: string, baseScore: number) => {
      if (!q) {
        out.push({ entry, score: baseScore });
        return;
      }
      const hit = fuzzyMatch(searchText, q);
      if (hit) out.push({ entry, score: baseScore + hit.score });
    };

    if (q) {
      out.push({
        entry: {
          id: 'site-search',
          section: '全站搜索',
          label: `在 NodeSeek 搜索「${q}」`,
          sub: 'Enter',
          run: () => onSearchSite(q),
        },
        score: 10_000,
      });
    }

    for (const s of sessions.slice(0, 8)) {
      pushIfMatch(
        {
          id: `sess-${s.postId}`,
          section: '并行会话 (Sessions)',
          label: s.title,
          sub: `${s.categoryKey || 'post'} · ${s.commentsCount}回`,
          run: () => onOpenPost(s.postId, s.title),
        },
        `${s.title} ${s.categoryName} ${s.postId}`,
        600
      );
    }

    const actions: Array<{ id: string; label: string; sub: string; kw: string; run: () => void }> = [
      { id: 'act-new', label: '发布新讨论', sub: 'N', kw: '新讨论 发帖 new post', run: onNewPost },
      { id: 'act-inbox', label: '打开消息收件箱', sub: 'Inbox', kw: '消息 通知 私信 inbox', run: onOpenInbox },
      { id: 'act-theme', label: '切换暖纸浅色 / 暖炭深色', sub: 'Theme', kw: '深色 浅色 主题 theme dark light', run: onToggleTheme },
      { id: 'act-serif', label: '切换人文衬线 / 现代无衬线字体', sub: 'Font', kw: '字体 衬线 无衬线 serif font', run: onToggleSerif },
      { id: 'act-side', label: '展开 / 收起左侧会话栏', sub: '⌘\\', kw: '侧栏 sidebar', run: onToggleSidebar },
      { id: 'act-set', label: '打开设置与自定义 Logo', sub: 'Settings', kw: '设置 logo 定制 过滤 settings', run: onOpenSettings },
    ];
    for (const act of actions) {
      pushIfMatch(
        { id: act.id, section: '快捷命令', label: act.label, sub: act.sub, run: act.run },
        `${act.label} ${act.kw}`,
        500
      );
    }

    for (const c of getAllNavCategoryOptions(categories, isAdmin)) {
      pushIfMatch(
        {
          id: `cat-${c.key}`,
          section: '版块通道',
          label: c.fullLabel,
          sub: c.key,
          run: () => onSelectCategory(c.key),
        },
        `${c.fullLabel} ${c.label} ${c.key}`,
        400
      );
    }

    if (q) {
      const pool: NsPostListItem[] = getCachedPostsPool();
      for (const p of pool.slice(0, 180)) {
        pushIfMatch(
          {
            id: `post-${p.postId}`,
            section: '缓存讨论',
            label: p.title,
            sub: `${p.authorName} · ${p.commentsCount}回`,
            run: () => onOpenPost(p.postId, p.title),
          },
          `${p.title} ${p.authorName} ${p.postId}`,
          300
        );
      }
    }

    for (const lk of OFFICIAL_LINKS) {
      pushIfMatch(
        {
          id: `off-${lk.id}`,
          section: '官方服务',
          label: lk.label,
          sub: lk.desc,
          run: () => {
            if (lk.external) window.open(lk.href, '_blank', 'noopener,noreferrer');
            else location.href = lk.href;
          },
        },
        `${lk.label} ${lk.desc} ${lk.id}`,
        200
      );
    }

    return out
      .sort((a, b) => b.score - a.score)
      .slice(0, 22)
      .map((x) => x.entry);
  }, [
    open,
    query,
    sessions,
    categories,
    isAdmin,
    onSearchSite,
    onOpenPost,
    onNewPost,
    onOpenInbox,
    onToggleTheme,
    onToggleSerif,
    onToggleSidebar,
    onOpenSettings,
    onSelectCategory,
  ]);

  useEffect(() => {
    setSelected(0);
  }, [query]);

  if (!open) return null;

  const exec = (entry: PaletteEntry | undefined) => {
    if (!entry) return;
    onClose();
    entry.run();
  };

  let lastSection = '';

  return (
    <div
      className="ns-claude-code-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ns-claude-code-modal is-palette" role="dialog" aria-label="命令面板">
        <div className="ns-claude-code-palette-input-wrap">
          <IconSearch size={16} />
          <input
            ref={inputRef}
            type="text"
            className="ns-claude-code-palette-input"
            value={query}
            placeholder="跳转会话、版块、设置 Logo、或全站搜索…"
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelected((i) => Math.min(entries.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelected((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                exec(entries[selected]);
              }
            }}
          />
          <span className="ns-claude-code-kbd">ESC</span>
        </div>

        <div className="ns-claude-code-palette-list">
          {entries.length === 0 ? (
            <div className="ns-claude-code-state">无匹配命令</div>
          ) : (
            entries.map((entry, idx) => {
              const showSection = entry.section !== lastSection;
              lastSection = entry.section;
              return (
                <div key={entry.id}>
                  {showSection && <div className="ns-claude-code-palette-section">{entry.section}</div>}
                  <button
                    type="button"
                    className={`ns-claude-code-palette-row${idx === selected ? ' is-selected' : ''}`}
                    onMouseEnter={() => setSelected(idx)}
                    onClick={() => exec(entry)}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {entry.label}
                    </span>
                    {entry.sub && <span className="ns-claude-code-kbd">{entry.sub}</span>}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
