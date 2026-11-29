import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  AppleUiSettings,
  AssetTab,
  ExportMdMode,
  MainViewKind,
  NsCommentItem,
  NsPostDetail,
  NsUser,
  ReadingHistoryItem,
  SpaceTab,
} from '@ns-shared/types/nodeseek';
import {
  apiEditComment,
  apiLikeOrDislike,
  apiNewComment,
  apiPinComment,
  apiTodayProgress,
  apiToggleCollection,
  apiUpvote,
  fetchAllPostComments,
  fetchPostPage,
  formatExactTime,
  formatRelativeTime,
  getRuntimePageConfig,
  isAbortError,
  parsePostDetailFromDoc,
  peekCachedPostPage,
  resolveMemberUidByName,
  seedPostCache,
} from '@ns-shared/services/nodeseek-api';
import { ReplyComposer, type ReplyTarget } from './ReplyComposer';
import { VoteCard } from './VoteCard';
import { UserInlineBadges } from './UserInlineBadges';
import { requestUserBadges } from '@ns-shared/services/user-badges';
import { enhanceRichProse } from '@ns-shared/utils/rich-render';
import { applyReportAnsiSizing } from '@ns-shared/utils/report-tabs';
import {
  buildPostMarkdown,
  buildSafeMdFilename,
  downloadMarkdownFile,
} from '@ns-shared/utils/export-md';
import { fuzzyMatchMultiField } from '@ns-shared/utils/fuzzy';
import type { TgWallpaperMode } from './TgWelcomeCanvas';
import {
  IconArrowDown,
  IconArrowUp,
  IconBookmark,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronUp,
  IconClose,
  IconCopy,
  IconDoubleCheck,
  IconDownload,
  IconDrumstick,
  IconEdit,
  IconExchange,
  IconExpand,
  IconExternal,
  IconEye,
  IconFileText,
  IconLink,
  IconLock,
  IconPin,
  IconQuote,
  IconRefresh,
  IconReply,
  IconSearch,
  IconThumbDown,
  IconThumbUp,
  IconWallpaper,
} from './Icons';

export interface TgChatCanvasProps {
  postId: number;
  wallpaper: TgWallpaperMode;
  alignMeRight: boolean;
  focusMode: boolean;
  onToggleFocus: () => void;
  onCycleWallpaper: () => void;
  initialTitle?: string;
  targetFloor?: number;
  targetCommentId?: number;
  openSeq?: number;
  user: NsUser | null;
  settings: AppleUiSettings;
  canPrev: boolean;
  canNext: boolean;
  onPrevPost: () => void;
  onNextPost: () => void;
  onClose: () => void;
  onOpenPost: (postId: number, title?: string, floor?: number, commentId?: number) => void;
  onOpenSpace: (uid: number, tab?: SpaceTab) => void;
  onSelectCategory: (cat: string) => void;
  onOpenCommunity: (view: Exclude<MainViewKind, 'feed'>, query?: string) => void;
  onOpenAssets: (tab: AssetTab) => void;
  onOpenInbox: (tab: 'reply' | 'atMe' | 'message', peerUid: number | null) => void;
  onOpenTransfer: (uid: number | null, name?: string, amount?: number, refId?: number) => void;
  onEditDiscussion: (post: NsPostDetail, opComment: NsCommentItem) => void;
  onOpenLightbox: (images: string[], index: number) => void;
  onMarkRead: (postId: number, commentsCount: number) => void;
  onRecordHistory: (item: Omit<ReadingHistoryItem, 'visitedAt'>) => void;
  onSaveNodeImageKey: (key: string) => void;
  onUpdateUser: (patch: Partial<NsUser>) => void;
  onBlockUser: (username: string) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

function sortCommentsForDisplay(list: NsCommentItem[]): NsCommentItem[] {
  const rankOf = (c: NsCommentItem) => (c.floorIndex === 0 ? 0 : c.pined ? 1 : c.hot ? 2 : 3);
  return [...list].sort((a, b) => rankOf(a) - rankOf(b) || a.floorIndex - b.floorIndex);
}

function appendUniqueComments(target: NsCommentItem[], incoming: NsCommentItem[], seen: Set<number>): void {
  for (const c of incoming) {
    if (!seen.has(c.commentId)) {
      target.push(c);
      seen.add(c.commentId);
    }
  }
}

function matchesTargetComment(
  list: NsCommentItem[],
  expectedFloor?: number,
  expectedCommentId?: number
): NsCommentItem | undefined {
  if (expectedCommentId && expectedCommentId > 0) {
    const byId = list.find((c) => c.commentId === expectedCommentId);
    if (byId) return byId;
  }
  if (expectedFloor !== undefined && expectedFloor >= 0) {
    return list.find((c) => c.floorIndex === expectedFloor);
  }
  return undefined;
}

function getNextUnloadedPage(loadedPages: number[], totalPages: number): number | null {
  if (totalPages <= 1) return null;
  const loadedSet = new Set(loadedPages);
  for (let p = 1; p <= totalPages; p++) {
    if (!loadedSet.has(p)) return p;
  }
  return null;
}

function peerColorVar(uid: number): string {
  return `var(--tg-peer-${Math.abs(uid || 0) % 7})`;
}

function formatCompact(n: number): string {
  if (n >= 10_000) return `${(n / 10_000).toFixed(1)}w`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function TgChatCanvas({
  postId,
  wallpaper,
  alignMeRight,
  focusMode,
  onToggleFocus,
  onCycleWallpaper,
  initialTitle,
  targetFloor,
  targetCommentId,
  openSeq,
  user,
  settings,
  canPrev,
  canNext,
  onPrevPost,
  onNextPost,
  onClose,
  onOpenPost,
  onOpenSpace,
  onSelectCategory,
  onOpenCommunity,
  onOpenAssets,
  onOpenInbox,
  onOpenTransfer,
  onEditDiscussion,
  onOpenLightbox,
  onMarkRead,
  onRecordHistory,
  onSaveNodeImageKey,
  onUpdateUser,
  onBlockUser,
  onToast,
}: TgChatCanvasProps) {
  const [post, setPost] = useState<NsPostDetail | null>(null);
  const [comments, setComments] = useState<NsCommentItem[]>([]);
  const [loadedPages, setLoadedPages] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [onlyOp, setOnlyOp] = useState(false);
  const [showQuickJump, setShowQuickJump] = useState(false);
  const [highlightedFloor, setHighlightedFloor] = useState<number | null>(null);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);

  // Markdown export menu
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportingMd, setExportingMd] = useState(false);
  const [exportPos, setExportPos] = useState<{ top: number; right: number }>({ top: 64, right: 24 });
  const exportBtnRef = useRef<HTMLButtonElement>(null);

  // In-post search & #floor jump
  const [postSearchOpen, setPostSearchOpen] = useState(false);
  const [postSearchQuery, setPostSearchQuery] = useState('');
  const [postSearchMatchIdx, setPostSearchMatchIdx] = useState(0);
  const postSearchInputRef = useRef<HTMLInputElement>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const scrollRafRef = useRef<number | null>(null);
  const moreSentinelRef = useRef<HTMLDivElement>(null);
  const commentsHeadRef = useRef<HTMLDivElement>(null);
  const reqIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const jumpScrollTimerRef = useRef<number | null>(null);
  const replyScrollTimerRef = useRef<number | null>(null);
  const onMarkReadRef = useRef(onMarkRead);
  onMarkReadRef.current = onMarkRead;
  const onRecordHistoryRef = useRef(onRecordHistory);
  onRecordHistoryRef.current = onRecordHistory;
  const consumedInitialSsrRef = useRef(false);

  const scheduleHighlightFloor = useCallback((floor: number, durationMs = 2400) => {
    if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    setHighlightedFloor(floor);
    highlightTimerRef.current = window.setTimeout(() => {
      highlightTimerRef.current = null;
      setHighlightedFloor(null);
    }, durationMs);
  }, []);

