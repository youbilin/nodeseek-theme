import { Fragment } from 'preact';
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
} from '../types/nodeseek';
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
  formatEditedText,
  formatEditedTooltip,
  formatExactTime,
  formatRelativeTime,
  getRuntimePageConfig,
  hasEditedTime,
  isAbortError,
  parsePostDetailFromDoc,
  peekCachedPostPage,
  resolveMemberUidByName,
  seedPostCache,
} from '../services/nodeseek-api';
import { ReplyComposer, type ReplyTarget } from './ReplyComposer';
import { ReportDock } from './ReportDock';
import { VoteCard } from './VoteCard';
import { UserInlineBadges } from './UserInlineBadges';
import { requestUserBadges } from '../services/user-badges';
import {
  ReplyBranchFooter,
  ReplyCollapsedRow,
  ReplyParentContext,
  ReplyViewToggle,
} from '@ns-shared/components/ReplyTreeUi';
import {
  buildReplyTree,
  flattenReplyTree,
  type ReplyViewMode,
} from '@ns-shared/utils/reply-tree';
import {
  getCommentPageGap,
  getNextUnloadedPage,
  getPrevUnloadedPage,
  isFloorAfterGap,
} from '@ns-shared/utils/post-pagination';
import { enhanceRichProse } from '../utils/rich-render';
import { applyReportAnsiSizing, extractTabGroupsFromHtml } from '../utils/report-tabs';

// Matches `@media (max-width: 1120px)` in shell.css where ReportDock switches from
// side-by-side split layout to an overlay panel.
const REPORT_DOCK_OVERLAY_MEDIA = '(max-width: 1120px)';

function isSplitReportViewport(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    return !window.matchMedia(REPORT_DOCK_OVERLAY_MEDIA).matches;
  }
  return window.innerWidth > 1120;
}
import {
  buildPostMarkdown,
  buildSafeMdFilename,
  downloadMarkdownFile,
} from '../utils/export-md';
import { fuzzyMatchMultiField } from '../utils/fuzzy';
import {
  IconArrowDown,
  IconArrowUp,
  IconBookmark,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconClose,
  IconCopy,
  IconDownload,
  IconDrumstick,
  IconEdit,
  IconExchange,
  IconExpand,
  IconExternal,
  IconFileText,
  IconLink,
  IconLock,
  IconPin,
  IconQuote,
  IconRefresh,
  IconReply,
  IconSearch,
  IconSplitLeft,
  IconThumbDown,
  IconThumbUp,
} from './Icons';

interface PostSheetProps {
  postId: number | null;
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
  onToggleExpanded: (expanded: boolean) => void;
  onUpdateSettings: (patch: Partial<AppleUiSettings>) => void;
  onOpenSettings: (section?: 'general' | 'nav' | 'report') => void;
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

export function PostSheet({
  postId,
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
  onToggleExpanded,
  onUpdateSettings,
  onOpenSettings,
  onSaveNodeImageKey,
  onUpdateUser,
  onBlockUser,
  onToast,
}: PostSheetProps) {
  const [post, setPost] = useState<NsPostDetail | null>(null);
  const [comments, setComments] = useState<NsCommentItem[]>([]);
  const [loadedPages, setLoadedPages] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingPrev, setLoadingPrev] = useState(false);
  const [jumpingLast, setJumpingLast] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [onlyOp, setOnlyOp] = useState(false);
  const [commentViewMode, setCommentViewMode] = useState<ReplyViewMode>('timeline');
  const [expandedBranches, setExpandedBranches] = useState<Set<number>>(() => new Set());
  const [loadingTreePage, setLoadingTreePage] = useState<number | null>(null);
  const [showHeaderTitle, setShowHeaderTitle] = useState(false);
  const [showQuickJump, setShowQuickJump] = useState(false);
  const [highlightedFloor, setHighlightedFloor] = useState<number | null>(null);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const replySeqRef = useRef(0);
  const selectReplyTarget = useCallback((target: Omit<ReplyTarget, 'seq'>) => {
    setReplyTarget({ ...target, seq: ++replySeqRef.current });
  }, []);

