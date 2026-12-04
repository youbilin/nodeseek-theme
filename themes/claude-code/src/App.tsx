import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { syncHtmlRouteClasses } from '@ns-shared/bootstrap/prepaint';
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
import {
  apiBlockList,
  buildFeedUrl,
  configureCacheMode,
  fetchRuntimePageConfigFallback,
  getRuntimePageConfig,
  subscribeFreshConfig,
} from '@ns-shared/services/nodeseek-api';
import { applyNativeAdBlock } from '@ns-shared/services/filters';
import {
  loadReadMap,
  loadSettings,
  saveSettings,
  subscribeExternalSettings,
  type ReadRecord,
} from '@ns-shared/services/storage';
import { seedFromCurrentUser } from '@ns-shared/services/user-badges';
import type { NsThemeRuntime } from '@ns-shared/theme/runtime';
import type {
  AppleUiSettings,
  AssetTab,
  HotSortMode,
  HotTimeRange,
  LotteryFilterMode,
  MainViewKind,
  NsCategory,
  NsCommentItem,
  NsPostDetail,
  NsPostListItem,
  NsUser,
  ThemeMode,
} from '@ns-shared/types/nodeseek';
import {
  loadClaudePrefs,
  saveClaudePrefs,
  type ClaudePrefs,
  type ClaudeSessionItem,
} from './services/preferences';
import { useArtifactDeck } from './hooks/useArtifactDeck';
import { usePaneLayout } from './hooks/usePaneLayout';
import { useSessionStore } from './hooks/useSessionStore';
import { AssetsModal } from './components/AssetsModal';
import { BrandLogo } from './components/BrandLogo';
import { CommandPalette } from './components/CommandPalette';
import { CommunityStage } from './components/CommunityStage';
import { FeedStage } from './components/FeedStage';
import { InboxStage } from './components/InboxStage';
import { InspectorPane, type ArtifactSelection } from './components/InspectorPane';
import { Lightbox } from './components/Lightbox';
import { NewPostModal, type EditPostPayload } from './components/NewPostModal';
import { SessionSidebar } from './components/SessionSidebar';
import { SettingsModal } from './components/SettingsModal';
import { ThreadCanvas } from './components/ThreadCanvas';
import { TitleBar, type WorkspaceMode } from './components/TitleBar';

export interface AppProps {
  runtime: NsThemeRuntime;
}

function pushUrl(url: string): void {
  try {
    if (`${location.pathname}${location.search}${location.hash}` !== url) {
      window.history.pushState({ nsClaude: true }, '', url);
    }
  } catch {
    // ignore outside normal history
  }
}