  const tryHydrateSync = (pid: number, page: number, ignoreInitialSsr = false): NsPostDetail | null => {
    if (page === 1 && !ignoreInitialSsr && !consumedInitialSsrRef.current) {
      const runtimeCfg = getRuntimePageConfig();
      if (runtimeCfg.postData?.postId === pid && (runtimeCfg.postData.postPage || 1) === 1) {
        const parsed = parsePostDetailFromDoc(document, runtimeCfg);
        if (parsed) {
          consumedInitialSsrRef.current = true;
          seedPostCache(parsed);
          return parsed;
        }
      }
    }
    return peekCachedPostPage(pid, page);
  };

  const scrollToTargetElement = useCallback(
    (floor?: number, commentId?: number, durationMs = 2800, behavior: ScrollBehavior = 'smooth'): boolean => {
      const container = scrollRef.current;
      if (!container) return false;
      let el: HTMLElement | null = null;
      if (commentId && commentId > 0) {
        el = container.querySelector<HTMLElement>(`[data-comment-id="${commentId}"]`);
      }
      if (!el && floor !== undefined && floor >= 0) {
        el = container.querySelector<HTMLElement>(`[data-floor="${floor}"]`);
      }
      if (!el) return false;

      const containerRect = container.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const targetTop = Math.max(
        0,
        container.scrollTop + (elRect.top - containerRect.top) - Math.max(24, (container.clientHeight - elRect.height) * 0.36)
      );
      container.scrollTo({ top: targetTop, behavior });

      const resolvedFloorAttr = el.getAttribute('data-floor');
      const resolvedFloor = resolvedFloorAttr !== null ? parseInt(resolvedFloorAttr, 10) : floor;
      if (resolvedFloor !== undefined && !Number.isNaN(resolvedFloor)) {
        scheduleHighlightFloor(resolvedFloor, durationMs);
      }
      return true;
    },
    [scheduleHighlightFloor]
  );

