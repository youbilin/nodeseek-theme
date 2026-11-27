import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  AppleUiSettings,
  HotSortMode,
  HotTimeRange,
  MainViewKind,
  NsCategory,
  NsCommentItem,
  NsHotPostItem,
  NsPostDetail,
  NsPostListItem,
  NsRotateTopic,
  NsUnreadCounts,
  NsUser,
  ReadingHistoryItem,
  SortMode,
  SpaceTab,
  ThemeMode,
  ToastMessage,
} from './types/nodeseek';
import {
  apiBlockList,
  apiUnreadCount,
  buildFeedUrl,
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
} from './services/nodeseek-api';
import { seedFromCurrentUser } from './services/user-badges';
import { applyNativeAdBlock } from './services/filters';
import {
  clearReadingHistory,
  loadReadMap,
  loadReadingHistory,
  loadSettings,
  markPostRead,
  recordReadingHistory,
  saveSettings,
  type ReadRecord,
} from './services/storage';
import { computeLevelInfo } from './utils/level';
import { TopBar, type AssetTab } from './components/TopBar';
import { FeedView } from './components/FeedView';
import { CommunityView } from './components/CommunityView';
import { PostSheet } from './components/PostSheet';
import { NewPostModal, type EditDiscussionPayload } from './components/NewPostModal';
import { Spotlight } from './components/Spotlight';
import { SettingsModal } from './components/SettingsModal';
import { InboxSheet } from './components/InboxSheet';
import { SpaceSheet } from './components/SpaceSheet';
import { AssetsSheet } from './components/AssetsSheet';
import { StardustTransferModal } from './components/StardustTransferModal';
import { Lightbox } from './components/Lightbox';
import { ToastStack } from './components/Toast';
import { IconSparkles } from './components/Icons';

interface InitialRoute {
  tier3: boolean;
  tier3Kind?: 'setting' | 'invite' | 'lucky' | 'other';
  mainView: MainViewKind;
  category: string;
  searchQuery?: string;
  searchCategory?: string;
  memberQuery?: string;
  rulingId?: number | null;
  sort: SortMode;
  postId: number | null;
  targetFloor?: number;
  spaceUid: number | null;
  spaceTab: SpaceTab;
  inboxOpen: boolean;
  inboxTab: 'reply' | 'atMe' | 'message';
  inboxPeerUid: number | null;
  newPostOpen: boolean;
  assetTab: AssetTab | null;
  fansSubTab: 'follow' | 'fans';
}

const TIER3_PREFIXES = ['/setting', '/invite', '/lucky'];

const SHELL_PAGE_TYPES = new Set([
  'list',
  'post',
  'search',
  'space',
  'notification',
  'new-discussion',
  'progress',
  'credit',
  'stardust-list',
  'fans',
  'board',
  'ruling',
  'providers',
  'friends',
  'findUser',
  'award',
  'category',
]);

function parseSpaceTab(hash: string): SpaceTab {
  if (hash.includes('comments')) return 'comments';
  if (hash.includes('collections')) return 'collections';
  return 'discussions';
}

