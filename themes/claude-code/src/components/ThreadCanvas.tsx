import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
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
import type {
  AppleUiSettings,
  NsCommentItem,
  NsPostDetail,
  NsUser,
} from '@ns-shared/types/nodeseek';
import {
  apiLikeOrDislike,
  apiPinComment,
  apiToggleCollection,
  apiUpvote,
  formatEditedText,
  formatEditedTooltip,
  hasEditedTime,
} from '@ns-shared/services/nodeseek-api';
import { requestUserBadges } from '@ns-shared/services/user-badges';
import { useScrollTick } from '@ns-shared/hooks';
import { enhanceRichProse } from '@ns-shared/utils/rich-render';
import {
  buildPostMarkdown,
  buildSafeMdFilename,
  downloadMarkdownFile,
} from '@ns-shared/utils/export-md';
import type { ArtifactDeck } from '../hooks/useArtifactDeck';
import {
  SessionComposer,
  buildQuoteTarget,
  type ReplyContextTarget,
} from './SessionComposer';
import { UserBadge } from './UserBadge';
import { VoteCard } from './VoteCard';
import {
  IconArrowDown,
  IconArrowLeft,
  IconArrowUp,
  IconBookmark,
  IconClaudeStarburst,
  IconCode,
  IconCopy,
  IconDownload,
  IconDrumstick,
  IconEdit,
  IconExternal,
  IconPin,
  IconRefresh,
  IconTerminal,
  IconThumbDown,
  IconThumbUp,
} from './Icons';

export interface ThreadCanvasProps {
  post: NsPostDetail | null;
  comments: NsCommentItem[];
  page: number;
  loading: boolean;
  commentsLoading: boolean;
  hasMoreComments: boolean;
  error: string | null;
  targetFloor?: number;
  savedScrollTop: number;
  user: NsUser | null;
  settings: AppleUiSettings;
  artifactCollapseDefault: boolean;
  artifactDeck: ArtifactDeck;
  onBackToFeed: () => void;
  onReload: () => void;
  onRefreshCommentPage?: (pageNo?: number) => void;
  onReloadLatest?: () => void;
  onGoPage: (page: number) => void;
  onLoadAllComments: () => void;
  loadingExtraPage?: number | null;
  onLoadExtraPage?: (pageNo: number) => void;
  onSaveScroll: (postId: number, scrollTop: number) => void;
  onDraftStateChange: (postId: number, hasDraft: boolean) => void;
  onOpenArtifact: (kind: 'report' | 'code', index: number) => void;
  onPeekUser: (uid: number) => void;
  onOpenImage: (src: string) => void;
  onEditPost: (post: NsPostDetail, opComment: NsCommentItem) => void;
  onUpdateSettings: (patch: Partial<AppleUiSettings>) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error') => void;
}

function sanitizeSignatureHtml(rawHtml: string): string {
  if (!rawHtml) return '';
  try {
    const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
    doc.querySelectorAll('script, iframe, object, embed, form, style, link, meta').forEach((el) =>
      el.remove()
    );
    doc.body.querySelectorAll('*').forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim();
        if (name.startsWith('on')) {
          el.removeAttribute(attr.name);
          continue;
        }
        if ((name === 'href' || name === 'src') && /^javascript:/i.test(val)) {
          el.removeAttribute(attr.name);
        }
      }
      if (el.tagName === 'A') {
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer nofollow');
      }
      if (el.tagName === 'IMG') {
        el.setAttribute('loading', 'lazy');
        el.setAttribute('decoding', 'async');
      }
    });
    return doc.body.innerHTML;
  } catch {
    return '';
  }
}

