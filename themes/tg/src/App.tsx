import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  AppleUiSettings,
  AssetTab,
  HotSortMode,
  HotTimeRange,
  MainViewKind,
  NsCategory,
  NsCommentItem,
  NsHotPostItem,
  NsPostDetail,
  NsPostListItem,
  NsRotateTopic,
  NsUser,
  ReadingHistoryItem,
  SortMode,
  SpaceTab,
  ToastMessage,
} from '@ns-shared/types/nodeseek';
import {
  apiBlockList,
  buildFeedUrl,
  configureCacheMode,
  fetchFeedPage,
  fetchHotList,
  fetchLotteryFeedPage,
  fetchRuntimePageConfigFallback,
  getRuntimePageConfig,
  invalidateCache,
  isAbortError,
  parsePostListFromDoc,
  peekCachedFeedPage,
  peekCachedHotList,
  peekCachedLotteryPage,
  seedFeedCache,
  sortHotItems,
  subscribeFreshConfig,
} from '@ns-shared/services/nodeseek-api';
import { seedFromCurrentUser } from '@ns-shared/services/user-badges';
import { applyNativeAdBlock } from '@ns-shared/services/filters';
import {
  clearReadingHistory,
  loadReadMap,
  loadReadingHistory,
  loadSettings,
  markPostRead,
  recordReadingHistory,
  saveSettings,
  subscribeExternalSettings,
  type ReadRecord,
} from '@ns-shared/services/storage';
import { getCategoryHref } from '@ns-shared/utils/categories';
import { computeLevelInfo } from '@ns-shared/utils/level';
import { makeFeedKey, parseCurrentRoute, resolveTheme } from '@ns-shared/router/routes';
import { useUnreadCounts } from '@ns-shared/hooks/useUnreadCounts';
import { useAutoCheckin } from '@ns-shared/hooks/useAutoCheckin';
import { TgFolderRail, Tier3TgBar } from './components/TgFolderRail';
import { TgChatListPane } from './components/TgChatListPane';
import { TgChatCanvas } from './components/TgChatCanvas';
import { TgDmCanvas } from './components/TgDmCanvas';
import { TgWelcomeCanvas, type TgWallpaperMode } from './components/TgWelcomeCanvas';
import { CommunityView } from './components/CommunityView';
import { NewPostModal, type EditDiscussionPayload } from './components/NewPostModal';
import { Spotlight } from './components/Spotlight';
import { SettingsModal } from './components/SettingsModal';
import { SpaceSheet } from './components/SpaceSheet';
import { AssetsSheet } from './components/AssetsSheet';
import { StardustTransferModal } from './components/StardustTransferModal';
import { Lightbox } from './components/Lightbox';
import { ToastStack } from './components/Toast';
import { IconPaperPlane } from './components/Icons';

const LIST_WIDTH_KEY = 'ns_tg_list_w_v1';
const WALLPAPER_KEY = 'ns_tg_wallpaper_v1';
const ALIGN_ME_KEY = 'ns_tg_align_me_v1';

function loadListWidth(): number {
  try {
    const n = Number(localStorage.getItem(LIST_WIDTH_KEY));
    if (Number.isFinite(n) && n >= 300 && n <= 540) return Math.round(n);
  } catch {
    // ignore
  }
  return 380;
}

function loadWallpaper(): TgWallpaperMode {
  try {
    const v = localStorage.getItem(WALLPAPER_KEY);
    if (v === 'pattern' || v === 'gradient' || v === 'solid') return v;
  } catch {
    // ignore
  }
  return 'pattern';
}

function loadAlignMeRight(): boolean {
  try {
    const v = localStorage.getItem(ALIGN_ME_KEY);
    if (v === '0') return false;
  } catch {
    // ignore
  }
  return true;
}