function parseCurrentRoute(checkPageType = false): InitialRoute {
  const path = location.pathname;
  const search = new URLSearchParams(location.search);
  const hash = location.hash || '';
  const sort: SortMode = search.get('sortBy') === 'postTime' ? 'postTime' : 'replyTime';

  const base: InitialRoute = {
    tier3: false,
    mainView: 'feed',
    category: 'all',
    sort,
    postId: null,
    spaceUid: null,
    spaceTab: 'discussions',
    inboxOpen: false,
    inboxTab: 'reply',
    inboxPeerUid: null,
    newPostOpen: false,
    assetTab: null,
    fansSubTab: 'follow',
  };

  if (TIER3_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) {
    const kind = path.startsWith('/setting')
      ? 'setting'
      : path.startsWith('/invite')
        ? 'invite'
        : path.startsWith('/lucky')
          ? 'lucky'
          : 'other';
    return { ...base, tier3: true, tier3Kind: kind };
  }

  if (path === '/ruling' || path.startsWith('/ruling/')) {
    const idMatch = /\/id-(\d+)/.exec(hash);
    return {
      ...base,
      mainView: 'ruling',
      rulingId: idMatch ? parseInt(idMatch[1], 10) : null,
    };
  }
  if (path === '/providers' || path.startsWith('/providers/')) {
    return { ...base, mainView: 'providers' };
  }
  if (path === '/friends' || path.startsWith('/friends/')) {
    return { ...base, mainView: 'friends' };
  }
  if (path === '/member' || path.startsWith('/member/')) {
    return { ...base, mainView: 'members', memberQuery: search.get('q') || '' };
  }

  const postMatch = /^\/post-(\d+)-(\d+)/.exec(path);
  if (postMatch) {
    const floorMatch = /^#(\d+)/.exec(hash);
    return {
      ...base,
      postId: parseInt(postMatch[1], 10),
      targetFloor: floorMatch ? parseInt(floorMatch[1], 10) : undefined,
    };
  }

  const catMatch = /^\/categories\/([^/]+)/.exec(path);
  if (catMatch) return { ...base, category: catMatch[1] };

  if (path === '/award' || path.startsWith('/award/')) return { ...base, category: 'award' };

  if (path === '/search') {
    return {
      ...base,
      category: 'search',
      searchQuery: search.get('q') || '',
      searchCategory: search.get('category') || 'all',
    };
  }

  const spaceMatch = /^\/space\/(\d+)/.exec(path);
  if (spaceMatch) {
    return { ...base, spaceUid: parseInt(spaceMatch[1], 10), spaceTab: parseSpaceTab(hash) };
  }

  if (path === '/notification') {
    let inboxTab: 'reply' | 'atMe' | 'message' = 'reply';
    let inboxPeerUid: number | null = null;
    if (hash.includes('/atMe')) inboxTab = 'atMe';
    else if (hash.includes('/message')) {
      inboxTab = 'message';
      const toMatch = /[?&]to=(\d+)/.exec(hash);
      if (toMatch) inboxPeerUid = parseInt(toMatch[1], 10);
    }
    return { ...base, inboxOpen: true, inboxTab, inboxPeerUid };
  }

  if (path === '/new-discussion') return { ...base, newPostOpen: true };
  if (path === '/progress') return { ...base, assetTab: 'progress' };
  if (path === '/credit') return { ...base, assetTab: 'credit' };
  if (path.startsWith('/stardust')) return { ...base, assetTab: 'stardust' };
  if (path === '/fans') {
    return {
      ...base,
      assetTab: 'fans',
      fansSubTab: search.get('type') === 'fans' ? 'fans' : 'follow',
    };
  }
  if (path === '/board') return { ...base, assetTab: 'board' };

  if (path === '/' && hash === '#hot') {
    return { ...base, category: 'hot' };
  }
  if (path === '/' && hash === '#lottery') {
    return { ...base, category: 'lottery' };
  }

  if (path === '/' || /^\/page-\d+/.test(path)) {
    return base;
  }

  // Safety net: any unknown NodeSeek page automatically falls back to Unified Tier 3 instead of being clobbered
  if (checkPageType) {
    const pt = getRuntimePageConfig().pageType;
    if (pt && !SHELL_PAGE_TYPES.has(pt)) {
      return { ...base, tier3: true, tier3Kind: 'other' };
    }
    if (!document.querySelector('ul.post-list') && path !== '/') {
      return { ...base, tier3: true, tier3Kind: 'other' };
    }
  }

  return base;
}

function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function makeFeedKey(category: string, sort: SortMode, query?: string, searchCategory?: string): string {
  return `${category}|${sort}|${category === 'search' ? `${query || ''}|${searchCategory || 'all'}` : ''}`;
}