export function App({ runtime }: AppProps) {
  const initial = useMemo(() => parseCurrentRoute(true), []);
  const cfg = useMemo(() => getRuntimePageConfig(), []);
  const rootRef = useRef<HTMLDivElement>(null);

  const [settings, setSettings] = useState<AppleUiSettings>(() => loadSettings());
  const [prefs, setPrefs] = useState<ClaudePrefs>(() => loadClaudePrefs());
  const [user, setUser] = useState<NsUser | null>(() => cfg.user || null);
  const [categories, setCategories] = useState<NsCategory[]>(() => cfg.allCategory || []);
  const [readMap, setReadMap] = useState<Record<string, ReadRecord>>(() => loadReadMap());
  const [officialBlockedNames, setOfficialBlockedNames] = useState<Set<string>>(() => new Set());

  const [activeView, setActiveView] = useState<MainViewKind>(initial.mainView);
  const [mode, setMode] = useState<WorkspaceMode>(() =>
    initial.inboxOpen ? 'inbox' : initial.postId ? 'session' : 'feed'
  );
  const [inboxTab, setInboxTab] = useState<'reply' | 'atMe' | 'message'>(initial.inboxTab);
  const [inboxPeerUid, setInboxPeerUid] = useState<number | null>(initial.inboxPeerUid);
  const [targetFloor, setTargetFloor] = useState<number | undefined>(initial.targetFloor);
  const [focusedIndex, setFocusedIndex] = useState(-1);

  const [hotRange, setHotRange] = useState<HotTimeRange>('24h');
  const [hotMode, setHotMode] = useState<HotSortMode>('composite');
  const [lotteryMode, setLotteryMode] = useState<LotteryFilterMode>('all');

  // Modals & Inspector state
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [newPostOpen, setNewPostOpen] = useState(initial.newPostOpen);
  const [editPostPayload, setEditPostPayload] = useState<EditPostPayload | null>(null);
  const [assetsTab, setAssetsTab] = useState<AssetTab | null>(initial.assetTab);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [peekUid, setPeekUid] = useState<number | null>(initial.spaceUid);
  const [artifactSel, setArtifactSel] = useState<ArtifactSelection>({ kind: 'report', index: 0 });

  const isNativePage = initial.tier3;
  const initialPostPage = useMemo(() => {
    const match = /^\/post-\d+-(\d+)/.exec(location.pathname);
    return match ? Math.max(1, parseInt(match[1], 10)) : 1;
  }, []);

  const updateSettings = useCallback((patch: Partial<AppleUiSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  useEffect(() => subscribeExternalSettings((fresh) => setSettings(fresh)), []);

  useEffect(() => {
    const onClaudePrefsSync = () => setPrefs(loadClaudePrefs());
    window.addEventListener('ns-ext:claude-prefs-sync', onClaudePrefsSync);
    return () => window.removeEventListener('ns-ext:claude-prefs-sync', onClaudePrefsSync);
  }, []);

  const updatePrefs = useCallback((patch: Partial<ClaudePrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveClaudePrefs(next);
      return next;
    });
  }, []);

  const updateUser = useCallback((patch: Partial<NsUser>) => {
    setUser((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const handleThemeModeChange = useCallback(
    (nextMode: ThemeMode) => updateSettings({ theme: nextMode }),
    [updateSettings]
  );

  const { resolved: themeScheme, toggleTheme } = useThemeMode({
    initialMode: settings.theme,
    onModeChange: handleThemeModeChange,
    syncBodyLayout: isNativePage,
  });

  useEffect(() => {
    syncHtmlRouteClasses(isNativePage ? 'tier3' : 'shell', {
      tier3Kind: initial.tier3Kind || 'other',
      isDark: themeScheme === 'dark',
    });
  }, [isNativePage, initial.tier3Kind, themeScheme]);

  useEffect(() => {
    applyNativeAdBlock(settings.adBlockEnabled);
    configureCacheMode(settings.lowMemoryMode);
  }, [settings.adBlockEnabled, settings.lowMemoryMode]);

  const { toasts, pushToast } = useToasts();

  const {
    unreadCounts,
    refreshUnread,
    decrementUnread,
    clearChannelUnread,
    syncFromConfig,
  } = useUnreadCounts({
    user,
    enabled: settings.enabled,
    pollSeconds: settings.pollUnreadSeconds,
    initialCounts: cfg.user?.unViewedCount,
  });

  useAutoCheckin({
    user,
    enabled: settings.enabled && !isNativePage,
    autoCheckinEnabled: settings.autoCheckinEnabled,
    mode: settings.autoCheckinMode,
    onUpdateUser: updateUser,
    onToast: pushToast,
  });

  // Seed current user badge whenever account stats update
  useEffect(() => {
    if (user) seedFromCurrentUser(user);
  }, [user]);

  // Config hydration fallback + fresh config sync (subscribed once)
  useEffect(() => {
    const unsub = subscribeFreshConfig((fresh) => {
      if (fresh.user) {
        setUser(fresh.user);
        seedFromCurrentUser(fresh.user);
        syncFromConfig(fresh.user.unViewedCount);
      }
      if (fresh.allCategory && fresh.allCategory.length > 0) setCategories(fresh.allCategory);
    });
    if (!cfg.user && !isNativePage) {
      void fetchRuntimePageConfigFallback().then((fb) => {
        if (fb?.user) {
          setUser(fb.user);
          seedFromCurrentUser(fb.user);
          syncFromConfig(fb.user.unViewedCount);
        }
        if (fb?.allCategory?.length) setCategories(fb.allCategory);
      });
    }
    return unsub;
  }, [cfg.user, isNativePage, syncFromConfig]);

  useEffect(() => {
    if (!user || isNativePage) return;
    void apiBlockList().then((rows) => {
      const names = new Set<string>();
      for (const r of rows) {
        const n = (r.block_member_name || r.member_name || r.name || '').trim().toLowerCase();
        if (n) names.add(n);
      }
      setOfficialBlockedNames(names);
    });
  }, [user?.member_id, isNativePage]);

  const feed = useFeedController({
    initialCategory: initial.category,
    initialSort: initial.sort,
    initialQuery: initial.searchQuery,
    initialSearchCategory: initial.searchCategory,
    skipInitialLoad: isNativePage || initial.mainView !== 'feed' || Boolean(initial.postId) || initial.inboxOpen,
    hotRange,
    hotMode,
  });

  const reader = usePostReader({
    initialPostId: isNativePage ? null : initial.postId,
    initialPage: initialPostPage,
    onReadUpdated: setReadMap,
    onError: (msg) => pushToast(msg, 'error'),
  });

  const sessionStore = useSessionStore();
  const artifactDeck = useArtifactDeck(reader.post, reader.comments);

  const paneLayout = usePaneLayout({
    rootRef,
    initialSidebarCollapsed: prefs.sidebarCollapsed,
    initialSidebarWidth: prefs.sidebarWidth,
    initialInspectorWidth: prefs.inspectorWidth,
    onPersist: (patch) => updatePrefs(patch),
  });

  // Open Side Peek automatically if user landed directly on /space/:uid
  useEffect(() => {
    if (initial.spaceUid && !isNativePage) {
      paneLayout.openInspector('peek');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync loaded post metadata into the Parallel Sessions Rail
  useEffect(() => {
    if (!reader.post) return;
    sessionStore.touchSession({
      postId: reader.post.postId,
      title: reader.post.title,
      categoryKey: reader.post.category,
      categoryName: reader.post.categoryWord || reader.post.category,
      authorName: reader.post.op.name,
      commentsCount: Math.max(0, reader.comments.length - 1),
      activePage: reader.page,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reader.post?.postId, reader.post?.title, reader.page]);

  // Reload hot list when hot range/mode changes while on hot feed
  useEffect(() => {
    if (!isNativePage && feed.category === 'hot' && mode === 'feed') {
      void feed.loadFeed('hot', feed.sort, 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hotRange, hotMode]);

  const openPostById = useCallback(
    (postId: number, opts?: { page?: number; floor?: number; title?: string; item?: NsPostListItem }) => {
      const pageNo = opts?.page ?? 1;
      setTargetFloor(opts?.floor);
      reader.openPost(postId, pageNo);
      setMode('session');
      setActiveView('feed');
      sessionStore.touchSession({
        postId,
        title: opts?.item?.title || opts?.title || `帖子 #${postId}`,
        categoryKey: opts?.item?.categoryKey,
        categoryName: opts?.item?.categoryName,
        authorName: opts?.item?.authorName,
        commentsCount: opts?.item?.commentsCount,
        activePage: pageNo,
      });
      pushUrl(`/post-${postId}-${pageNo}${opts?.floor ? `#${opts.floor}` : ''}`);
    },
    [reader, sessionStore]
  );

  const backToFeed = useCallback(() => {
    setMode('feed');
    setActiveView('feed');
    if (feed.items.length === 0 && !feed.loading) {
      void feed.loadFeed(feed.category, feed.sort, feed.page);
    }
    pushUrl(buildFeedUrl(feed.category, feed.page, feed.sort, feed.query));
  }, [feed]);

  const selectCategory = useCallback(
    (key: string) => {
      setActiveView('feed');
      setMode('feed');
      setFocusedIndex(-1);
      feed.switchCategory(key);
      pushUrl(buildFeedUrl(key, 1, feed.sort));
    },
    [feed]
  );

  const selectCommunity = useCallback((view: MainViewKind) => {
    setActiveView(view);
    setMode('feed');
    if (view !== 'feed') pushUrl(`/${view === 'members' ? 'member' : view}`);
  }, []);

  const searchSite = useCallback(
    (kw: string) => {
      setActiveView('feed');
      setMode('feed');
      feed.search(kw, 'all');
      pushUrl(buildFeedUrl('search', 1, feed.sort, kw, 'all'));
    },
    [feed]
  );

  const handleOpenArtifact = useCallback(
    (kind: 'report' | 'code', index: number) => {
      setArtifactSel({ kind, index });
      paneLayout.openInspector('artifact');
    },
    [paneLayout]
  );

  const handlePeekUser = useCallback(
    (uid: number) => {
      setPeekUid(uid);
      paneLayout.openInspector('peek');
    },
    [paneLayout]
  );

  const handleStartDm = useCallback((uid: number) => {
    setInboxPeerUid(uid);
    setInboxTab('message');
    setMode('inbox');
    pushUrl(`/notification#/message?to=${uid}`);
  }, []);

  const handleJumpFloor = useCallback((floor: number) => {
    const el = document.querySelector<HTMLElement>(`[data-floor="${floor}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  const handleSwitchMode = useCallback(
    (nextMode: WorkspaceMode) => {
      if (nextMode === 'feed') {
        backToFeed();
      } else if (nextMode === 'session') {
        if (reader.postId) {
          setMode('session');
          pushUrl(`/post-${reader.postId}-${reader.page}`);
        } else if (sessionStore.sessions[0]) {
          openPostById(sessionStore.sessions[0].postId, {
            page: sessionStore.sessions[0].activePage,
            title: sessionStore.sessions[0].title,
          });
        }
      } else {
        setMode('inbox');
        pushUrl('/notification');
      }
    },
    [backToFeed, reader.postId, reader.page, sessionStore.sessions, openPostById]
  );

  // Sync browser back / forward navigation
  useEffect(() => {
    if (isNativePage) return;
    const onPopState = () => {
      const route = parseCurrentRoute(false);
      if (route.postId) {
        const m = /^\/post-\d+-(\d+)/.exec(location.pathname);
        reader.openPost(route.postId, m ? Math.max(1, parseInt(m[1], 10)) : 1);
        setTargetFloor(route.targetFloor);
        setMode('session');
      } else if (route.inboxOpen) {
        setInboxTab(route.inboxTab);
        setInboxPeerUid(route.inboxPeerUid);
        setMode('inbox');
      } else if (route.mainView !== 'feed') {
        setActiveView(route.mainView);
        setMode('feed');
      } else {
        setActiveView('feed');
        setMode('feed');
        if (route.category !== feed.category) feed.switchCategory(route.category);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isNativePage, reader, feed]);

  // Global keyboard shortcuts (Claude Code Desktop parity)
  useHotkeys(
    {
      'mod+k': (e) => {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      },
      'mod+\\': (e) => {
        e.preventDefault();
        paneLayout.toggleSidebar();
      },
      'mod+;': (e) => {
        e.preventDefault();
        paneLayout.toggleInspector(artifactDeck.totalCount > 0 ? 'artifact' : 'context');
      },
      n: () => {
        setEditPostPayload(null);
        setNewPostOpen(true);
      },
      r: () => {
        if (mode === 'session' && reader.postId) reader.reload();
        else if (mode === 'feed') feed.reload();
        pushToast('已刷新');
      },
      j: () => {
        if (mode === 'feed' && activeView === 'feed') {
          setFocusedIndex((i) => Math.min(feed.items.length - 1, i + 1));
        }
      },
      k: () => {
        if (mode === 'feed' && activeView === 'feed') {
          setFocusedIndex((i) => Math.max(0, i - 1));
        }
      },
      Enter: () => {
        if (mode === 'feed' && activeView === 'feed' && focusedIndex >= 0 && feed.items[focusedIndex]) {
          const item = feed.items[focusedIndex];
          openPostById(item.postId, { item });
        }
      },
      Escape: () => {
        if (lightboxSrc) return setLightboxSrc(null);
        if (paletteOpen) return setPaletteOpen(false);
        if (settingsOpen) return setSettingsOpen(false);
        if (newPostOpen) return setNewPostOpen(false);
        if (assetsTab) return setAssetsTab(null);
        if (paneLayout.inspectorOpen) return paneLayout.closeInspector();
        if (mode === 'session') backToFeed();
      },
    },
    { enabled: !isNativePage }
  );

  // Tier 3 Native Page Enhancement Bar (/setting, /invite, /lucky, unknown)
  if (isNativePage) {
    return (
      <div id={runtime.rootId} className="ns-claude-code-tier3-bar" data-ns-theme-root>
        <div className="ns-claude-code-tier3-left">
          <a href="/" className="ns-claude-code-brand-btn">
            <BrandLogo config={prefs.logo} size={22} />
          </a>
          <span className="ns-claude-code-tier3-tag">原生安全页 · {initial.tier3Kind || 'native'}</span>
        </div>
        <div className="ns-claude-code-tier3-right">
          <button type="button" className="ns-claude-code-btn is-sm" onClick={toggleTheme}>
            {themeScheme === 'dark' ? '暖纸浅色' : '暖炭深色'}
          </button>
          <a href="/" className="ns-claude-code-btn is-primary is-sm">
            返回工作区
          </a>
        </div>
      </div>
    );
  }

  const busy = feed.loading || reader.loading;
  const hasActiveSession = Boolean(reader.postId || sessionStore.sessions.length > 0);

  return (
    <div
      ref={rootRef}
      id={runtime.rootId}
      className="ns-claude-code-shell"
      data-ns-theme-root
      data-editorial-serif={prefs.editorialSerif ? '1' : '0'}
      data-compact={prefs.compactList ? '1' : '0'}
      data-font-size={prefs.fontSize}
      data-low-memory={settings.lowMemoryMode ? '1' : '0'}
    >
      <TitleBar
        logo={prefs.logo}
        mode={mode}
        busy={busy}
        hasActiveSession={hasActiveSession}
        sidebarCollapsed={paneLayout.sidebarCollapsed}
        inspectorOpen={paneLayout.inspectorOpen}
        artifactCount={mode === 'session' ? artifactDeck.totalCount : 0}
        unreadCounts={unreadCounts}
        themeScheme={themeScheme}
        user={user}
        onBrandClick={() => selectCategory('all')}
        onToggleSidebar={paneLayout.toggleSidebar}
        onHistoryBack={() => window.history.back()}
        onHistoryForward={() => window.history.forward()}
        onSwitchMode={handleSwitchMode}
        onOpenPalette={() => setPaletteOpen(true)}
        onCheckinClick={() => setAssetsTab('progress')}
        onToggleInspector={() =>
          paneLayout.toggleInspector(artifactDeck.totalCount > 0 ? 'artifact' : 'context')
        }
        onToggleTheme={toggleTheme}
      />

      <div className="ns-claude-code-workspace">
        {!paneLayout.sidebarCollapsed && (
          <div
            className="ns-claude-code-mobile-scrim"
            onClick={() => paneLayout.setSidebarCollapsed(true)}
          />
        )}

        <SessionSidebar
          collapsed={paneLayout.sidebarCollapsed}
          sessionsCollapsed={prefs.sessionsCollapsed}
          user={user}
          extendedLevel={settings.extendedLevelEnabled}
          categories={categories}
          activeView={activeView}
          activeCategory={feed.category}
          activePostId={mode === 'session' ? reader.postId : null}
          sessions={sessionStore.sessions}
          onToggleSessionsCollapsed={() =>
            updatePrefs({ sessionsCollapsed: !prefs.sessionsCollapsed })
          }
          onNewPost={() => {
            setEditPostPayload(null);
            setNewPostOpen(true);
          }}
          onSelectCategory={selectCategory}
          onSelectCommunity={selectCommunity}
          onOpenSession={(s: ClaudeSessionItem) =>
            openPostById(s.postId, { page: s.activePage, title: s.title })
          }
          onPrefetchPost={reader.prefetch}
          onTogglePinSession={sessionStore.togglePinSession}
          onArchiveSession={(id) => {
            sessionStore.archiveSession(id);
            if (mode === 'session' && reader.postId === id) backToFeed();
          }}
          onClearUnpinned={sessionStore.clearUnpinned}
          onOpenAssets={(t) => setAssetsTab(t)}
          onOpenSpace={handlePeekUser}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        {!paneLayout.sidebarCollapsed && (
          <div
            className={`ns-claude-code-resizer is-left${paneLayout.draggingSide === 'left' ? ' is-dragging' : ''}`}
            onPointerDown={(e) => paneLayout.startResize('left', e)}
          />
        )}

        {/* Center Canvas */}
        <main className="ns-claude-code-main">
          {mode === 'session' && reader.postId ? (
            <ThreadCanvas
              post={reader.post}
              comments={reader.comments}
              page={reader.page}
              loading={reader.loading}
              commentsLoading={reader.commentsLoading}
              hasMoreComments={reader.hasMoreComments}
              error={reader.error}
              targetFloor={targetFloor}
              savedScrollTop={sessionStore.getSavedScroll(reader.postId)}
              user={user}
              settings={settings}
              artifactCollapseDefault={prefs.artifactCollapseDefault}
              artifactDeck={artifactDeck}
              onBackToFeed={backToFeed}
              onReload={reader.reload}
              onRefreshCommentPage={(pg) => void reader.refreshCommentPage(pg)}
              onReloadLatest={() => void reader.reloadLatestPage()}
              onGoPage={(p) => {
                reader.goPage(p);
                pushUrl(`/post-${reader.postId}-${p}`);
              }}
              onLoadAllComments={() => void reader.loadAllComments()}
              loadingExtraPage={reader.loadingExtraPage}
              onLoadExtraPage={(pg) => void reader.loadExtraPage(pg)}
              onSaveScroll={sessionStore.rememberScroll}
              onDraftStateChange={sessionStore.setSessionDraftFlag}
              onOpenArtifact={handleOpenArtifact}
              onPeekUser={handlePeekUser}
              onOpenImage={(src) => setLightboxSrc(src)}
              onEditPost={(post: NsPostDetail, op: NsCommentItem) => {
                setEditPostPayload({
                  postId: post.postId,
                  title: post.title,
                  content: op.markdown,
                  category: post.category,
                  rank: post.rank,
                });
                setNewPostOpen(true);
              }}
              onUpdateSettings={updateSettings}
              onToast={pushToast}
            />
          ) : mode === 'inbox' ? (
            <div className="ns-claude-code-scroller" data-ns-scroller>
              <InboxStage
                user={user}
                settings={settings}
                initialTab={inboxTab}
                initialPeerUid={inboxPeerUid}
                unreadCounts={unreadCounts}
                onUpdateSettings={updateSettings}
                onDecrementUnread={decrementUnread}
                onClearChannelUnread={clearChannelUnread}
                onRefreshUnread={refreshUnread}
                onOpenPostFloor={(postId, floor, title) => openPostById(postId, { floor, title })}
                onToast={pushToast}
              />
            </div>
          ) : activeView !== 'feed' ? (
            <div className="ns-claude-code-scroller" data-ns-scroller>
              <CommunityStage
                view={activeView}
                categories={categories}
                initialMemberQuery={initial.memberQuery}
                initialRulingId={initial.rulingId}
                onOpenPostById={(id) => openPostById(id)}
                onPeekUser={handlePeekUser}
              />
            </div>
          ) : (
            <div className="ns-claude-code-scroller" data-ns-scroller>
              <FeedStage
                logo={prefs.logo}
                user={user}
                categories={categories}
                category={feed.category}
                sort={feed.sort}
                query={feed.query}
                items={feed.items}
                rotateTopics={feed.rotateTopics}
                page={feed.page}
                maxPage={feed.maxPage}
                loading={feed.loading}
                error={feed.error}
                hotRange={hotRange}
                hotMode={hotMode}
                lotteryMode={lotteryMode}
                settings={settings}
                readMap={readMap}
                officialBlockedNames={officialBlockedNames}
                focusedIndex={focusedIndex}
                onSelectCategory={selectCategory}
                onSwitchSort={feed.switchSort}
                onSearchSite={searchSite}
                onChangeHotRange={setHotRange}
                onChangeHotMode={setHotMode}
                onChangeLotteryMode={setLotteryMode}
                onReload={feed.reload}
                onGoPage={(p) => {
                  feed.goPage(p);
                  pushUrl(buildFeedUrl(feed.category, p, feed.sort, feed.query));
                }}
                onOpenPost={(item) => openPostById(item.postId, { item })}
                onPinToSessions={(item) => {
                  sessionStore.touchSession({
                    postId: item.postId,
                    title: item.title,
                    categoryKey: item.categoryKey,
                    categoryName: item.categoryName,
                    authorName: item.authorName,
                    commentsCount: item.commentsCount,
                  });
                  pushToast('已加入左侧 Sessions 列表', 'success');
                }}
                onPrefetchPost={reader.prefetch}
                onPeekUser={handlePeekUser}
                onNewPost={() => {
                  setEditPostPayload(null);
                  setNewPostOpen(true);
                }}
              />
            </div>
          )}
        </main>

        {paneLayout.inspectorOpen && (
          <div
            className={`ns-claude-code-resizer is-right${paneLayout.draggingSide === 'right' ? ' is-dragging' : ''}`}
            onPointerDown={(e) => paneLayout.startResize('right', e)}
          />
        )}

        <InspectorPane
          open={paneLayout.inspectorOpen}
          tab={paneLayout.inspectorTab}
          post={mode === 'session' ? reader.post : null}
          deck={artifactDeck}
          selection={artifactSel}
          peekUid={peekUid}
          currentUser={user}
          settings={settings}
          onSelectTab={paneLayout.setInspectorTab}
          onSelectArtifact={setArtifactSel}
          onClose={paneLayout.closeInspector}
          onJumpFloor={handleJumpFloor}
          onOpenPostById={(id, title) => openPostById(id, { title })}
          onStartDm={handleStartDm}
          onOpenImage={(src) => setLightboxSrc(src)}
          onChangeReportSize={(size) => updateSettings({ reportRenderSize: size })}
          onToast={pushToast}
        />
      </div>

      {/* Overlays */}
      <CommandPalette
        open={paletteOpen}
        categories={categories}
        sessions={sessionStore.sessions}
        isAdmin={user?.isAdmin}
        onClose={() => setPaletteOpen(false)}
        onSelectCategory={selectCategory}
        onOpenPost={(id, title) => openPostById(id, { title })}
        onSearchSite={searchSite}
        onNewPost={() => {
          setEditPostPayload(null);
          setNewPostOpen(true);
        }}
        onToggleTheme={toggleTheme}
        onToggleSerif={() => updatePrefs({ editorialSerif: !prefs.editorialSerif })}
        onToggleSidebar={paneLayout.toggleSidebar}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenInbox={() => handleSwitchMode('inbox')}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        prefs={prefs}
        onUpdateSettings={updateSettings}
        onUpdatePrefs={updatePrefs}
        onClose={() => setSettingsOpen(false)}
        onToast={pushToast}
      />

      <NewPostModal
        open={newPostOpen}
        categories={categories}
        settings={settings}
        editPayload={editPostPayload}
        onUpdateSettings={updateSettings}
        onClose={() => {
          setNewPostOpen(false);
          setEditPostPayload(null);
        }}
        onSuccess={(postId) => {
          if (postId) openPostById(postId);
          else feed.reload();
        }}
        onToast={pushToast}
      />

      <AssetsModal
        open={Boolean(assetsTab)}
        initialTab={assetsTab || 'progress'}
        user={user}
        extendedLevel={settings.extendedLevelEnabled}
        onUpdateUser={updateUser}
        onPeekUser={handlePeekUser}
        onClose={() => setAssetsTab(null)}
        onToast={pushToast}
      />

      <Lightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />

      {toasts.length > 0 && (
        <div className="ns-claude-code-toasts" role="status" aria-live="polite">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`ns-claude-code-toast${toast.tone === 'success' ? ' is-success' : toast.tone === 'error' ? ' is-error' : ''}`}
            >
              {toast.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
