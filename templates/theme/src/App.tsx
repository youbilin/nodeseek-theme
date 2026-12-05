import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { syncHtmlRouteClasses } from '@ns-shared/bootstrap/prepaint';
import { MarkdownToolbar } from '@ns-shared/components/MarkdownToolbar';
import { StickerPicker } from '@ns-shared/components/StickerPicker';
import { StickerSettingsSection } from '@ns-shared/components/StickerSettingsSection';
import {
  useAutoCheckin,
  useFeedController,
  useHotkeys,
  usePostReader,
  useThemeMode,
  useToasts,
  useUnreadCounts,
} from '@ns-shared/hooks';
import { parseCurrentRoute } from '@ns-shared/router/routes';
import { applyNativeAdBlock, filterFeedItems } from '@ns-shared/services/filters';
import { extractImagesFromDataTransfer, uploadToNodeImage } from '@ns-shared/services/nodeimage';
import {
  apiEditComment,
  apiNewComment,
  buildFeedUrl,
  getRuntimePageConfig,
} from '@ns-shared/services/nodeseek-api';
import { loadReadMap, loadSettings, saveSettings } from '@ns-shared/services/storage';
import { requestUserBadges, seedFromCurrentUser } from '@ns-shared/services/user-badges';
import type { NsThemeRuntime } from '@ns-shared/theme/runtime';
import type { ThemeBaseSettings, ThemeMode } from '@ns-shared/types/nodeseek';
import { applyComposerTarget, type EditCommentSession } from '@ns-shared/utils/reply-composer';
import { enhanceRichProse } from '@ns-shared/utils/rich-render';
import { FloorList, type FloorActionTarget } from './components/FloorList';
import { InboxDrawer } from './components/InboxDrawer';
import { SpaceDrawer } from './components/SpaceDrawer';

export interface AppProps {
  runtime: NsThemeRuntime;
}

