import { memo } from 'preact/compat';
import type { AppleUiSettings, NsCommentItem, NsUser } from '@ns-shared/types/nodeseek';
import {
  formatEditedText,
  formatEditedTooltip,
  formatExactTime,
  formatRelativeTime,
  hasEditedTime,
} from '@ns-shared/services/nodeseek-api';
import {
  ReplyBranchFooter,
  ReplyParentContext,
} from '@ns-shared/components/ReplyTreeUi';
import type { ReplyTreeIndex, ReplyTreeNode } from '@ns-shared/utils/reply-tree';
import { UserInlineBadges } from './UserInlineBadges';
import type { ReplyTarget } from './ReplyComposer';
import {
  IconDrumstick,
  IconEdit,
  IconPin,
  IconQuote,
  IconReply,
  IconThumbDown,
  IconThumbUp,
} from './Icons';

/** Deterministic Telegram peer colour, same mapping as the canvas header. */
export function peerColorVar(uid: number): string {
  return `var(--tg-peer-${Math.abs(uid || 0) % 7})`;
}

export interface TgMessageBubbleProps {
  comment: NsCommentItem;
  isOutgoing: boolean;
  highlighted: boolean;
  isPostOwner: boolean;
  alignMeRight: boolean;
  settings: AppleUiSettings;
  user: NsUser | null;
  onOpenSpace: (uid: number) => void;
  onSetReplyTarget: (target: ReplyTarget) => void;
  onUpvote: (c: NsCommentItem) => void;
  onChickenLeg: (c: NsCommentItem) => void;
  onDislike: (c: NsCommentItem) => void;
  onPin: (c: NsCommentItem) => void;
  replyNode?: ReplyTreeNode;
  parentComment?: NsCommentItem;
  replyTree?: ReplyTreeIndex;
  commentByFloor?: ReadonlyMap<number, NsCommentItem>;
  inTreeMode?: boolean;
  loadingTreePage?: number | null;
  onJumpFloor?: (floor: number) => void;
  onLoadTreePage?: (page: number, targetFloor: number) => void;
}

/**
 * A single Telegram message bubble.
 *
 * Extracted and memoised so that high-frequency parent state (scroll position,
 * quick-jump visibility, in-post search typing, hover highlight) never forces
 * the whole message list to reconcile. Props are intentionally primitive /
 * stable-callback based so `memo` actually short-circuits.
 */
