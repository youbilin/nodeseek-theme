import type { NsCommentItem, NsPageConfig, NsPostDetail, NsVoteInfo } from '../../types/nodeseek';
import { seedUserBadge } from '../user-badges';
import {
  cacheGet,
  cacheSet,
  dedupeInflight,
  fetchDoc,
  fetchJson,
  generateCsrfToken,
  getActiveRequestCount,
  invalidateCache,
  isGlobalRateLimited,
  parseIntSafe,
} from './client';
import { renderBasicMarkdown } from './format';

/* ── Parse Post Detail & Comments (+ Embedded Vote IDs) ───────────────────── */
export function extractVoteIdsFromHtml(html: string): number[] {
  const ids: number[] = [];
  const seen = new Set<number>();
  const rx = /data-href=["']nsapp:\/\/vote\?[^"']*id=(\d+)[^"']*["']/gi;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(html)) !== null) {
    const id = parseInt(m[1], 10);
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

const MD_VOTE_RX = /nsapp:\/\/vote\?[^\s)"']*id=(\d+)/gi;

export function parsePostDetailFromDoc(doc: Document, config: NsPageConfig | null): NsPostDetail | null {
  const pd = config?.postData;
  if (!pd) return null;

  const htmlByCommentId = new Map<number, string>();
  const htmlByFloor = new Map<number, string>();
  interface DomEditMeta {
    editedDate?: string;
    editedDateFormated?: string;
    editedDateRel?: string;
    editedBy?: string;
  }
  const editMetaByCommentId = new Map<number, DomEditMeta>();
  const editMetaByFloor = new Map<number, DomEditMeta>();
  const voteIds: number[] = [];
  const seenVotes = new Set<number>();

  doc.querySelectorAll('.content-item').forEach((item) => {
    const cid = parseInt(item.getAttribute('data-comment-id') || '0', 10);
    const floor = parseInt(item.getAttribute('id') || '-1', 10);
    const editedEl = item.querySelector('.date-updated, .date-edited');
    if (editedEl) {
      const editedTitle = (editedEl.getAttribute('title') || '').trim();
      const editedTimeEl = editedEl.querySelector('time');
      const dtAttr = editedTimeEl?.getAttribute('datetime') || editedEl.getAttribute('datetime') || '';
      const rawText = (editedEl.textContent || '').replace(/\s+/g, ' ').trim();
      const relText = rawText.replace(/^edited\s+/i, '').trim();
      // Native title format: "Edited 2026-07-22 11:52:40 by 酒神"
      const titleMatch = /edited\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(?::\d{2})?)(?:\s+by\s+(.+))?$/i.exec(
        editedTitle
      );
      const editedDateFormated = titleMatch?.[1]?.trim() || editedTimeEl?.getAttribute('title')?.trim() || undefined;
      const editedBy = titleMatch?.[2]?.trim() || undefined;
      const editedDate = dtAttr || undefined;
      if (editedDate || editedDateFormated || relText) {
        const meta: DomEditMeta = {
          editedDate,
          editedDateFormated,
          editedDateRel: relText || undefined,
          editedBy,
        };
        if (cid) editMetaByCommentId.set(cid, meta);
        if (floor >= 0) editMetaByFloor.set(floor, meta);
      }
    }
    const article = item.querySelector('article.post-content');
    if (!article) return;
    const html = article.innerHTML;
    // Skip dead xterm.js DOM so we cleanly render from c.markdown with our ANSI + Magic Tabs renderer
    const mutatedByXterm = Boolean(article.querySelector('.terminal-container, .xterm'));
    if (!mutatedByXterm) {
      if (cid) htmlByCommentId.set(cid, html);
      if (floor >= 0) htmlByFloor.set(floor, html);
    }
    for (const vid of extractVoteIdsFromHtml(html)) {
      if (!seenVotes.has(vid)) {
        seenVotes.add(vid);
        voteIds.push(vid);
      }
    }
  });

  const rawComments = pd.comments || [];
  const comments: NsCommentItem[] = new Array(rawComments.length);
  for (let i = 0; i < rawComments.length; i++) {
    const c = rawComments[i];
    MD_VOTE_RX.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = MD_VOTE_RX.exec(c.markdown || '')) !== null) {
      const id = parseInt(m[1], 10);
      if (id && !seenVotes.has(id)) {
        seenVotes.add(id);
        voteIds.push(id);
      }
    }
    if (c.poster?.uid && c.poster.roles && c.poster.roles.length > 0) {
      seedUserBadge({
        uid: c.poster.uid,
        name: c.poster.name,
        roles: c.poster.roles,
      });
    }
    const domEdit = editMetaByCommentId.get(c.commentId) ?? editMetaByFloor.get(c.floorIndex);
    const mergedTime = domEdit
      ? {
          ...c.time,
          editedDate: c.time?.editedDate || domEdit.editedDate || domEdit.editedDateFormated,
          editedDateFormated: c.time?.editedDateFormated || domEdit.editedDateFormated,
          editedDateRel: c.time?.editedDateRel || domEdit.editedDateRel,
          editedBy: c.time?.editedBy || domEdit.editedBy,
        }
      : c.time;
    comments[i] = {
      ...c,
      time: mergedTime,
      html:
        htmlByCommentId.get(c.commentId) ??
        htmlByFloor.get(c.floorIndex) ??
        renderBasicMarkdown(c.markdown || ''),
    };
  }

  const hasVote = voteIds.length > 0 || Boolean(doc.querySelector('.vote-wrapper, [data-vote-id], .nsk-vote'));

  // Cross-check pagination from `.nsk-pager` DOM in case `pd.postPageCount` is absent or stale
  let pagerCurrentPage = 0;
  let pagerMaxPage = 1;
  doc.querySelectorAll('.nsk-pager').forEach((pager) => {
    const curEl = pager.querySelector('.pager-cur');
    if (curEl) {
      const cur = parseIntSafe(curEl.textContent);
      if (cur > pagerCurrentPage) pagerCurrentPage = cur;
    }
    pager.querySelectorAll('.pager-pos, a[href]').forEach((el) => {
      const href = el.getAttribute('href') || '';
      const hrefMatch = /\/post-\d+-(\d+)/.exec(href);
      if (hrefMatch) {
        const n = parseInt(hrefMatch[1], 10);
        if (n > pagerMaxPage) pagerMaxPage = n;
      }
      if (el.classList.contains('pager-pos') && !el.classList.contains('pager-next') && !el.classList.contains('pager-prev')) {
        const n = parseIntSafe(el.textContent);
        if (n > pagerMaxPage) pagerMaxPage = n;
      }
    });
  });

  const commentsPerPage = Math.max(1, Number(config?.commmentPerPage) || 10);
  const resolvedPostPage = Math.max(1, Number(pd.postPage) || pagerCurrentPage || 1);
  const resolvedPageCount = Math.max(1, Number(pd.postPageCount) || 1, pagerMaxPage, resolvedPostPage);

  return {
    postId: pd.postId,
    title: pd.title,
    category: pd.category,
    categoryWord: pd.categoryWord,
    categoryLink: pd.categoryLink,
    postPage: resolvedPostPage,
    postPageCount: resolvedPageCount,
    commentsPerPage,
    rank: pd.rank || 0,
    views: parseIntSafe(String(pd.views)),
    collectionCount: pd.collectionCount || 0,
    collected: Boolean(pd.collected),
    op: pd.op,
    locked: pd.locked || 0,
    award: pd.award || 0,
    comments,
    hasVote,
    voteIds,
  };
}