  const loadPost = useCallback(
    async (
      pid: number,
      page: number | 'last' = 1,
      force = false,
      expectedFloor?: number,
      expectedCommentId?: number
    ) => {
      abortRef.current?.abort();
      const reqId = ++reqIdRef.current;
      const hasFloorTarget = Boolean((expectedFloor && expectedFloor > 0) || (expectedCommentId && expectedCommentId > 0));

      setError(null);
      setReplyTarget(null);
      setOnlyOp(false);
      if (progressBarRef.current) progressBarRef.current.style.transform = 'scaleX(0)';
      setShowQuickJump(false);
      setExportMenuOpen(false);
      setPostSearchOpen(false);
      setPostSearchQuery('');
      setPostSearchMatchIdx(0);

      if (!force && typeof page === 'number' && !hasFloorTarget) {
        const synced = tryHydrateSync(pid, page);
        if (synced) {
          const sorted = sortCommentsForDisplay(synced.comments);
          setPost(synced);
          setComments(sorted);
          setLoadedPages([synced.postPage]);
          setLoading(false);
          const repliesTotal = Math.max(0, synced.comments.filter((c) => c.floorIndex > 0).length);
          onMarkReadRef.current(pid, repliesTotal);
          onRecordHistoryRef.current({
            postId: synced.postId,
            title: synced.title,
            authorName: synced.op?.name || '',
            authorUid: synced.op?.uid || 0,
            categoryKey: synced.category || '',
            categoryName: synced.categoryWord || '',
          });
          if (scrollRef.current) scrollRef.current.scrollTop = 0;
          return;
        }
      }

      setPost(null);
      setComments([]);
      setLoadedPages([]);
      setLoading(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        let p1: NsPostDetail;
        if (!force && !hasFloorTarget) {
          const s1 = tryHydrateSync(pid, 1);
          p1 = s1 || (await fetchPostPage(pid, 1, force, controller.signal));
        } else {
          p1 = await fetchPostPage(pid, 1, force || hasFloorTarget, controller.signal);
        }
        if (reqId !== reqIdRef.current) return;

        let merged: NsCommentItem[] = [...p1.comments];
        const seen = new Set(merged.map((c) => c.commentId));
        const pages = [1];

        let targetPage = page === 'last' ? p1.postPageCount : page;
        if (hasFloorTarget && p1.postPageCount > 1 && !matchesTargetComment(merged, expectedFloor, expectedCommentId)) {
          const perPage = Math.max(1, p1.commentsPerPage || 10);
          if (expectedFloor && expectedFloor > 0) {
            targetPage = Math.max(1, Math.min(p1.postPageCount, Math.floor((expectedFloor - 1) / perPage) + 1));
          } else {
            targetPage = p1.postPageCount;
          }
        }

        const loadAdditionalPage = async (pg: number) => {
          if (pg <= 1 || pg > p1.postPageCount || pages.includes(pg)) return;
          const pExtra = await fetchPostPage(pid, pg, force || hasFloorTarget, controller.signal);
          if (reqId !== reqIdRef.current) return;
          pages.push(pg);
          appendUniqueComments(merged, pExtra.comments, seen);
        };

        if (targetPage > 1 && targetPage <= p1.postPageCount) {
          await loadAdditionalPage(targetPage);
          if (reqId !== reqIdRef.current) return;
        }

        if (hasFloorTarget && p1.postPageCount > 1 && !matchesTargetComment(merged, expectedFloor, expectedCommentId)) {
          const probePages: number[] = [];
          if (targetPage > 2) probePages.push(targetPage - 1);
          if (targetPage < p1.postPageCount) probePages.push(targetPage + 1);
          if (!pages.includes(p1.postPageCount) && !probePages.includes(p1.postPageCount)) {
            probePages.push(p1.postPageCount);
          }
          for (const pg of probePages) {
            await loadAdditionalPage(pg);
            if (reqId !== reqIdRef.current) return;
            if (matchesTargetComment(merged, expectedFloor, expectedCommentId)) break;
          }
        }

        merged = sortCommentsForDisplay(merged);
        pages.sort((a, b) => a - b);

        setPost(p1);
        setComments(merged);
        setLoadedPages(pages);

        const maxFloor = merged.reduce((m, c) => Math.max(m, c.floorIndex), 0);
        onMarkReadRef.current(pid, maxFloor);
        onRecordHistoryRef.current({
          postId: p1.postId,
          title: p1.title,
          authorName: p1.op?.name || '',
          authorUid: p1.op?.uid || 0,
          categoryKey: p1.category || '',
          categoryName: p1.categoryWord || '',
        });

        if (!hasFloorTarget && scrollRef.current) {
          scrollRef.current.scrollTop = 0;
        }
      } catch (e) {
        if (reqId !== reqIdRef.current || isAbortError(e)) return;
        setError(e instanceof Error ? e.message : '加载帖子失败');
      } finally {
        if (reqId === reqIdRef.current) setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const hasFloorTarget = Boolean((targetFloor && targetFloor > 0) || (targetCommentId && targetCommentId > 0));
    const initialPage = targetFloor && targetFloor > 0 ? Math.floor((targetFloor - 1) / 10) + 1 : 1;
    void loadPost(postId, initialPage, hasFloorTarget, targetFloor, targetCommentId);
    return () => {
      abortRef.current?.abort();
    };
  }, [postId, targetFloor, targetCommentId, openSeq, loadPost]);

  const targetAlignKey =
    (targetFloor && targetFloor > 0) || (targetCommentId && targetCommentId > 0)
      ? `${postId}:${targetFloor ?? ''}:${targetCommentId ?? ''}:${openSeq ?? 0}`
      : '';

  useEffect(() => {
    if (!targetAlignKey || !post || post.postId !== postId || loading) return;
    let cancelled = false;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (cancelled) return;
        scrollToTargetElement(targetFloor, targetCommentId, 3200, 'auto');
      });
    });
    const settleTimer = window.setTimeout(() => {
      if (!cancelled) scrollToTargetElement(targetFloor, targetCommentId, 2800, 'smooth');
    }, 320);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(settleTimer);
    };
  }, [targetAlignKey, post?.postId, loading, comments.length, scrollToTargetElement]);

  const activePost = post && post.postId === postId ? post : null;
  const activeComments = activePost ? comments : [];
  const opComment = useMemo(() => activeComments.find((c) => c.floorIndex === 0) || null, [activeComments]);

  const commentsDomSig = useMemo(
    () => `${activePost?.postId ?? 0}:${loadedPages.join(',')}:${activeComments.length}`,
    [activePost?.postId, loadedPages, activeComments.length]
  );

  // Enhance rich prose: tabs, ANSI reports, code fold/copy
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !activePost) return;
    enhanceRichProse(root, {
      autoFoldLongCode: settings.autoFoldLongCode,
      reportRenderSize: settings.reportRenderSize,
      onToast,
    });
    const raf = requestAnimationFrame(() => applyReportAnsiSizing(root, settings.reportRenderSize));

    let ro: ResizeObserver | null = null;
    let resizeRaf: number | null = null;
    if (settings.reportRenderSize === 'auto' && typeof ResizeObserver !== 'undefined') {
      let lastWidth = root.clientWidth;
      ro = new ResizeObserver(() => {
        const w = root.clientWidth;
        if (w === lastWidth) return;
        lastWidth = w;
        if (resizeRaf !== null) cancelAnimationFrame(resizeRaf);
        resizeRaf = requestAnimationFrame(() => {
          resizeRaf = null;
          applyReportAnsiSizing(root, 'auto');
        });
      });
      ro.observe(root);
    }
    return () => {
      cancelAnimationFrame(raf);
      if (resizeRaf !== null) cancelAnimationFrame(resizeRaf);
      ro?.disconnect();
    };
  }, [commentsDomSig, opComment?.html, settings.autoFoldLongCode, settings.reportRenderSize, onToast]);

  useEffect(() => {
    if (!activePost || activeComments.length === 0) return;
    const uids = new Set<number>();
    if (activePost.op?.uid) uids.add(activePost.op.uid);
    for (const c of activeComments) {
      if (c.poster?.uid) uids.add(c.poster.uid);
    }
    if (uids.size > 0) requestUserBadges(uids, 'urgent');
  }, [commentsDomSig]);

  useEffect(() => {
    if (!postSearchOpen) return;
    const t = window.setTimeout(() => postSearchInputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [postSearchOpen]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
      if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
      if (jumpScrollTimerRef.current !== null) window.clearTimeout(jumpScrollTimerRef.current);
      if (replyScrollTimerRef.current !== null) window.clearTimeout(replyScrollTimerRef.current);
    };
  }, []);

  const maxLoadedPage = loadedPages.length > 0 ? Math.max(...loadedPages) : 1;
  const nextUnloadedPage = activePost ? getNextUnloadedPage(loadedPages, activePost.postPageCount) : null;
  const hasMorePages = nextUnloadedPage !== null;

  const loadNextPage = useCallback(async () => {
    if (!activePost || loadingMore || nextUnloadedPage === null) return;
    const targetPid = activePost.postId;
    const targetPg = nextUnloadedPage;
    setLoadingMore(true);
    try {
      const pNext = await fetchPostPage(targetPid, targetPg);
      if (targetPid !== postId) return;
      setComments((prev) => {
        const seen = new Set(prev.map((c) => c.commentId));
        const merged = [...prev];
        appendUniqueComments(merged, pNext.comments, seen);
        return sortCommentsForDisplay(merged);
      });
      setLoadedPages((prev) => (prev.includes(targetPg) ? prev : [...prev, targetPg].sort((a, b) => a - b)));
    } catch (e) {
      onToast(e instanceof Error ? e.message : '加载更多回复失败', 'error');
    } finally {
      setLoadingMore(false);
    }
  }, [activePost, loadingMore, nextUnloadedPage, postId, onToast]);

  useEffect(() => {
    const sentinel = moreSentinelRef.current;
    const root = scrollRef.current;
    if (!sentinel || !root || !hasMorePages || loading || loadingMore) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void loadNextPage();
      },
      { root, rootMargin: '320px 0px' }
    );
    io.observe(sentinel);
    return () => io.disconnect();
  }, [hasMorePages, loading, loadingMore, loadNextPage]);

  const jumpToFloor = useCallback(
    async (floor: number) => {
      if (!activePost) return;
      if (scrollToTargetElement(floor, undefined, 2600, 'smooth')) return;
      const perPage = Math.max(1, activePost.commentsPerPage || 10);
      const targetPg = floor <= 0 ? 1 : Math.max(1, Math.min(activePost.postPageCount, Math.floor((floor - 1) / perPage) + 1));
      if (!loadedPages.includes(targetPg)) {
        try {
          const pExtra = await fetchPostPage(activePost.postId, targetPg);
          setComments((prev) => {
            const seen = new Set(prev.map((c) => c.commentId));
            const merged = [...prev];
            appendUniqueComments(merged, pExtra.comments, seen);
            return sortCommentsForDisplay(merged);
          });
          setLoadedPages((prev) => (prev.includes(targetPg) ? prev : [...prev, targetPg].sort((a, b) => a - b)));
          if (jumpScrollTimerRef.current !== null) window.clearTimeout(jumpScrollTimerRef.current);
          jumpScrollTimerRef.current = window.setTimeout(() => {
            jumpScrollTimerRef.current = null;
            if (!scrollToTargetElement(floor, undefined, 2800, 'smooth')) {
              onToast(`未找到 #${floor} 楼`, 'warning');
            }
          }, 120);
        } catch (e) {
          onToast(e instanceof Error ? e.message : '跳转楼层失败', 'error');
        }
      } else {
        onToast(`未找到 #${floor} 楼`, 'warning');
      }
    },
    [activePost, loadedPages, scrollToTargetElement, onToast]
  );

  // Prose click interceptor (lightbox, internal links, mentions, floor jumps)
  const handleProseClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.tagName === 'IMG' && !target.classList.contains('sticker')) {
      const img = target as HTMLImageElement;
      const container = scrollRef.current;
      const allImgs = container
        ? Array.from(container.querySelectorAll<HTMLImageElement>('.ns-prose img:not(.sticker)'))
            .map((el) => el.currentSrc || el.src)
            .filter(Boolean)
        : [img.currentSrc || img.src];
      const idx = Math.max(0, allImgs.indexOf(img.currentSrc || img.src));
      e.preventDefault();
      onOpenLightbox(allImgs.length > 0 ? allImgs : [img.src], idx);
      return;
    }

    const link = target.closest('a');
    if (!link) return;
    const rawHref = link.getAttribute('href') || '';
    if (!rawHref) return;

    const floorOnly = /^#(\d+)$/.exec(rawHref);
    if (floorOnly) {
      e.preventDefault();
      void jumpToFloor(parseInt(floorOnly[1], 10));
      return;
    }

    let urlObj: URL | null = null;
    try {
      urlObj = new URL(rawHref, location.origin);
    } catch {
      return;
    }
    if (urlObj.origin !== location.origin) return;

    const normPath = `${urlObj.pathname}${urlObj.search}${urlObj.hash}`;
    const postMatch = /^\/post-(\d+)-\d+(?:#(\d+))?/.exec(normPath);
    if (postMatch) {
      e.preventDefault();
      const pid = parseInt(postMatch[1], 10);
      const fl = postMatch[2] ? parseInt(postMatch[2], 10) : undefined;
      if (pid === postId && fl !== undefined) {
        void jumpToFloor(fl);
      } else {
        onOpenPost(pid, undefined, fl);
      }
      return;
    }
    const spaceMatch = /^\/space\/(\d+)/.exec(normPath);
    if (spaceMatch) {
      e.preventDefault();
      onOpenSpace(parseInt(spaceMatch[1], 10));
      return;
    }
    const memberMatch = /^\/member(?:\?q=([^&#]+))?/.exec(normPath);
    if (memberMatch) {
      e.preventDefault();
      const q = memberMatch[1] ? decodeURIComponent(memberMatch[1]) : '';
      if (q) {
        void resolveMemberUidByName(q).then((uid) => {
          if (uid) onOpenSpace(uid);
          else onOpenCommunity('members', q);
        });
      } else {
        onOpenCommunity('members');
      }
      return;
    }
    const catMatch = /^\/categories\/([a-z0-9-]+)/i.exec(normPath);
    if (catMatch) {
      e.preventDefault();
      onSelectCategory(catMatch[1]);
      return;
    }
    if (normPath === '/award') {
      e.preventDefault();
      onSelectCategory('award');
      return;
    }
    if (normPath.startsWith('/ruling')) {
      e.preventDefault();
      onOpenCommunity('ruling');
      return;
    }
    if (normPath.startsWith('/providers')) {
      e.preventDefault();
      onOpenCommunity('providers');
      return;
    }
    if (normPath.startsWith('/friends')) {
      e.preventDefault();
      onOpenCommunity('friends');
      return;
    }
    if (normPath === '/progress') {
      e.preventDefault();
      onOpenAssets('progress');
      return;
    }
    if (normPath === '/credit') {
      e.preventDefault();
      onOpenAssets('credit');
      return;
    }
    if (normPath.startsWith('/stardust')) {
      e.preventDefault();
      onOpenAssets('stardust');
      return;
    }
    if (normPath.startsWith('/fans')) {
      e.preventDefault();
      onOpenAssets('fans');
      return;
    }
    if (normPath === '/board') {
      e.preventDefault();
      onOpenAssets('board');
      return;
    }
    if (normPath.startsWith('/notification')) {
      e.preventDefault();
      const toMatch = /[?&]to=(\d+)/.exec(normPath);
      const tab = normPath.includes('/atMe')
        ? 'atMe'
        : normPath.includes('/message')
          ? 'message'
          : 'reply';
      onOpenInbox(tab, toMatch ? parseInt(toMatch[1], 10) : null);
      return;
    }
    if (normPath === '/about') {
      e.preventDefault();
      onOpenPost(68, '关于 NodeSeek');
      return;
    }
    if (normPath === '/termsofservice') {
      e.preventDefault();
      onOpenPost(1, '隐私协议和服务条款');
    }
  };

  // Reaction handlers
  const handleUpvote = async (c: NsCommentItem) => {
    if (!user) {
      onToast('请先登录后再点赞', 'warning');
      return;
    }
    if (c.upvoted) return;
    try {
      const res = await apiUpvote(c.commentId);
      if (res.success) {
        setComments((prev) =>
          prev.map((item) =>
            item.commentId === c.commentId
              ? { ...item, upvoted: true, upvoteCount: res.current ?? item.upvoteCount + 1 }
              : item
          )
        );
        onToast('点赞成功（已赠送星辰）', 'success');
      } else {
        onToast(res.message || '点赞失败', 'error');
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '操作失败', 'error');
    }
  };

  const handleChickenLeg = async (c: NsCommentItem) => {
    if (!user) {
      onToast('请先登录后再投喂鸡腿', 'warning');
      return;
    }
    if (c.liked) return;
    let promptMsg = '确认投喂 1 个鸡腿？（将扣除 1 鸡腿）';
    const prog = await apiTodayProgress();
    if (prog && prog.freeLikeUsed < prog.maxFreeLike) {
      promptMsg = `确认免费投喂鸡腿？（今日还剩 ${prog.maxFreeLike - prog.freeLikeUsed}/${prog.maxFreeLike} 次免费额度）`;
    }
    if (!confirm(promptMsg)) return;
    try {
      const res = await apiLikeOrDislike(c.commentId, 'like');
      if (res.success) {
        setComments((prev) =>
          prev.map((item) =>
            item.commentId === c.commentId
              ? { ...item, liked: true, likeCount: res.current ?? item.likeCount + 1 }
              : item
          )
        );
        if (typeof res.coin === 'number') onUpdateUser({ coin: res.coin });
        onToast('投喂鸡腿成功', 'success');
      } else {
        onToast(res.message || '投喂失败', 'error');
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '操作失败', 'error');
    }
  };

  const handleDislike = async (c: NsCommentItem) => {
    if (!user) {
      onToast('请先登录后操作', 'warning');
      return;
    }
    if (c.disliked) return;
    if (!confirm('确认反对此条内容？')) return;
    try {
      const res = await apiLikeOrDislike(c.commentId, 'dislike');
      if (res.success) {
        setComments((prev) =>
          prev.map((item) =>
            item.commentId === c.commentId
              ? { ...item, disliked: true, dislikeCount: res.current ?? item.dislikeCount + 1 }
              : item
          )
        );
        if (typeof res.coin === 'number') onUpdateUser({ coin: res.coin });
        onToast('已反对', 'default');
      } else {
        onToast(res.message || '操作失败', 'error');
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '操作失败', 'error');
    }
  };

  const handleCollect = async () => {
    if (!user || !post) {
      onToast('请先登录后收藏', 'warning');
      return;
    }
    try {
      const res = await apiToggleCollection(post.postId, post.collected);
      if (res.success) {
        const nextCollected = !post.collected;
        setPost({
          ...post,
          collected: nextCollected,
          collectionCount: res.postCollectionCount ?? Math.max(0, post.collectionCount + (nextCollected ? 1 : -1)),
        });
        onToast(nextCollected ? '已加入收藏' : '已取消收藏', 'success');
      } else {
        onToast(res.message || '操作失败', 'error');
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '操作失败', 'error');
    }
  };

  const handlePin = async (c: NsCommentItem) => {
    if (!post) return;
    const msg = c.pined ? '确认取消置顶该评论？' : '确认置顶该评论？（将消耗 5 鸡腿）';
    if (!confirm(msg)) return;
    try {
      const res = await apiPinComment(post.postId, c.commentId, Boolean(c.pined));
      if (res.success) {
        setComments((prev) =>
          sortCommentsForDisplay(
            prev.map((item) =>
              item.commentId === c.commentId ? { ...item, pined: !c.pined } : item
            )
          )
        );
        onToast(c.pined ? '已取消置顶' : '评论已置顶', 'success');
      } else {
        onToast(res.message || '置顶失败', 'error');
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '置顶失败', 'error');
    }
  };

  const handleSubmitComment = async (content: string, editCommentId?: number): Promise<boolean> => {
    try {
      if (editCommentId) {
        const res = await apiEditComment({ commentId: editCommentId, content, postId });
        if (res.success) {
          onToast('评论修改成功', 'success');
          await loadPost(postId, maxLoadedPage, true);
          return true;
        }
        onToast(res.message || '修改失败', 'error');
        return false;
      }
      const res = await apiNewComment(postId, content);
      if (res.success) {
        onToast('回复已发送', 'success');
        await loadPost(postId, 'last', true);
        if (replyScrollTimerRef.current !== null) window.clearTimeout(replyScrollTimerRef.current);
        replyScrollTimerRef.current = window.setTimeout(() => {
          replyScrollTimerRef.current = null;
          if (scrollRef.current) {
            scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
          }
        }, 120);
        return true;
      }
      onToast(res.message || '发送回复失败', 'error');
      return false;
    } catch (e) {
      onToast(e instanceof Error ? e.message : '发送失败', 'error');
      return false;
    }
  };

  const isPostLoading = Boolean((loading || !activePost) && !error);
  const replyComments = useMemo(() => {
    const list = activeComments.filter((c) => c.floorIndex > 0);
    return onlyOp && activePost ? list.filter((c) => c.poster.uid === activePost.op.uid) : list;
  }, [activeComments, onlyOp, activePost]);

  const postSearchMatches = useMemo(() => {
    const q = postSearchQuery.trim();
    if (!q || !activePost || /^#\d+$/.test(q)) return [];
    const out: Array<{ floorIndex: number; author: string; snippet: string; score: number }> = [];
    for (const c of activeComments) {
      const plain = (c.markdown || '').replace(/\s+/g, ' ').trim();
      const hit = fuzzyMatchMultiField(
        [
          { text: plain, weight: 1.0 },
          { text: c.poster.name, weight: 0.9 },
          { text: `#${c.floorIndex}`, weight: 0.6 },
        ],
        q
      );
      if (hit) {
        out.push({
          floorIndex: c.floorIndex,
          author: c.poster.name,
          snippet: plain.slice(0, 72) || '(内容为空)',
          score: hit.score,
        });
      }
    }
    return out;
  }, [postSearchQuery, activePost, activeComments]);

  useEffect(() => {
    setPostSearchMatchIdx(-1);
  }, [postSearchQuery, activePost?.postId]);

  const handleExportMarkdown = useCallback(
    async (mode: ExportMdMode, options?: { fetchAllPages?: boolean; copyOnly?: boolean }) => {
      if (!activePost || exportingMd) return;
      setExportMenuOpen(false);
      setExportingMd(true);
      try {
        let exportComments = activeComments;
        const needMorePages =
          options?.fetchAllPages &&
          activePost.postPageCount > loadedPages.length &&
          mode !== 'op';
        if (needMorePages) {
          onToast(`正在采集全部分页（共 ${activePost.postPageCount} 页）…`, 'default');
          exportComments = await fetchAllPostComments(activePost, activeComments, loadedPages, {
            maxPages: 25,
          });
        }
        const md = buildPostMarkdown(activePost, exportComments, {
          mode,
          cleanRich: true,
          includeFrontmatter: !options?.copyOnly,
        });
        if (options?.copyOnly) {
          await navigator.clipboard.writeText(md);
          onToast('已复制整洁 Markdown 到剪贴板', 'success');
        } else {
          const filename = buildSafeMdFilename(activePost, mode);
          downloadMarkdownFile(filename, md);
          onToast(`已保存为 ${filename}`, 'success');
        }
      } catch (e) {
        onToast(e instanceof Error ? e.message : '导出 Markdown 失败', 'error');
      } finally {
        setExportingMd(false);
      }
    },
    [activePost, activeComments, loadedPages, exportingMd, onToast]
  );

  const handleCopyMarkdownLink = useCallback(async () => {
    if (!activePost) return;
    setExportMenuOpen(false);
    try {
      const mdLink = `[${activePost.title}](https://www.nodeseek.com/post-${activePost.postId}-1)`;
      await navigator.clipboard.writeText(mdLink);
      onToast('已复制 Markdown 链接', 'success');
    } catch {
      onToast('复制失败', 'error');
    }
  }, [activePost, onToast]);

  const openExportMenu = () => {
    const rect = exportBtnRef.current?.getBoundingClientRect();
    if (rect) {
      setExportPos({
        top: rect.bottom + 8,
        right: Math.max(12, window.innerWidth - rect.right),
      });
    }
    setExportMenuOpen((v) => !v);
  };

  // Post shortcuts: [ / ] prev/next, W focus, S export MD, F in-post search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName || '';
      const isTyping =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean((e.target as HTMLElement | null)?.isContentEditable);
      if (isTyping) return;

      if (e.key === '[' && canPrev) {
        e.preventDefault();
        onPrevPost();
      } else if (e.key === ']' && canNext) {
        e.preventDefault();
        onNextPost();
      } else if (e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        onToggleFocus();
      } else if ((e.key === 's' || e.key === 'S') && activePost) {
        e.preventDefault();
        void handleExportMarkdown(settings.defaultMdExportMode, {
          fetchAllPages: settings.defaultMdExportMode === 'all',
        });
      } else if ((e.key === 'f' || e.key === 'F') && activePost) {
        e.preventDefault();
        setPostSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    canPrev,
    canNext,
    onPrevPost,
    onNextPost,
    onToggleFocus,
    activePost,
    settings.defaultMdExportMode,
    handleExportMarkdown,
  ]);

  const isPostOwner = Boolean(user && activePost && user.member_id === activePost.op.uid);
  const defaultMdLabel =
    settings.defaultMdExportMode === 'op'
      ? '仅主帖'
      : settings.defaultMdExportMode === 'all'
        ? '完整讨论'
        : '主帖+楼主';

  return (
    <section
      class="tg-chat-canvas"
      data-wallpaper={wallpaper}
      aria-label={activePost?.title || initialTitle || '讨论聊天窗口'}
    >
      {/* 56px Telegram Chat Top Bar */}
      <div class="tg-chat-header" role="banner">
        <div class="tg-chat-hdr-left">
          <button
            type="button"
            class="tg-hdr-btn"
            onClick={onClose}
            title="返回 / 关闭 (Esc)"
            aria-label="关闭当前讨论"
          >
            <IconChevronLeft size={19} />
          </button>

          {activePost?.op?.uid ? (
            <button
              type="button"
              class="tg-hdr-peer"
              onClick={() => onOpenSpace(activePost.op.uid)}
              title={`查看楼主 ${activePost.op.name}`}
            >
              <img
                src={`/avatar/${activePost.op.uid}.png`}
                alt={activePost.op.name}
                class="tg-hdr-avatar"
              />
              <div class="tg-hdr-meta">
                <div class="tg-hdr-title">{activePost.title}</div>
                <div class="tg-hdr-sub ns-num">
                  <span>{activePost.op.name}</span>
                  <span>·</span>
                  <span>{activePost.categoryWord}</span>
                  <span>·</span>
                  <span>{formatCompact(activePost.views)} 浏览</span>
                  <span>·</span>
                  <span>{activePost.postPageCount > 1 ? `${activePost.postPageCount} 页讨论` : `${replyComments.length} 条消息`}</span>
                </div>
              </div>
            </button>
          ) : (
            <div class="tg-hdr-meta">
              <div class="tg-hdr-title">{initialTitle || '加载讨论中…'}</div>
              <div class="tg-hdr-sub">NodeSeek 频道讨论</div>
            </div>
          )}
        </div>

        <div class="tg-chat-hdr-right">
          <button
            type="button"
            class="tg-hdr-btn"
            disabled={!canPrev}
            onClick={onPrevPost}
            title="上一篇 ([)"
            aria-label="上一篇"
          >
            <IconChevronUp size={16} />
          </button>
          <button
            type="button"
            class="tg-hdr-btn"
            disabled={!canNext}
            onClick={onNextPost}
            title="下一篇 (])"
            aria-label="下一篇"
          >
            <IconChevronDown size={16} />
          </button>

          {activePost && (
            <>
              <button
                type="button"
                class={`tg-chip${onlyOp ? ' is-active' : ''}`}
                onClick={() => setOnlyOp((v) => !v)}
                title="只看楼主消息"
              >
                只看楼主
              </button>

              {/* MD Export Split Button */}
              <div class="ns-split-btn" role="group" aria-label="保存为 Markdown">
                <button
                  type="button"
                  class="ns-split-main"
                  disabled={exportingMd}
                  onClick={() =>
                    void handleExportMarkdown(settings.defaultMdExportMode, {
                      fetchAllPages: settings.defaultMdExportMode === 'all',
                    })
                  }
                  title={`一键保存 .md（默认：${defaultMdLabel}，快捷键 S）`}
                >
                  <IconDownload size={13} />
                  <span class="ns-md-btn-label">{exportingMd ? '…' : 'MD'}</span>
                </button>
                <button
                  ref={exportBtnRef}
                  type="button"
                  class={`ns-split-caret${exportMenuOpen ? ' is-active' : ''}`}
                  disabled={exportingMd}
                  onClick={openExportMenu}
                  title="更多 Markdown 导出选项"
                  aria-label="导出选项"
                  aria-expanded={exportMenuOpen}
                >
                  <IconChevronDown size={12} />
                </button>
              </div>

              <button
                type="button"
                class={`tg-hdr-btn${postSearchOpen ? ' is-active' : ''}`}
                onClick={() => setPostSearchOpen((v) => !v)}
                title="帖内搜索 / #楼层直达 (F)"
                aria-label="帖内搜索"
              >
                <IconSearch size={16} />
              </button>

              <button
                type="button"
                class={`tg-hdr-btn${activePost.collected ? ' is-warn' : ''}`}
                onClick={() => void handleCollect()}
                title={activePost.collected ? '取消收藏' : '收藏帖子'}
                aria-label="收藏帖子"
              >
                <IconBookmark size={16} filled={activePost.collected} />
              </button>

              <button
                type="button"
                class="tg-hdr-btn"
                onClick={() => void loadPost(postId, maxLoadedPage, true)}
                title="刷新帖子与最新回复"
                aria-label="刷新帖子"
              >
                <IconRefresh size={16} />
              </button>

              <button
                type="button"
                class="tg-hdr-btn"
                onClick={onCycleWallpaper}
                title="切换聊天壁纸样式"
                aria-label="切换壁纸"
              >
                <IconWallpaper size={16} />
              </button>

              <button
                type="button"
                class={`tg-hdr-btn${focusMode ? ' is-active' : ''}`}
                onClick={onToggleFocus}
                title={focusMode ? '恢复三栏分屏 (W)' : '全屏专注阅读 (W)'}
                aria-label="切换专注全屏"
              >
                <IconExpand size={15} />
              </button>

              <a
                href={`/post-${activePost.postId}-1`}
                target="_blank"
                rel="noopener noreferrer"
                class="tg-hdr-btn"
                title="在新标签打开原帖"
                aria-label="在新标签打开"
              >
                <IconExternal size={15} />
              </a>
            </>
          )}
        </div>

        {/* 2px Reading Progress Bar */}
        {activePost && (
          <div class="tg-progress-track" aria-hidden="true">
            <div
              ref={progressBarRef}
              class="tg-progress-fill"
              style={{ transform: 'scaleX(0)' }}
            />
          </div>
        )}
      </div>

      {/* In-Post Fuzzy Search Bar */}
      {postSearchOpen && activePost && (
        <div class="tg-post-search-bar">
          <IconSearch size={14} />
          <input
            ref={postSearchInputRef}
            type="text"
            class="tg-post-search-input"
            value={postSearchQuery}
            placeholder="帖内搜索内容/作者（支持拼音），或输入 #楼层 回车直达…"
            onInput={(e) => setPostSearchQuery((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setPostSearchOpen(false);
                setPostSearchQuery('');
                return;
              }
              if (e.key === 'Enter') {
                e.preventDefault();
                const q = postSearchQuery.trim();
                const floorHit = /^#(\d+)$/.exec(q);
                if (floorHit) {
                  void jumpToFloor(parseInt(floorHit[1], 10));
                  return;
                }
                if (postSearchMatches.length > 0) {
                  const len = postSearchMatches.length;
                  const nextIdx = e.shiftKey
                    ? postSearchMatchIdx <= 0
                      ? len - 1
                      : postSearchMatchIdx - 1
                    : (postSearchMatchIdx + 1) % len;
                  const target = postSearchMatches[nextIdx];
                  setPostSearchMatchIdx(nextIdx);
                  if (target) void jumpToFloor(target.floorIndex);
                }
              }
            }}
          />
          {postSearchQuery.trim() && (
            <span class="tg-search-stat ns-num">
              {/^#\d+$/.test(postSearchQuery.trim())
                ? '回车跳楼'
                : postSearchMatches.length > 0
                  ? `${Math.max(1, Math.min(postSearchMatchIdx + 1, postSearchMatches.length))}/${postSearchMatches.length}`
                  : '0 匹配'}
            </span>
          )}
          {postSearchMatches.length > 0 && (
            <div class="tg-search-nav">
              <button
                type="button"
                class="tg-hdr-btn is-sm"
                onClick={() => {
                  const len = postSearchMatches.length;
                  const prev = postSearchMatchIdx <= 0 ? len - 1 : postSearchMatchIdx - 1;
                  setPostSearchMatchIdx(prev);
                  void jumpToFloor(postSearchMatches[prev].floorIndex);
                }}
                aria-label="上一处"
              >
                <IconChevronUp size={14} />
              </button>
              <button
                type="button"
                class="tg-hdr-btn is-sm"
                onClick={() => {
                  const next = (postSearchMatchIdx + 1) % postSearchMatches.length;
                  setPostSearchMatchIdx(next);
                  void jumpToFloor(postSearchMatches[next].floorIndex);
                }}
                aria-label="下一处"
              >
                <IconChevronDown size={14} />
              </button>
            </div>
          )}
          <button
            type="button"
            class="tg-hdr-btn is-sm"
            onClick={() => {
              setPostSearchOpen(false);
              setPostSearchQuery('');
            }}
            aria-label="关闭搜索"
          >
            <IconClose size={14} />
          </button>
        </div>
      )}

      {/* Markdown Export Popover */}
      {exportMenuOpen && activePost && (
        <>
          <div class="ns-popover-backdrop" style={{ zIndex: 90 }} onClick={() => setExportMenuOpen(false)} />
          <div
            class="ns-popover ns-export-popover"
            style={{ top: `${exportPos.top}px`, right: `${exportPos.right}px`, zIndex: 95 }}
            role="menu"
          >
            <div class="ns-spotlight-group-label">保存到本地 Markdown (.md)</div>
            <button
              type="button"
              class={`ns-menu-item${settings.defaultMdExportMode === 'op' ? ' is-active' : ''}`}
              onClick={() => void handleExportMarkdown('op')}
            >
              <span class="ns-menu-item-left">
                <IconFileText size={14} />
                <span>仅保存主帖内容</span>
              </span>
              {settings.defaultMdExportMode === 'op' && <IconCheck size={13} />}
            </button>
            <button
              type="button"
              class={`ns-menu-item${settings.defaultMdExportMode === 'op-replies' ? ' is-active' : ''}`}
              onClick={() => void handleExportMarkdown('op-replies')}
            >
              <span class="ns-menu-item-left">
                <IconFileText size={14} />
                <span>保存主帖 + 楼主回复</span>
              </span>
              {settings.defaultMdExportMode === 'op-replies' && <IconCheck size={13} />}
            </button>
            <button
              type="button"
              class={`ns-menu-item${settings.defaultMdExportMode === 'all' ? ' is-active' : ''}`}
              onClick={() => void handleExportMarkdown('all', { fetchAllPages: true })}
            >
              <span class="ns-menu-item-left">
                <IconDownload size={14} />
                <span>
                  保存完整帖含全部评论
                  {activePost.postPageCount > loadedPages.length ? ` (${activePost.postPageCount}页)` : ''}
                </span>
              </span>
              {settings.defaultMdExportMode === 'all' && <IconCheck size={13} />}
            </button>
            <div class="ns-menu-divider" />
            <div class="ns-spotlight-group-label">快捷复制</div>
            <button
              type="button"
              class="ns-menu-item"
              onClick={() => void handleExportMarkdown('op', { copyOnly: true })}
            >
              <span class="ns-menu-item-left">
                <IconCopy size={14} />
                <span>复制主帖 Markdown</span>
              </span>
            </button>
            <button type="button" class="ns-menu-item" onClick={() => void handleCopyMarkdownLink()}>
              <span class="ns-menu-item-left">
                <IconLink size={14} />
                <span>复制 [标题](链接)</span>
              </span>
            </button>
          </div>
        </>
      )}

      {/* Scrollable Wallpaper Message Stream */}
      <div
        class="tg-chat-scroll"
        ref={scrollRef}
        onScroll={() => {
          if (scrollRafRef.current !== null) return;
          scrollRafRef.current = requestAnimationFrame(() => {
            scrollRafRef.current = null;
            const el = scrollRef.current;
            if (!el) return;
            const top = el.scrollTop;
            const nextJump = top > 280;
            setShowQuickJump((prev) => (prev === nextJump ? prev : nextJump));
            const maxScroll = el.scrollHeight - el.clientHeight;
            const ratio = maxScroll > 16 ? Math.min(1, Math.max(0, top / maxScroll)) : 1;
            if (progressBarRef.current) {
              progressBarRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
            }
          });
        }}
      >
        <div class="tg-stream-inner" onClick={handleProseClick}>
          {isPostLoading && (
            <div class="tg-channel-card tg-channel-skel">
              {initialTitle ? (
                <h1 class="tg-op-title">{initialTitle}</h1>
              ) : (
                <div class="ns-skel" style={{ width: '76%', height: '24px', marginBottom: '14px' }} />
              )}
              <div style={{ display: 'flex', gap: '10px', marginBottom: '20px' }}>
                <div class="ns-skel" style={{ width: '38px', height: '38px', borderRadius: '50%' }} />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div class="ns-skel" style={{ width: '28%', height: '14px' }} />
                  <div class="ns-skel" style={{ width: '40%', height: '12px' }} />
                </div>
              </div>
              <div class="ns-skel" style={{ width: '100%', height: '15px', marginBottom: '10px' }} />
              <div class="ns-skel" style={{ width: '92%', height: '15px', marginBottom: '10px' }} />
              <div class="ns-skel" style={{ width: '66%', height: '15px' }} />
            </div>
          )}

          {error && (
            <div class="tg-channel-card tg-error-card">
              <div style={{ fontWeight: 600, fontSize: '15px' }}>
                {error === 'CF_CHALLENGE' ? '需要通过安全验证' : '无法加载该讨论'}
              </div>
              <div style={{ fontSize: '13px', color: 'var(--tg-ink-2)' }}>
                {error === 'CF_CHALLENGE' ? '请刷新页面后重试' : error}
              </div>
              <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                <button
                  type="button"
                  class="tg-btn is-primary"
                  onClick={() => void loadPost(postId, 1, true)}
                >
                  重试
                </button>
                <a href={`/post-${postId}-1`} class="tg-btn">
                  打开原页
                </a>
              </div>
            </div>
          )}

          {activePost && !error && (
            <>
              {/* Top Date & Category Service Pill */}
              {opComment && (
                <div class="tg-service-row">
                  <button
                    type="button"
                    class="tg-service-pill is-clickable"
                    onClick={() => activePost.category && onSelectCategory(activePost.category)}
                    title="切换到该版块"
                  >
                    <span>{activePost.categoryWord}</span>
                    <span>·</span>
                    <span class="ns-num">{opComment.time.createdDateFormated || formatExactTime(opComment.time.createdDate)}</span>
                  </button>
                </div>
              )}

              {/* Wide Telegram Channel-Post OP Card */}
              <article class="tg-channel-card" data-floor="0" data-comment-id={opComment?.commentId}>
                <div class="tg-op-top">
                  <h1 class="tg-op-title">{activePost.title}</h1>
                  <div class="tg-op-badges">
                    {activePost.award > 0 && <span class="ns-micro-badge is-award">精华</span>}
                    {activePost.rank >= 255 ? (
                      <span class="ns-micro-badge is-private">
                        <IconLock size={10} /> 私有
                      </span>
                    ) : activePost.rank > 0 ? (
                      <span class="ns-micro-badge is-rank-limit">
                        <IconLock size={10} /> Lv{activePost.rank}+
                      </span>
                    ) : null}
                    {activePost.locked > 0 && (
                      <span class="ns-micro-badge is-lock">
                        <IconLock size={10} /> 已锁定
                      </span>
                    )}
                  </div>
                </div>

                {opComment && (
                  <>
                    <div class="tg-op-author-bar">
                      <button
                        type="button"
                        class="tg-author-trigger"
                        onClick={() => onOpenSpace(opComment.poster.uid)}
                      >
                        <img
                          src={opComment.poster.avatar || `/avatar/${opComment.poster.uid}.png`}
                          alt={opComment.poster.name}
                          class="tg-op-avatar"
                          decoding="async"
                        />
                        <div class="tg-op-author-meta">
                          <div class="tg-op-author-line">
                            <span
                              class="tg-peer-name"
                              style={{ color: peerColorVar(opComment.poster.uid) }}
                            >
                              {opComment.poster.name}
                            </span>
                            <span class="tg-op-tag">楼主</span>
                            <UserInlineBadges
                              uid={opComment.poster.uid}
                              fallbackRoles={opComment.poster.roles}
                              extendedLevelEnabled={settings.extendedLevelEnabled}
                            />
                          </div>
                          <div class="tg-op-sub ns-num">
                            <span title={opComment.time.createdDateFormated}>
                              {formatRelativeTime(opComment.time.createdDate, opComment.time.createdDateRel)}
                            </span>
                            {opComment.time.editedDate && (
                              <span title={`编辑于 ${opComment.time.editedDateFormated}`}>· 已编辑</span>
                            )}
                          </div>
                        </div>
                      </button>

                      <span class="tg-channel-views ns-num" title="浏览量">
                        <IconEye size={13} />
                        <span>{formatCompact(activePost.views)}</span>
                      </span>
                    </div>

                    {/* OP Rich Prose */}
                    <div
                      class="ns-prose tg-op-prose"
                      dangerouslySetInnerHTML={{ __html: opComment.html }}
                    />

                    {/* Inline Vote Cards */}
                    {activePost.voteIds && activePost.voteIds.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '14px' }}>
                        {activePost.voteIds.map((vid) => (
                          <VoteCard key={vid} voteId={vid} user={user} onToast={onToast} />
                        ))}
                      </div>
                    ) : activePost.hasVote ? (
                      <div class="tg-vote-fallback">
                        <span>本帖包含社区投票组件</span>
                        <a
                          href={`/post-${activePost.postId}-1`}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="tg-btn"
                        >
                          前往原页参与投票
                        </a>
                      </div>
                    ) : null}

                    {settings.showSignatures && opComment.signature && (
                      <div
                        class="ns-comment-signature"
                        dangerouslySetInnerHTML={{ __html: opComment.signature }}
                      />
                    )}

                    {/* Telegram Reaction Pill Bar + Actions */}
                    <div class="tg-op-footer">
                      <div class="tg-react-pills ns-num">
                        <button
                          type="button"
                          class={`tg-react-pill${opComment.upvoted ? ' is-active' : ''}`}
                          onClick={() => void handleUpvote(opComment)}
                          title="点赞（赠送星辰）"
                        >
                          <IconThumbUp size={13} />
                          <span>{opComment.upvoteCount}</span>
                        </button>
                        <button
                          type="button"
                          class={`tg-react-pill${opComment.liked ? ' is-amber' : ''}`}
                          onClick={() => void handleChickenLeg(opComment)}
                          title="加鸡腿"
                        >
                          <IconDrumstick size={13} />
                          <span>{opComment.likeCount}</span>
                        </button>
                        <button
                          type="button"
                          class={`tg-react-pill${opComment.disliked ? ' is-danger' : ''}`}
                          onClick={() => void handleDislike(opComment)}
                          title="反对"
                        >
                          <IconThumbDown size={13} />
                          <span>{opComment.dislikeCount}</span>
                        </button>
                        <button
                          type="button"
                          class={`tg-react-pill${activePost.collected ? ' is-amber' : ''}`}
                          onClick={() => void handleCollect()}
                          title={activePost.collected ? '取消收藏' : '收藏帖子'}
                        >
                          <IconBookmark size={13} filled={activePost.collected} />
                          <span>{activePost.collectionCount}</span>
                        </button>
                      </div>

                      <div class="tg-op-actions">
                        {opComment.poster.isMe && (
                          <button
                            type="button"
                            class="tg-msg-act"
                            onClick={() => onEditDiscussion(activePost, opComment)}
                          >
                            <IconEdit size={13} />
                            <span>编辑主帖</span>
                          </button>
                        )}
                        {!opComment.poster.isMe && user && (
                          <button
                            type="button"
                            class="tg-msg-act"
                            onClick={() => onOpenTransfer(opComment.poster.uid, opComment.poster.name)}
                          >
                            <IconExchange size={13} />
                            <span>转账</span>
                          </button>
                        )}
                        {!opComment.poster.isMe && (
                          <button
                            type="button"
                            class="tg-msg-act"
                            onClick={() => {
                              if (confirm(`确认本地屏蔽用户「${opComment.poster.name}」的帖子？`)) {
                                onBlockUser(opComment.poster.name);
                              }
                            }}
                          >
                            <span>屏蔽作者</span>
                          </button>
                        )}
                        <button
                          type="button"
                          class="tg-msg-act"
                          onClick={() =>
                            setReplyTarget({
                              mode: 'quote',
                              floorIndex: 0,
                              commentId: opComment.commentId,
                              authorName: opComment.poster.name,
                              snippet: (opComment.markdown || '').slice(0, 120),
                            })
                          }
                        >
                          <IconQuote size={13} />
                          <span>引用</span>
                        </button>
                        <button
                          type="button"
                          class="tg-msg-act is-primary"
                          onClick={() =>
                            setReplyTarget({
                              mode: 'reply',
                              floorIndex: 0,
                              commentId: opComment.commentId,
                              authorName: opComment.poster.name,
                            })
                          }
                        >
                          <IconReply size={13} />
                          <span>回复</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </article>

              {/* Comments Section Service Pill Divider */}
              <div class="tg-service-row tg-comments-divider" ref={commentsHeadRef}>
                <span class="tg-service-pill ns-num">
                  讨论消息 · 已加载 {replyComments.length} 条 · 共 {activePost.postPageCount} 页
                </span>
                {activePost.postPageCount > 1 && maxLoadedPage < activePost.postPageCount && (
                  <button
                    type="button"
                    class="tg-service-pill is-clickable"
                    onClick={() => void loadPost(postId, activePost.postPageCount, false)}
                  >
                    跳至最新第 {activePost.postPageCount} 页 →
                  </button>
                )}
              </div>

              {/* Telegram Reply Message Bubbles */}
              {replyComments.length === 0 ? (
                <div class="tg-service-row">
                  <span class="tg-service-pill">
                    {onlyOp ? '楼主暂未在讨论区发言' : '还没有回复消息，在下方抢个沙发吧'}
                  </span>
                </div>
              ) : (
                <div class="tg-bubbles-list">
                  {replyComments.map((c) => {
                    const isOutgoing = Boolean(alignMeRight && c.poster.isMe);
                    return (
                      <div
                        key={c.commentId}
                        data-floor={c.floorIndex}
                        data-comment-id={c.commentId}
                        class={`tg-msg-row${isOutgoing ? ' is-out' : ' is-in'}${highlightedFloor === c.floorIndex ? ' is-highlighted' : ''}`}
                      >
                        {!isOutgoing && (
                          <button
                            type="button"
                            class="tg-msg-avatar-btn"
                            onClick={() => onOpenSpace(c.poster.uid)}
                            title={`查看 ${c.poster.name}`}
                          >
                            <img
                              src={c.poster.avatar || `/avatar/${c.poster.uid}.png`}
                              alt={c.poster.name}
                              class="tg-msg-avatar"
                              loading="lazy"
                              decoding="async"
                            />
                          </button>
                        )}

                        <div class={`tg-bubble${isOutgoing ? ' is-out' : ' is-in'}`}>
                          {/* Bubble Header: Peer Name + Badges + Floor */}
                          <div class="tg-bubble-head">
                            <div class="tg-bubble-sender">
                              <button
                                type="button"
                                class="tg-peer-name"
                                style={isOutgoing ? undefined : { color: peerColorVar(c.poster.uid) }}
                                onClick={() => onOpenSpace(c.poster.uid)}
                              >
                                {c.poster.name}
                              </button>
                              {c.poster.isOp && <span class="tg-op-tag">楼主</span>}
                              <UserInlineBadges
                                uid={c.poster.uid}
                                fallbackRoles={c.poster.roles}
                                extendedLevelEnabled={settings.extendedLevelEnabled}
                                compact
                              />
                              {c.pined && <span class="ns-micro-badge is-pin">已置顶</span>}
                              {c.hot && <span class="ns-micro-badge is-award">热评</span>}
                            </div>
                            <span class="tg-bubble-floor ns-num">#{c.floorIndex}</span>
                          </div>

                          {/* Bubble Prose Body */}
                          <div
                            class="ns-prose tg-bubble-prose"
                            dangerouslySetInnerHTML={{ __html: c.html }}
                          />

                          {settings.showSignatures && c.signature && (
                            <div
                              class="ns-comment-signature"
                              dangerouslySetInnerHTML={{ __html: c.signature }}
                            />
                          )}

                          {/* Bubble Footer: Reactions + Actions + Timestamp */}
                          <div class="tg-bubble-foot">
                            <div class="tg-react-pills ns-num">
                              <button
                                type="button"
                                class={`tg-react-pill is-sm${c.upvoted ? ' is-active' : ''}`}
                                onClick={() => void handleUpvote(c)}
                                title="点赞（星辰）"
                              >
                                <IconThumbUp size={12} />
                                {c.upvoteCount > 0 && <span>{c.upvoteCount}</span>}
                              </button>
                              <button
                                type="button"
                                class={`tg-react-pill is-sm${c.liked ? ' is-amber' : ''}`}
                                onClick={() => void handleChickenLeg(c)}
                                title="加鸡腿"
                              >
                                <IconDrumstick size={12} />
                                {c.likeCount > 0 && <span>{c.likeCount}</span>}
                              </button>
                              <button
                                type="button"
                                class={`tg-react-pill is-sm${c.disliked ? ' is-danger' : ''}`}
                                onClick={() => void handleDislike(c)}
                                title="反对"
                              >
                                <IconThumbDown size={12} />
                                {c.dislikeCount > 0 && <span>{c.dislikeCount}</span>}
                              </button>
                            </div>

                            <div class="tg-bubble-foot-right">
                              <div class="tg-bubble-acts">
                                {isPostOwner && (
                                  <button
                                    type="button"
                                    class="tg-msg-act is-sm"
                                    onClick={() => void handlePin(c)}
                                    title={c.pined ? '取消置顶' : '置顶评论'}
                                  >
                                    <IconPin size={12} />
                                    <span>{c.pined ? '取消' : '置顶'}</span>
                                  </button>
                                )}
                                {c.poster.isMe && (
                                  <button
                                    type="button"
                                    class="tg-msg-act is-sm"
                                    onClick={() =>
                                      setReplyTarget({
                                        mode: 'edit',
                                        floorIndex: c.floorIndex,
                                        commentId: c.commentId,
                                        authorName: c.poster.name,
                                        initialMarkdown: c.markdown,
                                      })
                                    }
                                  >
                                    <IconEdit size={12} />
                                    <span>编辑</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  class="tg-msg-act is-sm"
                                  onClick={() =>
                                    setReplyTarget({
                                      mode: 'quote',
                                      floorIndex: c.floorIndex,
                                      commentId: c.commentId,
                                      authorName: c.poster.name,
                                      snippet: (c.markdown || '').slice(0, 120),
                                    })
                                  }
                                >
                                  <IconQuote size={12} />
                                  <span>引用</span>
                                </button>
                                <button
                                  type="button"
                                  class="tg-msg-act is-sm"
                                  onClick={() =>
                                    setReplyTarget({
                                      mode: 'reply',
                                      floorIndex: c.floorIndex,
                                      commentId: c.commentId,
                                      authorName: c.poster.name,
                                    })
                                  }
                                >
                                  <IconReply size={12} />
                                  <span>回复</span>
                                </button>
                              </div>

                              <span
                                class="tg-bubble-time ns-num"
                                title={formatExactTime(c.time.createdDate)}
                              >
                                {formatRelativeTime(c.time.createdDate, c.time.createdDateRel)}
                                {isOutgoing && <IconDoubleCheck size={13} class="tg-out-ticks" />}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Load Next Comment Page Sentinel */}
              <div ref={moreSentinelRef} class="tg-service-row tg-more-row">
                {loadingMore && nextUnloadedPage !== null ? (
                  <span class="tg-service-pill">正在加载第 {nextUnloadedPage} 页消息…</span>
                ) : hasMorePages && nextUnloadedPage !== null ? (
                  <button
                    type="button"
                    class="tg-service-pill is-clickable"
                    onClick={() => void loadNextPage()}
                  >
                    加载第 {nextUnloadedPage} 页消息（{loadedPages.length}/{activePost.postPageCount} 页）
                  </button>
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Floating Quick-Jump Buttons */}
      {activePost && showQuickJump && (
        <div class="tg-quickjump" role="group" aria-label="快捷滚动">
          <button
            type="button"
            class="tg-qj-btn"
            onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
            title="回到主帖顶部"
            aria-label="回到顶部"
          >
            <IconArrowUp size={15} />
          </button>
          <button
            type="button"
            class="tg-qj-btn"
            onClick={() => commentsHeadRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            title="跳至讨论区"
            aria-label="跳至讨论区"
          >
            <span style={{ fontSize: '11px', fontWeight: 700 }}>评</span>
          </button>
          <button
            type="button"
            class="tg-qj-btn"
            onClick={() =>
              scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
            }
            title="直达最新楼层"
            aria-label="直达底部"
          >
            <IconArrowDown size={15} />
          </button>
        </div>
      )}

      {/* Docked Telegram Bottom Reply Composer */}
      <div class="tg-composer-wrap">
        <ReplyComposer
          postId={postId}
          locked={Boolean(activePost?.locked)}
          isLoggedIn={Boolean(user)}
          replyTarget={replyTarget}
          settings={settings}
          onClearTarget={() => setReplyTarget(null)}
          onSubmitComment={handleSubmitComment}
          onSaveNodeImageKey={onSaveNodeImageKey}
          onToast={onToast}
        />
      </div>
    </section>
  );
}
