import type { AppleUiSettings, KeywordFilterRule, NsPostListItem } from '../types/nodeseek';
import { fuzzyMatchMultiField, type HighlightRange } from '../utils/fuzzy';

const SOLD_PATTERN = /(?:^|[\s[【(（])(?:已出|已售|已收|已满|满了|已结|结束|已交易|出完了?|收到了?|出掉)(?:[\s\]】)）]|$)/i;

const MAX_REGEX_CACHE = 128;
const compiledRegexCache = new Map<string, RegExp | null>();

function getRegex(pattern: string): RegExp | null {
  if (compiledRegexCache.has(pattern)) {
    return compiledRegexCache.get(pattern) || null;
  }
  if (compiledRegexCache.size >= MAX_REGEX_CACHE) {
    const oldest = compiledRegexCache.keys().next().value;
    if (oldest !== undefined) compiledRegexCache.delete(oldest);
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

interface CompiledKeywordRule {
  target: KeywordFilterRule['target'];
  regex: RegExp | null;
  needleLower: string;
}

function compileKeywordRules(rules: KeywordFilterRule[]): CompiledKeywordRule[] {
  const out: CompiledKeywordRule[] = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const trimmed = rule.pattern.trim();
    if (!trimmed) continue;
    if (rule.isRegex) {
      const rx = getRegex(trimmed);
      if (rx) out.push({ target: rule.target, regex: rx, needleLower: '' });
    } else {
      out.push({ target: rule.target, regex: null, needleLower: trimmed.toLowerCase() });
    }
  }
  return out;
}

function matchCompiledRule(item: NsPostListItem, rule: CompiledKeywordRule): boolean {
  const title = item.title || '';
  const author = item.authorName || '';
  const haystack =
    rule.target === 'title'
      ? title
      : rule.target === 'author'
        ? author
        : `${title}\n${author}`;
  if (rule.regex) return rule.regex.test(haystack);
  return haystack.toLowerCase().includes(rule.needleLower);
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

export interface FilterResult<T extends NsPostListItem = NsPostListItem> {
  visible: T[];
  hiddenCount: number;
  matchRanges: Map<number, HighlightRange[]>;
  hiddenByReason: {
    promo: number;
    sold: number;
    keyword: number;
    user: number;
    read: number;
  };
}

export function filterFeedItems<T extends NsPostListItem>(
  items: T[],
  settings: AppleUiSettings,
  options: {
    activeCategory: string;
    officialBlockedNames: Set<string>;
    readPostIds: Set<number>;
    temporarilyShowHidden: boolean;
    localSearch?: string;
    sortByRelevance?: boolean;
  }
): FilterResult<T> {
  const hiddenByReason = { promo: 0, sold: 0, keyword: 0, user: 0, read: 0 };
  const localBlockedSet = new Set(
    settings.blockedUsersLocal.map((u) => u.trim().toLowerCase()).filter(Boolean)
  );
  const compiledRules = compileKeywordRules(settings.keywordFilters);
  const query = (options.localSearch || '').trim();
  const matchRanges = new Map<number, HighlightRange[]>();
  const scored: Array<{ item: T; score: number; index: number }> = [];
  let hiddenCount = 0;

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];

    // Fuzzy search matching across title, author, category, and postId
    let fuzzyScore = 0;
    if (query) {
      const hit = fuzzyMatchMultiField(
        [
          { text: item.title, weight: 1.0 },
          { text: item.authorName, weight: 0.72 },
          { text: item.categoryName || item.categoryKey, weight: 0.55 },
          { text: String(item.postId), weight: 0.5 },
        ],
        query
      );
      if (!hit) continue;
      fuzzyScore = hit.score;
      if (hit.primaryRanges.length > 0) {
        matchRanges.set(item.postId, hit.primaryRanges);
      }
    }

    if (options.temporarilyShowHidden) {
      scored.push({ item, score: fuzzyScore, index: idx });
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

    // 2. Ad-block: optionally hide 推广 category posts inside "全部" / "热榜" feed
    // (never hide inside "抽奖" category where merchant giveaway promos live)
    if (
      settings.adBlockEnabled &&
      settings.hidePromotionInAll &&
      (options.activeCategory === 'all' || options.activeCategory === 'hot') &&
      item.categoryKey === 'promotion'
    ) {
      hiddenByReason.promo++;
      hiddenCount++;
      continue;
    }

    // 3. Hide sold / closed trade/carpool posts (never hide inside lottery where status filter handles ended)
    if (settings.hideSoldPosts && options.activeCategory !== 'lottery' && SOLD_PATTERN.test(item.title)) {
      hiddenByReason.sold++;
      hiddenCount++;
      continue;
    }

    // 4. Local keyword / regex filters
    let matchedKeyword = false;
    for (let r = 0; r < compiledRules.length; r++) {
      if (matchCompiledRule(item, compiledRules[r])) {
        matchedKeyword = true;
        break;
      }
    }
    if (matchedKeyword) {
      hiddenByReason.keyword++;
      hiddenCount++;
      continue;
    }

    // 5. Hide already-read posts toggle (never hide inside hot list or explicit local search)
    if (
      settings.hideReadPosts &&
      !query &&
      options.activeCategory !== 'hot' &&
      options.readPostIds.has(item.postId) &&
      !item.isPinned
    ) {
      hiddenByReason.read++;
      hiddenCount++;
      continue;
    }

    scored.push({ item, score: fuzzyScore, index: idx });
  }

  if (query && options.sortByRelevance !== false) {
    scored.sort((a, b) => b.score - a.score || a.index - b.index);
  }

  return {
    visible: scored.map((s) => s.item),
    hiddenCount,
    matchRanges,
    hiddenByReason,
  };
}

/**
 * Strips native NodeSeek ad panels / promotional banner grids from original DOM
 * (especially relevant when browsing Tier 3 pages or toggling views).
 */
export function applyNativeAdBlock(enabled: boolean, styleId = 'ns-theme-adblock-css'): void {
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!enabled) {
    styleEl?.remove();
    return;
  }
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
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
