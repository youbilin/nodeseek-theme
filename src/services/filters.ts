import type { AppleUiSettings, KeywordFilterRule, NsPostListItem } from '../types/nodeseek';

const SOLD_PATTERN = /(?:^|[\s[【(（])(?:已出|已售|已收|已满|满了|已结|结束|已交易|出完了?|收到了?|出掉)(?:[\s\]】)）]|$)/i;

const compiledRegexCache = new Map<string, RegExp | null>();

function getRegex(pattern: string): RegExp | null {
  if (compiledRegexCache.has(pattern)) {
    return compiledRegexCache.get(pattern) || null;
  }
  try {
    const rx = new RegExp(pattern, 'i');
    compiledRegexCache.set(pattern, rx);
    return rx;
  } catch {
    compiledRegexCache.set(pattern, null);
    return null;
  }
}

export function matchKeywordRule(item: NsPostListItem, rule: KeywordFilterRule): boolean {
  if (!rule.enabled || !rule.pattern.trim()) return false;
  const title = item.title || '';
  const author = item.authorName || '';
  const haystack =
    rule.target === 'title'
      ? title
      : rule.target === 'author'
        ? author
        : `${title}\n${author}`;

  if (rule.isRegex) {
    const rx = getRegex(rule.pattern.trim());
    return rx ? rx.test(haystack) : false;
  }
  return haystack.toLowerCase().includes(rule.pattern.trim().toLowerCase());
}

export interface FilterResult {
  visible: NsPostListItem[];
  hiddenCount: number;
  hiddenByReason: {
    promo: number;
    sold: number;
    keyword: number;
    user: number;
    read: number;
  };
}

export function filterFeedItems(
  items: NsPostListItem[],
  settings: AppleUiSettings,
  options: {
    activeCategory: string;
    officialBlockedNames: Set<string>;
    readPostIds: Set<number>;
    temporarilyShowHidden: boolean;
    localSearch?: string;
  }
): FilterResult {
  const hiddenByReason = { promo: 0, sold: 0, keyword: 0, user: 0, read: 0 };
  const localBlockedSet = new Set(
    settings.blockedUsersLocal.map((u) => u.trim().toLowerCase()).filter(Boolean)
  );
  const query = (options.localSearch || '').trim().toLowerCase();

  const visible: NsPostListItem[] = [];
  let hiddenCount = 0;

  for (const item of items) {
    if (query) {
      const hay = `${item.title} ${item.authorName} ${item.categoryName}`.toLowerCase();
      if (!hay.includes(query)) continue;
    }

    if (options.temporarilyShowHidden) {
      visible.push(item);
      continue;
    }

    // 1. Official blocked flag or user list
    const authorLower = item.authorName.toLowerCase();
    if (
      item.isBlocked ||
      options.officialBlockedNames.has(authorLower) ||
      localBlockedSet.has(authorLower)
    ) {
      hiddenByReason.user++;
      hiddenCount++;
      continue;
    }

    // 2. Ad-block: optionally hide 推广 category posts inside "全部" feed
    if (
      settings.adBlockEnabled &&
      settings.hidePromotionInAll &&
      options.activeCategory === 'all' &&
      item.categoryKey === 'promotion'
    ) {
      hiddenByReason.promo++;
      hiddenCount++;
      continue;
    }

    // 3. Hide sold / closed trade/carpool posts
    if (settings.hideSoldPosts && SOLD_PATTERN.test(item.title)) {
      hiddenByReason.sold++;
      hiddenCount++;
      continue;
    }

    // 4. Local keyword / regex filters
    let matchedKeyword = false;
    for (const rule of settings.keywordFilters) {
      if (matchKeywordRule(item, rule)) {
        matchedKeyword = true;
        break;
      }
    }
    if (matchedKeyword) {
      hiddenByReason.keyword++;
      hiddenCount++;
      continue;
    }

    // 5. Hide already-read posts toggle
    if (settings.hideReadPosts && options.readPostIds.has(item.postId) && !item.isPinned) {
      hiddenByReason.read++;
      hiddenCount++;
      continue;
    }

    visible.push(item);
  }

  return { visible, hiddenCount, hiddenByReason };
}

/**
 * Strips native NodeSeek ad panels / promotional banner grids from original DOM
 * (especially relevant when browsing Tier 3 pages or toggling views).
 */
export function applyNativeAdBlock(enabled: boolean): void {
  const id = 'ns-apple-adblock-css';
  let styleEl = document.getElementById(id) as HTMLStyleElement | null;
  if (!enabled) {
    styleEl?.remove();
    return;
  }
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = id;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `
    .promotation-item,
    .promotation-panel,
    .promotion-panel,
    .nsk-panel:has(.promotation-item),
    a[href*="referrer=nodeseek"],
    a[href*="utm-source=nodeseek"],
    a[href*="utm_source=nodeseek"] {
      display: none !important;
    }
  `;
}
