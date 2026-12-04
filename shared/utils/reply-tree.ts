/* ==========================================================================
   Lightweight Cross-Page Reply Tree Engine (Scheme A + Conservative Mode)

   Design goals:
     1. Zero extra network requests by default: builds a pure-integer adjacency
        index strictly from currently loaded comments (`Map<floor, ReplyTreeNode>`,
        <60 KB for 1,000 floors, zero HTML/Markdown duplication).
     2. Incremental per-comment parsing cached in a `WeakMap` so loading extra
        pages only scans newly arrived items and GC reclaims everything on close.
     3. Conservative reference resolution:
          - Priority 1: Explicit same-post quote link (`/post-<id>-<p>#<floor>`)
          - Priority 2: Explicit `@user #N` / `回复 #N` / leading `#N` mention
          - Priority 3: Bare `@user` ONLY when that user spoke EXACTLY ONCE
            earlier among loaded reply floors (avoids mis-parenting ambiguity).
     4. Cross-page awareness: if a reply targets an unloaded parent floor `#N`,
        computes its estimated 1-indexed page (`estimatePageForFloor`) so the UI
        can fetch ONLY that single parent page on demand when clicked.
   ========================================================================== */

export type ReplyViewMode = 'timeline' | 'tree';

export interface ReplyTreeInputComment {
  commentId: number;
  floorIndex: number;
  posterName: string;
  markdown?: string;
  html?: string;
}

export interface RawReplyHint {
  /** Explicit floor number parsed from quote link or floor mention (null if bare @mention only). */
  explicitFloor: number | null;
  /** Username parsed alongside floor mention or bare `@user` mention. */
  mentionName?: string;
  /** Detection strategy for the explicit floor or mention. */
  source: 'quote-link' | 'floor-mention' | 'unique-at' | 'none';
}

export interface ReplyTreeNode {
  floorIndex: number;
  commentId: number;
  /** Resolved parent floor (>=1 for reply-to-reply, null for top-level / direct OP reply). */
  parentFloor: number | null;
  /** True when `parentFloor` exists in the currently loaded comments map. */
  parentLoaded: boolean;
  /** Estimated 1-indexed page number if `parentFloor >= 1` is not loaded yet. */
  missingParentPage: number | null;
  /** Optional referenced username hint (especially useful when parent page is unloaded). */
  parentAuthorHint?: string;
  /** Detection source for diagnostics / subtle UI hints. */
  source: RawReplyHint['source'];
  /** Direct child floors sorted ascending. */
  children: number[];
  /** Total loaded descendants beneath this floor. */
  descendantCount: number;
  /** Logical nesting depth (0 = root comment). */
  depth: number;
  /** Clamped visual indentation level [0..maxVisualDepth] so narrow/mobile screens stay readable. */
  visualDepth: number;
}

export interface ReplyTreeIndex {
  nodes: Map<number, ReplyTreeNode>;
  /** Top-level root floors (ordered ascending; includes replies whose parent is unloaded). */
  roots: number[];
  /** Number of comments linked to a parent floor >= 1 (loaded or cross-page). */
  linkedCount: number;
  /** Number of comments whose parent floor >= 1 is on an unloaded page. */
  crossPageMissingCount: number;
}

export type FlattenedTreeRow =
  | { kind: 'comment'; floorIndex: number; node: ReplyTreeNode }
  | { kind: 'collapsed'; parentFloor: number; hiddenCount: number; visualDepth: number };

export const DEFAULT_MAX_VISUAL_DEPTH = 3;
export const DEFAULT_COLLAPSE_DEPTH = 2;
export const DEFAULT_COLLAPSE_SIBLINGS = 3;

const parsedHintCache = new WeakMap<object, { postId: number; hint: RawReplyHint }>();

