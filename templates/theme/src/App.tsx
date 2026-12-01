import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import { syncHtmlRouteClasses } from '@ns-shared/bootstrap/prepaint';
import {
  useFeedController,
  useHotkeys,
  usePostReader,
  useThemeMode,
  useToasts,
  useUnreadCounts,
} from '@ns-shared/hooks';
import { parseCurrentRoute } from '@ns-shared/router/routes';
import { buildFeedUrl, getRuntimePageConfig } from '@ns-shared/services/nodeseek-api';
import { loadSettings, saveSettings } from '@ns-shared/services/storage';
import type { NsThemeRuntime } from '@ns-shared/theme/runtime';
import type { ThemeMode } from '@ns-shared/types/nodeseek';

export interface AppProps {
  runtime: NsThemeRuntime;
}

const STARTER_TABS = [
  { key: 'all', label: '全部' },
  { key: 'hot', label: '热榜' },
  { key: 'daily', label: '日常' },
  { key: 'tech', label: '技术' },
  { key: 'trade', label: '交易' },
  { key: 'award', label: '精品' },
] as const;

const STARTER_PREFIXES = ['/categories/', '/post-', '/award', '/search', '/page-'];

function isStarterShellPath(pathname: string): boolean {
  return pathname === '/' || STARTER_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function pushUrl(url: string): void {
  try {
    window.history.pushState({ nsTheme: true }, '', url);
  } catch {
    // ignore outside normal history
  }
}

/**
 * Working starter shell wired to the shared NodeSeek Theme SDK.
 *
 * Keep `data-ns-theme-root` and `data-ns-scroller`: dev tools (`dev/measure.mjs`,
 * `dev/sweep.mjs`) and shared helpers discover the shell through them.
 */
export function App({ runtime }: AppProps) {
  const initial = useMemo(() => parseCurrentRoute(true), []);
  const cfg = useMemo(() => getRuntimePageConfig(), []);
  const [settings, setSettings] = useState(() => loadSettings());

  const isNativePage = initial.tier3 || !isStarterShellPath(location.pathname);
  const initialPostPage = useMemo(() => {
    const match = /^\/post-\d+-(\d+)/.exec(location.pathname);
    return match ? Math.max(1, parseInt(match[1], 10)) : 1;
  }, []);

  const handleModeChange = useCallback((nextMode: ThemeMode) => {
    setSettings((prev) => {
      const next = { ...prev, theme: nextMode };
      saveSettings(next);
      return next;
    });
  }, []);

  const { resolved: themeScheme, toggleTheme } = useThemeMode({
    initialMode: settings.theme,
    onModeChange: handleModeChange,
    syncBodyLayout: isNativePage,
  });

  useEffect(() => {
    syncHtmlRouteClasses(isNativePage ? 'tier3' : 'shell', {
      tier3Kind: initial.tier3Kind || 'other',
      isDark: themeScheme === 'dark',
    });
  }, [isNativePage, initial.tier3Kind, themeScheme]);

  const { toasts, pushToast } = useToasts();

  const { unreadCounts } = useUnreadCounts({
    user: cfg.user || null,
    enabled: settings.enabled,
    pollSeconds: settings.pollUnreadSeconds,
    initialCounts: cfg.user?.unViewedCount,
  });

  const feed = useFeedController({
    initialCategory: initial.category,
    initialSort: initial.sort,
    initialQuery: initial.searchQuery,
    initialSearchCategory: initial.searchCategory,
    skipInitialLoad: isNativePage || Boolean(initial.postId),
  });

  const reader = usePostReader({
    initialPostId: isNativePage ? null : initial.postId,
    initialPage: initialPostPage,
    onError: (msg) => pushToast(msg, 'error'),
  });

  const openPost = useCallback(
    (postId: number, page = 1) => {
      reader.openPost(postId, page);
      pushUrl(`/post-${postId}-${page}`);
    },
    [reader]
  );

  const backToFeed = useCallback(() => {
    reader.closePost();
    pushUrl(buildFeedUrl(feed.category, feed.page, feed.sort, feed.query));
  }, [reader, feed.category, feed.page, feed.sort, feed.query]);

  const selectCategory = useCallback(
    (key: string) => {
      if (reader.postId) reader.closePost();
      feed.switchCategory(key);
      pushUrl(buildFeedUrl(key, 1, feed.sort));
    },
    [reader, feed]
  );

  useEffect(() => {
    if (isNativePage) return;
    const onPopState = () => {
      const route = parseCurrentRoute(true);
      if (route.postId) {
        const match = /^\/post-\d+-(\d+)/.exec(location.pathname);
        reader.openPost(route.postId, match ? Math.max(1, parseInt(match[1], 10)) : 1);
      } else {
        reader.closePost();
        feed.switchCategory(route.category);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isNativePage, reader, feed]);

  useHotkeys(
    {
      Escape: () => {
        if (reader.postId) backToFeed();
      },
      r: () => {
        if (reader.postId) reader.reload();
        else feed.reload();
        pushToast('已刷新');
      },
    },
    { enabled: !isNativePage }
  );

  if (isNativePage) {
    return (
      <div id={runtime.rootId} className="{{CLASS_PREFIX}}-tier3-bar" data-ns-theme-root>
        <a className="{{CLASS_PREFIX}}-brand" href="/">
          {runtime.displayName}
        </a>
        <div className="{{CLASS_PREFIX}}-actions">
          <button type="button" className="{{CLASS_PREFIX}}-btn" onClick={toggleTheme}>
            {themeScheme === 'dark' ? '浅色' : '深色'}
          </button>
          <a className="{{CLASS_PREFIX}}-btn" href="/">
            返回讨论
          </a>
        </div>
      </div>
    );
  }

  return (
    <div id={runtime.rootId} className="{{CLASS_PREFIX}}-shell" data-ns-theme-root>
      <header className="{{CLASS_PREFIX}}-header">
        <a
          className="{{CLASS_PREFIX}}-brand"
          href="/"
          onClick={(e) => {
            e.preventDefault();
            selectCategory('all');
          }}
        >
          {runtime.displayName}
        </a>

        <nav className="{{CLASS_PREFIX}}-nav" aria-label="版块导航">
          {STARTER_TABS.map((tab) => {
            const active = !reader.postId && feed.category === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                className={`{{CLASS_PREFIX}}-tab${active ? ' is-active' : ''}`}
                onClick={() => selectCategory(tab.key)}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="{{CLASS_PREFIX}}-actions">
          {unreadCounts.all > 0 && (
            <a className="{{CLASS_PREFIX}}-badge" href="/notification">
              未读 {unreadCounts.all}
            </a>
          )}
          <button type="button" className="{{CLASS_PREFIX}}-btn" onClick={toggleTheme}>
            {themeScheme === 'dark' ? '浅色' : '深色'}
          </button>
        </div>
      </header>

      <main className="{{CLASS_PREFIX}}-scroll" data-ns-scroller>
        {reader.postId ? (
          <article className="{{CLASS_PREFIX}}-reader">
            <div className="{{CLASS_PREFIX}}-reader-bar">
              <button type="button" className="{{CLASS_PREFIX}}-btn" onClick={backToFeed}>
                ← 返回列表
              </button>
              <button type="button" className="{{CLASS_PREFIX}}-btn" onClick={reader.reload}>
                刷新
              </button>
            </div>
            {reader.loading && !reader.post ? (
              <p className="{{CLASS_PREFIX}}-state">正在加载帖子…</p>
            ) : reader.error ? (
              <p className="{{CLASS_PREFIX}}-state">{reader.error}</p>
            ) : reader.post ? (
              <>
                <h1 className="{{CLASS_PREFIX}}-title">{reader.post.title}</h1>
                <p className="{{CLASS_PREFIX}}-meta">
                  {reader.post.op.name} · {reader.comments.length} 条内容
                </p>
                <div className="{{CLASS_PREFIX}}-floors">
                  {reader.comments.map((comment) => (
                    <section key={comment.commentId} className="{{CLASS_PREFIX}}-floor">
                      <div className="{{CLASS_PREFIX}}-floor-head">
                        <span>{comment.poster.name}</span>
                        <span>#{comment.floorIndex} · {comment.time.createdDateRel}</span>
                      </div>
                      <div
                        className="{{CLASS_PREFIX}}-prose"
                        dangerouslySetInnerHTML={{ __html: comment.html }}
                      />
                    </section>
                  ))}
                </div>
                {reader.hasMoreComments && (
                  <button
                    type="button"
                    className="{{CLASS_PREFIX}}-btn"
                    disabled={reader.commentsLoading}
                    onClick={() => void reader.loadAllComments()}
                  >
                    {reader.commentsLoading ? '正在加载其余回复…' : '展开全部楼层'}
                  </button>
                )}
              </>
            ) : null}
          </article>
        ) : (
          <section className="{{CLASS_PREFIX}}-feed">
            {feed.error && <p className="{{CLASS_PREFIX}}-state">{feed.error}</p>}
            {feed.loading && feed.items.length === 0 ? (
              <p className="{{CLASS_PREFIX}}-state">正在加载讨论列表…</p>
            ) : (
              <ul className="{{CLASS_PREFIX}}-list">
                {feed.items.map((item) => (
                  <li key={item.postId} className="{{CLASS_PREFIX}}-row">
                    <a
                      className="{{CLASS_PREFIX}}-row-link"
                      href={item.href}
                      onMouseEnter={() => reader.prefetch(item.postId)}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                        e.preventDefault();
                        openPost(item.postId);
                      }}
                    >
                      <span className="{{CLASS_PREFIX}}-row-title">{item.title}</span>
                      <span className="{{CLASS_PREFIX}}-row-meta">
                        {item.categoryName ? `${item.categoryName} · ` : ''}
                        {item.authorName} · {item.commentsCount} 回复 · {item.lastActiveRel}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}

            {feed.maxPage > 1 && (
              <div className="{{CLASS_PREFIX}}-pager">
                <button
                  type="button"
                  className="{{CLASS_PREFIX}}-btn"
                  disabled={feed.page <= 1}
                  onClick={() => feed.goPage(feed.page - 1)}
                >
                  上一页
                </button>
                <span className="{{CLASS_PREFIX}}-meta">
                  第 {feed.page} / {feed.maxPage} 页
                </span>
                <button
                  type="button"
                  className="{{CLASS_PREFIX}}-btn"
                  disabled={feed.page >= feed.maxPage}
                  onClick={() => feed.goPage(feed.page + 1)}
                >
                  下一页
                </button>
              </div>
            )}
          </section>
        )}
      </main>

      {toasts.length > 0 && (
        <div className="{{CLASS_PREFIX}}-toasts" role="status" aria-live="polite">
          {toasts.map((toast) => (
            <div key={toast.id} className="{{CLASS_PREFIX}}-toast">
              {toast.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
