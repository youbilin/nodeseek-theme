import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { NsCommentItem, NsPostDetail, ReadingHistoryItem } from '../types/nodeseek';
import {
  fetchAllPostComments,
  fetchPostPage,
  isAbortError,
  peekCachedPostPage,
  prefetchPostPage,
} from '../services/nodeseek-api';
import { markPostRead, recordReadingHistory, type ReadRecord } from '../services/storage';

export interface UsePostReaderOptions {
  initialPostId?: number | null;
  initialPage?: number;
  maxAllCommentPages?: number;
  onReadUpdated?: (readMap: Record<string, ReadRecord>) => void;
  onHistoryUpdated?: (history: ReadingHistoryItem[]) => void;
  onError?: (message: string) => void;
}

/**
 * Race-safe post reader controller for NodeSeek themes.
 *
 * Handles:
 * - Instant warm-cache paint (`peekCachedPostPage`) on open
 * - `AbortController` + monotonic `requestId` guard against stale replies
 * - Page switching, full-thread comment expansion (`fetchAllPostComments`), and hover prefetch
 * - Automatic read-state & reading-history persistence
 */
export function usePostReader(options: UsePostReaderOptions = {}) {
  const {
    initialPostId = null,
    initialPage = 1,
    maxAllCommentPages = 40,
    onReadUpdated,
    onHistoryUpdated,
    onError,
  } = options;

  const [postId, setPostId] = useState<number | null>(initialPostId);
  const [page, setPage] = useState<number>(Math.max(1, initialPage));
  const [post, setPost] = useState<NsPostDetail | null>(() =>
    initialPostId ? peekCachedPostPage(initialPostId, Math.max(1, initialPage)) : null
  );
  const [comments, setComments] = useState<NsCommentItem[]>(() => post?.comments || []);
  const [loadedPages, setLoadedPages] = useState<number[]>(() => (post ? [Math.max(1, initialPage)] : []));
  const [loading, setLoading] = useState(false);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [loadingExtraPage, setLoadingExtraPage] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const reqIdRef = useRef(0);
  const opCacheRef = useRef<{ postId: number; comment: NsCommentItem } | null>(
    post && initialPostId
      ? (() => {
          const op = post.comments.find((c) => c.floorIndex === 0);
          return op ? { postId: initialPostId, comment: op } : null;
        })()
      : null
  );

  const callbacksRef = useRef({ onReadUpdated, onHistoryUpdated, onError });
  callbacksRef.current = { onReadUpdated, onHistoryUpdated, onError };

  const mergeOpIfNeeded = useCallback((pid: number, list: NsCommentItem[]): NsCommentItem[] => {
    const incomingOp = list.find((c) => c.floorIndex === 0);
    if (incomingOp) {
      opCacheRef.current = { postId: pid, comment: incomingOp };
      return list;
    }
    const cachedOp = opCacheRef.current;
    if (cachedOp && cachedOp.postId === pid) {
      return [cachedOp.comment, ...list];
    }
    return list;
  }, []);

  const loadPost = useCallback(async (id: number, pageNo = 1, force = false) => {
    abortRef.current?.abort();
    const reqId = ++reqIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    const warm = !force ? peekCachedPostPage(id, pageNo) : null;
    if (warm) {
      setPost(warm);
      setComments(mergeOpIfNeeded(id, warm.comments));
      setLoadedPages([pageNo]);
      setLoading(false);
      setError(null);
    } else {
      setLoading(true);
      setError(null);
    }

    try {
      const detail = await fetchPostPage(id, pageNo, force, controller.signal);
      if (reqId !== reqIdRef.current) return;
      setPost(detail);
      setComments(mergeOpIfNeeded(id, detail.comments));
      setLoadedPages([pageNo]);
      const nextRead = markPostRead(id, (detail.comments || []).length);
      callbacksRef.current.onReadUpdated?.(nextRead);
      const nextHistory = recordReadingHistory({
        postId: id,
        title: detail.title,
        authorName: detail.op.name,
        authorUid: detail.op.uid,
        categoryKey: detail.category,
        categoryName: detail.categoryWord || detail.category,
      });
      callbacksRef.current.onHistoryUpdated?.(nextHistory);
    } catch (err) {
      if (reqId !== reqIdRef.current || isAbortError(err)) return;
      const msg = err instanceof Error ? err.message : '帖子加载失败';
      setError(msg);
      callbacksRef.current.onError?.(msg);
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, [mergeOpIfNeeded]);

  useEffect(() => {
    if (!postId) return;
    void loadPost(postId, page);
    return () => {
      abortRef.current?.abort();
    };
  }, [postId, page, loadPost]);

  const openPost = useCallback((id: number, pageNo = 1) => {
    const safePage = Math.max(1, pageNo);
    const warm = peekCachedPostPage(id, safePage);
    if (opCacheRef.current && opCacheRef.current.postId !== id) {
      opCacheRef.current = null;
    }
    setPage(safePage);
    setPost(warm);
    setComments(warm ? mergeOpIfNeeded(id, warm.comments) : []);
    setLoadedPages(warm ? [safePage] : []);
    setError(null);
    setPostId(id);
  }, [mergeOpIfNeeded]);

  const closePost = useCallback(() => {
    abortRef.current?.abort();
    opCacheRef.current = null;
    setPostId(null);
    setError(null);
  }, []);

  const goPage = useCallback((pageNo: number) => {
    setPage(Math.max(1, pageNo));
  }, []);

  const goLastPage = useCallback(() => {
    if (!postId || !post) return;
    const last = Math.max(1, post.postPageCount || 1);
    if (page === last) {
      void loadPost(postId, last, true);
    } else {
      setPage(last);
    }
  }, [postId, post, page, loadPost]);

  const reload = useCallback(() => {
    if (!postId) return;
    void loadPost(postId, page, true);
  }, [postId, page, loadPost]);

  /** Refreshes a single comment page in-place (preserving other loaded pages after editing a comment). */
  const refreshCommentPage = useCallback(
    async (pageNo?: number): Promise<void> => {
      if (!postId) return;
      const targetPage = Math.max(1, pageNo ?? page);
      try {
        const fresh = await fetchPostPage(postId, targetPage, true);
        setPost((prev) =>
          prev && prev.postId === postId
            ? { ...prev, postPageCount: Math.max(prev.postPageCount, fresh.postPageCount) }
            : fresh
        );
        setComments((prev) => {
          const byId = new Map<number, NsCommentItem>();
          for (const c of prev) byId.set(c.commentId, c);
          for (const c of fresh.comments) byId.set(c.commentId, c);
          return mergeOpIfNeeded(
            postId,
            Array.from(byId.values()).sort((a, b) => a.floorIndex - b.floorIndex)
          );
        });
        setLoadedPages((prev) =>
          prev.includes(targetPage) ? prev : [...prev, targetPage].sort((a, b) => a - b)
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : '刷新评论失败';
        callbacksRef.current.onError?.(msg);
      }
    },
    [postId, page, mergeOpIfNeeded]
  );

  /** Jumps to the latest page after posting a new reply (handles crossing a page boundary). */
  const reloadLatestPage = useCallback(async (): Promise<void> => {
    if (!postId) return;
    const estLast = Math.max(1, post?.postPageCount || page || 1);
    try {
      let latest = await fetchPostPage(postId, estLast, true);
      if (latest.postPageCount > estLast) {
        latest = await fetchPostPage(postId, latest.postPageCount, true);
      }
      setPage(latest.postPage);
      setPost(latest);
      setComments(mergeOpIfNeeded(postId, latest.comments));
      setLoadedPages([latest.postPage]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '加载最新回复失败';
      callbacksRef.current.onError?.(msg);
    }
  }, [postId, post?.postPageCount, page, mergeOpIfNeeded]);

  const loadAllComments = useCallback(async () => {
    if (!post || commentsLoading) return;
    setCommentsLoading(true);
    try {
      const merged = await fetchAllPostComments(post, comments, loadedPages, {
        maxPages: maxAllCommentPages,
      });
      setComments(merged);
      setLoadedPages(Array.from({ length: post.postPageCount }, (_, i) => i + 1));
    } catch (err) {
      const msg = err instanceof Error ? err.message : '加载全部回复失败';
      callbacksRef.current.onError?.(msg);
    } finally {
      setCommentsLoading(false);
    }
  }, [post, comments, loadedPages, commentsLoading, maxAllCommentPages]);

  /** Scheme A cross-page lazy loader: fetches ONLY one target page and merges it into current comments. */
  const loadExtraPage = useCallback(
    async (pageNo: number): Promise<boolean> => {
      if (!post || !postId || pageNo < 1 || pageNo > post.postPageCount) return false;
      if (loadedPages.includes(pageNo) || loadingExtraPage === pageNo) return true;
      setLoadingExtraPage(pageNo);
      try {
        const res = await fetchPostPage(postId, pageNo, false);
        setComments((prev) => {
          const byId = new Map<number, NsCommentItem>();
          for (const c of prev) byId.set(c.commentId, c);
          for (const c of res.comments) {
            if (!byId.has(c.commentId)) byId.set(c.commentId, c);
          }
          return Array.from(byId.values()).sort((a, b) => a.floorIndex - b.floorIndex);
        });
        setLoadedPages((prev) => (prev.includes(pageNo) ? prev : [...prev, pageNo].sort((a, b) => a - b)));
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : `加载第 ${pageNo} 页失败`;
        callbacksRef.current.onError?.(msg);
        return false;
      } finally {
        setLoadingExtraPage((cur) => (cur === pageNo ? null : cur));
      }
    },
    [post, postId, loadedPages, loadingExtraPage]
  );

  const prefetch = useCallback((id: number) => {
    prefetchPostPage(id);
  }, []);

  const hasMoreComments = Boolean(post && loadedPages.length < post.postPageCount);

  return {
    postId,
    page,
    post,
    comments,
    loadedPages,
    loading,
    commentsLoading,
    loadingExtraPage,
    error,
    hasMoreComments,
    openPost,
    closePost,
    goPage,
    goLastPage,
    reload,
    refreshCommentPage,
    reloadLatestPage,
    loadAllComments,
    loadExtraPage,
    prefetch,
  };
}