  // One-click Markdown export menu & status
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportingMd, setExportingMd] = useState(false);
  const [exportPos, setExportPos] = useState<{ top: number; right: number }>({ top: 64, right: 24 });
  const exportBtnRef = useRef<HTMLButtonElement>(null);

  // In-post fuzzy search & quick floor jump
  const [postSearchOpen, setPostSearchOpen] = useState(false);
  const [postSearchQuery, setPostSearchQuery] = useState('');
  const [postSearchMatchIdx, setPostSearchMatchIdx] = useState(0);
  const postSearchInputRef = useRef<HTMLInputElement>(null);

  // Left Split-Workbench (ReportDock) for :::: tabs (NodeQuality / TcpQuality / multi-tab posts)
  const [reportDockOpen, setReportDockOpen] = useState(false);
  const [reportDockGroupIdx, setReportDockGroupIdx] = useState(0);
  const [canAutoSplitViewport, setCanAutoSplitViewport] = useState<boolean>(() =>
    isSplitReportViewport()
  );
  const reportDockLastPostIdRef = useRef<number | null>(null);
  // Latches `${postId}:${groupCount}` ONLY after auto-open actually fires so narrow->wide
  // viewport changes (e.g. tablet rotation or window resize) can re-evaluate cleanly.
  const reportDockAutoOpenedKeyRef = useRef<string | null>(null);
  // Tracks the postId where the user explicitly collapsed the dock so subsequent resizes
  // or extra comment pages respect the user's manual choice.
  const reportDockUserDismissedPostRef = useRef<number | null>(null);

  const expanded = Boolean(settings.postSheetExpanded);
  const sheetFromLeft = settings.postSheetSide === 'left';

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

  const scheduleHighlightFloor = useCallback((floor: number, durationMs = 2400) => {
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    setHighlightedFloor(floor);
    highlightTimerRef.current = window.setTimeout(() => {
      highlightTimerRef.current = null;
      setHighlightedFloor(null);
    }, durationMs);
  }, []);

  const consumedInitialSsrRef = useRef(false);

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

      // Compute exact offsetTop relative to scrollRef.current (never relies on viewport intersection
      // so offscreen translate3d sheet slide-in animations or content-visibility:auto never break scrolling!)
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
      setCommentViewMode('timeline');
      setExpandedBranches(new Set());
      setLoadingTreePage(null);
      setShowHeaderTitle(false);
      if (progressBarRef.current) progressBarRef.current.style.transform = 'scaleX(0)';
      setShowQuickJump(false);
      setExportMenuOpen(false);
      setPostSearchOpen(false);
      setPostSearchQuery('');
      setLoadingMore(false);

      // 0ms synchronous cache / SSR hydration path
      if (!force && page !== 'last') {
        const ignoreSsr = hasFloorTarget;
        const syncP1 = tryHydrateSync(pid, 1, ignoreSsr);
        const syncPerPage = Math.max(1, syncP1?.commentsPerPage || 10);
        const estPage =
          expectedFloor && expectedFloor > 0
            ? Math.floor((expectedFloor - 1) / syncPerPage) + 1
            : page;
        const clampedSyncPage = syncP1 ? Math.min(Math.max(1, estPage), syncP1.postPageCount) : page;
        const syncPTarget = clampedSyncPage > 1 ? tryHydrateSync(pid, clampedSyncPage, ignoreSsr) : null;
        if (syncP1 && (clampedSyncPage === 1 || syncPTarget)) {
          const merged = [...syncP1.comments];
          const seen = new Set(merged.map((c) => c.commentId));
          const pages = [1];
          if (syncPTarget && clampedSyncPage > 1) {
            appendUniqueComments(merged, syncPTarget.comments, seen);
            pages.push(clampedSyncPage);
          }
          // If opening a specific target floor/comment (e.g. from reply/@me notification) and the cached copy
          // doesn't include that floor yet, skip stale cache and force-fetch fresh data!
          const hasExpectedTarget =
            !hasFloorTarget || Boolean(matchesTargetComment(merged, expectedFloor, expectedCommentId));
          if (hasExpectedTarget) {
            const ordered = sortCommentsForDisplay(merged);
            setPost(syncP1);
            setComments(ordered);
            setLoadedPages(pages);
            setLoading(false);
            const maxFloor = Math.max(
              ordered.reduce((m, c) => Math.max(m, c.floorIndex), 0),
              (syncP1.postPageCount - 1) * syncPerPage
            );
            onMarkReadRef.current(pid, maxFloor);
            onRecordHistoryRef.current({
              postId: syncP1.postId,
              title: syncP1.title,
              authorName: syncP1.op.name,
              authorUid: syncP1.op.uid,
              categoryKey: syncP1.category,
              categoryName: syncP1.categoryWord || syncP1.category,
            });
            return;
          }
        }
      }

      // Clear previous post state immediately on cache miss (keep current post on manual refresh of same post)
      setPost((prev) => (prev && prev.postId === pid && force ? prev : null));
      setComments((prev) => (force ? prev : []));
      setLoadedPages((prev) => (force ? prev : []));
      setLoading(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        // When jumping to a specific floor/comment (e.g. from notification), bypass cache so new replies are never missed
        const mustForce = force || hasFloorTarget;
        let p1: NsPostDetail | null = !mustForce ? tryHydrateSync(pid, 1) : null;
        if (!p1) {
          p1 = await fetchPostPage(pid, 1, mustForce, controller.signal);
        }
        if (reqId !== reqIdRef.current) return;

        const perPage = Math.max(1, p1.commentsPerPage || 10);
        let latestPageCount = p1.postPageCount;
        const merged = [...p1.comments];
        const seen = new Set(merged.map((c) => c.commentId));
        const loadedSet = new Set<number>([1]);

        const fetchAndMergePage = async (pageNum: number): Promise<NsPostDetail | null> => {
          if (pageNum < 1 || pageNum > latestPageCount || loadedSet.has(pageNum)) return null;
          const pData = await fetchPostPage(pid, pageNum, mustForce, controller.signal);
          if (reqId !== reqIdRef.current) return null;
          latestPageCount = Math.max(latestPageCount, pData.postPageCount, pageNum);
          appendUniqueComments(merged, pData.comments, seen);
          loadedSet.add(pageNum);
          return pData;
        };

        // Recompute target page from actual commentsPerPage and clamp to [1, latestPageCount]
        const rawTargetPage =
          page === 'last'
            ? latestPageCount
            : expectedFloor && expectedFloor > 0
              ? Math.floor((expectedFloor - 1) / perPage) + 1
              : page;
        const resolvedPage = Math.min(Math.max(1, rawTargetPage), latestPageCount);

        // Load ONLY the page that holds the target. Do not back-fill pages 2..N
        // sequentially: that turned a single reply notification into 2-3 requests
        // and left a partially loaded thread that looked fully loaded.
        // Pages above the target are fetched on demand when the user scrolls up.
        if (resolvedPage > 1) {
          await fetchAndMergePage(resolvedPage);
          if (reqId !== reqIdRef.current) return;
        }

        // Fallback probe when the estimated page did not contain the target.
        //
        // A notification jump must stay cheap: previously this walked page-1,
        // page+1, last, page-2, page+2, page-3, last-1 and — for any thread of
        // <= 6 pages — every remaining page, so opening a reply notification on
        // a short thread fetched the entire comment history up front.
        // Now: only probe the immediate neighbours of the estimate, and stop at
        // the first hit. Any other page is left to the normal scroll-up /
        // scroll-down pagination the user controls.
        if (hasFloorTarget && !matchesTargetComment(merged, expectedFloor, expectedCommentId) && latestPageCount > 1) {
          const candidates: number[] = [];
          const pushCandidate = (p: number) => {
            if (p >= 1 && p <= latestPageCount && !loadedSet.has(p) && !candidates.includes(p)) {
              candidates.push(p);
            }
          };
          // Deleted comments can shift a floor onto the neighbouring page.
          pushCandidate(resolvedPage - 1);
          pushCandidate(resolvedPage + 1);

          for (const cand of candidates) {
            await fetchAndMergePage(cand);
            if (reqId !== reqIdRef.current) return;
            if (matchesTargetComment(merged, expectedFloor, expectedCommentId)) break;
          }
        }

        const finalPost: NsPostDetail =
          latestPageCount > p1.postPageCount ? { ...p1, postPageCount: latestPageCount } : p1;
        const ordered = sortCommentsForDisplay(merged);
        const pages = Array.from(loadedSet).sort((a, b) => a - b);

        setPost(finalPost);
        setComments(ordered);
        setLoadedPages(pages);

        const maxFloor = Math.max(
          ordered.reduce((m, c) => Math.max(m, c.floorIndex), 0),
          (finalPost.postPageCount - 1) * perPage
        );
        onMarkReadRef.current(pid, maxFloor);
        onRecordHistoryRef.current({
          postId: finalPost.postId,
          title: finalPost.title,
          authorName: finalPost.op.name,
          authorUid: finalPost.op.uid,
          categoryKey: finalPost.category,
          categoryName: finalPost.categoryWord || finalPost.category,
        });
      } catch (e) {
        if (reqId !== reqIdRef.current || isAbortError(e)) return;
        setError(e instanceof Error ? e.message : '加载帖子失败');
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!postId) {
      abortRef.current?.abort();
      reqIdRef.current++;
      // Clear previous post memory after close slide-out completes so reopening never flashes stale DOM
      const timer = setTimeout(() => {
        setPost(null);
        setComments([]);
        setLoadedPages([]);
        setError(null);
        setReplyTarget(null);
      }, 260);
      return () => clearTimeout(timer);
    }
    const targetPage = targetFloor && targetFloor > 0 ? Math.floor((targetFloor - 1) / 10) + 1 : 1;
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    void loadPost(postId, targetPage, false, targetFloor, targetCommentId);
    return () => {
      abortRef.current?.abort();
    };
  }, [postId, targetFloor, targetCommentId, openSeq, loadPost]);

  // Also ensure when ReportDock auto-opens/collapses right after load, we re-align to the target floor
  const targetAlignKey = `${postId ?? 0}:${targetFloor ?? ''}:${targetCommentId ?? ''}:${openSeq ?? 0}`;

  // Scroll to target floor/comment after DOM paint & layout stabilize (handles sheet slide-in, ReportDock collapse,
  // content-visibility:auto height estimates, and lazy images/prose enhancement)
  useEffect(() => {
    const hasTarget = Boolean(
      (targetFloor !== undefined && targetFloor > 0) || (targetCommentId && targetCommentId > 0)
    );
    if (!hasTarget || loading || !post || post.postId !== postId || comments.length === 0) return;

    const container = scrollRef.current;
    if (!container) return;

    let cancelled = false;
    let userScrolled = false;
    const cancelOnUserScroll = () => {
      userScrolled = true;
    };
    container.addEventListener('wheel', cancelOnUserScroll, { passive: true, once: true });
    container.addEventListener('touchstart', cancelOnUserScroll, { passive: true, once: true });
    container.addEventListener('pointerdown', cancelOnUserScroll, { passive: true, once: true });

    let raf2: number | null = null;
    const timers: number[] = [];

    const align = (behavior: ScrollBehavior, durationMs = 3000) => {
      if (cancelled || userScrolled) return false;
      return scrollToTargetElement(targetFloor, targetCommentId, durationMs, behavior);
    };

    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        // First jump immediately so the user lands straight on the reply as the sheet slides in
        if (!align('auto', 3200)) return;
        // Re-align after prose enhancement / ReportDock auto-split / content-visibility layout & images settle
        timers.push(window.setTimeout(() => align('auto', 3000), 140));
        timers.push(window.setTimeout(() => align('smooth', 2800), 420));
      });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      if (raf2 !== null) cancelAnimationFrame(raf2);
      for (const t of timers) window.clearTimeout(t);
      container.removeEventListener('wheel', cancelOnUserScroll);
      container.removeEventListener('touchstart', cancelOnUserScroll);
      container.removeEventListener('pointerdown', cancelOnUserScroll);
    };
  }, [targetAlignKey, post?.postId, loading, comments.length, scrollToTargetElement]);

  // Synchronous invariant: NEVER display a previous post's body/comments when postId has changed!
  const activePost = post && postId !== null && post.postId === postId ? post : null;
  const activeComments = activePost ? comments : [];
  const opComment = useMemo(() => activeComments.find((c) => c.floorIndex === 0) || null, [activeComments]);

  // Stable comment-structure signature so upvote/like/pin clicks don't re-run DOMParser or ResizeObserver
  const commentsDomSig = useMemo(
    () => `${activePost?.postId ?? 0}:${loadedPages.join(',')}:${activeComments.length}`,
    [activePost?.postId, loadedPages, activeComments.length]
  );

  // Extract structured :::: tabs (or standalone ANSI reports) from OP / comments for Left Expand Panel
  const reportTabGroups = useMemo(() => {
    if (!activePost || activeComments.length === 0) return [];
    const opHtml = opComment?.html || '';
    const opGroups = extractTabGroupsFromHtml(opHtml);
    if (opGroups.length > 0) return opGroups;
    const mergedHtml = activeComments
      .filter(
        (c) =>
          c.html &&
          (c.html.includes('nsk-magic-tabs') ||
            c.html.includes('ns-magic-tabs') ||
            c.html.includes('language-ansi') ||
            c.html.includes('data-ansicode') ||
            c.html.includes('ns-ansi-pre') ||
            // eslint-disable-next-line no-control-regex
            /\x1b\[[0-9;]*m/.test(c.html))
      )
      .map((c) => c.html)
      .join('\n');
    return mergedHtml ? extractTabGroupsFromHtml(mergedHtml) : [];
  }, [commentsDomSig, opComment?.html]);

  const hasReportTabs = reportTabGroups.length > 0;
  const splitWorkbenchActive = Boolean(postId !== null && hasReportTabs && reportDockOpen);

  // Re-evaluate split-layout eligibility when the viewport crosses 1120px
  // (window resize, split-view drag, or tablet orientation change).
  useEffect(() => {
    const syncViewport = () => {
      setCanAutoSplitViewport(isSplitReportViewport());
    };
    syncViewport();

    const mql =
      typeof window.matchMedia === 'function'
        ? window.matchMedia(REPORT_DOCK_OVERLAY_MEDIA)
        : null;
    if (mql) {
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', syncViewport);
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(syncViewport);
      }
    }
    window.addEventListener('resize', syncViewport, { passive: true });
    window.addEventListener('orientationchange', syncViewport, { passive: true });
    return () => {
      if (mql) {
        if (typeof mql.removeEventListener === 'function') {
          mql.removeEventListener('change', syncViewport);
        } else if (typeof mql.removeListener === 'function') {
          mql.removeListener(syncViewport);
        }
      }
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
    };
  }, []);

  const handleCloseReportDock = useCallback(() => {
    const currentPostId = activePost?.postId ?? postId;
    if (currentPostId !== null) {
      reportDockUserDismissedPostRef.current = currentPostId;
    }
    setReportDockOpen(false);
  }, [activePost?.postId, postId]);

  const handleToggleReportDock = useCallback(() => {
    const currentPostId = activePost?.postId ?? postId;
    setReportDockOpen((prev) => {
      const next = !prev;
      if (currentPostId !== null) {
        reportDockUserDismissedPostRef.current = next ? null : currentPostId;
      }
      return next;
    });
  }, [activePost?.postId, postId]);

  // Auto-open left ReportDock whenever the viewport is in side-by-side split mode (> 1120px)
  // and the opened post contains :::: tabs / standalone ANSI reports.
  // - Never latches when skipped due to narrow viewport or disabled setting, so rotating a tablet
  //   or widening the window automatically triggers evaluation.
  // - Respects manual dismissal for the current post across subsequent resizes / page loads.
  useEffect(() => {
    if (!postId) {
      reportDockLastPostIdRef.current = null;
      reportDockAutoOpenedKeyRef.current = null;
      reportDockUserDismissedPostRef.current = null;
      setReportDockOpen(false);
      setReportDockGroupIdx(0);
      return;
    }

    const postReady = Boolean(activePost && (activeComments.length > 0 || opComment?.html));
    const willAutoOpenNow = Boolean(
      postReady &&
        reportTabGroups.length > 0 &&
        settings.autoSplitReportTabs &&
        canAutoSplitViewport
    );

    if (reportDockLastPostIdRef.current !== postId) {
      reportDockLastPostIdRef.current = postId;
      reportDockAutoOpenedKeyRef.current = null;
      reportDockUserDismissedPostRef.current = null;
      setReportDockGroupIdx(0);
      if (!willAutoOpenNow) {
        setReportDockOpen(false);
      }
    }

    if (!activePost || !postReady) return;

    if (reportTabGroups.length === 0) {
      setReportDockOpen(false);
      return;
    }

    if (
      !settings.autoSplitReportTabs ||
      !canAutoSplitViewport ||
      reportDockUserDismissedPostRef.current === activePost.postId
    ) {
      return;
    }

    const key = `${activePost.postId}:${reportTabGroups.length}`;
    if (reportDockAutoOpenedKeyRef.current === key) return;
    reportDockAutoOpenedKeyRef.current = key;
    setReportDockGroupIdx(0);
    setReportDockOpen(true);
  }, [
    postId,
    activePost,
    activeComments.length,
    opComment?.html,
    reportTabGroups.length,
    settings.autoSplitReportTabs,
    canAutoSplitViewport,
  ]);

  // Enhance rich prose: interactive .nsk-magic-tabs, ANSI colored terminal reports, and code copy/fold toolbars
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !activePost) return;
    enhanceRichProse(root, {
      autoFoldLongCode: settings.autoFoldLongCode,
      reportRenderSize: settings.reportRenderSize,
      onToast,
      onDockTabs: (groupIdx) => {
        reportDockUserDismissedPostRef.current = null;
        setReportDockGroupIdx(groupIdx);
        setReportDockOpen(true);
      },
    });
    const raf = requestAnimationFrame(() => applyReportAnsiSizing(root, settings.reportRenderSize));

    // Only observe container width changes in 'auto' mode (fixed sizes ignore width), coalesced via rAF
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

  // Hydrate OP and commenter levels & role titles with high priority when post opens or new pages load
  useEffect(() => {
    if (!activePost || activeComments.length === 0) return;
    const uids = new Set<number>();
    if (activePost.op?.uid) uids.add(activePost.op.uid);
    for (const c of activeComments) {
      if (c.poster?.uid) uids.add(c.poster.uid);
    }
    if (uids.size > 0) {
      requestUserBadges(uids, 'urgent');
    }
  }, [commentsDomSig]);

  // Focus in-post search input cleanly when opened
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

  // Sparse-window upward pagination: when user jumps directly to the last page
  // or a notification target page (e.g. loadedPages = [1, 50]), `prevUnloadedPage`
  // walks downward from `maxLoadedPage - 1` (49 -> 48 -> ...) while `nextUnloadedPage`
  // stays null so scrolling to the bottom never auto-downloads skipped pages 2..49.
  const prevUnloadedPage = useMemo(
    () => (activePost ? getPrevUnloadedPage(loadedPages, activePost.postPageCount) : null),
    [activePost, loadedPages]
  );
  const pageGap = useMemo(
    () => (activePost ? getCommentPageGap(loadedPages, activePost.postPageCount) : null),
    [activePost, loadedPages]
  );
  const hasPrevPages = prevUnloadedPage !== null;
  const hasUnloadedLastPage = Boolean(
    activePost && activePost.postPageCount > 1 && maxLoadedPage < activePost.postPageCount
  );

  const jumpToLastPage = useCallback(async () => {
    const scroller = scrollRef.current;
    if (!activePost || !postId || activePost.postId !== postId) return;
    if (maxLoadedPage >= activePost.postPageCount) {
      scroller?.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
      return;
    }
    if (jumpingLast) return;
    const expectedReq = reqIdRef.current;
    setJumpingLast(true);
    try {
      let targetPage = activePost.postPageCount;
      let data = await fetchPostPage(postId, targetPage, false);
      if (expectedReq !== reqIdRef.current) return;
      if (data.postPageCount > targetPage) {
        targetPage = data.postPageCount;
        data = await fetchPostPage(postId, targetPage, false);
        if (expectedReq !== reqIdRef.current) return;
      }
      if (data.postPageCount > activePost.postPageCount) {
        setPost((prev) =>
          prev && prev.postId === postId ? { ...prev, postPageCount: data.postPageCount } : prev
        );
      }
      setComments((prev) => {
        const seen = new Set(prev.map((c) => c.commentId));
        const merged = [...prev];
        appendUniqueComments(merged, data.comments, seen);
        return sortCommentsForDisplay(merged);
      });
      setLoadedPages((prev) =>
        prev.includes(targetPage) ? prev : [...prev, targetPage].sort((a, b) => a - b)
      );
      const latestFloor = data.comments.reduce(
        (max, c) => (c.floorIndex > max ? c.floorIndex : max),
        0
      );
      if (jumpScrollTimerRef.current !== null) window.clearTimeout(jumpScrollTimerRef.current);
      jumpScrollTimerRef.current = window.setTimeout(() => {
        jumpScrollTimerRef.current = null;
        if (expectedReq !== reqIdRef.current) return;
        const el = scrollRef.current;
        if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
        if (latestFloor > 0) scheduleHighlightFloor(latestFloor, 2000);
      }, 60);
    } catch (e) {
      if (expectedReq !== reqIdRef.current || isAbortError(e)) return;
      onToast(e instanceof Error ? e.message : '跳转最后一页失败', 'error');
    } finally {
      if (expectedReq === reqIdRef.current) setJumpingLast(false);
    }
  }, [activePost, postId, maxLoadedPage, jumpingLast, scheduleHighlightFloor, onToast]);

  const loadNextPage = useCallback(async () => {
    if (!post || !postId || post.postId !== postId || loadingMore || nextUnloadedPage === null) return;
    const nextPage = nextUnloadedPage;
    const expectedReq = reqIdRef.current;
    setLoadingMore(true);
    try {
      const data = await fetchPostPage(postId, nextPage, false);
      if (expectedReq !== reqIdRef.current) return;
      if (data.postPageCount > post.postPageCount) {
        setPost((prev) => (prev && prev.postId === postId ? { ...prev, postPageCount: data.postPageCount } : prev));
      }
      setComments((prev) => {
        const seen = new Set(prev.map((c) => c.commentId));
        const merged = [...prev];
        appendUniqueComments(merged, data.comments, seen);
        return sortCommentsForDisplay(merged);
      });
      setLoadedPages((prev) => (prev.includes(nextPage) ? prev : [...prev, nextPage].sort((a, b) => a - b)));
    } catch (e) {
      if (expectedReq !== reqIdRef.current || isAbortError(e)) return;
      onToast(e instanceof Error ? e.message : '加载更多评论失败', 'error');
    } finally {
      if (expectedReq === reqIdRef.current) {
        setLoadingMore(false);
      }
    }
  }, [post, postId, loadingMore, nextUnloadedPage, onToast]);

  const loadPrevPage = useCallback(async () => {
    if (!post || !postId || post.postId !== postId || loadingPrev || prevUnloadedPage === null) return;
    const prevPage = prevUnloadedPage;
    const expectedReq = reqIdRef.current;
    setLoadingPrev(true);
    try {
      const data = await fetchPostPage(postId, prevPage, false);
      if (expectedReq !== reqIdRef.current) return;
      setComments((prev) => {
        const seen = new Set(prev.map((c) => c.commentId));
        const merged = [...prev];
        appendUniqueComments(merged, data.comments, seen);
        return sortCommentsForDisplay(merged);
      });
      setLoadedPages((prev) => (prev.includes(prevPage) ? prev : [...prev, prevPage].sort((a, b) => a - b)));
    } catch (e) {
      if (expectedReq !== reqIdRef.current || isAbortError(e)) return;
      onToast(e instanceof Error ? e.message : '加载上一页评论失败', 'error');
    } finally {
      if (expectedReq === reqIdRef.current) setLoadingPrev(false);
    }
  }, [post, postId, loadingPrev, prevUnloadedPage, onToast]);

  const loadSpecificPage = useCallback(
    async (pageNum: number, _targetFloor?: number) => {
      if (!post || !postId || post.postId !== postId || loadingTreePage !== null) return;
      if (pageNum < 1 || pageNum > post.postPageCount || loadedPages.includes(pageNum)) return;
      const expectedReq = reqIdRef.current;
      setLoadingTreePage(pageNum);
      try {
        const data = await fetchPostPage(postId, pageNum, false);
        if (expectedReq !== reqIdRef.current) return;
        setComments((prev) => {
          const seen = new Set(prev.map((c) => c.commentId));
          const merged = [...prev];
          appendUniqueComments(merged, data.comments, seen);
          return sortCommentsForDisplay(merged);
        });
        setLoadedPages((prev) => (prev.includes(pageNum) ? prev : [...prev, pageNum].sort((a, b) => a - b)));
      } catch (e) {
        if (expectedReq !== reqIdRef.current || isAbortError(e)) return;
        onToast(e instanceof Error ? e.message : `加载第 ${pageNum} 页失败`, 'error');
      } finally {
        if (expectedReq === reqIdRef.current) setLoadingTreePage(null);
      }
    },
    [post, postId, loadingTreePage, loadedPages, onToast]
  );

  // Auto load next comment page near bottom (depends on activePost & commentsDomSig because sentinel mounts only once activePost renders)
  useEffect(() => {
    const el = moreSentinelRef.current;
    if (!el || !activePost || !hasMorePages || loading || loadingMore) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void loadNextPage();
      },
      { root: scrollRef.current, rootMargin: '260px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [activePost?.postId, commentsDomSig, hasMorePages, loading, loadingMore, loadNextPage]);

  const jumpToFloor = async (floor: number) => {
    if (scrollToTargetElement(floor, undefined, 2400, 'smooth')) {
      return;
    }
    if (!postId || !post || post.postId !== postId) return;
    const perPage = Math.max(1, post.commentsPerPage || 10);
    const estPage = floor === 0 ? 1 : Math.floor((floor - 1) / perPage) + 1;
    const clampedPage = Math.min(Math.max(1, estPage), post.postPageCount);
    const expectedReq = reqIdRef.current;
    const probePages = [clampedPage, clampedPage - 1, clampedPage + 1, post.postPageCount].filter(
      (p, idx, arr) => p >= 1 && p <= post.postPageCount && arr.indexOf(p) === idx
    );
    try {
      let found = false;
      for (const page of probePages) {
        const data = await fetchPostPage(postId, page, false);
        if (expectedReq !== reqIdRef.current) return;
        setComments((prev) => {
          const seen = new Set(prev.map((c) => c.commentId));
          const merged = [...prev];
          appendUniqueComments(merged, data.comments, seen);
          return sortCommentsForDisplay(merged);
        });
        setLoadedPages((prev) => (prev.includes(page) ? prev : [...prev, page].sort((a, b) => a - b)));
        if (data.comments.some((c) => c.floorIndex === floor)) {
          found = true;
          break;
        }
      }
      if (jumpScrollTimerRef.current !== null) window.clearTimeout(jumpScrollTimerRef.current);
      jumpScrollTimerRef.current = window.setTimeout(() => {
        jumpScrollTimerRef.current = null;
        if (expectedReq !== reqIdRef.current) return;
        const ok = scrollToTargetElement(floor, undefined, 2400);
        if (!ok && !found) {
          onToast(`未找到 #${floor} 楼（可能已被删除）`, 'warning');
        }
      }, 60);
    } catch {
      if (expectedReq === reqIdRef.current) {
        onToast(`无法定位到 #${floor} 楼`, 'error');
      }
    }
  };

  // Intercept clicks inside rendered prose (images -> Lightbox, internal links -> SPA, #floor -> smooth scroll)
  const handleProseClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // Only open Lightbox for content images inside .ns-prose (NEVER intercept author/commenter .ns-avatar!)
    if (
      target.tagName === 'IMG' &&
      !target.classList.contains('sticker') &&
      !target.classList.contains('ns-avatar') &&
      Boolean(target.closest('.ns-prose'))
    ) {
      e.preventDefault();
      const clickedSrc = (target as HTMLImageElement).src;
      const allImgs = Array.from(
        scrollRef.current?.querySelectorAll<HTMLImageElement>('.ns-prose img:not(.sticker)') || []
      ).map((img) => img.src);
      const idx = Math.max(0, allImgs.indexOf(clickedSrc));
      onOpenLightbox(allImgs.length > 0 ? allImgs : [clickedSrc], idx);
      return;
    }

    const link = target.closest('a');
    if (!link) return;

    // Intercept embedded nsapp:// widgets (stardust payment cards / vote placeholders)
    const dataHref = link.getAttribute('data-href') || '';
    if (dataHref.startsWith('nsapp://stardust')) {
      e.preventDefault();
      const qs = dataHref.split('?')[1] || '';
      const params = new URLSearchParams(qs);
      const mid = parseInt(params.get('member_id') || '0', 10);
      const diff = parseInt(params.get('diff') || '1', 10);
      const refId = params.get('ref_id') ? parseInt(params.get('ref_id')!, 10) : undefined;
      onOpenTransfer(mid || null, undefined, diff > 0 ? diff : 1, refId);
      return;
    }
    if (dataHref.startsWith('nsapp://vote')) {
      e.preventDefault();
      return;
    }

    const href = link.getAttribute('href') || '';

    // Same-post floor jump (#12)
    const floorOnly = /^#(\d+)$/.exec(href);
    if (floorOnly) {
      e.preventDefault();
      void jumpToFloor(parseInt(floorOnly[1], 10));
      return;
    }

    // Internal NodeSeek post link
    const postLink = /^(?:https?:\/\/(?:www\.)?nodeseek\.com)?\/post-(\d+)-\d+(?:#(\d+))?/.exec(href);
    if (postLink) {
      e.preventDefault();
      const pid = parseInt(postLink[1], 10);
      const fl = postLink[2] ? parseInt(postLink[2], 10) : undefined;
      if (pid === postId && fl !== undefined) {
        void jumpToFloor(fl);
      } else {
        onOpenPost(pid, undefined, fl);
      }
      return;
    }

    // Internal user space link (preserve #discussions / #comments / #collections)
    const spaceLink = /^(?:https?:\/\/(?:www\.)?nodeseek\.com)?\/space\/(\d+)(#.*)?/.exec(href);
    if (spaceLink) {
      e.preventDefault();
      const hash = spaceLink[2] || '';
      const tab: SpaceTab = hash.includes('comments')
        ? 'comments'
        : hash.includes('collections')
          ? 'collections'
          : 'discussions';
      onOpenSpace(parseInt(spaceLink[1], 10), tab);
      return;
    }

    // @username mention link (/member?t=...) or member search (/member?q=...)
    const memberLink = /^(?:https?:\/\/(?:www\.)?nodeseek\.com)?\/member\?(.+)/.exec(href);
    if (memberLink) {
      e.preventDefault();
      const params = new URLSearchParams(memberLink[1]);
      const targetName = params.get('t');
      const queryName = params.get('q');
      if (targetName) {
        void resolveMemberUidByName(targetName).then((uid) => {
          if (uid) onOpenSpace(uid);
          else onOpenCommunity('members', targetName);
        });
      } else {
        onOpenCommunity('members', queryName || '');
      }
      return;
    }

    // Internal category / award / community / asset / notification links
    const normPath = href.replace(/^https?:\/\/(?:www\.)?nodeseek\.com/, '');
    const catMatch = /^\/categories\/([^/?#]+)/.exec(normPath);
    if (catMatch) {
      e.preventDefault();
      onSelectCategory(catMatch[1]);
      return;
    }
    if (normPath === '/award' || normPath.startsWith('/award/')) {
      e.preventDefault();
      onSelectCategory('award');
      return;
    }
    if (normPath === '/ruling' || normPath.startsWith('/ruling#')) {
      e.preventDefault();
      onOpenCommunity('ruling');
      return;
    }
    if (normPath === '/providers') {
      e.preventDefault();
      onOpenCommunity('providers');
      return;
    }
    if (normPath === '/friends') {
      e.preventDefault();
      onOpenCommunity('friends');
      return;
    }
    if (normPath === '/progress') {
      e.preventDefault();
      onOpenAssets('progress');
      return;
    }
    if (normPath === '/credit' || normPath.startsWith('/credit#')) {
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

  const handleSubmitComment = async (
    content: string,
    editCommentId?: number,
    editFloor?: number
  ): Promise<boolean> => {
    if (!postId) return false;
    try {
      if (editCommentId) {
        const res = await apiEditComment({ commentId: editCommentId, content, postId });
        if (res.success) {
          onToast('评论修改成功', 'success');
          const perPage = Math.max(1, post?.commentsPerPage || 10);
          const editPage =
            editFloor && editFloor > 0
              ? Math.min(Math.max(1, Math.floor((editFloor - 1) / perPage) + 1), post?.postPageCount || 1)
              : maxLoadedPage;
          try {
            const fresh = await fetchPostPage(postId, editPage, true);
            if (fresh.comments.some((c) => c.commentId === editCommentId)) {
              setComments((prev) => {
                const byId = new Map<number, NsCommentItem>();
                for (const c of prev) byId.set(c.commentId, c);
                for (const c of fresh.comments) byId.set(c.commentId, c);
                return sortCommentsForDisplay(Array.from(byId.values()));
              });
              return true;
            }
          } catch {
            // fall through to reload
          }
          await loadPost(postId, editPage, true);
          return true;
        }
        onToast(res.message || '修改失败', 'error');
        return false;
      }
      const res = await apiNewComment(postId, content);
      if (res.success) {
        onToast('回复已发布', 'success');
        // Load 'last' so crossing a 10-comment page boundary fetches the brand-new last page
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

  const isPostLoading = Boolean(postId !== null && (loading || !activePost) && !error);
  const replyComments = useMemo(() => {
    const list = activeComments.filter((c) => c.floorIndex > 0);
    return onlyOp && activePost ? list.filter((c) => c.poster.uid === activePost.op.uid) : list;
  }, [activeComments, onlyOp, activePost]);

  const commentByFloor = useMemo(() => {
    const map = new Map<number, NsCommentItem>();
    for (const c of activeComments) map.set(c.floorIndex, c);
    return map;
  }, [activeComments]);

  const replyTree = useMemo(
    () =>
      buildReplyTree(
        replyComments.map((c) => ({
          commentId: c.commentId,
          floorIndex: c.floorIndex,
          posterName: c.poster.name,
          markdown: c.markdown,
          html: c.html,
        })),
        {
          postId: activePost?.postId || 0,
          commentsPerPage: activePost?.commentsPerPage || 10,
        }
      ),
    [replyComments, activePost?.postId, activePost?.commentsPerPage]
  );

  const flattenedTreeRows = useMemo(
    () =>
      commentViewMode === 'tree'
        ? flattenReplyTree(replyTree, { expandedParents: expandedBranches })
        : [],
    [commentViewMode, replyTree, expandedBranches]
  );

  const expandBranch = useCallback((parentFloor: number) => {
    setExpandedBranches((prev) => {
      if (prev.has(parentFloor)) return prev;
      const next = new Set(prev);
      next.add(parentFloor);
      return next;
    });
  }, []);

  // In-post fuzzy search across OP & all loaded floors
  const postSearchMatches = useMemo(() => {
    const q = postSearchQuery.trim();
    if (!q || !activePost) return [] as Array<{ floorIndex: number; author: string; snippet: string; score: number }>;
    if (/^#\d+$/.test(q)) return [];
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

  // One-click Save / Copy Markdown handler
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

  // PostSheet-specific non-typing shortcuts: [ / ] prev/next post, W wide mode, S save MD, F in-post search
  useEffect(() => {
    if (postId === null) return;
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
        onToggleExpanded(!expanded);
      } else if ((e.key === 's' || e.key === 'S') && activePost) {
        e.preventDefault();
        void handleExportMarkdown(settings.defaultMdExportMode, {
          fetchAllPages: settings.defaultMdExportMode === 'all',
        });
      } else if ((e.key === 'f' || e.key === 'F') && activePost) {
        e.preventDefault();
        setPostSearchOpen(true);
      } else if ((e.key === 't' || e.key === 'T') && hasReportTabs) {
        e.preventDefault();
        handleToggleReportDock();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    postId,
    canPrev,
    canNext,
    onPrevPost,
    onNextPost,
    expanded,
    onToggleExpanded,
    activePost,
    hasReportTabs,
    settings.defaultMdExportMode,
    handleExportMarkdown,
    handleToggleReportDock,
  ]);

  const isOpen = postId !== null;
  const isPostOwner = Boolean(user && activePost && user.member_id === activePost.op.uid);
  const defaultMdLabel =
    settings.defaultMdExportMode === 'op'
      ? '仅主帖'
      : settings.defaultMdExportMode === 'all'
        ? '完整讨论'
        : '主帖+楼主';

  return (
    <div
      class={`ns-sheet-layer${isOpen ? ' is-open' : ''}${splitWorkbenchActive ? ' has-report-dock' : ''}`}
      aria-hidden={!isOpen}
    >
      <div class="ns-sheet-scrim" onClick={onClose} />

      {/* Left Expand Panel for :::: tabs / NodeQuality / ANSI reports */}
      <ReportDock
        open={splitWorkbenchActive}
        side={sheetFromLeft ? 'right' : 'left'}
        postId={activePost?.postId ?? null}
        groups={reportTabGroups}
        activeGroupIdx={reportDockGroupIdx}
        renderSize={settings.reportRenderSize}
        dockWidth={settings.reportDockWidth}
        onChangeGroup={setReportDockGroupIdx}
        onChangeRenderSize={(size) => onUpdateSettings({ reportRenderSize: size })}
        onOpenSettings={() => onOpenSettings('report')}
        onClose={handleCloseReportDock}
        onOpenLightbox={onOpenLightbox}
        onToast={onToast}
      />

      <section
        class={`ns-sheet-panel${expanded ? ' is-expanded' : ''}${sheetFromLeft ? ' is-from-left' : ''}${splitWorkbenchActive ? ` is-docked-${sheetFromLeft ? 'left' : 'right'} is-dock-width-${settings.reportDockWidth}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={activePost?.title || initialTitle || '帖子详情'}
      >
        {/* Sticky Glass Sheet Header */}
        <div class="ns-sheet-header">
          <div class="ns-sheet-header-left">
            <button type="button" class="ns-icon-btn" onClick={onClose} title="关闭 (Esc)" aria-label="关闭抽屉">
              <IconClose size={17} />
            </button>
            <button
              type="button"
              class="ns-icon-btn"
              disabled={!canPrev}
              onClick={onPrevPost}
              title="上一篇"
              aria-label="上一篇"
            >
              <IconChevronUp size={16} />
            </button>
            <button
              type="button"
              class="ns-icon-btn"
              disabled={!canNext}
              onClick={onNextPost}
              title="下一篇"
              aria-label="下一篇"
            >
              <IconChevronDown size={16} />
            </button>
          </div>

          <div class={`ns-sheet-header-title${showHeaderTitle ? ' is-visible' : ''}`}>
            {activePost?.title || initialTitle || ''}
          </div>

          <div class="ns-sheet-header-right">
            {activePost && (
              <>
                {hasReportTabs && (
                  <button
                    type="button"
                    class={`ns-chip-btn${splitWorkbenchActive ? ' is-active' : ''}`}
                    style={{ height: '28px', fontSize: '12px', gap: '5px' }}
                    onClick={handleToggleReportDock}
                    title={splitWorkbenchActive ? '收起左侧展开面板 (快捷键 T)' : '在左侧展开多标签与报告内容 (快捷键 T)'}
                  >
                    <IconSplitLeft size={13} />
                    <span>{splitWorkbenchActive ? '收起左侧' : '左侧展开'}</span>
                  </button>
                )}

                <button
                  type="button"
                  class={`ns-chip-btn${onlyOp ? ' is-active' : ''}`}
                  style={{ height: '28px', fontSize: '12px' }}
                  onClick={() => setOnlyOp((v) => !v)}
                >
                  只看楼主
                </button>

                {activePost.postPageCount > 1 && (
                  <button
                    type="button"
                    class={`ns-chip-btn${hasUnloadedLastPage ? ' is-active' : ''}`}
                    style={{ height: '28px', fontSize: '12px', gap: '4px' }}
                    disabled={jumpingLast}
                    onClick={() => void jumpToLastPage()}
                    title={`直达最后一页评论（第 ${activePost.postPageCount} 页，不加载中间页）`}
                  >
                    <IconArrowDown size={12} />
                    <span>{jumpingLast ? '跳转中…' : `末页 (${activePost.postPageCount})`}</span>
                  </button>
                )}

                {/* One-Click Save to Markdown Split-Button */}
                <div class="ns-split-btn" role="group" aria-label="保存为 Markdown 文档">
                  <button
                    type="button"
                    class="ns-split-main"
                    disabled={exportingMd}
                    onClick={() =>
                      void handleExportMarkdown(settings.defaultMdExportMode, {
                        fetchAllPages: settings.defaultMdExportMode === 'all',
                      })
                    }
                    title={`一键保存为 .md 文档（默认：${defaultMdLabel}，快捷键 S）`}
                  >
                    <IconDownload size={13} />
                    <span class="ns-md-btn-label">{exportingMd ? '导出中…' : 'MD'}</span>
                  </button>
                  <button
                    ref={exportBtnRef}
                    type="button"
                    class={`ns-split-caret${exportMenuOpen ? ' is-active' : ''}`}
                    disabled={exportingMd}
                    onClick={openExportMenu}
                    title="更多 Markdown 导出与复制选项"
                    aria-label="展开 Markdown 导出选项"
                    aria-expanded={exportMenuOpen}
                  >
                    <IconChevronDown size={12} />
                  </button>
                </div>

                <button
                  type="button"
                  class={`ns-icon-btn${postSearchOpen ? ' is-active-soft' : ''}`}
                  onClick={() => setPostSearchOpen((v) => !v)}
                  title="帖内定位 / #楼层直达 (快捷键 F)"
                  aria-label="帖内定位"
                >
                  <IconSearch size={15} />
                </button>
                <button
                  type="button"
                  class="ns-icon-btn"
                  style={{ color: activePost.collected ? 'var(--ns-amber)' : undefined }}
                  onClick={() => void handleCollect()}
                  title={activePost.collected ? '取消收藏' : '收藏帖子'}
                  aria-label="收藏帖子"
                >
                  <IconBookmark size={16} filled={activePost.collected} />
                </button>
                <button
                  type="button"
                  class="ns-icon-btn"
                  onClick={() => postId && void loadPost(postId, maxLoadedPage, true)}
                  title="刷新帖子与最新回复"
                  aria-label="刷新帖子"
                >
                  <IconRefresh size={15} />
                </button>
                <button
                  type="button"
                  class={`ns-icon-btn${expanded ? ' is-active-soft' : ''}`}
                  onClick={() => onToggleExpanded(!expanded)}
                  title={expanded ? '恢复侧滑宽度 (快捷键 W)' : '沉浸加宽阅读 (快捷键 W)'}
                  aria-label="切换加宽模式"
                >
                  <IconExpand size={15} />
                </button>
                <a
                  href={`/post-${activePost.postId}-1`}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="ns-icon-btn"
                  title="在新标签打开原链接"
                  aria-label="在新标签打开"
                >
                  <IconExternal size={15} />
                </a>
              </>
            )}
          </div>

          {/* 2px GPU-composited Reading Progress Bar (zero React re-renders during scroll) */}
          {activePost && (
            <div class="ns-read-progress-track" aria-hidden="true">
              <div
                ref={progressBarRef}
                class="ns-read-progress-fill"
                style={{ width: '100%', transform: 'scaleX(0)', transformOrigin: 'left center' }}
              />
            </div>
          )}
        </div>

        {/* Collapsible In-Post Fuzzy Search & Quick Floor Jump Strip */}
        {postSearchOpen && activePost && (
          <div class="ns-post-search-bar">
            <IconSearch size={14} />
            <input
              ref={postSearchInputRef}
              type="text"
              class="ns-post-search-input"
              value={postSearchQuery}
              placeholder="帖内模糊搜索内容/作者（支持拼音），或输入 #楼层 回车直达…"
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
                  const floorHit = /^#?(\d+)$/.exec(q);
                  if (floorHit && q.startsWith('#')) {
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
              <span class="ns-num" style={{ fontSize: '12px', color: 'var(--ns-text-tertiary)', whiteSpace: 'nowrap' }}>
                {/^#\d+$/.test(postSearchQuery.trim())
                  ? '回车跳楼'
                  : postSearchMatches.length > 0
                    ? `${Math.max(1, Math.min(postSearchMatchIdx + 1, postSearchMatches.length))}/${postSearchMatches.length} 处`
                    : '0 匹配'}
              </span>
            )}
            {postSearchMatches.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                <button
                  type="button"
                  class="ns-icon-btn"
                  style={{ width: '26px', height: '26px' }}
                  title="上一处匹配"
                  aria-label="上一处匹配"
                  onClick={() => {
                    const len = postSearchMatches.length;
                    const prev = postSearchMatchIdx <= 0 ? len - 1 : postSearchMatchIdx - 1;
                    setPostSearchMatchIdx(prev);
                    void jumpToFloor(postSearchMatches[prev].floorIndex);
                  }}
                >
                  <IconChevronUp size={14} />
                </button>
                <button
                  type="button"
                  class="ns-icon-btn"
                  style={{ width: '26px', height: '26px' }}
                  title="下一处匹配"
                  aria-label="下一处匹配"
                  onClick={() => {
                    const next = (postSearchMatchIdx + 1) % postSearchMatches.length;
                    setPostSearchMatchIdx(next);
                    void jumpToFloor(postSearchMatches[next].floorIndex);
                  }}
                >
                  <IconChevronDown size={14} />
                </button>
              </div>
            )}
            <button
              type="button"
              class="ns-icon-btn"
              style={{ width: '26px', height: '26px' }}
              onClick={() => {
                setPostSearchOpen(false);
                setPostSearchQuery('');
              }}
              aria-label="关闭帖内搜索"
            >
              <IconClose size={14} />
            </button>
          </div>
        )}

        {/* Export Markdown Dropdown Popover */}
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
              <button
                type="button"
                class="ns-menu-item"
                onClick={() => void handleCopyMarkdownLink()}
              >
                <span class="ns-menu-item-left">
                  <IconLink size={14} />
                  <span>复制 [标题](链接)</span>
                </span>
              </button>
            </div>
          </>
        )}

        {/* Scrollable Stage (keeps floating Quick-Jump strictly above ReplyComposer) */}
        <div class="ns-sheet-stage">
        <div
          class="ns-sheet-scroll"
          ref={scrollRef}
          onScroll={() => {
            if (scrollRafRef.current !== null) return;
            scrollRafRef.current = requestAnimationFrame(() => {
              scrollRafRef.current = null;
              const el = scrollRef.current;
              if (!el) return;
              const top = el.scrollTop;
              const nextHeader = top > 72;
              const nextJump = top > 260;
              setShowHeaderTitle((prev) => (prev === nextHeader ? prev : nextHeader));
              setShowQuickJump((prev) => (prev === nextJump ? prev : nextJump));
              const maxScroll = el.scrollHeight - el.clientHeight;
              const ratio = maxScroll > 16 ? Math.min(1, Math.max(0, top / maxScroll)) : 1;
              if (progressBarRef.current) {
                progressBarRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
              }
            });
          }}
        >
          {isPostLoading && (
            <div class="ns-article-wrap">
              {initialTitle ? (
                <h1 class="ns-article-title">{initialTitle}</h1>
              ) : (
                <div class="ns-skel" style={{ width: '78%', height: '26px', marginBottom: '16px' }} />
              )}
              <div style={{ display: 'flex', gap: '10px', marginBottom: '24px' }}>
                <div class="ns-skel" style={{ width: '36px', height: '36px', borderRadius: '999px' }} />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div class="ns-skel" style={{ width: '28%', height: '14px' }} />
                  <div class="ns-skel" style={{ width: '40%', height: '12px' }} />
                </div>
              </div>
              <div class="ns-skel" style={{ width: '100%', height: '16px', marginBottom: '10px' }} />
              <div class="ns-skel" style={{ width: '92%', height: '16px', marginBottom: '10px' }} />
              <div class="ns-skel" style={{ width: '64%', height: '16px' }} />
            </div>
          )}

          {error && (
            <div class="ns-empty">
              <div style={{ fontWeight: 600, color: 'var(--ns-text-primary)' }}>
                {error === 'CF_CHALLENGE' ? '需要通过安全验证' : '无法加载帖子'}
              </div>
              <div style={{ fontSize: '13px' }}>{error === 'CF_CHALLENGE' ? '请刷新页面后重试' : error}</div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  class="ns-btn ns-btn-primary ns-btn-sm"
                  onClick={() => postId && void loadPost(postId, 1, true)}
                >
                  重试
                </button>
                {postId && (
                  <a href={`/post-${postId}-1`} class="ns-btn ns-btn-secondary ns-btn-sm">
                    打开原页
                  </a>
                )}
              </div>
            </div>
          )}

          {activePost && !error && (
            <div class="ns-article-wrap" onClick={handleProseClick}>
              {/* OP Header */}
              <h1 class="ns-article-title">
                {activePost.title}
              </h1>

              {opComment && (
                <>
                  <div class="ns-article-meta">
                    <div
                      class="ns-author-line"
                      onClick={() => onOpenSpace(opComment.poster.uid)}
                    >
                      <img
                        class="ns-avatar"
                        src={opComment.poster.avatar || `/avatar/${opComment.poster.uid}.png`}
                        alt={opComment.poster.name}
                        width={38}
                        height={38}
                        decoding="async"
                      />
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span class="ns-author-name">{opComment.poster.name}</span>
                          <span class="ns-role-tag">楼主</span>
                          <UserInlineBadges
                            uid={opComment.poster.uid}
                            userName={opComment.poster.name}
                            fallbackRoles={opComment.poster.roles}
                            extendedLevelEnabled={settings.extendedLevelEnabled}
                          />
                        </div>
                        <div class="ns-author-sub ns-num">
                          <span title={opComment.time.createdDateFormated || formatExactTime(opComment.time.createdDate)}>
                            {formatRelativeTime(opComment.time.createdDate, opComment.time.createdDateRel)}
                          </span>
                          {hasEditedTime(opComment.time) && (
                            <span class="ns-edited-meta" title={formatEditedTooltip(opComment.time)}>
                              {formatEditedText(opComment.time)}
                            </span>
                          )}
                          <span>{activePost.categoryWord}</span>
                          <span>{activePost.views} 浏览</span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      {activePost.award > 0 && <span class="ns-micro-badge is-award">精华</span>}
                      {activePost.rank >= 255 ? (
                        <span class="ns-micro-badge is-private" title="私有帖子（仅作者与管理员可见）">
                          <IconLock size={10} />
                          <span>私有</span>
                        </span>
                      ) : activePost.rank > 0 ? (
                        <span class="ns-micro-badge is-rank-limit" title={`阅读权限限制：Lv${activePost.rank} 及以上可见`}>
                          <IconLock size={10} />
                          <span>Lv{activePost.rank} 可见</span>
                        </span>
                      ) : null}
                      {activePost.locked > 0 && (
                        <span class="ns-micro-badge is-lock">
                          <IconLock size={10} />
                          <span>已锁定</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* OP Body */}
                  <article
                    class="ns-prose"
                    data-floor="0"
                    dangerouslySetInnerHTML={{ __html: opComment.html }}
                  />

                  {/* Inline Interactive Apple Vote Cards */}
                  {activePost.voteIds && activePost.voteIds.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '14px' }}>
                      {activePost.voteIds.map((vid) => (
                        <VoteCard key={vid} voteId={vid} user={user} onToast={onToast} />
                      ))}
                    </div>
                  ) : activePost.hasVote ? (
                    <div
                      style={{
                        marginTop: '14px',
                        padding: '10px 14px',
                        borderRadius: '12px',
                        background: 'var(--ns-bg-elevated)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '13px',
                      }}
                    >
                      <span>本帖包含社区投票组件</span>
                      <a
                        href={`/post-${activePost.postId}-1`}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="ns-btn ns-btn-secondary ns-btn-sm"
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

                  {/* OP Reactions */}
                  <div class="ns-reaction-bar">
                    <div class="ns-reaction-group ns-num">
                      <button
                        type="button"
                        class={`ns-react-btn${opComment.upvoted ? ' is-active' : ''}`}
                        onClick={() => void handleUpvote(opComment)}
                        title="点赞（赠送星辰）"
                      >
                        <IconThumbUp size={14} />
                        <span>{opComment.upvoteCount}</span>
                      </button>
                      <button
                        type="button"
                        class={`ns-react-btn${opComment.liked ? ' is-amber' : ''}`}
                        onClick={() => void handleChickenLeg(opComment)}
                        title="加鸡腿"
                      >
                        <IconDrumstick size={14} />
                        <span>{opComment.likeCount}</span>
                      </button>
                      <button
                        type="button"
                        class={`ns-react-btn${opComment.disliked ? ' is-danger' : ''}`}
                        onClick={() => void handleDislike(opComment)}
                        title="反对"
                      >
                        <IconThumbDown size={14} />
                        <span>{opComment.dislikeCount}</span>
                      </button>
                      <button
                        type="button"
                        class={`ns-react-btn${activePost.collected ? ' is-amber' : ''}`}
                        onClick={() => void handleCollect()}
                        title={activePost.collected ? '取消收藏' : '收藏帖子'}
                        aria-label={activePost.collected ? '取消收藏' : '收藏帖子'}
                      >
                        <IconBookmark size={14} filled={activePost.collected} />
                        <span>{activePost.collectionCount}</span>
                      </button>
                    </div>

                    <div class="ns-reaction-group">
                      {opComment.poster.isMe && (
                        <button
                          type="button"
                          class="ns-react-btn"
                          onClick={() => onEditDiscussion(activePost, opComment)}
                        >
                          <IconEdit size={13} />
                          <span>编辑主帖</span>
                        </button>
                      )}
                      {!opComment.poster.isMe && user && (
                        <button
                          type="button"
                          class="ns-react-btn"
                          onClick={() => onOpenTransfer(opComment.poster.uid, opComment.poster.name)}
                          title="向楼主转账星辰"
                        >
                          <IconExchange size={13} />
                          <span>转账</span>
                        </button>
                      )}
                      {!opComment.poster.isMe && (
                        <button
                          type="button"
                          class="ns-react-btn"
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
                        class="ns-react-btn"
                        onClick={() =>
                          selectReplyTarget({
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
                        class="ns-react-btn"
                        onClick={() =>
                          selectReplyTarget({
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

              {/* Comments Timeline */}
              <div class="ns-comments-head" ref={commentsHeadRef}>
                <span class="ns-comments-title ns-num">
                  讨论楼层（已加载 {replyComments.length} 条 · 共 {activePost.postPageCount} 页）
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  {replyComments.length > 1 && (
                    <ReplyViewToggle
                      mode={commentViewMode}
                      onChange={setCommentViewMode}
                      linkedCount={replyTree.linkedCount}
                    />
                  )}
                  {hasUnloadedLastPage && (
                    <button
                      type="button"
                      class="ns-btn ns-btn-ghost ns-btn-sm"
                      disabled={jumpingLast}
                      onClick={() => void jumpToLastPage()}
                    >
                      {jumpingLast ? '正在跳转…' : `直达末页 (第 ${activePost.postPageCount} 页) ↓`}
                    </button>
                  )}
                </div>
              </div>

              {replyComments.length === 0 ? (
                <div class="ns-empty" style={{ padding: '28px 0' }}>
                  <span style={{ fontSize: '13px' }}>{onlyOp ? '楼主暂未在评论区发言' : '还没有人回复，来抢沙发吧'}</span>
                </div>
              ) : (
                <div>
                  {(() => {
                    let gapRendered = false;
                    const rows =
                      commentViewMode === 'tree'
                        ? flattenedTreeRows
                        : replyComments.map((c) => ({
                            kind: 'comment' as const,
                            floorIndex: c.floorIndex,
                            node: replyTree.nodes.get(c.floorIndex),
                          }));
                    return rows.map((row) => {
                    if (row.kind === 'collapsed') {
                      return (
                        <ReplyCollapsedRow
                          key={`collapse-${row.parentFloor}`}
                          parentFloor={row.parentFloor}
                          hiddenCount={row.hiddenCount}
                          visualDepth={row.visualDepth}
                          onExpand={expandBranch}
                        />
                      );
                    }
                    const c = commentByFloor.get(row.floorIndex);
                    if (!c) return null;
                    const showGapBefore =
                      !gapRendered &&
                      pageGap !== null &&
                      commentViewMode === 'timeline' &&
                      !c.pined &&
                      !c.hot &&
                      isFloorAfterGap(c.floorIndex, pageGap, activePost.commentsPerPage);
                    if (showGapBefore) gapRendered = true;
                    const node = row.node;
                    const parentComment =
                      node && node.parentFloor !== null ? commentByFloor.get(node.parentFloor) : undefined;
                    const isTreeChild = commentViewMode === 'tree' && Boolean(node && node.visualDepth > 0);
                    return (
                    <Fragment key={c.commentId}>
                    {showGapBefore && pageGap && (
                      <div class="ns-page-gap-row">
                        <span class="ns-page-gap-text ns-num">
                          {pageGap.count === 1
                            ? `省略第 ${pageGap.fromPage} 页`
                            : `已跳过第 ${pageGap.fromPage} – ${pageGap.toPage} 页（共 ${pageGap.count} 页）`}
                        </span>
                        <button
                          type="button"
                          class="ns-btn ns-btn-secondary ns-btn-sm"
                          disabled={loadingPrev}
                          onClick={() => void loadPrevPage()}
                        >
                          {loadingPrev ? '正在加载…' : `加载第 ${pageGap.nextUpPage} 页 ↑`}
                        </button>
                      </div>
                    )}
                    <div
                      data-floor={c.floorIndex}
                      data-comment-id={c.commentId}
                      data-rt-depth={isTreeChild ? node!.visualDepth : undefined}
                      class={`ns-comment-item${isTreeChild ? ' ns-rt-tree-item' : ''}${highlightedFloor === c.floorIndex ? ' is-highlighted' : ''}`}
                    >
                      <div class="ns-comment-head">
                        <div
                          class="ns-author-line"
                          onClick={() => onOpenSpace(c.poster.uid)}
                        >
                          <img
                            class="ns-avatar"
                            src={c.poster.avatar || `/avatar/${c.poster.uid}.png`}
                            alt={c.poster.name}
                            width={28}
                            height={28}
                            loading="lazy"
                            decoding="async"
                          />
                          <span class="ns-author-name" style={{ fontSize: '13.5px' }}>
                            {c.poster.name}
                          </span>
                          {c.poster.isOp && <span class="ns-role-tag">楼主</span>}
                          <UserInlineBadges
                            uid={c.poster.uid}
                            userName={c.poster.name}
                            fallbackRoles={c.poster.roles}
                            extendedLevelEnabled={settings.extendedLevelEnabled}
                            compact
                          />
                          {c.pined && <span class="ns-micro-badge is-pin">已置顶</span>}
                          {c.hot && <span class="ns-micro-badge is-award">热评</span>}
                          <span
                            style={{ fontSize: '12px', color: 'var(--ns-text-tertiary)' }}
                            title={c.time.createdDateFormated || formatExactTime(c.time.createdDate)}
                          >
                            {formatRelativeTime(c.time.createdDate, c.time.createdDateRel)}
                          </span>
                          {hasEditedTime(c.time) && (
                            <span
                              class="ns-edited-meta"
                              style={{ fontSize: '11.5px', color: 'var(--ns-text-tertiary)' }}
                              title={formatEditedTooltip(c.time)}
                            >
                              · {formatEditedText(c.time)}
                            </span>
                          )}
                        </div>

                        <span class="ns-comment-floor">#{c.floorIndex}</span>
                      </div>

                      <div class="ns-comment-body">
                        <ReplyParentContext
                          node={node}
                          parentComment={parentComment}
                          loadingPage={loadingTreePage}
                          onJumpFloor={(fl) => void jumpToFloor(fl)}
                          onLoadPage={(pg, fl) => void loadSpecificPage(pg, fl)}
                          inTreeMode={commentViewMode === 'tree'}
                        />
                        <div
                          class="ns-prose"
                          style={{ fontSize: '14.5px' }}
                          dangerouslySetInnerHTML={{ __html: c.html }}
                        />

                        {settings.showSignatures && c.signature && (
                          <div
                            class="ns-comment-signature"
                            dangerouslySetInnerHTML={{ __html: c.signature }}
                          />
                        )}

                        <div class="ns-reaction-bar" style={{ marginTop: '10px' }}>
                          <div class="ns-reaction-group ns-num">
                            <button
                              type="button"
                              class={`ns-react-btn${c.upvoted ? ' is-active' : ''}`}
                              onClick={() => void handleUpvote(c)}
                              title="点赞（星辰）"
                            >
                              <IconThumbUp size={13} />
                              {c.upvoteCount > 0 && <span>{c.upvoteCount}</span>}
                            </button>
                            <button
                              type="button"
                              class={`ns-react-btn${c.liked ? ' is-amber' : ''}`}
                              onClick={() => void handleChickenLeg(c)}
                              title="加鸡腿"
                            >
                              <IconDrumstick size={13} />
                              {c.likeCount > 0 && <span>{c.likeCount}</span>}
                            </button>
                            <button
                              type="button"
                              class={`ns-react-btn${c.disliked ? ' is-danger' : ''}`}
                              onClick={() => void handleDislike(c)}
                              title="反对"
                            >
                              <IconThumbDown size={13} />
                              {c.dislikeCount > 0 && <span>{c.dislikeCount}</span>}
                            </button>
                          </div>

                          <div class="ns-reaction-group">
                            {isPostOwner && (
                              <button
                                type="button"
                                class="ns-react-btn"
                                onClick={() => void handlePin(c)}
                                title={c.pined ? '取消置顶' : '置顶评论'}
                              >
                                <IconPin size={13} />
                                <span>{c.pined ? '取消置顶' : '置顶'}</span>
                              </button>
                            )}
                            {c.poster.isMe && (
                              <button
                                type="button"
                                class="ns-react-btn"
                                onClick={() =>
                                  selectReplyTarget({
                                    mode: 'edit',
                                    floorIndex: c.floorIndex,
                                    commentId: c.commentId,
                                    authorName: c.poster.name,
                                    initialMarkdown: c.markdown,
                                  })
                                }
                              >
                                <IconEdit size={13} />
                                <span>编辑</span>
                              </button>
                            )}
                            <button
                              type="button"
                              class="ns-react-btn"
                              onClick={() =>
                                selectReplyTarget({
                                  mode: 'quote',
                                  floorIndex: c.floorIndex,
                                  commentId: c.commentId,
                                  authorName: c.poster.name,
                                  snippet: (c.markdown || '').slice(0, 120),
                                })
                              }
                            >
                              <IconQuote size={13} />
                              <span>引用</span>
                            </button>
                            <button
                              type="button"
                              class="ns-react-btn"
                              onClick={() =>
                                selectReplyTarget({
                                  mode: 'reply',
                                  floorIndex: c.floorIndex,
                                  commentId: c.commentId,
                                  authorName: c.poster.name,
                                })
                              }
                            >
                              <IconReply size={13} />
                              <span>回复</span>
                            </button>
                          </div>
                        </div>

                        {commentViewMode === 'timeline' && (
                          <ReplyBranchFooter
                            node={node}
                            tree={replyTree}
                            commentByFloor={commentByFloor}
                            onJumpFloor={(fl) => void jumpToFloor(fl)}
                          />
                        )}
                      </div>
                    </div>
                    </Fragment>
                  );
                  });
                  })()}
                </div>
              )}

              {hasPrevPages && commentViewMode === 'tree' && pageGap && (
                <div class="ns-page-gap-row" style={{ marginTop: '12px' }}>
                  <span class="ns-page-gap-text ns-num">
                    仍有更早的第 {pageGap.fromPage} – {pageGap.toPage} 页未加载
                  </span>
                  <button
                    type="button"
                    class="ns-btn ns-btn-secondary ns-btn-sm"
                    disabled={loadingPrev}
                    onClick={() => void loadPrevPage()}
                  >
                    {loadingPrev ? '正在加载…' : `加载第 ${pageGap.nextUpPage} 页 ↑`}
                  </button>
                </div>
              )}

              {/* Load next comment page sentinel */}
              <div ref={moreSentinelRef} class="ns-load-more">
                {loadingMore && nextUnloadedPage !== null ? (
                  <span style={{ fontSize: '12.5px', color: 'var(--ns-text-tertiary)' }}>
                    正在加载第 {nextUnloadedPage} 页回复…
                  </span>
                ) : hasMorePages && nextUnloadedPage !== null ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
                    <button
                      type="button"
                      class="ns-btn ns-btn-secondary ns-btn-sm"
                      onClick={() => void loadNextPage()}
                    >
                      加载第 {nextUnloadedPage} 页回复（已加载 {loadedPages.length}/{activePost.postPageCount} 页）
                    </button>
                    {hasUnloadedLastPage && nextUnloadedPage < activePost.postPageCount && (
                      <button
                        type="button"
                        class="ns-btn ns-btn-ghost ns-btn-sm"
                        disabled={jumpingLast}
                        onClick={() => void jumpToLastPage()}
                      >
                        {jumpingLast ? '跳转中…' : `直达末页 (第 ${activePost.postPageCount} 页) ↓`}
                      </button>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </div>

        {/* Floating Quick-Jump Capsule (inside .ns-sheet-stage: NEVER overlaps ReplyComposer!) */}
        {activePost && (showQuickJump || hasUnloadedLastPage) && (
          <div class="ns-sheet-quickjump" role="group" aria-label="快捷定位">
            <button
              type="button"
              class="ns-quickjump-btn"
              onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
              title="回到主帖顶部"
              aria-label="回到顶部"
            >
              <IconArrowUp size={14} />
            </button>
            <button
              type="button"
              class="ns-quickjump-btn"
              onClick={() => commentsHeadRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              title="跳至评论区"
              aria-label="跳至评论区"
            >
              <span style={{ fontSize: '11px', fontWeight: 600 }}>评</span>
            </button>
            <button
              type="button"
              class={`ns-quickjump-btn${hasUnloadedLastPage ? ' is-last-page' : ''}`}
              disabled={jumpingLast}
              onClick={() => void jumpToLastPage()}
              title={
                hasUnloadedLastPage
                  ? `直达最后一页评论（第 ${activePost.postPageCount} 页）`
                  : '直达最新楼层'
              }
              aria-label={hasUnloadedLastPage ? '直达最后一页评论' : '直达底部'}
            >
              {hasUnloadedLastPage ? (
                <span style={{ fontSize: '11px', fontWeight: 700 }}>{jumpingLast ? '…' : '末'}</span>
              ) : (
                <IconArrowDown size={14} />
              )}
            </button>
          </div>
        )}
        </div>

        {/* Docked Elastic Bottom Composer */}
        {postId && (
          <ReplyComposer
            postId={postId}
            commentsPerPage={activePost?.commentsPerPage}
            locked={Boolean(activePost?.locked)}
            isLoggedIn={Boolean(user)}
            replyTarget={replyTarget}
            settings={settings}
            onClearTarget={() => setReplyTarget(null)}
            onSubmitComment={handleSubmitComment}
            onSaveNodeImageKey={onSaveNodeImageKey}
            onToast={onToast}
          />
        )}
      </section>
    </div>
  );
}
