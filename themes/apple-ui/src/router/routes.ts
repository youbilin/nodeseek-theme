import type { MainViewKind, SortMode, SpaceTab, ThemeMode } from '../types/nodeseek';
import type { AssetTab } from '../components/TopBar';
import { getRuntimePageConfig } from '../services/nodeseek-api';

export interface InitialRoute {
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

export const TIER3_PREFIXES = ['/setting', '/invite', '/lucky'] as const;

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

export function parseSpaceTab(hash: string): SpaceTab {
  if (hash.includes('comments')) return 'comments';
  if (hash.includes('collections')) return 'collections';
  return 'discussions';
}

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function makeFeedKey(
  category: string,
  sort: SortMode,
  query?: string,
  searchCategory?: string
): string {
  return `${category}|${sort}|${category === 'search' ? `${query || ''}|${searchCategory || 'all'}` : ''}`;
}

export function parseCurrentRoute(checkPageType = false): InitialRoute {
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
  if (path === '/providers' || path.startsWith('/providers/')) return { ...base, mainView: 'providers' };
  if (path === '/friends' || path.startsWith('/friends/')) return { ...base, mainView: 'friends' };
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

  if (path === '/' && hash === '#hot') return { ...base, category: 'hot' };
  if (path === '/' && hash === '#lottery') return { ...base, category: 'lottery' };
  if (path === '/' || /^\/page-\d+/.test(path)) return base;

  // Safety net: any unknown NodeSeek page falls back to Unified Tier 3 instead of being clobbered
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