export function peekCachedPostPage(postId: number, page = 1): NsPostDetail | null {
  return cacheGet<NsPostDetail>(`post:${postId}:${page}`);
}

export function seedPostCache(post: NsPostDetail): void {
  cacheSet(`post:${post.postId}:${post.postPage || 1}`, post, 45_000);
}

const prefetchInFlight = new Set<number>();
let lastPrefetchAt = 0;
const PREFETCH_COOLDOWN_MS = 900;

export function prefetchPostPage(postId: number): void {
  if (!postId || prefetchInFlight.has(postId)) return;
  if (peekCachedPostPage(postId, 1)) return;
  if (isGlobalRateLimited()) return;
  if (getActiveRequestCount() >= 1) return;
  const now = Date.now();
  if (now - lastPrefetchAt < PREFETCH_COOLDOWN_MS) return;
  lastPrefetchAt = now;
  prefetchInFlight.add(postId);
  void fetchPostPage(postId, 1, false)
    .catch(() => {})
    .finally(() => {
      prefetchInFlight.delete(postId);
    });
}

export async function fetchPostPage(
  postId: number,
  page = 1,
  force = false,
  signal?: AbortSignal
): Promise<NsPostDetail> {
  const url = `/post-${postId}-${page}`;
  const cacheKey = `post:${postId}:${page}`;
  if (!force) {
    const cached = cacheGet<NsPostDetail>(cacheKey);
    if (cached) return cached;
  }
  return dedupeInflight(
    cacheKey,
    async () => {
      const { doc, config } = await fetchDoc(url, signal);
      const parsed = parsePostDetailFromDoc(doc, config);
      if (!parsed) {
        throw new Error('该帖子可能需要更高权限查看或已被删除');
      }
      cacheSet(cacheKey, parsed, 45_000);
      return parsed;
    },
    { signal, bypass: force }
  );
}

