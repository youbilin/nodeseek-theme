import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  HotSortMode,
  HotTimeRange,
  NsPostListItem,
  NsRotateTopic,
  SortMode,
} from '../types/nodeseek';
import {
  fetchFeedPage,
  fetchHotList,
  fetchLotteryFeedPage,
  getRuntimePageConfig,
  isAbortError,
  parsePostListFromDoc,
  peekCachedFeedPage,
  peekCachedHotList,
  peekCachedLotteryPage,
  seedFeedCache,
} from '../services/nodeseek-api';

export interface UseFeedControllerOptions {
  initialCategory?: string;
  initialSort?: SortMode;
  initialQuery?: string;
  initialSearchCategory?: string;
  /** Skip SSR hydration & initial network load (e.g. on Tier 3 native pages or direct post landings). */
  skipInitialLoad?: boolean;
  /** Cap rendered hot-list items (aggregation can exceed 600 items; default 50). */
  hotLimit?: number;
  hotRange?: HotTimeRange;
  hotMode?: HotSortMode;
}

export interface LoadFeedOptions {
  q?: string;
  searchCategory?: string;
  force?: boolean;
}

/**
 * Race-safe feed controller for NodeSeek themes.
 *
 * Handles:
 * - Zero-network SSR hydration from the live `document` + seeding the SDK LRU cache
 * - Category, Award, Search, Hot (aggregated), and Lottery feeds
 * - `AbortController` cancellation + monotonic `requestId` guard against out-of-order responses
 * - Instant cache peek before falling back to network
 */