function TgMessageBubbleImpl({
  comment: c,
  isOutgoing,
  highlighted,
  isPostOwner,
  settings,
  onOpenSpace,
  onSetReplyTarget,
  onUpvote,
  onChickenLeg,
  onDislike,
  onPin,
  replyNode,
  parentComment,
  replyTree,
  commentByFloor,
  inTreeMode = false,
  loadingTreePage = null,
  onJumpFloor,
  onLoadTreePage,
}: TgMessageBubbleProps) {
  const isTreeChild = Boolean(inTreeMode && replyNode && replyNode.visualDepth > 0);
  return (
    <div
      data-floor={c.floorIndex}
      data-comment-id={c.commentId}
      data-rt-depth={isTreeChild ? replyNode!.visualDepth : undefined}
      class={`tg-msg-row${isOutgoing ? ' is-out' : ' is-in'}${isTreeChild ? ' ns-rt-tree-item' : ''}${highlighted ? ' is-highlighted' : ''}`}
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
              userName={c.poster.name}
              fallbackRoles={c.poster.roles}
              extendedLevelEnabled={settings.extendedLevelEnabled}
              compact
            />
            {c.pined && <span class="ns-micro-badge is-pin">已置顶</span>}
            {c.hot && <span class="ns-micro-badge is-award">热评</span>}
          </div>
          <span class="tg-bubble-floor ns-num">#{c.floorIndex}</span>
        </div>

        {replyNode && onJumpFloor && (
          <ReplyParentContext
            node={replyNode}
            parentComment={parentComment}
            loadingPage={loadingTreePage}
            onJumpFloor={onJumpFloor}
            onLoadPage={onLoadTreePage}
            inTreeMode={inTreeMode}
          />
        )}

        <div class="ns-prose tg-bubble-prose" dangerouslySetInnerHTML={{ __html: c.html }} />

        {settings.showSignatures && c.signature && (
          <div class="ns-comment-signature" dangerouslySetInnerHTML={{ __html: c.signature }} />
        )}

        {/* Telegram footer: reactions + actions ride inline on the last line,
            the timestamp sits flush right and never claims a row of its own. */}
        <div class="tg-bubble-foot">
          <div class="tg-bubble-foot-left">
            <div class="tg-react-pills ns-num">
              <button
                type="button"
                class={`tg-react-pill is-sm${c.upvoted ? ' is-active' : ''}`}
                onClick={() => onUpvote(c)}
                title="点赞（星辰）"
              >
                <IconThumbUp size={12} />
                {c.upvoteCount > 0 && <span>{c.upvoteCount}</span>}
              </button>
              <button
                type="button"
                class={`tg-react-pill is-sm${c.liked ? ' is-amber' : ''}`}
                onClick={() => onChickenLeg(c)}
                title="加鸡腿"
              >
                <IconDrumstick size={12} />
                {c.likeCount > 0 && <span>{c.likeCount}</span>}
              </button>
              <button
                type="button"
                class={`tg-react-pill is-sm${c.disliked ? ' is-danger' : ''}`}
                onClick={() => onDislike(c)}
                title="反对"
              >
                <IconThumbDown size={12} />
                {c.dislikeCount > 0 && <span>{c.dislikeCount}</span>}
              </button>
            </div>

            <div class="tg-bubble-acts">
              {isPostOwner && (
                <button
                  type="button"
                  class="tg-msg-act is-sm"
                  onClick={() => onPin(c)}
                  title={c.pined ? '取消置顶' : '置顶评论'}
                >
                  <IconPin size={12} />
                </button>
              )}
              {c.poster.isMe && (
                <button
                  type="button"
                  class="tg-msg-act is-sm"
                  onClick={() =>
                    onSetReplyTarget({
                      mode: 'edit',
                      floorIndex: c.floorIndex,
                      commentId: c.commentId,
                      authorName: c.poster.name,
                      initialMarkdown: c.markdown,
                    })
                  }
                  title="编辑"
                >
                  <IconEdit size={12} />
                </button>
              )}
              <button
                type="button"
                class="tg-msg-act is-sm"
                onClick={() =>
                  onSetReplyTarget({
                    mode: 'quote',
                    floorIndex: c.floorIndex,
                    commentId: c.commentId,
                    authorName: c.poster.name,
                    snippet: (c.markdown || '').slice(0, 120),
                  })
                }
                title="引用"
              >
                <IconQuote size={12} />
              </button>
              <button
                type="button"
                class="tg-msg-act is-sm"
                onClick={() =>
                  onSetReplyTarget({
                    mode: 'reply',
                    floorIndex: c.floorIndex,
                    commentId: c.commentId,
                    authorName: c.poster.name,
                  })
                }
                title="回复"
              >
                <IconReply size={12} />
              </button>
            </div>
          </div>

          <span
            class="tg-bubble-time ns-num"
            title={
              hasEditedTime(c.time)
                ? `发布于 ${c.time.createdDateFormated || formatExactTime(c.time.createdDate)}\n${formatEditedTooltip(c.time)}`
                : c.time.createdDateFormated || formatExactTime(c.time.createdDate)
            }
          >
            {hasEditedTime(c.time) && (
              <span class="ns-edited-meta">{formatEditedText(c.time)} · </span>
            )}
            {formatRelativeTime(c.time.createdDate, c.time.createdDateRel)}
            {isOutgoing && <span class="tg-out-ticks" aria-label="已发送" />}
          </span>
        </div>

        {!inTreeMode && replyNode && replyTree && commentByFloor && onJumpFloor && (
          <ReplyBranchFooter
            node={replyNode}
            tree={replyTree}
            commentByFloor={commentByFloor}
            onJumpFloor={onJumpFloor}
          />
        )}
      </div>
    </div>
  );
}

export const TgMessageBubble = memo(TgMessageBubbleImpl);