export async function fetchAllPostComments(
  post: NsPostDetail,
  existingComments: NsCommentItem[],
  loadedPages: number[],
  options?: { maxPages?: number; onProgress?: (done: number, total: number) => void }
): Promise<NsCommentItem[]> {
  const loadedSet = new Set(loadedPages);
  const maxPages = Math.min(post.postPageCount, options?.maxPages ?? 20);
  const missing: number[] = [];
  for (let p = 1; p <= maxPages; p++) {
    if (!loadedSet.has(p)) missing.push(p);
  }
  if (missing.length === 0) {
    return [...existingComments].sort((a, b) => a.floorIndex - b.floorIndex);
  }

  const byId = new Map<number, NsCommentItem>();
  for (const c of existingComments) byId.set(c.commentId, c);

  let done = 0;
  options?.onProgress?.(0, missing.length);

  // Fetch in polite batches of 2 with 220ms spacing; stop early if site rate-limits
  for (let i = 0; i < missing.length; i += 2) {
    if (i > 0) {
      if (isGlobalRateLimited()) break;
      await new Promise((r) => window.setTimeout(r, 220));
    }
    const batch = missing.slice(i, i + 2);
    await Promise.all(
      batch.map(async (page) => {
        try {
          const res = await fetchPostPage(post.postId, page, false);
          for (const c of res.comments) {
            if (!byId.has(c.commentId)) byId.set(c.commentId, c);
          }
        } catch {
          // Stop silently on rate-limit / error; caller still gets all loaded pages
        } finally {
          done++;
          options?.onProgress?.(done, missing.length);
        }
      })
    );
  }

  return Array.from(byId.values()).sort((a, b) => a.floorIndex - b.floorIndex);
}

/* ── Vote APIs ────────────────────────────────────────────────────────────── */
export async function apiVoteInfo(voteId: number): Promise<NsVoteInfo | null> {
  const res = await fetchJson<{ success: boolean; vote?: NsVoteInfo; message?: string }>(
    `/api/vote/info/${voteId}`
  );
  if (!res.success || !res.vote) return null;
  return res.vote;
}

export async function apiVoteSubmit(ids: number[]): Promise<{ success: boolean; message?: string }> {
  return fetchJson('/api/vote/voteforitem', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids }),
  });
}

/* ── Reactions & Content Write APIs ───────────────────────────────────────── */
export async function apiUpvote(commentId: number): Promise<{ success: boolean; current?: number; message?: string }> {
  return fetchJson('/api/statistics/upvote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ commentId, action: 'add' }),
  });
}

export async function apiLikeOrDislike(
  commentId: number,
  type: 'like' | 'dislike'
): Promise<{ success: boolean; current?: number; coin?: number; message?: string }> {
  return fetchJson(`/api/statistics/${type}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ commentId, action: 'add' }),
  });
}

export async function apiToggleCollection(
  postId: number,
  collected: boolean
): Promise<{ success: boolean; message?: string; postCollectionCount?: number }> {
  const res = await fetchJson<{ success: boolean; message?: string; postCollectionCount?: number }>(
    '/api/statistics/collection',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ postId, action: collected ? 'remove' : 'add' }),
    }
  );
  if (res.success) {
    invalidateCache(`post:${postId}:`);
    invalidateCache('space:col:');
  }
  return res;
}

export async function apiPinComment(
  postId: number,
  commentId: number,
  pined: boolean
): Promise<{ success: boolean; message?: string }> {
  const res = await fetchJson<{ success: boolean; message?: string }>('/api/content/pin-comment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ postId, commentId, action: pined ? 'remove' : 'add' }),
  });
  if (res.success) invalidateCache(`post:${postId}:`);
  return res;
}

export async function apiNewComment(
  postId: number,
  content: string
): Promise<{ success: boolean; message?: string; redirect?: string; redirectHash?: string }> {
  const res = await fetchJson<{ success: boolean; message?: string; redirect?: string; redirectHash?: string }>(
    '/api/content/new-comment',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'csrf-token': generateCsrfToken(16),
      },
      body: JSON.stringify({ content, mode: 'new-comment', postId }),
    }
  );
  if (res.success) invalidateCache(`post:${postId}:`);
  return res;
}

export async function apiNewDiscussion(payload: {
  title: string;
  content: string;
  category: string;
  rank: number;
}): Promise<{ success: boolean; message?: string; redirect?: string; redirectHash?: string }> {
  const res = await fetchJson<{ success: boolean; message?: string; redirect?: string; redirectHash?: string }>(
    '/api/content/new-discussion',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'csrf-token': generateCsrfToken(16),
      },
      body: JSON.stringify({ ...payload, mode: 'new-discussion' }),
    }
  );
  if (res.success) invalidateCache('feed:');
  return res;
}

export async function apiEditDiscussion(payload: {
  postId: number;
  title: string;
  content: string;
  rank: number;
}): Promise<{ success: boolean; message?: string }> {
  const res = await fetchJson<{ success: boolean; message?: string }>('/api/content/edit-discussion', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'csrf-token': generateCsrfToken(16),
    },
    body: JSON.stringify({ ...payload, mode: 'edit-discussion' }),
  });
  if (res.success) invalidateCache(`post:${payload.postId}:`);
  return res;
}

export async function apiEditComment(payload: {
  commentId: number;
  content: string;
  postId: number;
}): Promise<{ success: boolean; message?: string }> {
  const res = await fetchJson<{ success: boolean; message?: string }>('/api/content/edit-comment', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'csrf-token': generateCsrfToken(16),
    },
    body: JSON.stringify({ commentId: payload.commentId, content: payload.content, mode: 'edit-comment' }),
  });
  if (res.success) invalidateCache(`post:${payload.postId}:`);
  return res;
}
