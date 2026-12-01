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
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const reqIdRef = useRef(0);

  const callbacksRef = useRef({ onReadUpdated, onHistoryUpdated, onError });
  callbacksRef.current = { onReadUpdated, onHistoryUpdated, onError };

  const loadPost = useCallback(async (id: number, pageNo = 1, force = false) => {
    abortRef.current?.abort();
    const reqId = ++reqIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    const warm = !force ? peekCachedPostPage(id, pageNo) : null;
    if (warm) {
      setPost(warm);
      setComments(warm.comments);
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
      setComments(detail.comments);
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
  }, []);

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
    setPage(safePage);
    setPost(warm);
    setComments(warm ? warm.comments : []);
    setLoadedPages(warm ? [safePage] : []);
    setError(null);
    setPostId(id);
  }, []);

  const closePost = useCallback(() => {
    abortRef.current?.abort();
    setPostId(null);
    setError(null);
  }, []);

  const goPage = useCallback((pageNo: number) => {
    setPage(Math.max(1, pageNo));
  }, []);

  const reload = useCallback(() => {
    if (!postId) return;
    void loadPost(postId, page, true);
  }, [postId, page, loadPost]);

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
    error,
    hasMoreComments,
    openPost,
    closePost,
    goPage,
    reload,
    loadAllComments,
    prefetch,
  };
}
