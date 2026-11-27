import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  AppleUiSettings,
  MainViewKind,
  NsCommentItem,
  NsPostDetail,
  NsUser,
  SpaceTab,
} from '../types/nodeseek';
import type { AssetTab } from './TopBar';
import {
  apiEditComment,
  apiLikeOrDislike,
  apiNewComment,
  apiPinComment,
  apiTodayProgress,
  apiToggleCollection,
  apiUpvote,
  fetchPostPage,
  formatExactTime,
  formatRelativeTime,
  getRuntimePageConfig,
  isAbortError,
  parsePostDetailFromDoc,
  peekCachedPostPage,
  resolveMemberUidByName,
  seedPostCache,
} from '../services/nodeseek-api';
import { ReplyComposer, type ReplyTarget } from './ReplyComposer';
import { VoteCard } from './VoteCard';
import { enhanceRichProse } from '../utils/rich-render';
import {
  IconBookmark,
  IconChevronDown,
  IconChevronUp,
  IconClose,
  IconEdit,
  IconExchange,
  IconExpand,
  IconExternal,
  IconFlame,
  IconPin,
  IconQuote,
  IconRefresh,
  IconReply,
  IconThumbDown,
  IconThumbUp,
} from './Icons';

interface PostSheetProps {
  postId: number | null;
  initialTitle?: string;
  targetFloor?: number;
  user: NsUser | null;
  settings: AppleUiSettings;
  canPrev: boolean;
  canNext: boolean;
  onPrevPost: () => void;
  onNextPost: () => void;
  onClose: () => void;
  onOpenPost: (postId: number, title?: string, floor?: number) => void;
  onOpenSpace: (uid: number, tab?: SpaceTab) => void;
  onSelectCategory: (cat: string) => void;
  onOpenCommunity: (view: Exclude<MainViewKind, 'feed'>, query?: string) => void;
  onOpenAssets: (tab: AssetTab) => void;
  onOpenInbox: (tab: 'reply' | 'atMe' | 'message', peerUid: number | null) => void;
  onOpenTransfer: (uid: number | null, name?: string, amount?: number, refId?: number) => void;
  onEditDiscussion: (post: NsPostDetail, opComment: NsCommentItem) => void;
  onOpenLightbox: (images: string[], index: number) => void;
  onMarkRead: (postId: number, commentsCount: number) => void;
  onSaveNodeImageKey: (key: string) => void;
  onUpdateUser: (patch: Partial<NsUser>) => void;
  onBlockUser: (username: string) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function PostSheet({
  postId,
  initialTitle,
  targetFloor,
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
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [onlyOp, setOnlyOp] = useState(false);
  const [showHeaderTitle, setShowHeaderTitle] = useState(false);
  const [highlightedFloor, setHighlightedFloor] = useState<number | null>(null);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const moreSentinelRef = useRef<HTMLDivElement>(null);
  const opTitleRef = useRef<HTMLHeadingElement>(null);
  const reqIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const onMarkReadRef = useRef(onMarkRead);
  onMarkReadRef.current = onMarkRead;

  const tryHydrateSync = (pid: number, page: number): NsPostDetail | null => {
    if (page === 1) {
      const runtimeCfg = getRuntimePageConfig();
      if (runtimeCfg.postData?.postId === pid && (runtimeCfg.postData.postPage || 1) === 1) {
        const parsed = parsePostDetailFromDoc(document, runtimeCfg);
        if (parsed) {
          seedPostCache(parsed);
          return parsed;
        }
      }
    }
    return peekCachedPostPage(pid, page);
  };

  const loadPost = useCallback(async (pid: number, page = 1, force = false) => {
    abortRef.current?.abort();
    const reqId = ++reqIdRef.current;

    setError(null);
    setReplyTarget(null);
    setOnlyOp(false);
    setShowHeaderTitle(false);
    setLoadingMore(false);

    // 0ms synchronous cache / SSR hydration path
    if (!force) {
      const syncP1 = tryHydrateSync(pid, 1);
      const syncPTarget = page > 1 ? tryHydrateSync(pid, page) : null;
      if (syncP1 && (page === 1 || page > syncP1.postPageCount || syncPTarget)) {
        const merged = [...syncP1.comments];
        const pages = [1];
        if (syncPTarget && page > 1) {
          const seen = new Set(merged.map((c) => c.commentId));
          for (const c of syncPTarget.comments) {
            if (!seen.has(c.commentId)) {
              merged.push(c);
              seen.add(c.commentId);
            }
          }
          pages.push(page);
        }
        merged.sort((a, b) => a.floorIndex - b.floorIndex);
        setPost(syncP1);
        setComments(merged);
        setLoadedPages(pages);
        setLoading(false);
        const maxFloor = Math.max(
          merged.reduce((m, c) => Math.max(m, c.floorIndex), 0),
          (syncP1.postPageCount - 1) * 10
        );
        onMarkReadRef.current(pid, maxFloor);
        return;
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
      let p1: NsPostDetail | null = !force ? tryHydrateSync(pid, 1) : null;
      if (!p1) {
        p1 = await fetchPostPage(pid, 1, force, controller.signal);
      }
      if (reqId !== reqIdRef.current) return;

      let merged = [...p1.comments];
      const pages = [1];

      if (page > 1 && page <= p1.postPageCount) {
        const pTarget = await fetchPostPage(pid, page, force, controller.signal);
        if (reqId !== reqIdRef.current) return;
        const seen = new Set(merged.map((c) => c.commentId));
        for (const c of pTarget.comments) {
          if (!seen.has(c.commentId)) {
            merged.push(c);
            seen.add(c.commentId);
          }
        }
        pages.push(page);
      }

      merged.sort((a, b) => a.floorIndex - b.floorIndex);
      setPost(p1);
      setComments(merged);
      setLoadedPages(pages);

      const maxFloor = Math.max(
        merged.reduce((m, c) => Math.max(m, c.floorIndex), 0),
        (p1.postPageCount - 1) * 10
      );
      onMarkReadRef.current(pid, maxFloor);
    } catch (e) {
      if (reqId !== reqIdRef.current || isAbortError(e)) return;
      setError(e instanceof Error ? e.message : '加载帖子失败');
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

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
    void loadPost(postId, targetPage, false);
    return () => {
      abortRef.current?.abort();
    };
  }, [postId, targetFloor, loadPost]);

  // Scroll to target floor once loaded
  useEffect(() => {
    if (!targetFloor || loading || comments.length === 0) return;
    const el = scrollRef.current?.querySelector(`[data-floor="${targetFloor}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedFloor(targetFloor);
      const t = setTimeout(() => setHighlightedFloor(null), 2600);
      return () => clearTimeout(t);
    }
  }, [targetFloor, loading, comments.length]);

  // Enhance rich prose: interactive .nsk-magic-tabs, ANSI colored terminal reports, and code copy/fold toolbars
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    enhanceRichProse(root, {
      autoFoldLongCode: settings.autoFoldLongCode,
      onToast,
    });
  }, [post?.postId, comments, settings.autoFoldLongCode, onToast]);

  const maxLoadedPage = loadedPages.length > 0 ? Math.max(...loadedPages) : 1;
  const hasMorePages = Boolean(post && maxLoadedPage < post.postPageCount);

  const loadNextPage = useCallback(async () => {
    if (!post || !postId || post.postId !== postId || loadingMore || !hasMorePages) return;
    const nextPage = maxLoadedPage + 1;
    const expectedReq = reqIdRef.current;
    setLoadingMore(true);
    try {
      const data = await fetchPostPage(postId, nextPage, false);
      if (expectedReq !== reqIdRef.current) return;
      setComments((prev) => {
        const seen = new Set(prev.map((c) => c.commentId));
        const merged = [...prev];
        for (const c of data.comments) {
          if (!seen.has(c.commentId)) {
            merged.push(c);
            seen.add(c.commentId);
          }
        }
        return merged.sort((a, b) => a.floorIndex - b.floorIndex);
      });
      setLoadedPages((prev) => [...prev, nextPage]);
    } catch (e) {
      if (expectedReq !== reqIdRef.current || isAbortError(e)) return;
      onToast(e instanceof Error ? e.message : '加载更多评论失败', 'error');
    } finally {
      if (expectedReq === reqIdRef.current) {
        setLoadingMore(false);
      }
    }
  }, [post, postId, loadingMore, hasMorePages, maxLoadedPage, onToast]);

  // Auto load next comment page near bottom
  useEffect(() => {
    const el = moreSentinelRef.current;
    if (!el || !hasMorePages || loading || loadingMore) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void loadNextPage();
      },
      { root: scrollRef.current, rootMargin: '220px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMorePages, loading, loadingMore, loadNextPage]);

  const jumpToFloor = async (floor: number) => {
    const existing = scrollRef.current?.querySelector(`[data-floor="${floor}"]`);
    if (existing) {
      existing.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedFloor(floor);
      setTimeout(() => setHighlightedFloor(null), 2400);
      return;
    }
    if (!postId || !post || post.postId !== postId) return;
    const page = floor === 0 ? 1 : Math.floor((floor - 1) / 10) + 1;
    if (page > post.postPageCount) return;
    const expectedReq = reqIdRef.current;
    try {
      const data = await fetchPostPage(postId, page, false);
      if (expectedReq !== reqIdRef.current) return;
      setComments((prev) => {
        const seen = new Set(prev.map((c) => c.commentId));
        const merged = [...prev];
        for (const c of data.comments) {
          if (!seen.has(c.commentId)) merged.push(c);
        }
        return merged.sort((a, b) => a.floorIndex - b.floorIndex);
      });
      setLoadedPages((prev) => (prev.includes(page) ? prev : [...prev, page]));
      setTimeout(() => {
        const el = scrollRef.current?.querySelector(`[data-floor="${floor}"]`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setHighlightedFloor(floor);
          setTimeout(() => setHighlightedFloor(null), 2400);
        }
      }, 60);
    } catch {
      onToast(`无法定位到 #${floor} 楼`, 'error');
    }
  };

  // Intercept clicks inside rendered prose (images -> Lightbox, internal links -> SPA, #floor -> smooth scroll)
  const handleProseClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    if (target.tagName === 'IMG' && !target.classList.contains('sticker')) {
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
          prev.map((item) =>
            item.commentId === c.commentId ? { ...item, pined: !c.pined } : item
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
    if (!postId) return false;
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
        onToast('回复已发布', 'success');
        const nextTotalPage = post ? post.postPageCount : 1;
        await loadPost(postId, nextTotalPage, true);
        setTimeout(() => {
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

  // Synchronous invariant: NEVER display a previous post's body/comments when postId has changed!
  const activePost = post && postId !== null && post.postId === postId ? post : null;
  const activeComments = activePost ? comments : [];
  const isPostLoading = Boolean(postId !== null && (loading || !activePost) && !error);

  const opComment = useMemo(() => activeComments.find((c) => c.floorIndex === 0) || null, [activeComments]);
  const replyComments = useMemo(() => {
    const list = activeComments.filter((c) => c.floorIndex > 0);
    return onlyOp && activePost ? list.filter((c) => c.poster.uid === activePost.op.uid) : list;
  }, [activeComments, onlyOp, activePost]);

  const isOpen = postId !== null;
  const isPostOwner = Boolean(user && activePost && user.member_id === activePost.op.uid);

  return (
    <div class={`ns-sheet-layer${isOpen ? ' is-open' : ''}`} aria-hidden={!isOpen}>
      <div class="ns-sheet-scrim" onClick={onClose} />

      <section
        class={`ns-sheet-panel${expanded ? ' is-expanded' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={post?.title || initialTitle || '帖子详情'}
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
                <button
                  type="button"
                  class={`ns-chip-btn${onlyOp ? ' is-active' : ''}`}
                  style={{ height: '28px', fontSize: '12px' }}
                  onClick={() => setOnlyOp((v) => !v)}
                >
                  只看楼主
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
                  class="ns-icon-btn"
                  onClick={() => setExpanded((v) => !v)}
                  title={expanded ? '恢复侧滑宽度' : '沉浸加宽阅读'}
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
        </div>

        {/* Scrollable Content */}
        <div
          class="ns-sheet-scroll"
          ref={scrollRef}
          onScroll={() => {
            const top = scrollRef.current?.scrollTop || 0;
            setShowHeaderTitle(top > 72);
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
              <h1 class="ns-article-title" ref={opTitleRef}>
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
                      />
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span class="ns-author-name">{opComment.poster.name}</span>
                          <span class="ns-role-tag">楼主</span>
                          {(opComment.poster.roles || []).map((r) => (
                            <span key={r.name} class="ns-role-tag is-admin">
                              {r.display_text}
                            </span>
                          ))}
                        </div>
                        <div class="ns-author-sub ns-num">
                          <span title={opComment.time.createdDateFormated}>
                            {formatRelativeTime(opComment.time.createdDate, opComment.time.createdDateRel)}
                          </span>
                          {opComment.time.editedDate && (
                            <span title={`编辑于 ${opComment.time.editedDateFormated}`}>已编辑</span>
                          )}
                          <span>{activePost.categoryWord}</span>
                          <span>{activePost.views} 浏览</span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      {activePost.award > 0 && <span class="ns-micro-badge is-award">精华</span>}
                      {activePost.rank > 0 && <span class="ns-micro-badge is-lock">Lv{activePost.rank} 可见</span>}
                      {activePost.locked > 0 && <span class="ns-micro-badge is-lock">已锁定</span>}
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
                        <IconFlame size={14} />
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
                        class="ns-react-btn"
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

              {/* Comments Timeline */}
              <div class="ns-comments-head">
                <span class="ns-comments-title ns-num">
                  讨论楼层（已加载 {replyComments.length} 条 · 共 {activePost.postPageCount} 页）
                </span>
                {activePost.postPageCount > 1 && maxLoadedPage < activePost.postPageCount && (
                  <button
                    type="button"
                    class="ns-btn ns-btn-ghost ns-btn-sm"
                    onClick={() => postId && void loadPost(postId, activePost.postPageCount, false)}
                  >
                    跳至最新页 (第 {activePost.postPageCount} 页)
                  </button>
                )}
              </div>

              {replyComments.length === 0 ? (
                <div class="ns-empty" style={{ padding: '28px 0' }}>
                  <span style={{ fontSize: '13px' }}>{onlyOp ? '楼主暂未在评论区发言' : '还没有人回复，来抢沙发吧'}</span>
                </div>
              ) : (
                <div>
                  {replyComments.map((c) => (
                    <div
                      key={c.commentId}
                      data-floor={c.floorIndex}
                      class={`ns-comment-item${highlightedFloor === c.floorIndex ? ' is-highlighted' : ''}`}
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
                          />
                          <span class="ns-author-name" style={{ fontSize: '13.5px' }}>
                            {c.poster.name}
                          </span>
                          {c.poster.isOp && <span class="ns-role-tag">楼主</span>}
                          {c.pined && <span class="ns-micro-badge is-pin">已置顶</span>}
                          {c.hot && <span class="ns-micro-badge is-award">热评</span>}
                          <span
                            style={{ fontSize: '12px', color: 'var(--ns-text-tertiary)' }}
                            title={formatExactTime(c.time.createdDate)}
                          >
                            {formatRelativeTime(c.time.createdDate, c.time.createdDateRel)}
                          </span>
                        </div>

                        <span class="ns-comment-floor">#{c.floorIndex}</span>
                      </div>

                      <div class="ns-comment-body">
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
                              <IconFlame size={13} />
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
                                  setReplyTarget({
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
                                setReplyTarget({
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
                                setReplyTarget({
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
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Load next comment page sentinel */}
              <div ref={moreSentinelRef} class="ns-load-more">
                {loadingMore ? (
                  <span style={{ fontSize: '12.5px', color: 'var(--ns-text-tertiary)' }}>
                    正在加载第 {maxLoadedPage + 1} 页回复…
                  </span>
                ) : hasMorePages ? (
                  <button
                    type="button"
                    class="ns-btn ns-btn-secondary ns-btn-sm"
                    onClick={() => void loadNextPage()}
                  >
                    加载下一页回复（{maxLoadedPage}/{activePost.postPageCount}）
                  </button>
                ) : null}
              </div>
            </div>
          )}
        </div>

        {/* Docked Elastic Bottom Composer */}
        {postId && (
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
        )}
      </section>
    </div>
  );
}