/** Estimates the 1-indexed NodeSeek page holding `floorIndex` (floor 0 = OP on page 1). */
export function estimatePageForFloor(floorIndex: number, commentsPerPage = 10): number {
  const perPage = Math.max(1, Math.floor(commentsPerPage || 10));
  if (!Number.isFinite(floorIndex) || floorIndex <= 0) return 1;
  return Math.floor((Math.floor(floorIndex) - 1) / perPage) + 1;
}

/** Strips fenced code blocks and inline code so code literals like `#123` never false-match. */
function stripCodeFromMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    .replace(/`[^`\n]+`/g, ' ');
}

/**
 * Stateless conservative reply-target extractor (usable on both Markdown and native DOM HTML).
 * Guarantees `0 <= explicitFloor < selfFloor` to eliminate self-loops and future-floor cycles.
 */
export function extractReplyHintFromText(
  markdown: string,
  html: string,
  postId: number,
  selfFloor: number
): RawReplyHint {
  if (!Number.isFinite(selfFloor) || selfFloor <= 0) {
    return { explicitFloor: null, source: 'none' };
  }

  const validFloor = (n: number): number | null =>
    Number.isFinite(n) && n >= 0 && n < selfFloor ? n : null;

  const cleanMd = markdown ? stripCodeFromMarkdown(markdown) : '';

  // 1. Priority 1: Explicit same-post quote link in Markdown or HTML
  //    e.g. `> @alice [#12](https://www.nodeseek.com/post-12345-2#12)`
  //    or `<a href="/post-12345-2#12">#12</a>`
  if (cleanMd) {
    const mdQuoteRx =
      /(?:@([^\s#@\[\]()>:,，。]{1,32})\s*)?\[#(\d{1,6})\]\((?:https?:\/\/(?:www\.)?nodeseek\.com)?\/post-(\d+)-\d+#(\d{1,6})\)/i;
    const m = mdQuoteRx.exec(cleanMd);
    if (m) {
      const linkPostId = parseInt(m[3], 10);
      const targetFloor = parseInt(m[4] || m[2], 10);
      if ((!postId || linkPostId === postId) && validFloor(targetFloor) !== null) {
        return {
          explicitFloor: targetFloor,
          mentionName: m[1]?.trim() || undefined,
          source: 'quote-link',
        };
      }
    }
  }

  if (html) {
    const htmlQuoteRx =
      /(?:@([^\s#@<>"'()]{1,32})[^<]{0,24})?<a[^>]+href=["'](?:https?:\/\/(?:www\.)?nodeseek\.com)?\/post-(\d+)-\d+#(\d{1,6})["'][^>]*>/i;
    const hm = htmlQuoteRx.exec(html);
    if (hm) {
      const linkPostId = parseInt(hm[2], 10);
      const targetFloor = parseInt(hm[3], 10);
      if ((!postId || linkPostId === postId) && validFloor(targetFloor) !== null) {
        return {
          explicitFloor: targetFloor,
          mentionName: hm[1]?.trim() || undefined,
          source: 'quote-link',
        };
      }
    }
  }

  // Build plain leading head (first 220 chars of markdown or text-stripped html) for mention checks
  const headText = (
    cleanMd ||
    html
      .replace(/<pre[\s\S]*?<\/pre>/gi, ' ')
      .replace(/<code[\s\S]*?<\/code>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\r/g, '')
    .trim()
    .slice(0, 220);

  if (!headText) {
    return { explicitFloor: null, source: 'none' };
  }

  // 2. Priority 2: Explicit `@username #12` / `回复 #12` / leading `#12` / `12楼`
  const atFloorRx =
    /@([^\s#@\[\]()>:,，。]{1,32})\s{0,4}(?:[\[(（]?\s*#\s*(\d{1,6})\s*(?:F|楼)?\s*[\])）]?|(\d{1,6})\s*楼)/i;
  const af = atFloorRx.exec(headText);
  if (af) {
    const f = validFloor(parseInt(af[2] || af[3], 10));
    if (f !== null) {
      return {
        explicitFloor: f,
        mentionName: af[1]?.trim() || undefined,
        source: 'floor-mention',
      };
    }
  }

  const replyFloorRx =
    /(?:^|[\n>\s])(?:回复|回|reply\s*to)\s*(?:@([^\s#@\[\]()>:,，。]{1,32})\s*)?(?:#\s*(\d{1,6})(?:F|楼)?|(\d{1,6})\s*楼)/i;
  const rf = replyFloorRx.exec(headText);
  if (rf) {
    const f = validFloor(parseInt(rf[2] || rf[3], 10));
    if (f !== null) {
      return {
        explicitFloor: f,
        mentionName: rf[1]?.trim() || undefined,
        source: 'floor-mention',
      };
    }
  }

  // Leading `#12 ` or `> #12 ` right at the start of the reply
  const leadingFloorRx = /^(?:>\s*)?(?:#\s*(\d{1,6})(?:F|楼)?(?=\s|[,:，：]|$)|(\d{1,6})\s*楼(?=\s|[,:，：]|$))/i;
  const lf = leadingFloorRx.exec(headText);
  if (lf) {
    const f = validFloor(parseInt(lf[1] || lf[2], 10));
    if (f !== null) {
      return {
        explicitFloor: f,
        source: 'floor-mention',
      };
    }
  }

  // 3. Priority 3 (Conservative bare `@username`): only extract from opening 120 chars;
  //    actual parent linking ONLY happens in `buildReplyTree` if that user spoke EXACTLY ONCE earlier.
  const bareAtRx = /(?:^|[\n>\s])@([^\s#@\[\]()>:,，。]{2,32})(?=\s|[,:，：。！？!?]|$)/;
  const ba = bareAtRx.exec(headText.slice(0, 120));
  if (ba && ba[1]) {
    const name = ba[1].trim();
    if (name && !/^\d+$/.test(name)) {
      return {
        explicitFloor: null,
        mentionName: name,
        source: 'unique-at',
      };
    }
  }

  return { explicitFloor: null, source: 'none' };
}

/** WeakMap-cached hint reader for object-backed comments (O(1) on subsequent renders). */
export function getCachedReplyHint(
  comment: ReplyTreeInputComment,
  postId: number
): RawReplyHint {
  const hit = parsedHintCache.get(comment);
  if (hit && hit.postId === postId) {
    return hit.hint;
  }
  const hint = extractReplyHintFromText(
    comment.markdown || '',
    comment.html || '',
    postId,
    comment.floorIndex
  );
  parsedHintCache.set(comment, { postId, hint });
  return hint;
}

export interface BuildReplyTreeOptions {
  postId: number;
  commentsPerPage?: number;
  maxVisualDepth?: number;
}

/**
 * Builds a zero-copy lightweight integer reply tree index over the currently
 * loaded reply comments (floorIndex >= 1).
 */
export function buildReplyTree(
  comments: readonly ReplyTreeInputComment[],
  options: BuildReplyTreeOptions
): ReplyTreeIndex {
  const perPage = Math.max(1, options.commentsPerPage || 10);
  const maxVisualDepth = Math.max(1, options.maxVisualDepth ?? DEFAULT_MAX_VISUAL_DEPTH);

  // Sort reply comments ascending by floorIndex (skip OP floor 0 from tree nodes)
  const sortedReplies = comments
    .filter((c) => c.floorIndex > 0)
    .slice()
    .sort((a, b) => a.floorIndex - b.floorIndex);

  const loadedFloors = new Set<number>();
  for (const c of sortedReplies) loadedFloors.add(c.floorIndex);

  const nodes = new Map<number, ReplyTreeNode>();
  // Tracks earlier reply floors per lowercased username for conservative unique-@ linking
  const earlierFloorsByUser = new Map<string, number[]>();

  let linkedCount = 0;
  let crossPageMissingCount = 0;

  for (const c of sortedReplies) {
    const hint = getCachedReplyHint(c, options.postId);
    let resolvedParent: number | null = null;
    let source = hint.source;

    if (hint.explicitFloor !== null) {
      // Replying directly to OP (#0) stays a top-level comment in the reply tree
      if (hint.explicitFloor >= 1 && hint.explicitFloor < c.floorIndex) {
        resolvedParent = hint.explicitFloor;
      } else {
        source = 'none';
      }
    } else if (hint.source === 'unique-at' && hint.mentionName) {
      const key = hint.mentionName.toLowerCase();
      const prevFloors = earlierFloorsByUser.get(key);
      // Conservative mode: link ONLY when the mentioned user spoke EXACTLY ONCE earlier
      if (prevFloors && prevFloors.length === 1 && prevFloors[0] < c.floorIndex) {
        resolvedParent = prevFloors[0];
      } else {
        source = 'none';
      }
    }

    const parentLoaded = resolvedParent !== null && loadedFloors.has(resolvedParent);
    const missingParentPage =
      resolvedParent !== null && !parentLoaded
        ? estimatePageForFloor(resolvedParent, perPage)
        : null;

    if (resolvedParent !== null) {
      linkedCount++;
      if (!parentLoaded) crossPageMissingCount++;
    }

    nodes.set(c.floorIndex, {
      floorIndex: c.floorIndex,
      commentId: c.commentId,
      parentFloor: resolvedParent,
      parentLoaded,
      missingParentPage,
      parentAuthorHint: hint.mentionName,
      source,
      children: [],
      descendantCount: 0,
      depth: 0,
      visualDepth: 0,
    });

    const authorKey = (c.posterName || '').trim().toLowerCase();
    if (authorKey) {
      const arr = earlierFloorsByUser.get(authorKey);
      if (arr) arr.push(c.floorIndex);
      else earlierFloorsByUser.set(authorKey, [c.floorIndex]);
    }
  }

  // Link parent -> children adjacency and collect root floors
  const roots: number[] = [];
  for (const c of sortedReplies) {
    const node = nodes.get(c.floorIndex)!;
    if (node.parentFloor !== null && node.parentLoaded) {
      const parent = nodes.get(node.parentFloor);
      if (parent) {
        parent.children.push(node.floorIndex);
        continue;
      }
    }
    roots.push(node.floorIndex);
  }

  // Top-down depth assignment (strictly parentFloor < floorIndex guarantees no cycles)
  const assignDepth = (floor: number, depth: number) => {
    const node = nodes.get(floor);
    if (!node) return;
    node.depth = depth;
    node.visualDepth = Math.min(depth, maxVisualDepth);
    for (const childFloor of node.children) {
      assignDepth(childFloor, depth + 1);
    }
  };
  for (const rootFloor of roots) {
    assignDepth(rootFloor, 0);
  }

  // Bottom-up descendant counts (iterate descending by floorIndex since children always > parent)
  for (let i = sortedReplies.length - 1; i >= 0; i--) {
    const node = nodes.get(sortedReplies[i].floorIndex)!;
    if (node.parentFloor !== null && node.parentLoaded) {
      const parent = nodes.get(node.parentFloor);
      if (parent) {
        parent.descendantCount += 1 + node.descendantCount;
      }
    }
  }

  return {
    nodes,
    roots,
    linkedCount,
    crossPageMissingCount,
  };
}

export interface FlattenTreeOptions {
  /** Parent floors whose collapsed children have been expanded by the user. */
  expandedParents?: ReadonlySet<number>;
  /** Maximum direct children shown before folding (default 3). */
  maxVisibleSiblings?: number;
  /** Depth from which sub-branches collapse by default (default 2). */
  collapseAtDepth?: number;
}

/**
 * Flattens a `ReplyTreeIndex` into an ordered list of renderable comment rows
 * and collapsible branch placeholders so large threads keep DOM count tiny.
 */
export function flattenReplyTree(
  index: ReplyTreeIndex,
  options?: FlattenTreeOptions
): FlattenedTreeRow[] {
  const expanded = options?.expandedParents;
  const maxSiblings = Math.max(1, options?.maxVisibleSiblings ?? DEFAULT_COLLAPSE_SIBLINGS);
  const collapseDepth = Math.max(1, options?.collapseAtDepth ?? DEFAULT_COLLAPSE_DEPTH);
  const out: FlattenedTreeRow[] = [];

  const countSubtree = (floor: number): number => {
    const n = index.nodes.get(floor);
    return n ? 1 + n.descendantCount : 0;
  };

  const visit = (floor: number) => {
    const node = index.nodes.get(floor);
    if (!node) return;
    out.push({ kind: 'comment', floorIndex: floor, node });

    if (node.children.length === 0) return;

    const isExpanded = Boolean(expanded?.has(floor));
    if (!isExpanded && node.depth >= collapseDepth) {
      out.push({
        kind: 'collapsed',
        parentFloor: floor,
        hiddenCount: node.descendantCount,
        visualDepth: Math.min(node.visualDepth + 1, DEFAULT_MAX_VISUAL_DEPTH),
      });
      return;
    }

    const visibleLimit = isExpanded ? node.children.length : maxSiblings;
    const shown = node.children.slice(0, visibleLimit);
    const hidden = node.children.slice(visibleLimit);

    for (const childFloor of shown) {
      visit(childFloor);
    }

    if (hidden.length > 0) {
      let hiddenTotal = 0;
      for (const h of hidden) hiddenTotal += countSubtree(h);
      out.push({
        kind: 'collapsed',
        parentFloor: floor,
        hiddenCount: hiddenTotal,
        visualDepth: Math.min(node.visualDepth + 1, DEFAULT_MAX_VISUAL_DEPTH),
      });
    }
  };

  for (const rootFloor of index.roots) {
    visit(rootFloor);
  }

  return out;
}

/** Collects all loaded descendant floors of `rootFloor` in DFS order for inline branch previews. */
export function collectBranchDescendants(
  index: ReplyTreeIndex,
  rootFloor: number,
  maxItems = 40
): Array<{ floorIndex: number; relativeDepth: number }> {
  const root = index.nodes.get(rootFloor);
  if (!root || root.children.length === 0) return [];
  const out: Array<{ floorIndex: number; relativeDepth: number }> = [];

  const walk = (floor: number, relDepth: number) => {
    const node = index.nodes.get(floor);
    if (!node) return;
    for (const child of node.children) {
      if (out.length >= maxItems) return;
      out.push({ floorIndex: child, relativeDepth: Math.min(relDepth, 3) });
      walk(child, relDepth + 1);
    }
  };

  walk(rootFloor, 1);
  return out;
}

/** Fast 1-line plain-text summary of a comment without touching the DOM. */
export function extractCommentSnippet(
  markdown?: string,
  html?: string,
  maxLen = 90
): string {
  let raw = (markdown || '').trim();
  if (raw) {
    // Drop leading quote lines so the preview shows what the parent actually said
    const nonQuoteLines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('>'));
    raw = (nonQuoteLines.length > 0 ? nonQuoteLines.join(' ') : raw.replace(/^>\s*/gm, ''))
      .replace(/```[\s\S]*?```/g, '[代码]')
      .replace(/!\[sticker:[^\]]*\]\([^)]+\)/gi, '[表情]')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '[图片]')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_~`#]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  } else if (html) {
    raw = html
      .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, ' ')
      .replace(/<img[^>]*class=["'][^"']*sticker[^"']*["'][^>]*>/gi, '[表情]')
      .replace(/<img[^>]*>/gi, '[图片]')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (!raw) return '（图片/富媒体内容）';
  return raw.length > maxLen ? `${raw.slice(0, maxLen).trimEnd()}…` : raw;
}