const STARTER_TABS = [
  { key: 'all', label: '全部' },
  { key: 'hot', label: '热榜' },
  { key: 'lottery', label: '抽奖' },
  { key: 'daily', label: '日常' },
  { key: 'tech', label: '技术' },
  { key: 'review', label: '测评' },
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
 * Full-featured starter shell wired to the NodeSeek Theme SDK & Extension contracts:
 *   - Feed with filter rules, keyword highlight classes, and per-author level/days badges
 *   - Post reader with FloorList (reactions, quote/reply/edit, in-floor block, signatures)
 *   - SpaceDrawer (user profile with joined Lv + days, bio/readme, follow, DM, posts)
 *   - InboxDrawer (replies, @mentions, DM list with pin & search contract, stickers)
 *   - Keep `data-ns-theme-root` and `data-ns-scroller` for dev/CI tools.
 */
export function App({ runtime }: AppProps) {
  const initial = useMemo(() => parseCurrentRoute(true), []);
  const cfg = useMemo(() => getRuntimePageConfig(), []);
  const [user, setUser] = useState(cfg.user || null);
  const handleUpdateUser = useCallback((patch: Partial<NonNullable<typeof cfg.user>>) => {
    setUser((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const [settings, setSettings] = useState(() => loadSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [spaceUid, setSpaceUid] = useState<number | null>(null);
  const [inboxState, setInboxState] = useState<{
    open: boolean;
    tab: 'reply' | 'atMe' | 'message';
    peerUid: number | null;
    peerName: string;
  }>({ open: false, tab: 'reply', peerUid: null, peerName: '' });

  const [onlyOp, setOnlyOp] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyTarget, setReplyTarget] = useState<FloorActionTarget | null>(null);
  const [editSession, setEditSession] = useState<EditCommentSession | null>(null);
  const [lastInsertedNote, setLastInsertedNote] = useState<string | null>(null);
  const [showStickers, setShowStickers] = useState(false);
  const [replySending, setReplySending] = useState(false);
  const [tempShowHidden, setTempShowHidden] = useState(false);

  const readerRef = useRef<HTMLElement>(null);
  const replyInputRef = useRef<HTMLTextAreaElement>(null);
  const replyTextRef = useRef(replyText);
  replyTextRef.current = replyText;
  const editSessionRef = useRef<EditCommentSession | null>(editSession);
  editSessionRef.current = editSession;

  const updateSettings = useCallback((patch: Partial<ThemeBaseSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  // Listen for live 0ms preference sync from Chrome Extension Side Panel
  useEffect(() => {
    const onSync = () => setSettings(loadSettings());
    window.addEventListener('ns-ext:settings-sync', onSync);
    return () => window.removeEventListener('ns-ext:settings-sync', onSync);
  }, []);

  useEffect(() => {
    seedFromCurrentUser(user);
  }, [user?.member_id]);

  useEffect(() => {
    applyNativeAdBlock(settings.adBlockEnabled);
  }, [settings.adBlockEnabled]);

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

  useAutoCheckin({
    user,
    enabled: settings.enabled,
    autoCheckinEnabled: settings.autoCheckinEnabled,
    mode: settings.autoCheckinMode,
    onUpdateUser: handleUpdateUser,
    onToast: (text, tone) => pushToast(text, tone),
  });

  const { unreadCounts, refreshUnread } = useUnreadCounts({
    user,
    enabled: settings.enabled,
    pollSeconds: settings.pollUnreadSeconds,
    initialCounts: user?.unViewedCount,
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

  const readPostIds = useMemo(() => {
    const map = loadReadMap();
    return new Set(Object.keys(map).map((k) => Number(k)).filter(Boolean));
  }, [feed.items.length, reader.postId]);

  const filteredFeed = useMemo(
    () =>
      filterFeedItems(feed.items, settings, {
        activeCategory: feed.category,
        officialBlockedNames: new Set(),
        readPostIds,
        temporarilyShowHidden: tempShowHidden,
      }),
    [feed.items, settings, feed.category, readPostIds, tempShowHidden]
  );

  // Hydrate author level & registration days ONLY when viewing an opened post
  useEffect(() => {
    if (!reader.post || reader.comments.length === 0) return;
    const uids = new Set<number>();
    if (reader.post.op?.uid) uids.add(reader.post.op.uid);
    for (const c of reader.comments) {
      if (c.poster?.uid) uids.add(c.poster.uid);
    }
    if (uids.size > 0) requestUserBadges(uids, 'urgent');
  }, [reader.postId, reader.comments]);

  useEffect(() => {
    if (!reader.postId || !readerRef.current) return;
    enhanceRichProse(readerRef.current, {
      autoFoldLongCode: settings.autoFoldLongCode,
      reportRenderSize: settings.reportRenderSize,
      onToast: (msg, tone) => pushToast(msg, tone),
    });
  }, [
    reader.postId,
    reader.comments,
    settings.autoFoldLongCode,
    settings.reportRenderSize,
    pushToast,
  ]);

  const handleSelectFloorTarget = useCallback(
    (target: FloorActionTarget) => {
      if (!reader.postId) return;
      const applied = applyComposerTarget(
        { content: replyTextRef.current, editSession: editSessionRef.current },
        target,
        reader.postId,
        reader.post?.commentsPerPage || 10
      );
      setReplyTarget(target);
      setEditSession(applied.editSession);
      editSessionRef.current = applied.editSession;
      setReplyText(applied.content);
      replyTextRef.current = applied.content;
      setLastInsertedNote(applied.insertedIntoEditLabel);
      if (applied.insertedIntoEditLabel && applied.editSession) {
        pushToast(`正在编辑 #${applied.editSession.floorIndex} 楼 · ${applied.insertedIntoEditLabel}`);
      }
      requestAnimationFrame(() => {
        const ta = replyInputRef.current;
        if (ta) {
          ta.focus();
          ta.setSelectionRange(ta.value.length, ta.value.length);
        }
      });
    },
    [reader.postId, reader.post?.commentsPerPage, pushToast]
  );

  const insertReplySticker = useCallback((snippet: string) => {
    const ta = replyInputRef.current;
    if (!ta) {
      setReplyText((prev) => `${prev}${snippet}`);
      return;
    }
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    const next = ta.value.slice(0, start) + snippet + ta.value.slice(end);
    setReplyText(next);
    window.setTimeout(() => {
      ta.focus();
      const pos = start + snippet.length;
      ta.setSelectionRange(pos, pos);
    }, 0);
  }, []);

  const handleReplyPaste = async (e: ClipboardEvent) => {
    const files = extractImagesFromDataTransfer(e.clipboardData);
    if (files.length === 0) return;
    e.preventDefault();
    for (const file of files) {
      try {
        const res = await uploadToNodeImage(file, settings, (newKey) =>
          updateSettings({ nodeImageApiKey: newKey })
        );
        const snippet = settings.nodeImageFormat === 'direct' ? res.directUrl : res.markdown;
        insertReplySticker(`\n${snippet}\n`);
        pushToast('图片已上传并插入', 'success');
      } catch (err) {
        pushToast(err instanceof Error ? err.message : '图片上传失败', 'error');
      }
    }
  };

  const submitReply = useCallback(async () => {
    if (!reader.postId || !replyText.trim() || replySending) return;
    const activeEdit = editSessionRef.current;
    setReplySending(true);
    try {
      const res = activeEdit
        ? await apiEditComment({
            postId: reader.postId,
            commentId: activeEdit.commentId,
            content: replyText.trim(),
          })
        : await apiNewComment(reader.postId, replyText.trim());
      if (res.success) {
        setReplyText('');
        replyTextRef.current = '';
        setReplyTarget(null);
        setEditSession(null);
        editSessionRef.current = null;
        setLastInsertedNote(null);
        setShowStickers(false);
        pushToast(activeEdit ? '编辑已保存' : '回复已发布', 'success');
        if (activeEdit) {
          const perPage = Math.max(1, reader.post?.commentsPerPage || 10);
          const editPage =
            activeEdit.floorIndex > 0
              ? Math.floor((activeEdit.floorIndex - 1) / perPage) + 1
              : reader.page;
          void reader.refreshCommentPage(editPage);
        } else {
          void reader.reloadLatestPage();
        }
      } else {
        pushToast(res.message || '发送失败', 'error');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '发送失败', 'error');
    } finally {
      setReplySending(false);
    }
  }, [reader, replyText, replySending, pushToast]);

  const openPost = useCallback(
    (postId: number, page = 1) => {
      setOnlyOp(false);
      setReplyTarget(null);
      setEditSession(null);
      editSessionRef.current = null;
      setLastInsertedNote(null);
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
        if (spaceUid) setSpaceUid(null);
        else if (inboxState.open) setInboxState((s) => ({ ...s, open: false }));
        else if (reader.postId) backToFeed();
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
    <div
      id={runtime.rootId}
      className="{{CLASS_PREFIX}}-shell"
      data-ns-theme-root
      data-theme={themeScheme}
    >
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
          <button
            type="button"
            className="{{CLASS_PREFIX}}-btn"
            onClick={() =>
              setInboxState({
                open: true,
                tab: unreadCounts.message > 0 ? 'message' : unreadCounts.atMe > 0 ? 'atMe' : 'reply',
                peerUid: null,
                peerName: '',
              })
            }
          >
            私信 / 通知{unreadCounts.all > 0 ? ` (${unreadCounts.all})` : ''}
          </button>
          {user && (
            <button
              type="button"
              className="{{CLASS_PREFIX}}-btn"
              onClick={() => setSpaceUid(user.member_id)}
              title="查看我的主页"
            >
              {user.member_name}
            </button>
          )}
          <button type="button" className="{{CLASS_PREFIX}}-btn" onClick={() => setSettingsOpen(true)}>
            设置
          </button>
          <button type="button" className="{{CLASS_PREFIX}}-btn" onClick={toggleTheme}>
            {themeScheme === 'dark' ? '浅色' : '深色'}
          </button>
        </div>
      </header>

      <main className="{{CLASS_PREFIX}}-scroll" data-ns-scroller>
        {reader.postId ? (
          <article ref={readerRef} className="{{CLASS_PREFIX}}-reader">
            <div className="{{CLASS_PREFIX}}-reader-bar">
              <button type="button" className="{{CLASS_PREFIX}}-btn" onClick={backToFeed}>
                ← 返回列表
              </button>
              <button
                type="button"
                className={`{{CLASS_PREFIX}}-tab${onlyOp ? ' is-active' : ''}`}
                onClick={() => setOnlyOp((v) => !v)}
              >
                只看楼主
              </button>
              <button type="button" className="{{CLASS_PREFIX}}-btn" onClick={reader.reload}>
                刷新
              </button>
              {reader.post && reader.post.postPageCount > 1 && reader.page < reader.post.postPageCount && (
                <button
                  type="button"
                  className="{{CLASS_PREFIX}}-tab is-active"
                  onClick={() => {
                    reader.goLastPage();
                    pushUrl(`/post-${reader.post!.postId}-${reader.post!.postPageCount}`);
                  }}
                >
                  直达末页 (第 {reader.post.postPageCount} 页) ↓
                </button>
              )}
            </div>

            {reader.loading && !reader.post ? (
              <p className="{{CLASS_PREFIX}}-state">正在加载帖子…</p>
            ) : reader.error ? (
              <p className="{{CLASS_PREFIX}}-state">{reader.error}</p>
            ) : reader.post ? (
              <>
                <h1 className="{{CLASS_PREFIX}}-title ns-post-header-title">
                  {reader.post.title}
                </h1>
                <p className="{{CLASS_PREFIX}}-meta">
                  {reader.post.op.name} · {reader.post.views} 浏览 · {reader.comments.length} 层已加载
                </p>

                <FloorList
                  postId={reader.post.postId}
                  commentsPerPage={reader.post.commentsPerPage}
                  comments={reader.comments}
                  opUid={reader.post.op.uid}
                  onlyOp={onlyOp}
                  user={user}
                  settings={settings}
                  loadingExtraPage={reader.loadingExtraPage}
                  onLoadExtraPage={(pg) => void reader.loadExtraPage(pg)}
                  onOpenSpace={(uid) => setSpaceUid(uid)}
                  onSelectTarget={handleSelectFloorTarget}
                  onToast={(msg, tone) => pushToast(msg, tone)}
                />

                {(reader.hasMoreComments || reader.post.postPageCount > 1) && (
                  <div className="{{CLASS_PREFIX}}-pager">
                    {reader.post.postPageCount > 1 && (
                      <>
                        {reader.page > 2 && (
                          <button
                            type="button"
                            className="{{CLASS_PREFIX}}-btn"
                            onClick={() => {
                              reader.goPage(1);
                              pushUrl(`/post-${reader.post!.postId}-1`);
                            }}
                          >
                            首页
                          </button>
                        )}
                        <button
                          type="button"
                          className="{{CLASS_PREFIX}}-btn"
                          disabled={reader.page <= 1}
                          onClick={() => {
                            const prev = Math.max(1, reader.page - 1);
                            reader.goPage(prev);
                            pushUrl(`/post-${reader.post!.postId}-${prev}`);
                          }}
                        >
                          上一页
                        </button>
                        <span className="{{CLASS_PREFIX}}-meta">
                          第 {reader.page} / {reader.post.postPageCount} 页
                        </span>
                        <button
                          type="button"
                          className="{{CLASS_PREFIX}}-btn"
                          disabled={reader.page >= reader.post.postPageCount}
                          onClick={() => {
                            const next = Math.min(reader.post!.postPageCount, reader.page + 1);
                            reader.goPage(next);
                            pushUrl(`/post-${reader.post!.postId}-${next}`);
                          }}
                        >
                          下一页
                        </button>
                        {reader.page < reader.post.postPageCount && (
                          <button
                            type="button"
                            className="{{CLASS_PREFIX}}-tab is-active"
                            onClick={() => {
                              reader.goLastPage();
                              pushUrl(`/post-${reader.post!.postId}-${reader.post!.postPageCount}`);
                            }}
                          >
                            末页 ({reader.post.postPageCount}) ↓
                          </button>
                        )}
                      </>
                    )}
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
                  </div>
                )}

                {user && !reader.post.locked && (
                  <div className="{{CLASS_PREFIX}}-composer">
                    {(editSession || replyTarget) && (
                      <div className="{{CLASS_PREFIX}}-reply-hint">
                        <span>
                          {editSession
                            ? lastInsertedNote
                              ? `正在编辑 #${editSession.floorIndex} 楼 · ${lastInsertedNote}`
                              : `正在编辑 #${editSession.floorIndex} 楼（可点引用/回复插入，保存仍修改原楼层）`
                            : replyTarget?.mode === 'quote'
                              ? `引用 @${replyTarget.authorName} #${replyTarget.floorIndex}`
                              : `回复 @${replyTarget?.authorName} #${replyTarget?.floorIndex}`}
                        </span>
                        <button
                          type="button"
                          className="{{CLASS_PREFIX}}-btn"
                          onClick={() => {
                            if (editSession) {
                              setEditSession(null);
                              editSessionRef.current = null;
                              setLastInsertedNote(null);
                              setReplyText('');
                              replyTextRef.current = '';
                            }
                            setReplyTarget(null);
                          }}
                        >
                          取消
                        </button>
                      </div>
                    )}
                    <textarea
                      ref={replyInputRef}
                      className="{{CLASS_PREFIX}}-textarea"
                      rows={3}
                      value={replyText}
                      placeholder="写下你的回复… 支持表情包与粘贴截图直传 NodeImage"
                      onInput={(e) => setReplyText((e.target as HTMLTextAreaElement).value)}
                      onPaste={(e) => void handleReplyPaste(e as unknown as ClipboardEvent)}
                    />
                    <div className="{{CLASS_PREFIX}}-composer-bar">
                      <div className="{{CLASS_PREFIX}}-composer-tools">
                        <button
                          type="button"
                          className={`{{CLASS_PREFIX}}-btn${showStickers ? ' is-active' : ''}`}
                          onClick={() => setShowStickers((v) => !v)}
                        >
                          表情
                        </button>
                        <MarkdownToolbar onInsert={insertReplySticker} disabled={replySending} />
                      </div>
                      <button
                        type="button"
                        className="{{CLASS_PREFIX}}-btn"
                        disabled={replySending || !replyText.trim()}
                        onClick={() => void submitReply()}
                      >
                        {replySending ? '发送中…' : editSession ? '保存修改' : '发送回复'}
                      </button>
                    </div>
                    {showStickers && (
                      <StickerPicker
                        settings={settings}
                        onSelect={insertReplySticker}
                        onSaveNodeImageKey={(key) => updateSettings({ nodeImageApiKey: key })}
                        onToast={(msg, tone) => pushToast(msg, tone)}
                        onClose={() => setShowStickers(false)}
                      />
                    )}
                  </div>
                )}
              </>
            ) : null}
          </article>
        ) : (
          <section className="{{CLASS_PREFIX}}-feed">
            {filteredFeed.hiddenCount > 0 && (
              <div className="{{CLASS_PREFIX}}-filter-bar">
                <span>本地过滤已隐藏 {filteredFeed.hiddenCount} 条帖子</span>
                <button
                  type="button"
                  className="{{CLASS_PREFIX}}-btn"
                  onClick={() => setTempShowHidden((v) => !v)}
                >
                  {tempShowHidden ? '恢复过滤' : '临时显示'}
                </button>
              </div>
            )}

            {feed.error && <p className="{{CLASS_PREFIX}}-state">{feed.error}</p>}
            {feed.loading && filteredFeed.visible.length === 0 ? (
              <p className="{{CLASS_PREFIX}}-state">正在加载讨论列表…</p>
            ) : (
              <ul className="{{CLASS_PREFIX}}-list">
                {filteredFeed.visible.map((item) => (
                  <li
                    key={item.postId}
                    data-author-uid={item.authorUid}
                    className="{{CLASS_PREFIX}}-row ns-post-row"
                  >
                    <a
                      className="{{CLASS_PREFIX}}-row-link"
                      href={item.href}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                        e.preventDefault();
                        openPost(item.postId);
                      }}
                    >
                      <span className="{{CLASS_PREFIX}}-row-title ns-post-title">{item.title}</span>
                      <span className="{{CLASS_PREFIX}}-row-meta">
                        <span
                          className="{{CLASS_PREFIX}}-author-wrap ns-post-author-wrap"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (item.authorUid) setSpaceUid(item.authorUid);
                          }}
                        >
                          <img
                            className="{{CLASS_PREFIX}}-avatar-xs ns-avatar"
                            src={item.authorAvatar || `/avatar/${item.authorUid}.png`}
                            alt={item.authorName}
                            width={18}
                            height={18}
                            loading="lazy"
                          />
                          <span className="ns-post-author">{item.authorName}</span>
                        </span>
                        {item.categoryName ? ` · ${item.categoryName}` : ''} · {item.commentsCount}{' '}
                        回复 · {item.lastActiveRel}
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

      <SpaceDrawer
        uid={spaceUid}
        me={user}
        extendedLevelEnabled={settings.extendedLevelEnabled}
        onClose={() => setSpaceUid(null)}
        onOpenPost={(pid) => openPost(pid)}
        onMessageUser={(uid, name) =>
          setInboxState({ open: true, tab: 'message', peerUid: uid, peerName: name || '' })
        }
        onToast={(msg, tone) => pushToast(msg, tone)}
      />

      <InboxDrawer
        open={inboxState.open}
        initialTab={inboxState.tab}
        initialPeerUid={inboxState.peerUid}
        initialPeerName={inboxState.peerName}
        user={user}
        unreadCounts={unreadCounts}
        settings={settings}
        onClose={() => setInboxState((s) => ({ ...s, open: false }))}
        onOpenPost={(pid) => openPost(pid)}
        onOpenSpace={(uid) => setSpaceUid(uid)}
        onRefreshUnread={() => void refreshUnread()}
        onUpdateSettings={updateSettings}
        onToast={(msg, tone) => pushToast(msg, tone)}
      />

      {settingsOpen && (
        <div
          className="{{CLASS_PREFIX}}-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSettingsOpen(false);
          }}
        >
          <div className="{{CLASS_PREFIX}}-modal" role="dialog" aria-modal="true" aria-label="主题设置">
            <div className="{{CLASS_PREFIX}}-modal-head">
              <strong>{runtime.displayName} 设置 · 表情包配置</strong>
              <button
                type="button"
                className="{{CLASS_PREFIX}}-btn"
                onClick={() => setSettingsOpen(false)}
              >
                关闭
              </button>
            </div>
            <StickerSettingsSection
              settings={settings}
              onUpdateSettings={updateSettings}
              onToast={(msg, tone) => pushToast(msg, tone)}
            />
          </div>
        </div>
      )}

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