export function ThreadCanvas(props: ThreadCanvasProps) {
  const {
    post,
    comments,
    page,
    loading,
    commentsLoading,
    hasMoreComments,
    error,
    targetFloor,
    savedScrollTop,
    user,
    settings,
    artifactCollapseDefault,
    artifactDeck,
    onBackToFeed,
    onReload,
    onRefreshCommentPage,
    onReloadLatest,
    onGoPage,
    onLoadAllComments,
    loadingExtraPage = null,
    onLoadExtraPage,
    onSaveScroll,
    onDraftStateChange,
    onOpenArtifact,
    onPeekUser,
    onOpenImage,
    onEditPost,
    onUpdateSettings,
    onToast,
  } = props;

  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const repliesHeadRef = useRef<HTMLDivElement>(null);
  const pendingScrollBottomRef = useRef(false);
  const replySeqRef = useRef(0);

  const [onlyOp, setOnlyOp] = useState(false);
  const [commentViewMode, setCommentViewMode] = useState<ReplyViewMode>('timeline');
  const [expandedBranches, setExpandedBranches] = useState<Set<number>>(() => new Set());
  const [collapseReportsInline, setCollapseReportsInline] = useState(artifactCollapseDefault);
  const [collected, setCollected] = useState(Boolean(post?.collected));
  const [showBackTop, setShowBackTop] = useState(false);
  const [replyContext, setReplyContext] = useState<ReplyContextTarget | null>(null);
  const selectReplyContext = useCallback((target: Omit<ReplyContextTarget, 'seq'>) => {
    setReplyContext({ ...target, seq: ++replySeqRef.current });
  }, []);
  const [localReactions, setLocalReactions] = useState<
    Record<
      number,
      {
        upvoted?: boolean;
        upvoteCount?: number;
        liked?: boolean;
        likeCount?: number;
        disliked?: boolean;
        dislikeCount?: number;
        pined?: boolean;
      }
    >
  >({});

  useEffect(() => {
    setCollected(Boolean(post?.collected));
    setOnlyOp(false);
    setReplyContext(null);
    setLocalReactions({});
    setCollapseReportsInline(artifactCollapseDefault);
  }, [post?.postId, artifactCollapseDefault]);

  // Restore saved scroll position (or jump to targetFloor) smoothly on session open
  useEffect(() => {
    if (!post?.postId) return;
    const scroller = scrollerRef.current;
    if (!scroller) return;
    requestAnimationFrame(() => {
      if (targetFloor && targetFloor > 0) {
        const floorEl = scroller.querySelector<HTMLElement>(`[data-floor="${targetFloor}"]`);
        if (floorEl) {
          floorEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
      }
      scroller.scrollTop = savedScrollTop > 0 ? savedScrollTop : 0;
    });
  }, [post?.postId, targetFloor, savedScrollTop]);

  // Scroll smoothly to bottom once a jump-to-last-page or new-reply reload completes
  useEffect(() => {
    if (!pendingScrollBottomRef.current || loading || !post) return;
    pendingScrollBottomRef.current = false;
    requestAnimationFrame(() => {
      const scroller = scrollerRef.current;
      if (scroller) {
        scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
      }
    });
  }, [post?.postId, page, loading, comments.length]);

  const isOnLastPage = Boolean(post && page >= post.postPageCount);
  const hasUnloadedLastPage = Boolean(post && post.postPageCount > 1 && page < post.postPageCount);

  const handleJumpLastPage = useCallback(() => {
    if (!post) return;
    if (page < post.postPageCount) {
      pendingScrollBottomRef.current = true;
      onGoPage(post.postPageCount);
    } else {
      const scroller = scrollerRef.current;
      scroller?.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
    }
  }, [post, page, onGoPage]);

  const handleComposerSubmitted = useCallback(
    (mode: 'new' | 'edit', editFloor?: number) => {
      if (mode === 'edit') {
        if (onRefreshCommentPage) {
          const perPage = Math.max(1, post?.commentsPerPage || 10);
          const editPage =
            editFloor && editFloor > 0
              ? Math.min(Math.max(1, Math.floor((editFloor - 1) / perPage) + 1), post?.postPageCount || 1)
              : page;
          onRefreshCommentPage(editPage);
        } else {
          onReload();
        }
        return;
      }
      pendingScrollBottomRef.current = true;
      if (onReloadLatest) {
        onReloadLatest();
      } else {
        onReload();
      }
    },
    [post?.commentsPerPage, post?.postPageCount, page, onRefreshCommentPage, onReloadLatest, onReload]
  );

  // Zero-VDOM GPU reading progress bar + volatile scroll memory + floating back-to-top pill
  useScrollTick(
    () => {
      const scroller = scrollerRef.current;
      if (!scroller || !post?.postId) return;
      onSaveScroll(post.postId, scroller.scrollTop);
      const nextShowTop = scroller.scrollTop > 480;
      setShowBackTop((prev) => (prev === nextShowTop ? prev : nextShowTop));
      const maxScroll = Math.max(1, scroller.scrollHeight - scroller.clientHeight);
      const ratio = Math.max(0, Math.min(1, scroller.scrollTop / maxScroll));
      if (progressRef.current) {
        progressRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
      }
    },
    { target: scrollerRef.current, intervalMs: 50, enabled: Boolean(post?.postId) }
  );

  // Hydrate urgent author badges for current thread
  useEffect(() => {
    if (comments.length === 0) return;
    const uids = new Set<number>();
    for (const c of comments.slice(0, 40)) {
      if (c.poster.uid > 0) uids.add(c.poster.uid);
    }
    if (uids.size > 0) requestUserBadges(uids, 'urgent');
  }, [comments]);

  // Enhance ANSI terminals, Magic Tabs, and code blocks in prose
  useEffect(() => {
    const el = contentRef.current;
    if (!el || !post) return;
    enhanceRichProse(el, {
      autoFoldLongCode: settings.autoFoldLongCode,
      reportRenderSize: settings.reportRenderSize,
      onToast,
      onDockTabs: (groupIdx) => onOpenArtifact('report', groupIdx),
    });
  }, [post?.postId, comments, settings.autoFoldLongCode, settings.reportRenderSize, onToast, onOpenArtifact]);

  const opComment = useMemo(() => comments.find((c) => c.floorIndex === 0) || null, [comments]);
  const replies = useMemo(() => {
    const list = comments.filter((c) => c.floorIndex > 0);
    if (!onlyOp || !post) return list;
    return list.filter((c) => c.poster.uid === post.op.uid || c.poster.isOp);
  }, [comments, onlyOp, post]);

  useEffect(() => {
    setCommentViewMode('timeline');
    setExpandedBranches(new Set());
  }, [post?.postId]);

  const commentByFloor = useMemo(() => {
    const map = new Map<number, NsCommentItem>();
    for (const c of comments) map.set(c.floorIndex, c);
    return map;
  }, [comments]);

  const replyTree = useMemo(
    () =>
      buildReplyTree(
        replies.map((c) => ({
          commentId: c.commentId,
          floorIndex: c.floorIndex,
          posterName: c.poster.name,
          markdown: c.markdown,
          html: c.html,
        })),
        {
          postId: post?.postId || 0,
          commentsPerPage: post?.commentsPerPage || 10,
        }
      ),
    [replies, post?.postId, post?.commentsPerPage]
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

  const jumpToFloor = useCallback((floor: number) => {
    const el = scrollerRef.current?.querySelector<HTMLElement>(`[data-floor="${floor}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('is-target');
      window.setTimeout(() => el.classList.remove('is-target'), 2000);
    }
  }, []);

  const handleToggleCollect = async () => {
    if (!post || !user) {
      onToast('请先登录后收藏', 'error');
      return;
    }
    const prev = collected;
    setCollected(!prev);
    try {
      const res = await apiToggleCollection(post.postId, prev);
      if (!res.success) {
        setCollected(prev);
        onToast(res.message || '操作失败', 'error');
      } else {
        onToast(prev ? '已取消收藏' : '已加入收藏', 'success');
      }
    } catch {
      setCollected(prev);
      onToast('收藏请求失败', 'error');
    }
  };

  const handleExportMd = () => {
    if (!post) return;
    const md = buildPostMarkdown(post, comments, { mode: settings.defaultMdExportMode });
    downloadMarkdownFile(buildSafeMdFilename(post, settings.defaultMdExportMode), md);
    onToast('已导出 Markdown 文件', 'success');
  };

  const handleCopyUrl = async () => {
    if (!post) return;
    try {
      await navigator.clipboard.writeText(`https://www.nodeseek.com/post-${post.postId}-1`);
      onToast('帖子链接已复制', 'success');
    } catch {
      onToast('复制失败', 'error');
    }
  };

  const handleUpvote = async (c: NsCommentItem) => {
    if (!user) return onToast('请先登录', 'error');
    const cur = localReactions[c.commentId];
    if (cur?.upvoted ?? c.upvoted) return;
    const prevUpvoted = cur?.upvoted;
    const prevCount = cur?.upvoteCount;
    setLocalReactions((prev) => ({
      ...prev,
      [c.commentId]: {
        ...prev[c.commentId],
        upvoted: true,
        upvoteCount: (cur?.upvoteCount ?? c.upvoteCount) + 1,
      },
    }));
    const res = await apiUpvote(c.commentId).catch(() => ({ success: false, message: '请求失败' }));
    if (res.success) {
      onToast('点赞成功（已赠送星辰）', 'success');
    } else {
      setLocalReactions((prev) => ({
        ...prev,
        [c.commentId]: {
          ...prev[c.commentId],
          upvoted: prevUpvoted ?? false,
          upvoteCount: prevCount ?? c.upvoteCount,
        },
      }));
      onToast(res.message || '点赞失败', 'error');
    }
  };

  const handleLike = async (c: NsCommentItem, type: 'like' | 'dislike') => {
    if (!user) return onToast('请先登录', 'error');
    const cur = localReactions[c.commentId];
    if (type === 'like' && (cur?.liked ?? c.liked)) return;
    if (type === 'dislike' && (cur?.disliked ?? c.disliked)) return;
    const res = await apiLikeOrDislike(c.commentId, type).catch(() => ({ success: false, message: '请求失败' }));
    if (res.success) {
      setLocalReactions((prev) => ({
        ...prev,
        [c.commentId]: {
          ...prev[c.commentId],
          ...(type === 'like'
            ? { liked: true, likeCount: (prev[c.commentId]?.likeCount ?? c.likeCount) + 1 }
            : { disliked: true, dislikeCount: (prev[c.commentId]?.dislikeCount ?? c.dislikeCount) + 1 }),
        },
      }));
      onToast(type === 'like' ? '投喂鸡腿成功' : '已表达反对', 'success');
    } else {
      onToast(res.message || '操作失败', 'error');
    }
  };

  const handlePinComment = async (c: NsCommentItem) => {
    if (!post) return;
    const curPinned = localReactions[c.commentId]?.pined ?? Boolean(c.pined);
    const res = await apiPinComment(post.postId, c.commentId, curPinned).catch(() => ({
      success: false,
      message: '请求失败',
    }));
    if (res.success) {
      setLocalReactions((prev) => ({
        ...prev,
        [c.commentId]: { ...prev[c.commentId], pined: !curPinned },
      }));
      onToast(curPinned ? '已取消置顶评论' : '已置顶该评论', 'success');
    } else {
      onToast(res.message || '操作失败', 'error');
    }
  };

  const handleProseClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target.tagName === 'IMG' && !target.classList.contains('sticker')) {
      const src = (target as HTMLImageElement).src;
      if (src) {
        e.preventDefault();
        onOpenImage(src);
      }
    }
  };

  if (loading && !post) {
    return (
      <div className="ns-claude-code-thread-body" aria-busy="true">
        <div className="ns-claude-code-loading-banner">
          <IconClaudeStarburst size={20} className="ns-claude-code-spark-busy" />
          <span>正在打开会话…</span>
        </div>
        <div className="ns-claude-code-skel-stack">
          <div className="ns-claude-code-skel-row">
            <div className="ns-claude-code-skel-bar" style={{ width: '68%', height: '20px' }} />
            <div className="ns-claude-code-skel-bar" style={{ width: '40%', height: '11px' }} />
            <div className="ns-claude-code-skel-bar" style={{ width: '94%', height: '13px', marginTop: '6px' }} />
            <div className="ns-claude-code-skel-bar" style={{ width: '82%', height: '13px' }} />
          </div>
          <div className="ns-claude-code-skel-row">
            <div className="ns-claude-code-skel-bar" style={{ width: '32%', height: '12px' }} />
            <div className="ns-claude-code-skel-bar" style={{ width: '88%', height: '13px' }} />
          </div>
        </div>
      </div>
    );
  }

  if (error && !post) {
    return (
      <div className="ns-claude-code-state">
        <div className="ns-claude-code-state-title">{error}</div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 12 }}>
          <button type="button" className="ns-claude-code-btn is-sm" onClick={onBackToFeed}>
            返回广场
          </button>
          <button type="button" className="ns-claude-code-btn is-primary is-sm" onClick={onReload}>
            重试
          </button>
        </div>
      </div>
    );
  }

  if (!post) return null;

  const isMyPost = Boolean(user && user.member_id === post.op.uid);
  const shouldHideInlineReports = collapseReportsInline && artifactDeck.reportGroups.length > 0;

  return (
    <div className="ns-claude-code-thread-shell">
      {/* Sticky Minimal Breadcrumb & Tool Header */}
      <div className="ns-claude-code-thread-bar">
        <div className="ns-claude-code-crumb">
          <button
            type="button"
            className="ns-claude-code-btn is-ghost is-sm"
            onClick={onBackToFeed}
          >
            <IconArrowLeft size={14} />
            <span>广场</span>
          </button>
          {post.categoryWord && <span className="ns-claude-code-tag">{post.categoryWord}</span>}
          <span className="ns-claude-code-crumb-title" title={post.title}>
            {post.title}
          </span>
        </div>

        <div className="ns-claude-code-thread-tools">
          <button
            type="button"
            className={`ns-claude-code-btn is-ghost is-sm${onlyOp ? ' is-active' : ''}`}
            onClick={() => setOnlyOp((v) => !v)}
          >
            只看楼主
          </button>

          {post.postPageCount > 1 && (
            <button
              type="button"
              className={`ns-claude-code-btn is-ghost is-sm${hasUnloadedLastPage ? ' is-active' : ''}`}
              title={`直达最后一页评论（第 ${post.postPageCount} 页，不加载中间页）`}
              onClick={handleJumpLastPage}
            >
              <IconArrowDown size={12} />
              <span>{isOnLastPage ? `第 ${page}/${post.postPageCount} 页` : `末页 (${post.postPageCount})`}</span>
            </button>
          )}

          {artifactDeck.totalCount > 0 && (
            <button
              type="button"
              className="ns-claude-code-btn is-sm is-active"
              title="在右侧 Artifact 面板查看终端测评与代码"
              onClick={() =>
                onOpenArtifact(artifactDeck.reportGroups.length > 0 ? 'report' : 'code', 0)
              }
            >
              <IconTerminal size={13} />
              <span>Artifacts ({artifactDeck.totalCount})</span>
            </button>
          )}

          <button
            type="button"
            className={`ns-claude-code-btn is-ghost is-icon${collected ? ' is-active' : ''}`}
            title={collected ? '取消收藏' : '收藏本帖'}
            onClick={() => void handleToggleCollect()}
          >
            <IconBookmark size={14} />
          </button>

          <button
            type="button"
            className="ns-claude-code-btn is-ghost is-icon"
            title="导出 Markdown"
            onClick={handleExportMd}
          >
            <IconDownload size={14} />
          </button>

          <button
            type="button"
            className="ns-claude-code-btn is-ghost is-icon"
            title="复制链接"
            onClick={() => void handleCopyUrl()}
          >
            <IconCopy size={14} />
          </button>

          {isMyPost && opComment && (
            <button
              type="button"
              className="ns-claude-code-btn is-ghost is-icon"
              title="编辑主帖"
              onClick={() => onEditPost(post, opComment)}
            >
              <IconEdit size={14} />
            </button>
          )}

          <button
            type="button"
            className="ns-claude-code-btn is-ghost is-icon"
            title="刷新会话 (R)"
            onClick={onReload}
          >
            <IconRefresh size={14} />
          </button>
        </div>

        <div ref={progressRef} className="ns-claude-code-progress-line" />
      </div>

      {/* Scrollable Thread Stage (keeps floating Quick-Jump strictly above SessionComposer) */}
      <div className="ns-claude-code-thread-stage">
      {/* Main Scrollable Thread Stream */}
      <div
        ref={scrollerRef}
        className="ns-claude-code-scroller"
        data-ns-scroller
        onClick={handleProseClick}
      >
        <article ref={contentRef} className="ns-claude-code-thread-body">
          <h1 className="ns-claude-code-thread-title">{post.title}</h1>

          <div className="ns-claude-code-thread-meta">
            <button
              type="button"
              className="ns-claude-code-author-trigger"
              onClick={() => onPeekUser(post.op.uid)}
            >
              <img
                src={`/avatar/${post.op.uid}.png`}
                alt=""
                className="ns-claude-code-avatar is-sm"
              />
              <strong>{post.op.name}</strong>
            </button>
            <UserBadge
              uid={post.op.uid}
              userName={post.op.name}
              extendedLevel={settings.extendedLevelEnabled}
              inlineRoles={opComment?.poster.roles}
            />
            {opComment && <span>· {opComment.time.createdDateFormated || opComment.time.createdDateRel}</span>}
            {opComment && hasEditedTime(opComment.time) && (
              <span title={formatEditedTooltip(opComment.time)}>
                · {formatEditedText(opComment.time)}
              </span>
            )}
            <span>· {post.views} 浏览</span>
            <span>· {post.collectionCount} 收藏</span>
            {post.award > 0 && <span className="ns-claude-code-tag is-award">精品</span>}
            {post.locked > 0 && <span className="ns-claude-code-tag is-lock">已锁定</span>}
          </div>

          {/* Claude Code Artifact Trigger Deck (ANSI / Magic Tabs / Code) */}
          {artifactDeck.totalCount > 0 && (
            <div>
              <div className="ns-claude-code-artifact-deck">
                {artifactDeck.reportGroups.map((grp) => (
                  <button
                    key={`rep-${grp.groupIndex}`}
                    type="button"
                    className="ns-claude-code-artifact-card"
                    onClick={() => onOpenArtifact('report', grp.groupIndex)}
                  >
                    <span className="ns-claude-code-artifact-card-left">
                      <span className="ns-claude-code-artifact-icon">
                        <IconTerminal size={16} />
                      </span>
                      <span style={{ minWidth: 0 }}>
                        <span className="ns-claude-code-artifact-name">{grp.kindLabel}</span>
                        <span className="ns-claude-code-artifact-sub">
                          {grp.tabs.length} 项报告 · 右侧展开对比
                        </span>
                      </span>
                    </span>
                    <IconExternal size={14} />
                  </button>
                ))}
                {artifactDeck.codeArtifacts.slice(0, 3).map((art, idx) => (
                  <button
                    key={art.id}
                    type="button"
                    className="ns-claude-code-artifact-card"
                    onClick={() => onOpenArtifact('code', idx)}
                  >
                    <span className="ns-claude-code-artifact-card-left">
                      <span className="ns-claude-code-artifact-icon">
                        <IconCode size={16} />
                      </span>
                      <span style={{ minWidth: 0 }}>
                        <span className="ns-claude-code-artifact-name">
                          #{art.floorIndex} · {art.language.toUpperCase()}
                        </span>
                        <span className="ns-claude-code-artifact-sub">
                          {art.lines} 行代码 · 右侧打开
                        </span>
                      </span>
                    </span>
                    <IconExternal size={14} />
                  </button>
                ))}
              </div>

              {artifactDeck.reportGroups.length > 0 && (
                <div style={{ marginBottom: 10 }}>
                  <button
                    type="button"
                    className="ns-claude-code-btn is-ghost is-sm"
                    onClick={() => setCollapseReportsInline((v) => !v)}
                  >
                    {collapseReportsInline
                      ? '已在右侧 Artifact 化显示测评 · 点此在正文同步展开'
                      : '折叠正文测评（保持右侧对照阅读）'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* OP Main Document */}
          {opComment && (
            <div
              className={`ns-claude-code-op-card${shouldHideInlineReports ? ' is-collapsed-reports' : ''}`}
            >
              <div
                className="ns-prose ns-claude-code-op-prose"
                dangerouslySetInnerHTML={{ __html: opComment.html }}
              />
              {post.voteIds?.map((vid) => (
                <VoteCard key={vid} voteId={vid} onToast={onToast} />
              ))}
              {settings.showSignatures && opComment.signature && (
                <div
                  className="ns-claude-code-sig ns-prose"
                  dangerouslySetInnerHTML={{ __html: sanitizeSignatureHtml(opComment.signature) }}
                />
              )}
              <div className="ns-claude-code-floor-actions">
                <button
                  type="button"
                  title="点赞（赠送星辰）"
                  className={`ns-claude-code-react-btn${(localReactions[opComment.commentId]?.upvoted ?? opComment.upvoted) ? ' is-on' : ''}`}
                  onClick={() => void handleUpvote(opComment)}
                >
                  <IconThumbUp size={13} />
                  <span>{localReactions[opComment.commentId]?.upvoteCount ?? opComment.upvoteCount}</span>
                </button>
                <button
                  type="button"
                  title="投喂鸡腿"
                  className={`ns-claude-code-react-btn${(localReactions[opComment.commentId]?.liked ?? opComment.liked) ? ' is-amber' : ''}`}
                  onClick={() => void handleLike(opComment, 'like')}
                >
                  <IconDrumstick size={13} />
                  <span>{localReactions[opComment.commentId]?.likeCount ?? opComment.likeCount}</span>
                </button>
                <button
                  type="button"
                  title="反对"
                  className={`ns-claude-code-react-btn${(localReactions[opComment.commentId]?.disliked ?? opComment.disliked) ? ' is-danger' : ''}`}
                  onClick={() => void handleLike(opComment, 'dislike')}
                >
                  <IconThumbDown size={13} />
                  <span>{localReactions[opComment.commentId]?.dislikeCount ?? opComment.dislikeCount}</span>
                </button>
                <button
                  type="button"
                  className="ns-claude-code-react-btn"
                  onClick={() => selectReplyContext(buildQuoteTarget(opComment, 'quote'))}
                >
                  引用主帖
                </button>
                <button
                  type="button"
                  className="ns-claude-code-react-btn"
                  onClick={() => selectReplyContext(buildQuoteTarget(opComment, 'reply'))}
                >
                  回复楼主
                </button>
              </div>
            </div>
          )}

          {/* Replies Section */}
          <div ref={repliesHeadRef} className="ns-claude-code-replies-head">
            <span>
              {onlyOp ? `仅看楼主回复 (${replies.length})` : `社区回复 (${replies.length})`}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {replies.length > 1 && (
                <ReplyViewToggle
                  mode={commentViewMode}
                  onChange={setCommentViewMode}
                  linkedCount={replyTree.linkedCount}
                />
              )}
              {post.postPageCount > 1 && (
                <span>
                  第 {page} / {post.postPageCount} 页
                </span>
              )}
              {hasUnloadedLastPage && (
                <button
                  type="button"
                  className="ns-claude-code-btn is-ghost is-sm"
                  onClick={handleJumpLastPage}
                >
                  直达末页 (第 {post.postPageCount} 页) ↓
                </button>
              )}
            </div>
          </div>

          {(commentViewMode === 'tree'
            ? flattenedTreeRows
            : replies.map((c) => ({
                kind: 'comment' as const,
                floorIndex: c.floorIndex,
                node: replyTree.nodes.get(c.floorIndex),
              }))
          ).map((row) => {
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
            const node = row.node;
            const parentComment =
              node && node.parentFloor !== null ? commentByFloor.get(node.parentFloor) : undefined;
            const isTreeChild = commentViewMode === 'tree' && Boolean(node && node.visualDepth > 0);
            const isOp = c.poster.uid === post.op.uid || Boolean(c.poster.isOp);
            const isMe = Boolean(user && c.poster.uid === user.member_id);
            const rx = localReactions[c.commentId];
            const isPinned = rx?.pined ?? Boolean(c.pined);

            return (
              <section
                key={c.commentId}
                data-floor={c.floorIndex}
                data-rt-depth={isTreeChild ? node!.visualDepth : undefined}
                className={`ns-claude-code-floor${isTreeChild ? ' ns-rt-tree-item' : ''}${isOp ? ' is-op' : ''}${targetFloor === c.floorIndex ? ' is-target' : ''}`}
              >
                <div className="ns-claude-code-floor-head">
                  <div className="ns-claude-code-floor-author">
                    <button
                      type="button"
                      className="ns-claude-code-author-trigger"
                      onClick={() => onPeekUser(c.poster.uid)}
                    >
                      <img
                        src={c.poster.avatar || `/avatar/${c.poster.uid}.png`}
                        alt=""
                        className="ns-claude-code-avatar is-sm"
                        loading="lazy"
                      />
                      <strong>{c.poster.name}</strong>
                    </button>
                    {isOp && <span className="ns-claude-code-tag is-award">楼主</span>}
                    {isPinned && <span className="ns-claude-code-tag is-pin">置顶</span>}
                    {c.hot && <span className="ns-claude-code-tag is-new">热评</span>}
                    <UserBadge
                      uid={c.poster.uid}
                      userName={c.poster.name}
                      extendedLevel={settings.extendedLevelEnabled}
                      inlineRoles={c.poster.roles}
                    />
                  </div>
                  <span className="ns-claude-code-floor-num" title={c.time.createdDateFormated}>
                    #{c.floorIndex} · {c.time.createdDateRel}
                    {hasEditedTime(c.time) ? ` · ${formatEditedText(c.time)}` : ''}
                  </span>
                </div>

                <ReplyParentContext
                  node={node}
                  parentComment={parentComment}
                  loadingPage={loadingExtraPage}
                  onJumpFloor={jumpToFloor}
                  onLoadPage={onLoadExtraPage ? (pg) => onLoadExtraPage(pg) : undefined}
                  inTreeMode={commentViewMode === 'tree'}
                />

                <div className="ns-prose" dangerouslySetInnerHTML={{ __html: c.html }} />

                {settings.showSignatures && c.signature && (
                  <div
                    className="ns-claude-code-sig ns-prose"
                    dangerouslySetInnerHTML={{ __html: sanitizeSignatureHtml(c.signature) }}
                  />
                )}

                <div className="ns-claude-code-floor-actions">
                  <button
                    type="button"
                    title="点赞（赠送星辰）"
                    className={`ns-claude-code-react-btn${(rx?.upvoted ?? c.upvoted) ? ' is-on' : ''}`}
                    onClick={() => void handleUpvote(c)}
                  >
                    <IconThumbUp size={13} />
                    <span>{rx?.upvoteCount ?? c.upvoteCount}</span>
                  </button>
                  <button
                    type="button"
                    title="投喂鸡腿"
                    className={`ns-claude-code-react-btn${(rx?.liked ?? c.liked) ? ' is-amber' : ''}`}
                    onClick={() => void handleLike(c, 'like')}
                  >
                    <IconDrumstick size={13} />
                    <span>{rx?.likeCount ?? c.likeCount}</span>
                  </button>
                  <button
                    type="button"
                    title="反对"
                    className={`ns-claude-code-react-btn${(rx?.disliked ?? c.disliked) ? ' is-danger' : ''}`}
                    onClick={() => void handleLike(c, 'dislike')}
                  >
                    <IconThumbDown size={13} />
                    <span>{rx?.dislikeCount ?? c.dislikeCount}</span>
                  </button>
                  <button
                    type="button"
                    className="ns-claude-code-react-btn"
                    onClick={() => selectReplyContext(buildQuoteTarget(c, 'quote'))}
                  >
                    引用
                  </button>
                  <button
                    type="button"
                    className="ns-claude-code-react-btn"
                    onClick={() => selectReplyContext(buildQuoteTarget(c, 'reply'))}
                  >
                    回复
                  </button>
                  {isMe && (
                    <button
                      type="button"
                      className="ns-claude-code-react-btn"
                      onClick={() =>
                        selectReplyContext({
                          mode: 'edit',
                          floorIndex: c.floorIndex,
                          commentId: c.commentId,
                          authorName: c.poster.name,
                          initialMarkdown: c.markdown,
                        })
                      }
                    >
                      编辑
                    </button>
                  )}
                  {isMyPost && (
                    <button
                      type="button"
                      className={`ns-claude-code-react-btn${isPinned ? ' is-on' : ''}`}
                      onClick={() => void handlePinComment(c)}
                    >
                      <IconPin size={12} />
                      <span>{isPinned ? '取消置顶' : '置顶'}</span>
                    </button>
                  )}
                </div>

                {commentViewMode === 'timeline' && (
                  <ReplyBranchFooter
                    node={node}
                    tree={replyTree}
                    commentByFloor={commentByFloor}
                    onJumpFloor={jumpToFloor}
                  />
                )}
              </section>
            );
          })}

          {/* Thread pagination / Quick last page / Expand all */}
          {(hasMoreComments || post.postPageCount > 1) && (
            <div className="ns-claude-code-pager">
              {post.postPageCount > 1 && (
                <>
                  {page > 2 && (
                    <button
                      type="button"
                      className="ns-claude-code-btn is-sm"
                      onClick={() => onGoPage(1)}
                    >
                      首页
                    </button>
                  )}
                  <button
                    type="button"
                    className="ns-claude-code-btn is-sm"
                    disabled={page <= 1}
                    onClick={() => onGoPage(page - 1)}
                  >
                    上一页
                  </button>
                  <span className="ns-claude-code-feed-sub">
                    {page} / {post.postPageCount}
                  </span>
                  <button
                    type="button"
                    className="ns-claude-code-btn is-sm"
                    disabled={page >= post.postPageCount}
                    onClick={() => onGoPage(page + 1)}
                  >
                    下一页
                  </button>
                  {page < post.postPageCount && (
                    <button
                      type="button"
                      className="ns-claude-code-btn is-sm is-active"
                      onClick={handleJumpLastPage}
                    >
                      末页 ({post.postPageCount}) ↓
                    </button>
                  )}
                </>
              )}
              {hasMoreComments && (
                <button
                  type="button"
                  className="ns-claude-code-btn is-primary is-sm"
                  disabled={commentsLoading}
                  onClick={onLoadAllComments}
                >
                  {commentsLoading ? '正在加载全部楼层…' : '展开全部楼层'}
                </button>
              )}
            </div>
          )}
        </article>
      </div>

      {/* Floating Quick-Jump Capsule (inside .ns-claude-code-thread-stage: NEVER overlaps SessionComposer!) */}
      <div
        className={`ns-claude-code-quickjump${showBackTop || hasUnloadedLastPage ? ' is-visible' : ''}`}
        role="group"
        aria-label="快捷定位"
      >
        <button
          type="button"
          className="ns-claude-code-qj-btn"
          title="回到主帖顶部"
          aria-label="回到顶部"
          onClick={() => scrollerRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <IconArrowUp size={14} />
        </button>
        <button
          type="button"
          className="ns-claude-code-qj-btn"
          title="跳至评论区"
          aria-label="跳至评论区"
          onClick={() => repliesHeadRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        >
          <span style={{ fontSize: '11px', fontWeight: 600 }}>评</span>
        </button>
        <button
          type="button"
          className={`ns-claude-code-qj-btn${hasUnloadedLastPage ? ' is-last-page' : ''}`}
          title={
            hasUnloadedLastPage
              ? `直达最后一页评论（第 ${post.postPageCount} 页）`
              : '直达最新楼层'
          }
          aria-label={hasUnloadedLastPage ? '直达最后一页评论' : '直达底部'}
          onClick={handleJumpLastPage}
        >
          {hasUnloadedLastPage ? (
            <span style={{ fontSize: '11px', fontWeight: 700 }}>末</span>
          ) : (
            <IconArrowDown size={14} />
          )}
        </button>
      </div>
      </div>

      {/* Docked Warm Capsule Composer */}
      <SessionComposer
        postId={post.postId}
        commentsPerPage={post.commentsPerPage}
        locked={post.locked > 0}
        loggedIn={Boolean(user)}
        settings={settings}
        contextTarget={replyContext}
        onClearContext={() => setReplyContext(null)}
        onUpdateSettings={onUpdateSettings}
        onDraftStateChange={onDraftStateChange}
        onSubmitted={handleComposerSubmitted}
        onToast={onToast}
      />
    </div>
  );
}