export function useFeedController(options: UseFeedControllerOptions = {}) {
  const {
    initialCategory = 'all',
    initialSort = 'replyTime',
    initialQuery = '',
    initialSearchCategory = 'all',
    skipInitialLoad = false,
    hotLimit = 50,
    hotRange = '24h',
    hotMode = 'composite',
  } = options;

  const cfg = useMemo(() => getRuntimePageConfig(), []);

  const initialParsed = useMemo(() => {
    if (skipInitialLoad || initialCategory === 'hot' || initialCategory === 'lottery') {
      return null;
    }
    if (typeof document === 'undefined') return null;
    const parsed = parsePostListFromDoc(document);
    if (parsed.items.length === 0) return null;
    if (parsed.currentPage === 1) {
      seedFeedCache(
        initialCategory,
        1,
        initialSort,
        { ...parsed, rotateTopics: cfg.rotateTopics || [], categories: cfg.allCategory },
        initialQuery,
        initialSearchCategory
      );
    }
    return parsed;
  }, [skipInitialLoad, initialCategory, initialSort, initialQuery, initialSearchCategory, cfg]);

  const [category, setCategory] = useState<string>(initialCategory);
  const [sort, setSort] = useState<SortMode>(initialSort);
  const [query, setQuery] = useState<string>(initialQuery);
  const [searchCategory, setSearchCategory] = useState<string>(initialSearchCategory);
  const [items, setItems] = useState<NsPostListItem[]>(() => initialParsed?.items || []);
  const [rotateTopics, setRotateTopics] = useState<NsRotateTopic[]>(() => cfg.rotateTopics || []);
  const [page, setPage] = useState<number>(() => initialParsed?.currentPage || 1);
  const [maxPage, setMaxPage] = useState<number>(() => initialParsed?.maxPage || 1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const reqIdRef = useRef(0);

  const loadFeed = useCallback(
    async (cat: string, sortMode: SortMode, pageNo: number, loadOpts?: LoadFeedOptions) => {
      abortRef.current?.abort();
      const reqId = ++reqIdRef.current;
      const q = loadOpts?.q ?? (cat === 'search' ? query : '');
      const sc = loadOpts?.searchCategory ?? searchCategory;
      setError(null);

      if (cat === 'hot') {
        setLoading(true);
        if (!loadOpts?.force) {
          const cached = peekCachedHotList('all', hotRange, hotMode);
          if (cached) {
            setItems(cached.items.slice(0, hotLimit));
            setPage(1);
            setMaxPage(1);
            setLoading(false);
            return;
          }
        }
        setItems([]);
        try {
          const res = await fetchHotList({ timeRange: hotRange, mode: hotMode });
          if (reqId !== reqIdRef.current) return;
          setItems(res.items.slice(0, hotLimit));
          setPage(1);
          setMaxPage(1);
        } catch (err) {
          if (reqId !== reqIdRef.current || isAbortError(err)) return;
          setError(err instanceof Error ? err.message : '热榜加载失败');
        } finally {
          if (reqId === reqIdRef.current) setLoading(false);
        }
        return;
      }

      if (cat === 'lottery') {
        setLoading(true);
        if (!loadOpts?.force) {
          const cached = peekCachedLotteryPage(pageNo, sortMode);
          if (cached) {
            setItems(cached.items);
            setPage(cached.currentPage);
            setMaxPage(cached.maxPage);
            setLoading(false);
            return;
          }
        }
        setItems([]);
        try {
          const res = await fetchLotteryFeedPage(pageNo, sortMode, { force: loadOpts?.force });
          if (reqId !== reqIdRef.current) return;
          setItems(res.items);
          setPage(res.currentPage);
          setMaxPage(res.maxPage);
        } catch (err) {
          if (reqId !== reqIdRef.current || isAbortError(err)) return;
          setError(err instanceof Error ? err.message : '抽奖列表加载失败');
        } finally {
          if (reqId === reqIdRef.current) setLoading(false);
        }
        return;
      }

      if (!loadOpts?.force && pageNo === 1) {
        const cached = peekCachedFeedPage(cat, 1, sortMode, q, sc);
        if (cached) {
          setItems(cached.items);
          setRotateTopics(cached.rotateTopics || []);
          setPage(cached.currentPage);
          setMaxPage(cached.maxPage);
          setLoading(false);
          return;
        }
      }

      setLoading(true);
      if (pageNo === 1) setItems([]);
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetchFeedPage(cat, pageNo, sortMode, {
          searchQuery: q,
          searchCategory: sc,
          force: loadOpts?.force,
          signal: controller.signal,
        });
        if (reqId !== reqIdRef.current) return;
        setItems(res.items);
        setRotateTopics(res.rotateTopics || []);
        setPage(res.currentPage);
        setMaxPage(res.maxPage);
      } catch (err) {
        if (reqId !== reqIdRef.current || isAbortError(err)) return;
        setError(err instanceof Error ? err.message : '讨论列表加载失败');
      } finally {
        if (reqId === reqIdRef.current) setLoading(false);
      }
    },
    [query, searchCategory, hotLimit, hotRange, hotMode]
  );

  useEffect(() => {
    if (skipInitialLoad || initialParsed) return;
    void loadFeed(initialCategory, initialSort, 1, {
      q: initialQuery,
      searchCategory: initialSearchCategory,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const switchCategory = useCallback(
    (nextCat: string) => {
      setCategory(nextCat);
      setQuery('');
      void loadFeed(nextCat, sort, 1, { q: '' });
    },
    [sort, loadFeed]
  );

  const switchSort = useCallback(
    (nextSort: SortMode) => {
      setSort(nextSort);
      void loadFeed(category, nextSort, 1, { force: true });
    },
    [category, loadFeed]
  );

  const search = useCallback(
    (nextQuery: string, nextSearchCategory = 'all') => {
      setCategory('search');
      setQuery(nextQuery);
      setSearchCategory(nextSearchCategory);
      void loadFeed('search', sort, 1, { q: nextQuery, searchCategory: nextSearchCategory });
    },
    [sort, loadFeed]
  );

  const goPage = useCallback(
    (nextPage: number) => {
      void loadFeed(category, sort, nextPage);
    },
    [category, sort, loadFeed]
  );

  const reload = useCallback(() => {
    void loadFeed(category, sort, page, { force: true });
  }, [category, sort, page, loadFeed]);

  return {
    items,
    rotateTopics,
    category,
    sort,
    query,
    searchCategory,
    page,
    maxPage,
    loading,
    error,
    setCategory,
    setSort,
    setQuery,
    loadFeed,
    switchCategory,
    switchSort,
    search,
    goPage,
    reload,
  };
}