export function App() {
  const initial = useMemo(() => parseCurrentRoute(true), []);
  const cfg = useMemo(() => getRuntimePageConfig(), []);

  const [settings, setSettings] = useState<AppleUiSettings>(() => loadSettings());
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() => resolveTheme(settings.theme));
  const [user, setUser] = useState<NsUser | null>(() => cfg.user || null);
  const [categories, setCategories] = useState<NsCategory[]>(() => cfg.allCategory || []);

  const {
    unreadCounts,
    refreshUnread,
    decrementUnread,
    clearChannelUnread,
    syncFromConfig: syncUnreadFromConfig,
  } = useUnreadCounts({
    user,
    enabled: settings.enabled,
    pollSeconds: settings.pollUnreadSeconds,
    initialCounts: cfg.user?.unViewedCount,
  });

  const [readMap, setReadMap] = useState<Record<string, ReadRecord>>(() => loadReadMap());
  const [readingHistory, setReadingHistory] = useState<ReadingHistoryItem[]>(() => loadReadingHistory());
  const [officialBlockedNames, setOfficialBlockedNames] = useState<Set<string>>(() => new Set());

  // TG Client specific layout preferences
  const [listWidth, setListWidth] = useState<number>(() => loadListWidth());
  const [wallpaper, setWallpaper] = useState<TgWallpaperMode>(() => loadWallpaper());
  const [alignMeRight, setAlignMeRight] = useState<boolean>(() => loadAlignMeRight());
  const [focusMode, setFocusMode] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const rootElRef = useRef<HTMLDivElement>(null);
  const listWidthRef = useRef(listWidth);
  listWidthRef.current = listWidth;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [activeView, setActiveView] = useState<MainViewKind>(initial.mainView);
  const [memberQuery, setMemberQuery] = useState<string>(initial.memberQuery || '');
  const [rulingId, setRulingId] = useState<number | null>(initial.rulingId ?? null);

  // Native Telegram Inbox / DM folder state
  const [inboxMode, setInboxMode] = useState<boolean>(initial.inboxOpen);
  const [inboxTab, setInboxTab] = useState<'message' | 'reply' | 'atMe'>(
    initial.inboxOpen ? initial.inboxTab : 'message'
  );
  const [activeDmPeer, setActiveDmPeer] = useState<{ uid: number; name: string } | null>(
    initial.inboxPeerUid ? { uid: initial.inboxPeerUid, name: '' } : null
  );
  const [inboxRefreshSeq, setInboxRefreshSeq] = useState(0);

  // Initial SSR feed hydration
  const initialListParsed = useMemo(() => {
    if (
      !initial.tier3 &&
      initial.mainView === 'feed' &&
      initial.category !== 'hot' &&
      initial.category !== 'lottery' &&
      !initial.postId &&
      !initial.spaceUid &&
      !initial.inboxOpen &&
      !initial.newPostOpen &&
      !initial.assetTab
    ) {
      const parsed = parsePostListFromDoc(document);
      if (parsed.items.length > 0) {
        if (parsed.currentPage === 1) {
          seedFeedCache(
            initial.category,
            1,
            initial.sort,
            {
              ...parsed,
              rotateTopics: cfg.rotateTopics || [],
              categories: cfg.allCategory,
            },
            initial.searchQuery,
            initial.searchCategory
          );
        }
        return parsed;
      }
    }
    return null;
  }, [initial, cfg]);

  const initialFeedKey = makeFeedKey(initial.category, initial.sort, initial.searchQuery, initial.searchCategory);
  const [activeCategory, setActiveCategory] = useState<string>(initial.category);
  const [searchQuery, setSearchQuery] = useState<string>(initial.searchQuery || '');
  const [searchCategory, setSearchCategory] = useState<string>(initial.searchCategory || 'all');
  const [sort, setSort] = useState<SortMode>(initial.sort);
  const [loadedFeedKey, setLoadedFeedKey] = useState<string>(() => (initialListParsed ? initialFeedKey : ''));
  const [feedItems, setFeedItems] = useState<NsPostListItem[]>(() => initialListParsed?.items || []);
  const [rotateTopics, setRotateTopics] = useState<NsRotateTopic[]>(() => cfg.rotateTopics || []);
  const [feedPage, setFeedPage] = useState<number>(() => initialListParsed?.currentPage || 1);
  const [feedMaxPage, setFeedMaxPage] = useState<number>(() => initialListParsed?.maxPage || 1);
  const [feedLoading, setFeedLoading] = useState<boolean>(false);
  const [feedLoadingMore, setFeedLoadingMore] = useState<boolean>(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);

  const feedItemsRef = useRef<NsPostListItem[]>(feedItems);
  feedItemsRef.current = feedItems;
  const feedAbortRef = useRef<AbortController | null>(null);
  const loadMoreAbortRef = useRef<AbortController | null>(null);
  const feedReqIdRef = useRef(0);
  const loadMoreReqIdRef = useRef(0);
  const visibleFeedListRef = useRef<NsPostListItem[]>([]);

  // Hot Trends
  const [hotItems, setHotItems] = useState<NsHotPostItem[]>([]);
  const [hotSort, setHotSort] = useState<HotSortMode>('composite');
  const [hotTimeRange, setHotTimeRange] = useState<HotTimeRange>('24h');
  const [hotCategoryFilter, setHotCategoryFilter] = useState<string>('all');
  const [hotSampledCount, setHotSampledCount] = useState<number>(0);
  const [hotFetchedAt, setHotFetchedAt] = useState<number | null>(null);
  const [hotLoading, setHotLoading] = useState<boolean>(false);
  const [hotError, setHotError] = useState<string | null>(null);
  const [loadedHotKey, setLoadedHotKey] = useState<string>('');
  const hotAbortRef = useRef<AbortController | null>(null);
  const hotReqIdRef = useRef(0);

  // Active Chat Canvas Post & Overlay Sheets
  const [activePost, setActivePost] = useState<{
    postId: number;
    title?: string;
    floor?: number;
    commentId?: number;
    openSeq?: number;
  } | null>(initial.postId ? { postId: initial.postId, floor: initial.targetFloor } : null);
  const [feedScrollTopSeq, setFeedScrollTopSeq] = useState(0);

  const [spaceState, setSpaceState] = useState<{ uid: number | null; tab: SpaceTab }>({
    uid: initial.spaceUid,
    tab: initial.spaceTab,
  });
  const [assetTab, setAssetTab] = useState<AssetTab | null>(initial.assetTab);
  const [fansSubTab, setFansSubTab] = useState<'follow' | 'fans'>(initial.fansSubTab);
  const [newPostOpen, setNewPostOpen] = useState<boolean>(initial.newPostOpen);
  const [editDiscussionData, setEditDiscussionData] = useState<EditDiscussionPayload | null>(null);
  const [spotlightOpen, setSpotlightOpen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [settingsSection, setSettingsSection] = useState<'general' | 'nav' | 'report'>('general');
  const openSettings = useCallback((section: 'general' | 'nav' | 'report' = 'general') => {
    setSettingsSection(section);
    setSettingsOpen(true);
  }, []);
  const [transferState, setTransferState] = useState<{
    open: boolean;
    uid: number | null;
    name?: string;
    amount?: number;
    refId?: number;
  }>({ open: false, uid: null });
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number } | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const lastCanvasUrlRef = useRef<string>(
    initial.postId || initial.spaceUid || initial.inboxOpen || initial.assetTab || initial.newPostOpen
      ? '/'
      : `${location.pathname}${location.search}`
  );
  const initialPathnameRef = useRef<string>(location.pathname);
  const toastIdRef = useRef(1);
  const toastTimersRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    return () => {
      toastTimersRef.current.forEach((id) => window.clearTimeout(id));
      toastTimersRef.current.clear();
    };
  }, []);

  const pushToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'default') => {
      const id = toastIdRef.current++;
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      const t = window.setTimeout(() => {
        toastTimersRef.current.delete(t);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 2800);
      toastTimersRef.current.add(t);
    },
    []
  );

  const changeWallpaper = useCallback((mode: TgWallpaperMode) => {
    setWallpaper(mode);
    try {
      localStorage.setItem(WALLPAPER_KEY, mode);
    } catch {
      // ignore
    }
  }, []);

  const cycleWallpaper = useCallback(() => {
    setWallpaper((prev) => {
      const next: TgWallpaperMode =
        prev === 'pattern' ? 'gradient' : prev === 'gradient' ? 'solid' : 'pattern';
      try {
        localStorage.setItem(WALLPAPER_KEY, next);
      } catch {
        // ignore
      }
      pushToast(
        next === 'pattern' ? '聊天壁纸：经典图案' : next === 'gradient' ? '聊天壁纸：柔和渐变' : '聊天壁纸：纯净单色'
      );
      return next;
    });
  }, [pushToast]);

  const toggleAlignMeRight = useCallback((next: boolean) => {
    setAlignMeRight(next);
    try {
      localStorage.setItem(ALIGN_ME_KEY, next ? '1' : '0');
    } catch {
      // ignore
    }
  }, []);

  // Zero-rerender rAF drag-resize between ChatListPane and ChatCanvas
  const handleStartResize = useCallback((e: MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = listWidthRef.current;
    const rootEl = rootElRef.current;
    const listEl = rootEl?.querySelector<HTMLElement>('.tg-list-pane');
    const resizerEl = e.currentTarget as HTMLElement | null;

    rootEl?.classList.add('is-resizing');
    resizerEl?.classList.add('is-dragging');

    let latestW = startW;
    let rafId: number | null = null;

    const onMove = (ev: MouseEvent) => {
      latestW = Math.min(540, Math.max(300, Math.round(startW + (ev.clientX - startX))));
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        listEl?.style.setProperty('--tg-list-w', `${latestW}px`);
      });
    };
    const onUp = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rootEl?.classList.remove('is-resizing');
      resizerEl?.classList.remove('is-dragging');
      listEl?.style.setProperty('--tg-list-w', `${latestW}px`);
      listWidthRef.current = latestW;
      setListWidth(latestW);
      try {
        localStorage.setItem(LIST_WIDTH_KEY, String(latestW));
      } catch {
        // ignore
      }
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, []);

  const handleResetListWidth = useCallback(() => {
    setListWidth(380);
    try {
      localStorage.setItem(LIST_WIDTH_KEY, '380');
    } catch {
      // ignore
    }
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
    const onMirrorSync = () => {
      setListWidth(loadListWidth());
      setWallpaper(loadWallpaper());
      setAlignMeRight(loadAlignMeRight());
    };
    window.addEventListener('ns-ext:ls-mirror-sync', onMirrorSync);
    return () => window.removeEventListener('ns-ext:ls-mirror-sync', onMirrorSync);
  }, []);

  const updateUser = useCallback(
    (patch: Partial<NsUser>) => {
      setUser((prev) => {
        if (!prev) return prev;
        const ext = settingsRef.current.extendedLevelEnabled;
        const nextCoin = typeof patch.coin === 'number' ? patch.coin : prev.coin;
        const prevLv = computeLevelInfo(prev.coin, prev.rank, ext).displayLevel;
        const nextInfo = computeLevelInfo(nextCoin, patch.rank ?? prev.rank, ext);
        if (typeof patch.coin === 'number' && nextInfo.displayLevel > prevLv) {
          pushToast(`恭喜升级至 Lv${nextInfo.displayLevel}！`, 'success');
        }
        const merged = {
          ...prev,
          ...patch,
          rank: typeof patch.coin === 'number' ? nextInfo.officialLevel : (patch.rank ?? prev.rank),
        };
        seedFromCurrentUser(merged);
        return merged;
      });
    },
    [pushToast]
  );

  const handleRecordHistory = useCallback((item: Omit<ReadingHistoryItem, 'visitedAt'>) => {
    setReadingHistory(recordReadingHistory(item));
  }, []);

  const handleClearHistory = useCallback(() => {
    setReadingHistory(clearReadingHistory());
  }, []);

  // Sync HTML classes for Zero-FOUC & Tier 3
  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove(
      'ns-tg-tier3-setting',
      'ns-tg-tier3-invite',
      'ns-tg-tier3-lucky',
      'ns-tg-tier3-other'
    );
    if (!settings.enabled) {
      html.classList.remove('ns-tg-active', 'ns-tg-tier3', 'ns-tg-prepaint');
      applyNativeAdBlock(false);
      return;
    }
    if (initial.tier3) {
      html.classList.remove('ns-tg-active');
      html.classList.add('ns-tg-tier3');
      if (initial.tier3Kind) html.classList.add(`ns-tg-tier3-${initial.tier3Kind}`);
    } else {
      html.classList.remove('ns-tg-tier3');
      html.classList.add('ns-tg-active');
    }
    applyNativeAdBlock(settings.adBlockEnabled);
  }, [settings.enabled, settings.adBlockEnabled, initial.tier3, initial.tier3Kind]);

  useEffect(() => {
    configureCacheMode(Boolean(settings.lowMemoryMode));
  }, [settings.lowMemoryMode]);

  useEffect(() => {
    const apply = () => {
      const r = resolveTheme(settings.theme);
      setResolvedTheme(r);
      document.documentElement.setAttribute('data-ns-theme', r);
      if (initial.tier3 && settings.enabled) {
        document.body.classList.toggle('dark-layout', r === 'dark');
        document.body.classList.toggle('light-layout', r !== 'dark');
      }
    };
    apply();
    if (settings.theme !== 'auto') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [settings.theme, settings.enabled, initial.tier3]);

  useEffect(() => {
    const applyConfig = (fresh: typeof cfg) => {
      if (fresh.user) {
        setUser((prev) => (prev ? { ...prev, ...fresh.user } : fresh.user || null));
        if (fresh.user.unViewedCount) syncUnreadFromConfig(fresh.user.unViewedCount);
      }
      if (fresh.allCategory && fresh.allCategory.length > 0) setCategories(fresh.allCategory);
      if (fresh.rotateTopics && fresh.rotateTopics.length > 0) {
        setRotateTopics((prev) => (prev.length > 0 ? prev : fresh.rotateTopics || []));
      }
    };

    const unsub = subscribeFreshConfig(applyConfig);

    const hasInitialConfig = Boolean(cfg.pageType || cfg.user || (cfg.allCategory && cfg.allCategory.length > 0));
    const domSuggestsLoggedIn = Boolean(
      document.querySelector(
        '#nsk-right-panel-container .user-card, .user-head .Username, a[href="/notification"], a[href="/setting"], #user-setting-panel, .invite-panel'
      )
    );
    if (!cfg.user && (!hasInitialConfig || domSuggestsLoggedIn)) {
      void fetchRuntimePageConfigFallback().then((fresh) => {
        if (fresh) applyConfig(fresh);
      });
    }

    return unsub;
  }, [cfg, syncUnreadFromConfig]);

  useEffect(() => {
    if (user) seedFromCurrentUser(user);
  }, [user]);

  useAutoCheckin({
    user,
    enabled: settings.enabled,
    autoCheckinEnabled: settings.autoCheckinEnabled,
    mode: settings.autoCheckinMode,
    onUpdateUser: updateUser,
    onToast: pushToast,
  });

  useEffect(() => {
    if (!user) {
      setOfficialBlockedNames(new Set());
      return;
    }
    let cancelled = false;
    apiBlockList()
      .then((list) => {
        if (cancelled) return;
        const names = new Set<string>();
        for (const item of list) {
          const n = (item.block_member_name || item.member_name || item.name || '').trim().toLowerCase();
          if (n) names.add(n);
        }
        setOfficialBlockedNames(names);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user?.member_id]);

  // Feed loader
  const loadFeed = useCallback(
    async (
      cat: string,
      sortMode: SortMode,
      options?: { query?: string; searchCategory?: string; force?: boolean; pushUrl?: boolean }
    ) => {
      feedAbortRef.current?.abort();
      loadMoreAbortRef.current?.abort();
      const reqId = ++feedReqIdRef.current;
      loadMoreReqIdRef.current++;

      const q = options?.query ?? (cat === 'search' ? searchQuery : '');
      const sCat = options?.searchCategory ?? (cat === 'search' ? searchCategory : 'all');
      const nextKey = makeFeedKey(cat, sortMode, q, sCat);
      const url = buildFeedUrl(cat, 1, sortMode, q, sCat);
      lastCanvasUrlRef.current = url;
      if (options?.pushUrl && !initial.tier3) {
        history.pushState({ nsTg: true, type: 'feed', cat, sortMode, q, sCat }, '', url);
      }

      setFeedError(null);
      setSelectedIndex(-1);
      setFeedLoadingMore(false);

      if (!options?.force) {
        const cached =
          cat === 'lottery'
            ? peekCachedLotteryPage(1, sortMode)
            : peekCachedFeedPage(cat, 1, sortMode, q, sCat);
        if (cached) {
          setFeedItems(cached.items);
          if (cached.rotateTopics && cached.rotateTopics.length > 0) setRotateTopics(cached.rotateTopics);
          setFeedPage(cached.currentPage);
          setFeedMaxPage(cached.maxPage);
          if (cached.categories && cached.categories.length > 0) setCategories(cached.categories);
          setLoadedFeedKey(nextKey);
          setFeedLoading(false);
          return;
        }
      }

      setFeedItems([]);
      setFeedPage(1);
      setFeedMaxPage(1);
      setLoadedFeedKey('');
      setFeedLoading(true);

      const controller = new AbortController();
      feedAbortRef.current = controller;

      try {
        const res =
          cat === 'lottery'
            ? await fetchLotteryFeedPage(1, sortMode, { force: options?.force, signal: controller.signal })
            : await fetchFeedPage(cat, 1, sortMode, {
                searchQuery: q,
                searchCategory: sCat,
                force: options?.force,
                signal: controller.signal,
              });
        if (reqId !== feedReqIdRef.current) return;
        setFeedItems(res.items);
        if (res.rotateTopics && res.rotateTopics.length > 0) setRotateTopics(res.rotateTopics);
        setFeedPage(res.currentPage);
        setFeedMaxPage(res.maxPage);
        if (res.categories && res.categories.length > 0) setCategories(res.categories);
        setLoadedFeedKey(nextKey);
      } catch (e) {
        if (reqId !== feedReqIdRef.current || isAbortError(e)) return;
        setFeedError(e instanceof Error ? e.message : '加载失败');
      } finally {
        if (reqId === feedReqIdRef.current) setFeedLoading(false);
      }
    },
    [searchQuery, searchCategory, initial.tier3]
  );

  // Hot loader
  const loadHot = useCallback(
    async (
      cat: string,
      range: HotTimeRange,
      mode: HotSortMode,
      options?: { force?: boolean; pushUrl?: boolean }
    ) => {
      hotAbortRef.current?.abort();
      const reqId = ++hotReqIdRef.current;
      const effectiveMode: HotSortMode = mode === 'award' ? 'award' : 'composite';
      const hotKey = `${effectiveMode === 'award' ? 'award' : cat}|${range}`;
      lastCanvasUrlRef.current = '/#hot';
      if (options?.pushUrl && !initial.tier3) {
        history.pushState({ nsTg: true, type: 'feed', cat: 'hot' }, '', '/#hot');
      }
      setHotError(null);
      setSelectedIndex(-1);

      if (!options?.force) {
        const cached = peekCachedHotList(cat, range, effectiveMode);
        if (cached) {
          setHotItems(cached.items);
          setHotSampledCount(cached.sampledCount);
          setHotFetchedAt(cached.fetchedAt);
          if (cached.categories && cached.categories.length > 0) setCategories(cached.categories);
          setLoadedHotKey(hotKey);
          setHotLoading(false);
          return;
        }
      }

      setHotItems([]);
      setHotSampledCount(0);
      setLoadedHotKey('');
      setHotLoading(true);

      const controller = new AbortController();
      hotAbortRef.current = controller;

      try {
        const res = await fetchHotList({
          category: cat,
          timeRange: range,
          mode: effectiveMode,
          force: options?.force,
          signal: controller.signal,
        });
        if (reqId !== hotReqIdRef.current) return;
        setHotItems(res.items);
        setHotSampledCount(res.sampledCount);
        setHotFetchedAt(res.fetchedAt);
        if (res.categories && res.categories.length > 0) setCategories(res.categories);
        setLoadedHotKey(hotKey);
      } catch (e) {
        if (reqId !== hotReqIdRef.current || isAbortError(e)) return;
        setHotError(e instanceof Error ? e.message : '加载热榜失败');
      } finally {
        if (reqId === hotReqIdRef.current) setHotLoading(false);
      }
    },
    [initial.tier3]
  );

  // Initial feed load if landed on non-list route
  useEffect(() => {
    if (!initial.tier3 && initial.mainView === 'feed' && !initialListParsed && settings.enabled) {
      if (initial.category === 'hot') {
        void loadHot('all', '24h', 'composite');
      } else {
        void loadFeed(initial.category, initial.sort, {
          query: initial.searchQuery,
          searchCategory: initial.searchCategory,
        });
      }
    }
    return () => {
      feedAbortRef.current?.abort();
      loadMoreAbortRef.current?.abort();
      hotAbortRef.current?.abort();
    };
  }, []);

  // Quietly warm up welcome screen hot digest
  useEffect(() => {
    if (initial.tier3 || !settings.enabled) return;
    if (hotItems.length > 0 || rotateTopics.length > 0 || activeCategory === 'hot') return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const cached = peekCachedHotList('all', '24h', 'composite');
      if (cached && cached.items.length > 0) {
        setHotItems(cached.items);
        setHotSampledCount(cached.sampledCount);
        setHotFetchedAt(cached.fetchedAt);
        return;
      }
      fetchHotList({ category: 'all', timeRange: '24h', mode: 'composite' })
        .then((res) => {
          if (cancelled || res.items.length === 0) return;
          setHotItems((prev) => (prev.length > 0 ? prev : res.items));
          setHotSampledCount((prev) => (prev > 0 ? prev : res.sampledCount));
          setHotFetchedAt((prev) => prev ?? res.fetchedAt);
        })
        .catch(() => {});
    }, 650);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [initial.tier3, settings.enabled, hotItems.length, rotateTopics.length, activeCategory]);

  const loadMoreFeed = useCallback(async () => {
    if (feedLoading || feedLoadingMore || feedPage >= feedMaxPage) return;
    loadMoreAbortRef.current?.abort();
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;
    const nextPage = feedPage + 1;
    const moreId = ++loadMoreReqIdRef.current;
    const expectedFeedReq = feedReqIdRef.current;
    setFeedLoadingMore(true);
    try {
      const res =
        activeCategory === 'lottery'
          ? await fetchLotteryFeedPage(nextPage, sort, { signal: controller.signal })
          : await fetchFeedPage(activeCategory, nextPage, sort, {
              searchQuery,
              searchCategory,
              signal: controller.signal,
            });
      if (moreId !== loadMoreReqIdRef.current || expectedFeedReq !== feedReqIdRef.current) return;
      setFeedItems((prev) => {
        const seen = new Set(prev.map((p) => p.postId));
        const merged = [...prev];
        for (const it of res.items) {
          if (!seen.has(it.postId)) merged.push(it);
        }
        return merged;
      });
      setFeedPage(nextPage);
      setFeedMaxPage(res.maxPage);
    } catch (e) {
      if (moreId !== loadMoreReqIdRef.current || isAbortError(e)) return;
      pushToast(e instanceof Error ? e.message : '加载下一页失败', 'error');
    } finally {
      if (moreId === loadMoreReqIdRef.current) setFeedLoadingMore(false);
    }
  }, [feedLoading, feedLoadingMore, feedPage, feedMaxPage, activeCategory, sort, searchQuery, searchCategory, pushToast]);

  // Navigation handlers
  const handleSelectCategory = useCallback(
    (cat: string) => {
      if (initial.tier3) {
        location.href = getCategoryHref(cat);
        return;
      }
      setDrawerOpen(false);
      setFocusMode(false);
      setInboxMode(false);
      setActiveDmPeer(null);
      setActiveView('feed');
      setActiveCategory(cat);
      setSpaceState((s) => ({ ...s, uid: null }));
      setAssetTab(null);
      setFeedScrollTopSeq((n) => n + 1);
      if (cat === 'hot') {
        void loadHot(hotCategoryFilter, hotTimeRange, hotSort, { pushUrl: true });
      } else {
        void loadFeed(cat, sort, { pushUrl: true });
      }
    },
    [initial.tier3, sort, loadFeed, loadHot, hotCategoryFilter, hotTimeRange, hotSort]
  );

  const handleBrandRefresh = useCallback(() => {
    if (initial.tier3) {
      location.href = '/';
      return;
    }
    setDrawerOpen(false);
    setFocusMode(false);
    setInboxMode(false);
    setActiveDmPeer(null);
    setActiveView('feed');
    setActiveCategory('all');
    setActivePost(null);
    setSpaceState((s) => ({ ...s, uid: null }));
    setAssetTab(null);
    setNewPostOpen(false);
    setEditDiscussionData(null);
    setSpotlightOpen(false);
    setSettingsOpen(false);
    setFeedScrollTopSeq((n) => n + 1);
    invalidateCache('feed:');
    const shouldPush = location.pathname !== '/' || Boolean(location.hash);
    void loadFeed('all', sort, { force: true, pushUrl: shouldPush });
  }, [initial.tier3, sort, loadFeed]);

  const handleOpenInbox = useCallback(
    (tab: 'reply' | 'atMe' | 'message' = 'message', peerUid: number | null = null, peerName = '') => {
      setDrawerOpen(false);
      setFocusMode(false);
      setActiveView('feed');
      setInboxMode(true);
      setInboxTab(peerUid ? 'message' : tab);
      setSpaceState((s) => ({ ...s, uid: null }));
      setAssetTab(null);
      if (peerUid) {
        setActivePost(null);
        setActiveDmPeer({ uid: peerUid, name: peerName });
      } else if (tab === 'message') {
        setActivePost(null);
      }
      if (!initial.tier3) {
        const hash =
          tab === 'atMe'
            ? '#/atMe'
            : tab === 'message' || peerUid
              ? peerUid
                ? `#/message?mode=talk&to=${peerUid}`
                : '#/message'
              : '#/reply';
        history.pushState({ nsTg: true, type: 'inbox', tab, peerUid }, '', `/notification${hash}`);
      }
    },
    [initial.tier3]
  );

  const handleOpenInboxFolder = useCallback(() => {
    const smartTab: 'message' | 'reply' | 'atMe' =
      unreadCounts.message > 0
        ? 'message'
        : unreadCounts.reply > 0
          ? 'reply'
          : unreadCounts.atMe > 0
            ? 'atMe'
            : 'message';
    handleOpenInbox(smartTab, null);
  }, [unreadCounts, handleOpenInbox]);

  const handleChangeHotSort = useCallback(
    (nextMode: HotSortMode) => {
      const prevWasAward = hotSort === 'award';
      const nextIsAward = nextMode === 'award';
      setHotSort(nextMode);
      if (prevWasAward !== nextIsAward) void loadHot(hotCategoryFilter, hotTimeRange, nextMode);
    },
    [hotSort, hotCategoryFilter, hotTimeRange, loadHot]
  );

  const handleChangeHotTimeRange = useCallback(
    (nextRange: HotTimeRange) => {
      setHotTimeRange(nextRange);
      void loadHot(hotCategoryFilter, nextRange, hotSort);
    },
    [hotCategoryFilter, hotSort, loadHot]
  );

  const handleChangeHotCategory = useCallback(
    (nextCat: string) => {
      setHotCategoryFilter(nextCat);
      if (hotSort !== 'award') void loadHot(nextCat, hotTimeRange, hotSort);
    },
    [hotSort, hotTimeRange, loadHot]
  );

  const handleOpenCommunity = useCallback(
    (view: Exclude<MainViewKind, 'feed'>, query?: string) => {
      if (initial.tier3) {
        const target =
          view === 'members'
            ? query
              ? `/member?q=${encodeURIComponent(query)}`
              : '/member'
            : `/${view}`;
        location.href = target;
        return;
      }
      setDrawerOpen(false);
      setFocusMode(false);
      setInboxMode(false);
      setActiveDmPeer(null);
      setActiveView(view);
      setActivePost(null);
      setSpaceState((s) => ({ ...s, uid: null }));
      setAssetTab(null);
      if (view === 'members' && query !== undefined) setMemberQuery(query);
      if (view === 'ruling') setRulingId(null);
      const url =
        view === 'members'
          ? query
            ? `/member?q=${encodeURIComponent(query)}`
            : '/member'
          : `/${view}`;
      lastCanvasUrlRef.current = url;
      history.pushState({ nsTg: true, type: 'community', view, query }, '', url);
    },
    [initial.tier3]
  );

  const handleBackToFeed = useCallback(() => {
    setActiveView('feed');
    setInboxMode(false);
    const url = buildFeedUrl(activeCategory, 1, sort, searchQuery, searchCategory);
    lastCanvasUrlRef.current = url;
    if (!initial.tier3) history.pushState({ nsTg: true, type: 'feed' }, '', url);
    if (activeCategory === 'hot') {
      if (hotItems.length === 0) void loadHot(hotCategoryFilter, hotTimeRange, hotSort);
    } else if (feedItems.length === 0) {
      void loadFeed(activeCategory, sort, { query: searchQuery, searchCategory });
    }
  }, [
    activeCategory,
    sort,
    searchQuery,
    searchCategory,
    initial.tier3,
    feedItems.length,
    hotItems.length,
    hotCategoryFilter,
    hotTimeRange,
    hotSort,
    loadFeed,
    loadHot,
  ]);

  const handleChangeSort = useCallback(
    (nextSort: SortMode) => {
      setSort(nextSort);
      void loadFeed(activeCategory, nextSort, { query: searchQuery, searchCategory, pushUrl: true });
    },
    [activeCategory, searchQuery, searchCategory, loadFeed]
  );

  const handleSearchPosts = useCallback(
    (q: string, cat = 'all') => {
      const targetCat = cat || 'all';
      if (initial.tier3) {
        const params = new URLSearchParams({ q });
        if (targetCat !== 'all') params.set('category', targetCat);
        location.href = `/search?${params.toString()}`;
        return;
      }
      setDrawerOpen(false);
      setFocusMode(false);
      setInboxMode(false);
      setActiveDmPeer(null);
      setActiveView('feed');
      setSearchQuery(q);
      setSearchCategory(targetCat);
      setActiveCategory('search');
      setSpaceState((s) => ({ ...s, uid: null }));
      setAssetTab(null);
      void loadFeed('search', sort, { query: q, searchCategory: targetCat, pushUrl: true });
    },
    [initial.tier3, sort, loadFeed]
  );

  const handleChangeSearchCategory = useCallback(
    (nextCat: string) => {
      const targetCat = nextCat || 'all';
      setSearchCategory(targetCat);
      if (!searchQuery.trim()) return;
      void loadFeed('search', sort, { query: searchQuery, searchCategory: targetCat, pushUrl: true });
    },
    [searchQuery, sort, loadFeed]
  );

  const restoreCanvasUrlIfNeeded = useCallback(() => {
    if (initial.tier3) return;
    const p = location.pathname;
    if (
      p.startsWith('/post-') ||
      p.startsWith('/space/') ||
      p === '/notification' ||
      p === '/progress' ||
      p === '/credit' ||
      p.startsWith('/stardust') ||
      p === '/fans' ||
      p === '/board' ||
      p === '/new-discussion'
    ) {
      history.pushState({ nsTg: true, type: 'canvas' }, '', lastCanvasUrlRef.current || '/');
    }
  }, [initial.tier3]);

  const postOpenSeqRef = useRef(1);
  const handleOpenPost = useCallback(
    (postId: number, title?: string, floor?: number, commentId?: number) => {
      setActiveView('feed');
      setActiveDmPeer(null);
      setActivePost({ postId, title, floor, commentId, openSeq: ++postOpenSeqRef.current });
      const list = visibleFeedListRef.current;
      const idx = list.findIndex((it) => it.postId === postId);
      if (idx >= 0) setSelectedIndex(idx);
      if (!initial.tier3) {
        const page = floor && floor > 0 ? Math.floor((floor - 1) / 10) + 1 : 1;
        const hash = floor !== undefined ? `#${floor}` : '';
        history.pushState({ nsTg: true, type: 'post', postId, floor }, '', `/post-${postId}-${page}${hash}`);
      }
    },
    [initial.tier3]
  );

  const handleClosePost = useCallback(() => {
    setActivePost(null);
    setFocusMode(false);
    restoreCanvasUrlIfNeeded();
  }, [restoreCanvasUrlIfNeeded]);

  const handleOpenSpace = useCallback(
    (uid: number, tab: SpaceTab = 'discussions') => {
      setSpaceState({ uid, tab });
      if (!initial.tier3) {
        const hash = tab === 'discussions' ? '' : `#${tab}`;
        history.pushState({ nsTg: true, type: 'space', uid, tab }, '', `/space/${uid}${hash}`);
      }
    },
    [initial.tier3]
  );

  const handleCloseSpace = useCallback(() => {
    setSpaceState((s) => ({ ...s, uid: null }));
    restoreCanvasUrlIfNeeded();
  }, [restoreCanvasUrlIfNeeded]);

  const handleOpenAssets = useCallback(
    (tab: AssetTab, subFans?: 'follow' | 'fans') => {
      if (subFans) setFansSubTab(subFans);
      setAssetTab(tab);
      if (!initial.tier3) {
        const url =
          tab === 'progress'
            ? '/progress'
            : tab === 'credit'
              ? '/credit'
              : tab === 'stardust'
                ? `/stardust/list?member_id=${user?.member_id || ''}`
                : tab === 'fans'
                  ? `/fans?type=${subFans || fansSubTab}`
                  : '/board';
        history.pushState({ nsTg: true, type: 'assets', tab }, '', url);
      }
    },
    [initial.tier3, user?.member_id, fansSubTab]
  );

  const handleCloseAssets = useCallback(() => {
    setAssetTab(null);
    restoreCanvasUrlIfNeeded();
  }, [restoreCanvasUrlIfNeeded]);

  const handleOpenTransfer = useCallback(
    (uid: number | null = null, name?: string, amount?: number, refId?: number) => {
      if (!user) {
        pushToast('请先登录后再进行星辰转账', 'warning');
        return;
      }
      setTransferState({ open: true, uid, name, amount, refId });
    },
    [user, pushToast]
  );

  // Browser back / forward sync
  useEffect(() => {
    const onPop = () => {
      if (initial.tier3) {
        if (location.pathname !== initialPathnameRef.current) location.reload();
        return;
      }
      const r = parseCurrentRoute(false);
      if (r.tier3) {
        location.reload();
        return;
      }
      setActiveView(r.mainView);
      if (r.memberQuery !== undefined) setMemberQuery(r.memberQuery);
      if (r.rulingId !== undefined) setRulingId(r.rulingId);

      setActivePost(r.postId ? { postId: r.postId, floor: r.targetFloor } : null);
      setSpaceState({ uid: r.spaceUid, tab: r.spaceTab });
      setInboxMode(r.inboxOpen);
      if (r.inboxOpen) {
        setInboxTab(r.inboxTab);
        setActiveDmPeer(r.inboxPeerUid ? { uid: r.inboxPeerUid, name: '' } : null);
      } else {
        setActiveDmPeer(null);
      }
      setAssetTab(r.assetTab);
      setFansSubTab(r.fansSubTab);
      setNewPostOpen(r.newPostOpen);

      if (r.mainView === 'feed' && !r.postId && !r.spaceUid && !r.inboxOpen && !r.assetTab) {
        const nextSCat = r.searchCategory || 'all';
        if (
          r.category !== activeCategory ||
          r.sort !== sort ||
          (r.searchQuery || '') !== searchQuery ||
          nextSCat !== searchCategory
        ) {
          setActiveCategory(r.category);
          setSort(r.sort);
          setSearchQuery(r.searchQuery || '');
          setSearchCategory(nextSCat);
          if (r.category === 'hot') void loadHot(hotCategoryFilter, hotTimeRange, hotSort);
          else void loadFeed(r.category, r.sort, { query: r.searchQuery, searchCategory: nextSCat });
        }
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [activeCategory, sort, searchQuery, searchCategory, loadFeed, loadHot, hotCategoryFilter, hotTimeRange, hotSort]);

  const handleVisibleListChange = useCallback((visible: NsPostListItem[]) => {
    visibleFeedListRef.current = visible;
    setSelectedIndex((idx) => (idx >= visible.length ? visible.length - 1 : idx));
  }, []);

  const navFeedList = useMemo<NsPostListItem[]>(() => {
    if (activeCategory === 'hot') {
      return sortHotItems(hotItems, hotSort, hotCategoryFilter, hotTimeRange);
    }
    return feedItems;
  }, [activeCategory, hotItems, hotSort, hotCategoryFilter, hotTimeRange, feedItems]);

  const activePostIndex = useMemo(() => {
    if (!activePost) return -1;
    const list = visibleFeedListRef.current.length > 0 ? visibleFeedListRef.current : navFeedList;
    return list.findIndex((it) => it.postId === activePost.postId);
  }, [activePost, navFeedList]);

  // Global keyboard shortcuts
  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandlerRef.current = (e: KeyboardEvent) => {
    if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      updateSettings({ enabled: !settings.enabled });
      pushToast(settings.enabled ? '已切换回原版 NodeSeek' : '已开启 NodeSeek TG 客户端');
      return;
    }

    if (!settings.enabled) return;

    const tag = (e.target as HTMLElement | null)?.tagName || '';
    const isTyping =
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      Boolean((e.target as HTMLElement | null)?.isContentEditable);

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      setSpotlightOpen((v) => !v);
      return;
    }

    if (!isTyping && e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      setSpotlightOpen(true);
      return;
    }

    if (e.key === 'Escape') {
      if (lightbox) setLightbox(null);
      else if (transferState.open) setTransferState((s) => ({ ...s, open: false }));
      else if (spotlightOpen) setSpotlightOpen(false);
      else if (settingsOpen) setSettingsOpen(false);
      else if (newPostOpen) {
        setNewPostOpen(false);
        setEditDiscussionData(null);
        restoreCanvasUrlIfNeeded();
      } else if (spaceState.uid !== null) handleCloseSpace();
      else if (assetTab !== null) handleCloseAssets();
      else if (drawerOpen) setDrawerOpen(false);
      else if (focusMode) setFocusMode(false);
      else if (activeDmPeer) setActiveDmPeer(null);
      else if (activePost) handleClosePost();
      return;
    }

    if (
      isTyping ||
      activeView !== 'feed' ||
      inboxMode ||
      spotlightOpen ||
      settingsOpen ||
      transferState.open ||
      newPostOpen ||
      spaceState.uid !== null ||
      assetTab !== null ||
      drawerOpen
    ) {
      return;
    }

    const activeList = visibleFeedListRef.current.length > 0 ? visibleFeedListRef.current : navFeedList;

    if (e.key === 'j' || e.key === 'J') {
      e.preventDefault();
      if (activeList.length > 0) {
        const nextIdx = Math.min(activeList.length - 1, selectedIndex + 1);
        setSelectedIndex(nextIdx);
        if (activePost && activeList[nextIdx]) {
          handleOpenPost(activeList[nextIdx].postId, activeList[nextIdx].title);
        }
      }
    } else if (e.key === 'k' || e.key === 'K') {
      e.preventDefault();
      if (activeList.length > 0) {
        const nextIdx = Math.max(0, selectedIndex <= 0 ? 0 : selectedIndex - 1);
        setSelectedIndex(nextIdx);
        if (activePost && activeList[nextIdx]) {
          handleOpenPost(activeList[nextIdx].postId, activeList[nextIdx].title);
        }
      }
    } else if (!activePost && e.key === 'Enter' && selectedIndex >= 0 && activeList[selectedIndex]) {
      e.preventDefault();
      const item = activeList[selectedIndex];
      handleOpenPost(item.postId, item.title);
    } else if (!activePost && (e.key === 'f' || e.key === 'F') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      setSpotlightOpen(true);
    } else if (!activePost && (e.key === 'h' || e.key === 'H') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      handleSelectCategory('hot');
    } else if (!activePost && (e.key === 'l' || e.key === 'L') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      handleSelectCategory('lottery');
    } else if (!activePost && (e.key === 'r' || e.key === 'R') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      if (activeCategory === 'hot') {
        invalidateCache('hot:');
        void loadHot(hotCategoryFilter, hotTimeRange, hotSort, { force: true });
      } else {
        invalidateCache('feed:');
        void loadFeed(activeCategory, sort, { query: searchQuery, searchCategory, force: true });
      }
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleMarkRead = useCallback((postId: number, commentsCount: number) => {
    const feedMatch = feedItemsRef.current.find((it) => it.postId === postId);
    const bestCount = Math.max(commentsCount, feedMatch?.commentsCount || 0);
    setReadMap(markPostRead(postId, bestCount));
  }, []);

  const handleBlockUserLocal = useCallback(
    (username: string) => {
      if (settings.blockedUsersLocal.some((u) => u.toLowerCase() === username.toLowerCase())) return;
      updateSettings({ blockedUsersLocal: [...settings.blockedUsersLocal, username] });
      pushToast(`已屏蔽「${username}」的帖子`, 'success');
    },
    [settings.blockedUsersLocal, updateSettings, pushToast]
  );

  // Floating restore pill when TG theme is disabled
  if (!settings.enabled) {
    return (
      <div
        id="ns-tg-root"
        data-theme={resolvedTheme}
        style={{
          position: 'fixed',
          inset: 'auto 18px 18px auto',
          width: 'auto',
          height: 'auto',
          background: 'transparent',
          overflow: 'visible',
          zIndex: 99990,
        }}
      >
        <button
          type="button"
          class="tg-btn is-primary"
          style={{
            height: '38px',
            padding: '0 16px',
            borderRadius: '999px',
            boxShadow: '0 8px 24px rgba(51, 144, 236, 0.36)',
          }}
          onClick={() => {
            updateSettings({ enabled: true });
            pushToast('已切回 NodeSeek TG 客户端', 'success');
          }}
          title="快捷键 Alt+Shift+O"
        >
          <IconPaperPlane size={15} />
          <span>切回 NodeSeek TG</span>
        </button>
        <ToastStack toasts={toasts} />
      </div>
    );
  }

  const currentFeedKey = makeFeedKey(activeCategory, sort, searchQuery, searchCategory);
  const currentHotKey = `${hotSort === 'award' ? 'award' : hotCategoryFilter}|${hotTimeRange}`;
  const isHotCategory = activeCategory === 'hot';
  const feedIsStale = isHotCategory
    ? hotLoading || (loadedHotKey !== currentHotKey && !hotError)
    : feedLoading || (loadedFeedKey !== currentFeedKey && !feedError);
  const tier3Label =
    initial.tier3Kind === 'setting'
      ? '账号设置'
      : initial.tier3Kind === 'invite'
        ? '邀请好友'
        : initial.tier3Kind === 'lucky'
          ? '幸运抽奖'
          : undefined;

  const hideList = focusMode || activeView !== 'feed';
  const hasRightActive = Boolean(activePost || activeDmPeer || activeView !== 'feed');
  const postNavList = visibleFeedListRef.current.length > 0 ? visibleFeedListRef.current : navFeedList;

  return (
    <div
      ref={rootElRef}
      id="ns-tg-root"
      data-ns-theme-root
      data-theme={resolvedTheme}
      class={[
        initial.tier3 ? 'is-tier3-bar' : '',
        settings.lowMemoryMode ? 'is-low-memory' : '',
        hasRightActive ? 'has-active-canvas' : '',
        activeView !== 'feed' ? 'has-community-view' : '',
      ]
        .filter(Boolean)
        .join(' ') || undefined}
    >
      {initial.tier3 ? (
        <Tier3TgBar
          tier3Label={tier3Label}
          user={user}
          settings={settings}
          onOpenSpotlight={() => setSpotlightOpen(true)}
          onOpenSettings={openSettings}
          onChangeTheme={(theme) => updateSettings({ theme })}
          onToggleOriginal={() => updateSettings({ enabled: false })}
        />
      ) : (
        <div class="tg-shell">
          {/* Column 1: Vertical Telegram Folder Rail & Slide-Over Drawer */}
          <TgFolderRail
            activeView={activeView}
            activeCategory={activeCategory}
            inboxMode={inboxMode}
            categories={categories}
            user={user}
            unreadTotal={unreadCounts.all}
            settings={settings}
            drawerOpen={drawerOpen}
            onOpenDrawer={() => setDrawerOpen(true)}
            onCloseDrawer={() => setDrawerOpen(false)}
            onClickBrand={handleBrandRefresh}
            onSelectCategory={handleSelectCategory}
            onOpenInboxFolder={handleOpenInboxFolder}
            onOpenCommunity={handleOpenCommunity}
            onOpenSpotlight={() => setSpotlightOpen(true)}
            onOpenNewPost={() => {
              setEditDiscussionData(null);
              setNewPostOpen(true);
            }}
            onOpenSpace={handleOpenSpace}
            onOpenAssets={handleOpenAssets}
            onOpenTransfer={() => handleOpenTransfer(null)}
            onOpenSettings={openSettings}
            onChangeTheme={(theme) => updateSettings({ theme })}
            onToggleOriginal={() => updateSettings({ enabled: false })}
            onUpdateUser={updateUser}
            onToast={pushToast}
          />

          {/* Column 2: Telegram Chat-Style Discussion / Inbox List Pane */}
          <TgChatListPane
            width={listWidth}
            hidden={hideList}
            inboxMode={inboxMode}
            inboxTab={inboxTab}
            activeDmPeerUid={activeDmPeer?.uid ?? null}
            inboxRefreshSeq={inboxRefreshSeq}
            unreadCounts={unreadCounts}
            user={user}
            activeCategory={activeCategory}
            categories={categories}
            searchQuery={searchQuery}
            searchCategory={searchCategory}
            items={feedItems}
            hotItems={hotItems}
            hotSort={hotSort}
            hotTimeRange={hotTimeRange}
            hotCategoryFilter={hotCategoryFilter}
            hotSampledCount={hotSampledCount}
            hotFetchedAt={hotFetchedAt}
            loading={isHotCategory ? hotLoading || feedIsStale : feedLoading || feedIsStale}
            loadingMore={feedLoadingMore}
            hasMore={!isHotCategory && feedPage < feedMaxPage}
            error={isHotCategory ? hotError : feedError}
            sort={sort}
            selectedIndex={selectedIndex}
            activePostId={activePost?.postId ?? null}
            readMap={readMap}
            officialBlockedNames={officialBlockedNames}
            settings={settings}
            scrollTopSeq={feedScrollTopSeq}
            onOpenDrawer={() => setDrawerOpen(true)}
            onChangeInboxTab={(tab) => {
              setInboxTab(tab);
              if (tab !== 'message') setActiveDmPeer(null);
            }}
            onSelectDmPeer={(peerUid, peerName) => {
              setActivePost(null);
              setActiveDmPeer({ uid: peerUid, name: peerName });
              if (!initial.tier3) {
                history.pushState(
                  { nsTg: true, type: 'inbox', tab: 'message', peerUid },
                  '',
                  `/notification#/message?mode=talk&to=${peerUid}`
                );
              }
            }}
            onRefreshUnread={refreshUnread}
            onDecrementUnread={decrementUnread}
            onClearChannelUnread={clearChannelUnread}
            onChangeSort={handleChangeSort}
            onChangeSearchCategory={handleChangeSearchCategory}
            onChangeHotSort={handleChangeHotSort}
            onChangeHotTimeRange={handleChangeHotTimeRange}
            onChangeHotCategory={handleChangeHotCategory}
            onRefresh={() => {
              if (isHotCategory) {
                invalidateCache('hot:');
                void loadHot(hotCategoryFilter, hotTimeRange, hotSort, { force: true });
              } else {
                invalidateCache('feed:');
                void loadFeed(activeCategory, sort, {
                  query: searchQuery,
                  searchCategory,
                  force: true,
                });
              }
            }}
            onLoadMore={loadMoreFeed}
            onVisibleItemsChange={handleVisibleListChange}
            onSearchPosts={handleSearchPosts}
            onOpenSpotlight={() => setSpotlightOpen(true)}
            onOpenNewPost={() => {
              setEditDiscussionData(null);
              setNewPostOpen(true);
            }}
            onOpenPost={handleOpenPost}
            onOpenSpace={(uid) => handleOpenSpace(uid)}
            onSelectCategory={handleSelectCategory}
            onUpdateSettings={updateSettings}
            onOpenSettings={() => openSettings('general')}
            onToast={pushToast}
          />

          {/* Resizer */}
          {!hideList && (
            <div
              class="tg-resizer"
              role="separator"
              aria-orientation="vertical"
              aria-label="拖动调整聊天列表宽度"
              title="拖动调整宽度，双击恢复默认"
              onMouseDown={handleStartResize}
              onDblClick={handleResetListWidth}
            />
          )}

          {/* Column 3: Telegram Wallpaper Chat Canvas / DM Canvas / Community / Welcome */}
          <main class="tg-stage-pane" aria-label="聊天内容区">
            {activeView !== 'feed' ? (
              <CommunityView
                view={activeView}
                initialQuery={memberQuery}
                initialRulingId={rulingId}
                categories={categories}
                user={user}
                extendedLevelEnabled={settings.extendedLevelEnabled}
                onChangeView={handleOpenCommunity}
                onBackToFeed={handleBackToFeed}
                onOpenPost={handleOpenPost}
                onOpenSpace={(uid) => handleOpenSpace(uid)}
                onMessageUser={(uid) => handleOpenInbox('message', uid)}
                onTransferUser={(uid, name) => handleOpenTransfer(uid, name)}
                onOpenAssets={handleOpenAssets}
                onToast={pushToast}
              />
            ) : activeDmPeer ? (
              <TgDmCanvas
                peerUid={activeDmPeer.uid}
                initialPeerName={activeDmPeer.name}
                wallpaper={wallpaper}
                user={user}
                settings={settings}
                onClose={() => {
                  setActiveDmPeer(null);
                  restoreCanvasUrlIfNeeded();
                }}
                onCycleWallpaper={cycleWallpaper}
                onOpenSpace={(uid) => handleOpenSpace(uid)}
                onOpenPost={handleOpenPost}
                onOpenLightbox={(images, index) => setLightbox({ images, index })}
                onRefreshUnread={refreshUnread}
                onDecrementUnread={decrementUnread}
                onMessageSent={() => setInboxRefreshSeq((n) => n + 1)}
                onSaveNodeImageKey={(key) => updateSettings({ nodeImageApiKey: key })}
                onToast={pushToast}
              />
            ) : activePost ? (
              <TgChatCanvas
                postId={activePost.postId}
                wallpaper={wallpaper}
                alignMeRight={alignMeRight}
                focusMode={focusMode}
                onToggleFocus={() => setFocusMode((v) => !v)}
                onCycleWallpaper={cycleWallpaper}
                initialTitle={activePost.title}
                targetFloor={activePost.floor}
                targetCommentId={activePost.commentId}
                openSeq={activePost.openSeq}
                user={user}
                settings={settings}
                canPrev={activePostIndex > 0}
                canNext={activePostIndex >= 0 && activePostIndex < postNavList.length - 1}
                onPrevPost={() => {
                  if (activePostIndex > 0) {
                    const p = postNavList[activePostIndex - 1];
                    handleOpenPost(p.postId, p.title);
                  }
                }}
                onNextPost={() => {
                  if (activePostIndex >= 0 && activePostIndex < postNavList.length - 1) {
                    const p = postNavList[activePostIndex + 1];
                    handleOpenPost(p.postId, p.title);
                  }
                }}
                onClose={handleClosePost}
                onOpenPost={handleOpenPost}
                onOpenSpace={handleOpenSpace}
                onSelectCategory={handleSelectCategory}
                onOpenCommunity={handleOpenCommunity}
                onOpenAssets={handleOpenAssets}
                onOpenInbox={(tab, peerUid) => handleOpenInbox(tab, peerUid)}
                onOpenTransfer={handleOpenTransfer}
                onEditDiscussion={(post: NsPostDetail, opComment: NsCommentItem) => {
                  setEditDiscussionData({ post, opComment });
                  setNewPostOpen(true);
                }}
                onOpenLightbox={(images, index) => setLightbox({ images, index })}
                onMarkRead={handleMarkRead}
                onRecordHistory={handleRecordHistory}
                onSaveNodeImageKey={(key) => updateSettings({ nodeImageApiKey: key })}
                onUpdateUser={updateUser}
                onBlockUser={handleBlockUserLocal}
                onToast={pushToast}
              />
            ) : (
              <TgWelcomeCanvas
                user={user}
                extendedLevelEnabled={settings.extendedLevelEnabled}
                wallpaper={wallpaper}
                hotItems={hotItems}
                rotateTopics={rotateTopics}
                readingHistory={readingHistory}
                onCycleWallpaper={cycleWallpaper}
                onOpenNewPost={() => {
                  setEditDiscussionData(null);
                  setNewPostOpen(true);
                }}
                onOpenSpotlight={() => setSpotlightOpen(true)}
                onOpenPost={handleOpenPost}
                onOpenSpace={handleOpenSpace}
                onOpenAssets={handleOpenAssets}
                onOpenCommunity={handleOpenCommunity}
                onSelectCategory={handleSelectCategory}
                onClearHistory={handleClearHistory}
                onUpdateUser={updateUser}
                onToast={pushToast}
              />
            )}
          </main>
        </div>
      )}

      {/* Docked Overlay Sheets & Modals */}
      {spaceState.uid !== null && (
        <SpaceSheet
          uid={spaceState.uid}
          initialTab={spaceState.tab}
          me={user}
          extendedLevelEnabled={settings.extendedLevelEnabled}
          onClose={handleCloseSpace}
          onOpenPost={handleOpenPost}
          onOpenLightbox={(images, index) => setLightbox({ images, index })}
          onMessageUser={(uid) => {
            setSpaceState((s) => ({ ...s, uid: null }));
            handleOpenInbox('message', uid);
          }}
          onTransferUser={(uid, name) => handleOpenTransfer(uid, name)}
          onOpenAssets={(tab) => {
            setSpaceState((s) => ({ ...s, uid: null }));
            handleOpenAssets(tab);
          }}
          onToast={pushToast}
        />
      )}

      {assetTab !== null && (
        <AssetsSheet
          tab={assetTab}
          initialFansType={fansSubTab}
          user={user}
          extendedLevelEnabled={settings.extendedLevelEnabled}
          onChangeTab={(tab) => handleOpenAssets(tab)}
          onClose={handleCloseAssets}
          onOpenSpace={(uid) => handleOpenSpace(uid)}
          onMessageUser={(uid) => {
            setAssetTab(null);
            handleOpenInbox('message', uid);
          }}
          onOpenTransfer={handleOpenTransfer}
          onUpdateUser={updateUser}
          onToast={pushToast}
        />
      )}

      {newPostOpen && (
        <NewPostModal
          open={newPostOpen}
          editData={editDiscussionData}
          categories={categories}
          user={user}
          defaultCategory={activeCategory}
          settings={settings}
          onClose={() => {
            setNewPostOpen(false);
            setEditDiscussionData(null);
            restoreCanvasUrlIfNeeded();
          }}
          onSuccess={(pid) => {
            if (pid) {
              handleOpenPost(pid);
            } else if (!initial.tier3 && activeView === 'feed') {
              if (isHotCategory) void loadHot(hotCategoryFilter, hotTimeRange, hotSort, { force: true });
              else void loadFeed(activeCategory, sort, { force: true });
            }
          }}
          onSaveNodeImageKey={(key) => updateSettings({ nodeImageApiKey: key })}
          onToast={pushToast}
        />
      )}

      {spotlightOpen && (
        <Spotlight
          open={spotlightOpen}
          activeCategory={activeCategory}
          initialSearchCategory={activeCategory === 'search' ? searchCategory : 'all'}
          categories={categories}
          feedItems={feedItems}
          hotItems={hotItems}
          readingHistory={readingHistory}
          user={user}
          settings={settings}
          isTier3={initial.tier3}
          onClose={() => setSpotlightOpen(false)}
          onSearchPosts={handleSearchPosts}
          onOpenPost={handleOpenPost}
          onSelectCategory={handleSelectCategory}
          onOpenCommunity={handleOpenCommunity}
          onOpenSpace={handleOpenSpace}
          onOpenInbox={handleOpenInboxFolder}
          onOpenNewPost={() => {
            setEditDiscussionData(null);
            setNewPostOpen(true);
          }}
          onOpenAssets={handleOpenAssets}
          onOpenTransfer={handleOpenTransfer}
          onOpenSettings={openSettings}
          onChangeTheme={(theme) => updateSettings({ theme })}
          onToggleSetting={updateSettings}
          onToggleOriginal={() => updateSettings({ enabled: false })}
          onUpdateUser={updateUser}
          onClearHistory={handleClearHistory}
          onToast={pushToast}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          open={settingsOpen}
          initialSection={settingsSection}
          categories={categories}
          isAdmin={user?.isAdmin}
          settings={settings}
          wallpaper={wallpaper}
          alignMeRight={alignMeRight}
          officialBlockedCount={officialBlockedNames.size}
          readingHistoryCount={readingHistory.length}
          onClose={() => setSettingsOpen(false)}
          onUpdateSettings={updateSettings}
          onChangeWallpaper={changeWallpaper}
          onToggleAlignMeRight={toggleAlignMeRight}
          onClearHistory={handleClearHistory}
          onToast={pushToast}
        />
      )}

      {transferState.open && (
        <StardustTransferModal
          open={transferState.open}
          initialUid={transferState.uid}
          initialName={transferState.name}
          initialAmount={transferState.amount}
          initialRefId={transferState.refId}
          user={user}
          onClose={() => setTransferState((s) => ({ ...s, open: false }))}
          onUpdateUser={updateUser}
          onToast={pushToast}
        />
      )}

      {lightbox && (
        <Lightbox
          images={lightbox.images}
          index={lightbox.index}
          onChangeIndex={(index) => setLightbox((prev) => (prev ? { ...prev, index } : null))}
          onClose={() => setLightbox(null)}
        />
      )}

      <ToastStack toasts={toasts} />
    </div>
  );
}