export function App() {
  const initial = useMemo(() => parseCurrentRoute(true), []);
  const cfg = useMemo(() => getRuntimePageConfig(), []);

  const [settings, setSettings] = useState<AppleUiSettings>(() => loadSettings());
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() => resolveTheme(settings.theme));
  const [user, setUser] = useState<NsUser | null>(() => cfg.user || null);
  const [categories, setCategories] = useState<NsCategory[]>(() => cfg.allCategory || []);
  const [unreadCounts, setUnreadCounts] = useState<NsUnreadCounts>(() => ({
    message: cfg.user?.unViewedCount?.message || 0,
    atMe: cfg.user?.unViewedCount?.atMe || 0,
    reply: cfg.user?.unViewedCount?.reply || 0,
    all: cfg.user?.unViewedCount?.all || 0,
  }));
  const [readMap, setReadMap] = useState<Record<string, ReadRecord>>(() => loadReadMap());
  const [readingHistory, setReadingHistory] = useState<ReadingHistoryItem[]>(() => loadReadingHistory());
  const [officialBlockedNames, setOfficialBlockedNames] = useState<Set<string>>(() => new Set());

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // Main Canvas View (feed | ruling | providers | friends | members)
  const [activeView, setActiveView] = useState<MainViewKind>(initial.mainView);
  const [memberQuery, setMemberQuery] = useState<string>(initial.memberQuery || '');
  const [rulingId, setRulingId] = useState<number | null>(initial.rulingId ?? null);

  // Feed state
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
  const feedReqIdRef = useRef(0);
  const loadMoreReqIdRef = useRef(0);

  // Hot / Trending list state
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

  // Overlays & Sheets
  const [activePost, setActivePost] = useState<{ postId: number; title?: string; floor?: number } | null>(
    initial.postId ? { postId: initial.postId, floor: initial.targetFloor } : null
  );
  const [inboxState, setInboxState] = useState<{
    open: boolean;
    tab: 'reply' | 'atMe' | 'message';
    peerUid: number | null;
  }>({ open: initial.inboxOpen, tab: initial.inboxTab, peerUid: initial.inboxPeerUid });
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
  const [settingsSection, setSettingsSection] = useState<'general' | 'nav'>('general');
  const openSettings = useCallback((section: 'general' | 'nav' = 'general') => {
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

  const pushToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'default') => {
      const id = toastIdRef.current++;
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 2800);
    },
    []
  );

  const updateSettings = useCallback((patch: Partial<AppleUiSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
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

  // Sync HTML classes (active / tier3 / page-specific tier3 class / ad-block)
  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove(
      'ns-apple-tier3-setting',
      'ns-apple-tier3-invite',
      'ns-apple-tier3-lucky',
      'ns-apple-tier3-other'
    );
    if (!settings.enabled) {
      html.classList.remove('ns-apple-active', 'ns-apple-tier3', 'ns-apple-prepaint');
      applyNativeAdBlock(false);
      return;
    }
    if (initial.tier3) {
      html.classList.remove('ns-apple-active');
      html.classList.add('ns-apple-tier3');
      if (initial.tier3Kind) {
        html.classList.add(`ns-apple-tier3-${initial.tier3Kind}`);
      }
    } else {
      html.classList.remove('ns-apple-tier3');
      html.classList.add('ns-apple-active');
    }
    applyNativeAdBlock(settings.adBlockEnabled);
  }, [settings.enabled, settings.adBlockEnabled, initial.tier3, initial.tier3Kind]);

  // Listen to system dark mode + sync dark-layout on Tier 3 pages so native Vue widgets match!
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

  // Keep user / categories continuously synced from any fetched NodeSeek document,
  // AND recover login state automatically if sandbox prevented reading unsafeWindow.__config__ on mount!
  useEffect(() => {
    const applyConfig = (fresh: typeof cfg) => {
      if (fresh.user) {
        setUser((prev) => (prev ? { ...prev, ...fresh.user } : fresh.user || null));
        if (fresh.user.unViewedCount) {
          setUnreadCounts({
            message: fresh.user.unViewedCount.message || 0,
            atMe: fresh.user.unViewedCount.atMe || 0,
            reply: fresh.user.unViewedCount.reply || 0,
            all: fresh.user.unViewedCount.all || 0,
          });
        }
      }
      if (fresh.allCategory && fresh.allCategory.length > 0) {
        setCategories(fresh.allCategory);
      }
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
  }, [cfg]);

  // Seed current logged-in user into badge cache immediately so our own posts show exact Lv & titles instantly
  useEffect(() => {
    if (user) seedFromCurrentUser(user);
  }, [user]);

  // Load official block-list once when logged in
  useEffect(() => {
    if (!user) return;
    apiBlockList().then((list) => {
      const names = new Set<string>();
      for (const item of list) {
        const n = (item.block_member_name || item.member_name || item.name || '').trim().toLowerCase();
        if (n) names.add(n);
      }
      setOfficialBlockedNames(names);
    });
  }, [user?.member_id]);

  // Conservative unread polling (default 90s, pauses when tab hidden)
  const refreshUnread = useCallback(async () => {
    if (!user) return;
    const u = await apiUnreadCount();
    if (u) setUnreadCounts(u);
  }, [user]);

  useEffect(() => {
    if (!user || !settings.enabled) return;
    void refreshUnread();
    const intervalMs = Math.max(45, settings.pollUnreadSeconds || 90) * 1000;
    const timer = setInterval(() => {
      if (!document.hidden) void refreshUnread();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [user?.member_id, settings.enabled, settings.pollUnreadSeconds, refreshUnread]);

  // Feed loader — synchronous cache hit (0ms), immediate abort + clean skeleton on miss (zero stale flash!)
  const loadFeed = useCallback(
    async (
      cat: string,
      sortMode: SortMode,
      options?: { query?: string; searchCategory?: string; force?: boolean; pushUrl?: boolean }
    ) => {
      feedAbortRef.current?.abort();
      const reqId = ++feedReqIdRef.current;
      loadMoreReqIdRef.current++;

      const q = options?.query ?? (cat === 'search' ? searchQuery : '');
      const sCat = options?.searchCategory ?? (cat === 'search' ? searchCategory : 'all');
      const nextKey = makeFeedKey(cat, sortMode, q, sCat);
      const url = buildFeedUrl(cat, 1, sortMode, q, sCat);
      lastCanvasUrlRef.current = url;
      if (options?.pushUrl && !initial.tier3) {
        history.pushState({ nsApple: true, type: 'feed', cat, sortMode, q, sCat }, '', url);
      }

      setFeedError(null);
      setSelectedIndex(-1);
      setFeedLoadingMore(false);

      // Instant 0ms synchronous cache hit when switching back to a recently loaded category
      if (!options?.force) {
        const cached =
          cat === 'lottery'
            ? peekCachedLotteryPage(1, sortMode)
            : peekCachedFeedPage(cat, 1, sortMode, q, sCat);
        if (cached) {
          setFeedItems(cached.items);
          setRotateTopics(cached.rotateTopics || []);
          setFeedPage(cached.currentPage);
          setFeedMaxPage(cached.maxPage);
          if (cached.categories && cached.categories.length > 0) setCategories(cached.categories);
          setLoadedFeedKey(nextKey);
          setFeedLoading(false);
          return;
        }
      }

      // Clear stale rows immediately so previous category content NEVER flashes under the new heading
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
            ? await fetchLotteryFeedPage(1, sortMode, {
                force: options?.force,
                signal: controller.signal,
              })
            : await fetchFeedPage(cat, 1, sortMode, {
                searchQuery: q,
                searchCategory: sCat,
                force: options?.force,
                signal: controller.signal,
              });
        if (reqId !== feedReqIdRef.current) return;
        setFeedItems(res.items);
        setRotateTopics(res.rotateTopics || []);
        setFeedPage(res.currentPage);
        setFeedMaxPage(res.maxPage);
        if (res.categories && res.categories.length > 0) setCategories(res.categories);
        setLoadedFeedKey(nextKey);
      } catch (e) {
        if (reqId !== feedReqIdRef.current || isAbortError(e)) return;
        setFeedError(e instanceof Error ? e.message : '加载失败');
      } finally {
        if (reqId === feedReqIdRef.current) {
          setFeedLoading(false);
        }
      }
    },
    [searchQuery, searchCategory, initial.tier3]
  );

  // Hot List loader — 0ms cache hit, time-range aware multi-page aggregation with clean skeleton on miss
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
        history.pushState({ nsApple: true, type: 'feed', cat: 'hot' }, '', '/#hot');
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
        if (reqId === hotReqIdRef.current) {
          setHotLoading(false);
        }
      }
    },
    [initial.tier3]
  );

  // If landed directly on /post-*, /space/*, /notification, /credit, /#hot, /#lottery, etc., load initial feed/hot once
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
      hotAbortRef.current?.abort();
    };
  }, []);

  const loadMoreFeed = useCallback(async () => {
    if (feedLoading || feedLoadingMore || feedPage >= feedMaxPage) return;
    const nextPage = feedPage + 1;
    const moreId = ++loadMoreReqIdRef.current;
    const expectedFeedReq = feedReqIdRef.current;
    setFeedLoadingMore(true);
    try {
      const res =
        activeCategory === 'lottery'
          ? await fetchLotteryFeedPage(nextPage, sort)
          : await fetchFeedPage(activeCategory, nextPage, sort, {
              searchQuery,
              searchCategory,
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
      if (moreId === loadMoreReqIdRef.current) {
        setFeedLoadingMore(false);
      }
    }
  }, [feedLoading, feedLoadingMore, feedPage, feedMaxPage, activeCategory, sort, searchQuery, searchCategory, pushToast]);

  // Navigation handlers
  const handleSelectCategory = useCallback(
    (cat: string) => {
      if (initial.tier3) {
        location.href =
          cat === 'all'
            ? '/'
            : cat === 'hot'
              ? '/#hot'
              : cat === 'lottery'
                ? '/#lottery'
                : cat === 'award'
                  ? '/award'
                  : `/categories/${cat}`;
        return;
      }
      setActiveView('feed');
      setActiveCategory(cat);
      setActivePost(null);
      setInboxState((s) => ({ ...s, open: false }));
      setSpaceState((s) => ({ ...s, uid: null }));
      setAssetTab(null);
      if (cat === 'hot') {
        void loadHot(hotCategoryFilter, hotTimeRange, hotSort, { pushUrl: true });
      } else {
        void loadFeed(cat, sort, { pushUrl: true });
      }
    },
    [initial.tier3, sort, loadFeed, loadHot, hotCategoryFilter, hotTimeRange, hotSort]
  );

  const handleChangeHotSort = useCallback(
    (nextMode: HotSortMode) => {
      const prevWasAward = hotSort === 'award';
      const nextIsAward = nextMode === 'award';
      setHotSort(nextMode);
      if (prevWasAward !== nextIsAward) {
        void loadHot(hotCategoryFilter, hotTimeRange, nextMode);
      }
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
      if (hotSort !== 'award') {
        void loadHot(nextCat, hotTimeRange, hotSort);
      }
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
      setActiveView(view);
      setActivePost(null);
      setInboxState((s) => ({ ...s, open: false }));
      setSpaceState((s) => ({ ...s, uid: null }));
      setAssetTab(null);
      if (view === 'members' && query !== undefined) {
        setMemberQuery(query);
      }
      if (view === 'ruling') {
        setRulingId(null);
      }
      const url =
        view === 'members'
          ? query
            ? `/member?q=${encodeURIComponent(query)}`
            : '/member'
          : `/${view}`;
      lastCanvasUrlRef.current = url;
      history.pushState({ nsApple: true, type: 'community', view, query }, '', url);
    },
    [initial.tier3]
  );

  const handleBackToFeed = useCallback(() => {
    setActiveView('feed');
    const url = buildFeedUrl(activeCategory, 1, sort, searchQuery);
    lastCanvasUrlRef.current = url;
    if (!initial.tier3) {
      history.pushState({ nsApple: true, type: 'feed' }, '', url);
    }
    if (feedItems.length === 0) {
      void loadFeed(activeCategory, sort, { query: searchQuery });
    }
  }, [activeCategory, sort, searchQuery, initial.tier3, feedItems.length, loadFeed]);

  const handleChangeSort = useCallback(
    (nextSort: SortMode) => {
      setSort(nextSort);
      void loadFeed(activeCategory, nextSort, {
        query: searchQuery,
        searchCategory,
        pushUrl: true,
      });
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
      setActiveView('feed');
      setSearchQuery(q);
      setSearchCategory(targetCat);
      setActiveCategory('search');
      setActivePost(null);
      setInboxState((s) => ({ ...s, open: false }));
      setSpaceState((s) => ({ ...s, uid: null }));
      setAssetTab(null);
      void loadFeed('search', sort, {
        query: q,
        searchCategory: targetCat,
        pushUrl: true,
      });
    },
    [initial.tier3, sort, loadFeed]
  );

  const handleChangeSearchCategory = useCallback(
    (nextCat: string) => {
      const targetCat = nextCat || 'all';
      setSearchCategory(targetCat);
      if (!searchQuery.trim()) return;
      void loadFeed('search', sort, {
        query: searchQuery,
        searchCategory: targetCat,
        pushUrl: true,
      });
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
      history.pushState({ nsApple: true, type: 'canvas' }, '', lastCanvasUrlRef.current || '/');
    }
  }, [initial.tier3]);

  const handleOpenPost = useCallback(
    (postId: number, title?: string, floor?: number) => {
      setActivePost({ postId, title, floor });
      if (!initial.tier3) {
        const page = floor && floor > 0 ? Math.floor((floor - 1) / 10) + 1 : 1;
        const hash = floor !== undefined ? `#${floor}` : '';
        history.pushState({ nsApple: true, type: 'post', postId, floor }, '', `/post-${postId}-${page}${hash}`);
      }
    },
    [initial.tier3]
  );

  const handleClosePost = useCallback(() => {
    setActivePost(null);
    restoreCanvasUrlIfNeeded();
  }, [restoreCanvasUrlIfNeeded]);

  const handleOpenSpace = useCallback(
    (uid: number, tab: SpaceTab = 'discussions') => {
      setSpaceState({ uid, tab });
      if (!initial.tier3) {
        const hash = tab === 'discussions' ? '' : `#${tab}`;
        history.pushState({ nsApple: true, type: 'space', uid, tab }, '', `/space/${uid}${hash}`);
      }
    },
    [initial.tier3]
  );

  const handleCloseSpace = useCallback(() => {
    setSpaceState((s) => ({ ...s, uid: null }));
    restoreCanvasUrlIfNeeded();
  }, [restoreCanvasUrlIfNeeded]);

  const handleOpenInbox = useCallback(
    (tab: 'reply' | 'atMe' | 'message' = 'reply', peerUid: number | null = null) => {
      setInboxState({ open: true, tab, peerUid });
      if (!initial.tier3) {
        const hash =
          tab === 'atMe'
            ? '#/atMe'
            : tab === 'message'
              ? peerUid
                ? `#/message?mode=talk&to=${peerUid}`
                : '#/message'
              : '#/reply';
        history.pushState({ nsApple: true, type: 'inbox', tab, peerUid }, '', `/notification${hash}`);
      }
    },
    [initial.tier3]
  );

  const handleCloseInbox = useCallback(() => {
    setInboxState((s) => ({ ...s, open: false }));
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
        history.pushState({ nsApple: true, type: 'assets', tab }, '', url);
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

  // Full Browser back / forward sync
  useEffect(() => {
    const onPop = () => {
      // On Tier 3 pages (e.g. /setting#introduction -> #security), hash-only changes fire popstate.
      // Never reload when staying on the same Tier 3 pathname!
      if (initial.tier3) {
        if (location.pathname !== initialPathnameRef.current) {
          location.reload();
        }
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
      setInboxState({ open: r.inboxOpen, tab: r.inboxTab, peerUid: r.inboxPeerUid });
      setAssetTab(r.assetTab);
      setNewPostOpen(r.newPostOpen);

      if (r.mainView === 'feed' && !r.postId && !r.spaceUid && !r.inboxOpen && !r.assetTab) {
        const nextSCat = r.searchCategory || 'all';
        if (r.category !== activeCategory || (r.searchQuery || '') !== searchQuery || nextSCat !== searchCategory) {
          setActiveCategory(r.category);
          setSearchQuery(r.searchQuery || '');
          setSearchCategory(nextSCat);
          if (r.category === 'hot') {
            void loadHot(hotCategoryFilter, hotTimeRange, hotSort);
          } else {
            void loadFeed(r.category, r.sort, { query: r.searchQuery, searchCategory: nextSCat });
          }
        }
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [activeCategory, searchQuery, searchCategory, loadFeed, loadHot, hotCategoryFilter, hotTimeRange, hotSort]);

  // Active ordered list for PostSheet prev/next navigation and J/K/Enter selection
  const navFeedList = useMemo<NsPostListItem[]>(() => {
    if (activeCategory === 'hot') {
      return sortHotItems(hotItems, hotSort, hotCategoryFilter, hotTimeRange);
    }
    return feedItems;
  }, [activeCategory, hotItems, hotSort, hotCategoryFilter, hotTimeRange, feedItems]);

  // Global keyboard shortcuts
  const activePostIndex = useMemo(() => {
    if (!activePost) return -1;
    return navFeedList.findIndex((it) => it.postId === activePost.postId);
  }, [activePost, navFeedList]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        updateSettings({ enabled: !settings.enabled });
        pushToast(settings.enabled ? '已切换回原版 NodeSeek' : '已开启 Apple 丝滑界面');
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
        if (lightbox) {
          setLightbox(null);
        } else if (transferState.open) {
          setTransferState((s) => ({ ...s, open: false }));
        } else if (spotlightOpen) {
          setSpotlightOpen(false);
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else if (newPostOpen) {
          setNewPostOpen(false);
          setEditDiscussionData(null);
          restoreCanvasUrlIfNeeded();
        } else if (spaceState.uid !== null) {
          handleCloseSpace();
        } else if (inboxState.open) {
          handleCloseInbox();
        } else if (assetTab !== null) {
          handleCloseAssets();
        } else if (activePost) {
          handleClosePost();
        }
        return;
      }

      if (
        isTyping ||
        activeView !== 'feed' ||
        spotlightOpen ||
        settingsOpen ||
        transferState.open ||
        newPostOpen ||
        activePost ||
        inboxState.open ||
        spaceState.uid !== null ||
        assetTab !== null
      ) {
        return;
      }

      if (e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        setSelectedIndex((i) => Math.min(navFeedList.length - 1, i + 1));
      } else if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        setSelectedIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && selectedIndex >= 0 && navFeedList[selectedIndex]) {
        e.preventDefault();
        const item = navFeedList[selectedIndex];
        handleOpenPost(item.postId, item.title);
      } else if ((e.key === 'f' || e.key === 'F') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setSpotlightOpen(true);
      } else if ((e.key === 'h' || e.key === 'H') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        handleSelectCategory('hot');
      } else if ((e.key === 'l' || e.key === 'L') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        handleSelectCategory('lottery');
      } else if ((e.key === 'r' || e.key === 'R') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (activeCategory === 'hot') {
          invalidateCache('hot:');
          void loadHot(hotCategoryFilter, hotTimeRange, hotSort, { force: true });
        } else {
          invalidateCache('feed:');
          void loadFeed(activeCategory, sort, { query: searchQuery, force: true });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    settings.enabled,
    activeView,
    activeCategory,
    sort,
    searchQuery,
    hotCategoryFilter,
    hotTimeRange,
    hotSort,
    lightbox,
    transferState.open,
    spotlightOpen,
    settingsOpen,
    newPostOpen,
    spaceState.uid,
    inboxState.open,
    assetTab,
    activePost,
    navFeedList,
    selectedIndex,
    updateSettings,
    pushToast,
    handleClosePost,
    handleCloseSpace,
    handleCloseInbox,
    handleCloseAssets,
    restoreCanvasUrlIfNeeded,
    handleOpenPost,
    handleSelectCategory,
    loadFeed,
    loadHot,
  ]);

  // Keep identity stable via feedItemsRef so loadMoreFeed never causes PostSheet to re-fetch!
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

  // Disabled (Original NodeSeek mode): render only tiny floating restore pill
  if (!settings.enabled) {
    return (
      <div
        id="ns-apple-root"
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
          class="ns-btn ns-btn-primary"
          style={{ boxShadow: '0 8px 24px rgba(0,113,227,0.34)' }}
          onClick={() => {
            updateSettings({ enabled: true });
            pushToast('已切回 Apple 丝滑界面', 'success');
          }}
          title="快捷键 Alt+Shift+O"
        >
          <IconSparkles size={15} />
          <span>切回 Apple UI</span>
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

  return (
    <div
      id="ns-apple-root"
      data-theme={resolvedTheme}
      class={initial.tier3 ? 'is-tier3-bar' : undefined}
    >
      {/* Main Canvas Stage (no expensive full-page scale transform during sheet open = 60fps smooth) */}
      <div class="ns-canvas-stage">
        <TopBar
          activeView={activeView}
          activeCategory={activeCategory}
          categories={categories}
          user={user}
          unreadTotal={unreadCounts.all}
          settings={settings}
          isTier3={initial.tier3}
          tier3Label={tier3Label}
          onSelectCategory={handleSelectCategory}
          onOpenCommunity={handleOpenCommunity}
          onOpenPost={handleOpenPost}
          onOpenSpotlight={() => setSpotlightOpen(true)}
          onOpenInbox={() => handleOpenInbox('reply', null)}
          onOpenNewPost={() => {
            setEditDiscussionData(null);
            setNewPostOpen(true);
          }}
          onOpenSpace={handleOpenSpace}
          onOpenAssets={handleOpenAssets}
          onOpenTransfer={handleOpenTransfer}
          onOpenSettings={openSettings}
          onChangeTheme={(theme) => updateSettings({ theme })}
          onToggleOriginal={() => updateSettings({ enabled: false })}
          onUpdateUser={updateUser}
          onToast={pushToast}
        />

        {!initial.tier3 && activeView === 'feed' && (
          <FeedView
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
            rotateTopics={rotateTopics}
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
            onLoadMore={() => void loadMoreFeed()}
            onOpenSpotlight={() => setSpotlightOpen(true)}
            onOpenCommunity={handleOpenCommunity}
            onOpenAssets={handleOpenAssets}
            onOpenPost={handleOpenPost}
            onOpenSpace={(uid) => handleOpenSpace(uid)}
            onSelectCategory={handleSelectCategory}
            onOpenSettings={() => openSettings('general')}
          />
        )}

        {!initial.tier3 && activeView !== 'feed' && (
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
        )}
      </div>

      {/* Signature iPadOS Floating Post Reading Sheet */}
      <PostSheet
        postId={activePost?.postId ?? null}
        initialTitle={activePost?.title}
        targetFloor={activePost?.floor}
        user={user}
        settings={settings}
        canPrev={activeView === 'feed' && activePostIndex > 0}
        canNext={activeView === 'feed' && activePostIndex >= 0 && activePostIndex < navFeedList.length - 1}
        onPrevPost={() => {
          if (activePostIndex > 0) {
            const p = navFeedList[activePostIndex - 1];
            handleOpenPost(p.postId, p.title);
          }
        }}
        onNextPost={() => {
          if (activePostIndex >= 0 && activePostIndex < navFeedList.length - 1) {
            const p = navFeedList[activePostIndex + 1];
            handleOpenPost(p.postId, p.title);
          }
        }}
        onClose={handleClosePost}
        onOpenPost={handleOpenPost}
        onOpenSpace={handleOpenSpace}
        onSelectCategory={(cat) => {
          handleClosePost();
          handleSelectCategory(cat);
        }}
        onOpenCommunity={(v, q) => {
          handleClosePost();
          handleOpenCommunity(v, q);
        }}
        onOpenAssets={(tab) => {
          handleClosePost();
          handleOpenAssets(tab);
        }}
        onOpenInbox={(tab, peerUid) => {
          handleClosePost();
          handleOpenInbox(tab, peerUid);
        }}
        onOpenTransfer={handleOpenTransfer}
        onEditDiscussion={(post: NsPostDetail, opComment: NsCommentItem) => {
          setEditDiscussionData({ post, opComment });
          setNewPostOpen(true);
        }}
        onOpenLightbox={(images, index) => setLightbox({ images, index })}
        onMarkRead={handleMarkRead}
        onRecordHistory={handleRecordHistory}
        onToggleExpanded={(nextExpanded) => updateSettings({ postSheetExpanded: nextExpanded })}
        onSaveNodeImageKey={(key) => updateSettings({ nodeImageApiKey: key })}
        onUpdateUser={updateUser}
        onBlockUser={handleBlockUserLocal}
        onToast={pushToast}
      />

      {/* Unified Inbox Sheet (Replies / @Me / iMessage DMs) */}
      <InboxSheet
        open={inboxState.open}
        initialTab={inboxState.tab}
        initialPeerUid={inboxState.peerUid}
        unreadCounts={unreadCounts}
        user={user}
        settings={settings}
        onClose={handleCloseInbox}
        onOpenPost={handleOpenPost}
        onOpenSpace={(uid) => handleOpenSpace(uid)}
        onOpenLightbox={(images, index) => setLightbox({ images, index })}
        onRefreshUnread={() => void refreshUnread()}
        onSaveNodeImageKey={(key) => updateSettings({ nodeImageApiKey: key })}
        onToast={pushToast}
      />

      {/* Apple Contact Card Space Sheet */}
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

      {/* Growth & Assets Sheet */}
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

      {/* macOS Notes New Post / Edit Modal */}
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

      {/* macOS Spotlight Fuzzy Search & Command Modal */}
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
        onOpenInbox={() => handleOpenInbox('reply', null)}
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

      {/* Apple Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        initialSection={settingsSection}
        categories={categories}
        isAdmin={user?.isAdmin}
        settings={settings}
        officialBlockedCount={officialBlockedNames.size}
        readingHistoryCount={readingHistory.length}
        onClose={() => setSettingsOpen(false)}
        onUpdateSettings={updateSettings}
        onClearHistory={handleClearHistory}
        onToast={pushToast}
      />

      {/* Stardust Transfer Modal */}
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

      {/* Fullscreen Image Lightbox */}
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
