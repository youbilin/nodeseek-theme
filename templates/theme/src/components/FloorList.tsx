import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { NsCommentItem, NsUser, ThemeBaseSettings } from '@ns-shared/types/nodeseek';
import {
  apiLikeOrDislike,
  apiUpvote,
  formatEditedText,
  formatEditedTooltip,
  formatExactTime,
  formatRelativeTime,
  hasEditedTime,
} from '@ns-shared/services/nodeseek-api';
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
import { UserBadge } from './UserBadge';

export interface FloorActionTarget {
  mode: 'reply' | 'quote' | 'edit';
  floorIndex: number;
  commentId: number;
  authorName: string;
  snippet?: string;
  initialMarkdown?: string;
}

export interface FloorListProps {
  postId: number;
  commentsPerPage?: number;
  comments: NsCommentItem[];
  opUid: number;
  onlyOp: boolean;
  user: NsUser | null;
  settings: ThemeBaseSettings;
  loadingExtraPage?: number | null;
  onLoadExtraPage?: (page: number) => void;
  onOpenSpace: (uid: number) => void;
  onSelectTarget: (target: FloorActionTarget) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

interface LocalReactionState {
  upvoted?: boolean;
  upvoteCount?: number;
  liked?: boolean;
  likeCount?: number;
  disliked?: boolean;
  dislikeCount?: number;
}

/**
 * Starter floor list wired to all standard SDK & extension DOM contracts:
 *   - `.ns-comment-item[data-floor]` for in-floor quick block & fold
 *   - `.ns-author-line` / `.ns-author-name` for trailing user notes & badges
 *   - `.ns-prose` for keyword highlights & rich ANSI/magic-tabs rendering
 *   - `.ns-reaction-bar > .ns-reaction-group` for reaction & quote/reply/block buttons
 */
export function FloorList({
  postId,
  commentsPerPage = 10,
  comments,
  opUid,
  onlyOp,
  user,
  settings,
  loadingExtraPage = null,
  onLoadExtraPage,
  onOpenSpace,
  onSelectTarget,
  onToast,
}: FloorListProps) {
  const [reactions, setReactions] = useState<Record<number, LocalReactionState>>({});
  const [viewMode, setViewMode] = useState<ReplyViewMode>('timeline');
  const [expandedBranches, setExpandedBranches] = useState<Set<number>>(() => new Set());
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setViewMode('timeline');
    setExpandedBranches(new Set());
  }, [postId]);

  const visible = useMemo(
    () =>
      onlyOp
        ? comments.filter((c) => c.floorIndex === 0 || c.poster.uid === opUid || c.poster.isOp)
        : comments,
    [comments, onlyOp, opUid]
  );

  const opFloors = useMemo(() => visible.filter((c) => c.floorIndex === 0), [visible]);
  const replyFloors = useMemo(() => visible.filter((c) => c.floorIndex > 0), [visible]);

  const commentByFloor = useMemo(() => {
    const map = new Map<number, NsCommentItem>();
    for (const c of comments) map.set(c.floorIndex, c);
    return map;
  }, [comments]);

  const replyTree = useMemo(
    () =>
      buildReplyTree(
        replyFloors.map((c) => ({
          commentId: c.commentId,
          floorIndex: c.floorIndex,
          posterName: c.poster.name,
          markdown: c.markdown,
          html: c.html,
        })),
        { postId, commentsPerPage }
      ),
    [replyFloors, postId, commentsPerPage]
  );

  const flattenedTreeRows = useMemo(
    () =>
      viewMode === 'tree'
        ? flattenReplyTree(replyTree, { expandedParents: expandedBranches })
        : [],
    [viewMode, replyTree, expandedBranches]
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
    const el = containerRef.current?.querySelector<HTMLElement>(`[data-floor="${floor}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  const handleUpvote = async (c: NsCommentItem) => {
    if (!user) {
      onToast('请先登录后再点赞', 'warning');
      return;
    }
    const cur = reactions[c.commentId];
    if (cur?.upvoted ?? c.upvoted) return;
    try {
      const res = await apiUpvote(c.commentId);
      if (res.success) {
        setReactions((prev) => ({
          ...prev,
          [c.commentId]: {
            ...prev[c.commentId],
            upvoted: true,
            upvoteCount: res.current ?? (cur?.upvoteCount ?? c.upvoteCount) + 1,
          },
        }));
        onToast('点赞成功（已赠送星辰）', 'success');
      } else {
        onToast(res.message || '点赞失败', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '操作失败', 'error');
    }
  };

  const handleLike = async (c: NsCommentItem, type: 'like' | 'dislike') => {
    if (!user) {
      onToast('请先登录后操作', 'warning');
      return;
    }
    const cur = reactions[c.commentId];
    if (type === 'like' && (cur?.liked ?? c.liked)) return;
    if (type === 'dislike' && (cur?.disliked ?? c.disliked)) return;
    if (!confirm(type === 'like' ? '确认投喂 1 个鸡腿？' : '确认反对此条内容？')) return;
    try {
      const res = await apiLikeOrDislike(c.commentId, type);
      if (res.success) {
        setReactions((prev) => ({
          ...prev,
          [c.commentId]: {
            ...prev[c.commentId],
            ...(type === 'like'
              ? { liked: true, likeCount: res.current ?? (cur?.likeCount ?? c.likeCount) + 1 }
              : { disliked: true, dislikeCount: res.current ?? (cur?.dislikeCount ?? c.dislikeCount) + 1 }),
          },
        }));
        onToast(type === 'like' ? '投喂鸡腿成功' : '已表达反对', 'success');
      } else {
        onToast(res.message || '操作失败', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '操作失败', 'error');
    }
  };

  if (visible.length === 0) {
    return <p className="{{CLASS_PREFIX}}-state">暂无可显示的楼层内容</p>;
  }

  const renderFloorCard = (c: NsCommentItem, treeDepth?: number) => {
    const isOp = c.floorIndex === 0 || c.poster.uid === opUid || Boolean(c.poster.isOp);
    const isMe = Boolean(c.poster.isMe || (user && c.poster.uid === user.member_id));
    const rx = reactions[c.commentId];
    const upvoted = rx?.upvoted ?? c.upvoted;
    const upvoteCount = rx?.upvoteCount ?? c.upvoteCount;
    const liked = rx?.liked ?? c.liked;
    const likeCount = rx?.likeCount ?? c.likeCount;
    const disliked = rx?.disliked ?? c.disliked;
    const dislikeCount = rx?.dislikeCount ?? c.dislikeCount;
    const node = c.floorIndex > 0 ? replyTree.nodes.get(c.floorIndex) : undefined;
    const parentComment =
      node && node.parentFloor !== null ? commentByFloor.get(node.parentFloor) : undefined;
    const isTreeChild = Boolean(treeDepth && treeDepth > 0);

    return (
      <section
        key={c.commentId}
        data-floor={c.floorIndex}
        data-comment-id={c.commentId}
        data-rt-depth={isTreeChild ? treeDepth : undefined}
        className={`{{CLASS_PREFIX}}-floor ns-comment-item${isTreeChild ? ' ns-rt-tree-item' : ''}`}
      >
        <div className="{{CLASS_PREFIX}}-floor-head">
          <div
            className="{{CLASS_PREFIX}}-author-line ns-author-line"
            onClick={() => onOpenSpace(c.poster.uid)}
          >
            <img
              className="{{CLASS_PREFIX}}-avatar ns-avatar"
              src={c.poster.avatar || `/avatar/${c.poster.uid}.png`}
              alt={c.poster.name}
              width={28}
              height={28}
              loading="lazy"
              decoding="async"
            />
            <span className="{{CLASS_PREFIX}}-author-name ns-author-name">
              {c.poster.name}
            </span>
            {isOp && <span className="{{CLASS_PREFIX}}-role ns-role-tag">楼主</span>}
            <UserBadge
              uid={c.poster.uid}
              userName={c.poster.name}
              fallbackRoles={c.poster.roles}
              extendedLevelEnabled={settings.extendedLevelEnabled}
              compact
            />
            <span
              className="{{CLASS_PREFIX}}-meta"
              title={c.time.createdDateFormated || formatExactTime(c.time.createdDate)}
            >
              {formatRelativeTime(c.time.createdDate, c.time.createdDateRel)}
            </span>
            {hasEditedTime(c.time) && (
              <span
                className="{{CLASS_PREFIX}}-meta"
                title={formatEditedTooltip(c.time)}
              >
                · {formatEditedText(c.time)}
              </span>
            )}
          </div>
          <span className="{{CLASS_PREFIX}}-floor-num">#{c.floorIndex}</span>
        </div>

        {c.floorIndex > 0 && (
          <ReplyParentContext
            node={node}
            parentComment={parentComment}
            loadingPage={loadingExtraPage}
            onJumpFloor={jumpToFloor}
            onLoadPage={onLoadExtraPage ? (pg) => onLoadExtraPage(pg) : undefined}
            inTreeMode={viewMode === 'tree'}
          />
        )}

        <div
          className="{{CLASS_PREFIX}}-prose ns-prose"
          dangerouslySetInnerHTML={{ __html: c.html }}
        />

        {settings.showSignatures && c.signature && (
          <div
            className="{{CLASS_PREFIX}}-signature"
            dangerouslySetInnerHTML={{ __html: c.signature }}
          />
        )}

        <div className="{{CLASS_PREFIX}}-reaction-bar ns-reaction-bar">
          <div className="{{CLASS_PREFIX}}-reaction-group ns-reaction-group">
            <button
              type="button"
              className={`{{CLASS_PREFIX}}-react-btn ns-react-btn${upvoted ? ' is-active' : ''}`}
              onClick={() => void handleUpvote(c)}
              title="点赞（赠送星辰）"
            >
              👍 {upvoteCount}
            </button>
            <button
              type="button"
              className={`{{CLASS_PREFIX}}-react-btn ns-react-btn${liked ? ' is-active' : ''}`}
              onClick={() => void handleLike(c, 'like')}
              title="加鸡腿"
            >
              🍗 {likeCount}
            </button>
            <button
              type="button"
              className={`{{CLASS_PREFIX}}-react-btn ns-react-btn${disliked ? ' is-active' : ''}`}
              onClick={() => void handleLike(c, 'dislike')}
              title="反对"
            >
              👎 {dislikeCount}
            </button>
          </div>

          <div className="{{CLASS_PREFIX}}-reaction-group ns-reaction-group">
            {isMe && c.floorIndex > 0 && (
              <button
                type="button"
                className="{{CLASS_PREFIX}}-react-btn ns-react-btn"
                onClick={() =>
                  onSelectTarget({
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
            <button
              type="button"
              className="{{CLASS_PREFIX}}-react-btn ns-react-btn"
              onClick={() =>
                onSelectTarget({
                  mode: 'quote',
                  floorIndex: c.floorIndex,
                  commentId: c.commentId,
                  authorName: c.poster.name,
                  snippet: (c.markdown || '').slice(0, 120),
                })
              }
            >
              引用
            </button>
            <button
              type="button"
              className="{{CLASS_PREFIX}}-react-btn ns-react-btn"
              onClick={() =>
                onSelectTarget({
                  mode: 'reply',
                  floorIndex: c.floorIndex,
                  commentId: c.commentId,
                  authorName: c.poster.name,
                })
              }
            >
              回复
            </button>
          </div>
        </div>

        {c.floorIndex > 0 && viewMode === 'timeline' && (
          <ReplyBranchFooter
            node={node}
            tree={replyTree}
            commentByFloor={commentByFloor}
            onJumpFloor={jumpToFloor}
          />
        )}
      </section>
    );
  };

  return (
    <div ref={containerRef} className="{{CLASS_PREFIX}}-floors">
      {opFloors.map((c) => renderFloorCard(c))}

      {replyFloors.length > 1 && (
        <div className="{{CLASS_PREFIX}}-floor-head" style={{ marginBottom: 0 }}>
          <span>回复楼层 ({replyFloors.length})</span>
          <ReplyViewToggle
            mode={viewMode}
            onChange={setViewMode}
            linkedCount={replyTree.linkedCount}
          />
        </div>
      )}

      {viewMode === 'tree'
        ? flattenedTreeRows.map((row) => {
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
            return c ? renderFloorCard(c, row.node.visualDepth) : null;
          })
        : replyFloors.map((c) => renderFloorCard(c))}
    </div>
  );
}
