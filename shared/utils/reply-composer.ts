/* ==========================================================================
   Shared Reply Composer State Machine & Markdown Formatting Helpers

   Guarantees one critical invariant across all NodeSeek themes & scaffold:
     Clicking "引用" (Quote) or "回复" (Reply) while editing an existing
     comment MUST preserve the active edit session (`commentId` & `floorIndex`)
     and insert the quote/mention into the edit draft instead of switching to
     new-comment mode and publishing a duplicate post.
   ========================================================================== */

export interface EditCommentSession {
  commentId: number;
  floorIndex: number;
  authorName: string;
  initialMarkdown?: string;
}

export interface ComposerTarget {
  mode: 'reply' | 'quote' | 'edit';
  floorIndex: number;
  commentId: number;
  authorName: string;
  snippet?: string;
  initialMarkdown?: string;
  /** Optional monotonic nonce so repeated clicks on the same floor always apply. */
  seq?: number;
}

export interface ComposerDraftState {
  content: string;
  editSession: EditCommentSession | null;
}

export interface AppliedComposerResult {
  content: string;
  editSession: EditCommentSession | null;
  /** Human-readable note when a quote/reply was inserted into an active edit session. */
  insertedIntoEditLabel: string | null;
}

/** Formats a NodeSeek-compatible Markdown quote block pointing to the exact floor page. */
export function formatQuoteMarkdown(
  postId: number,
  target: Pick<ComposerTarget, 'floorIndex' | 'authorName' | 'snippet'>,
  commentsPerPage = 10
): string {
  const perPage = Math.max(1, Math.floor(commentsPerPage || 10));
  const page = target.floorIndex === 0 ? 1 : Math.floor((target.floorIndex - 1) / perPage) + 1;
  const cleanSnippet = (target.snippet || '').replace(/\r/g, '').trim();
  const bodyLines = cleanSnippet ? `\n> ${cleanSnippet.replace(/\n/g, '\n> ')}` : '';
  return `> @${target.authorName} [#${target.floorIndex}](https://www.nodeseek.com/post-${postId}-${page}#${target.floorIndex})${bodyLines}\n\n`;
}

/** Formats a standard `@user #floor ` mention prefix. */
export function formatReplyMention(
  target: Pick<ComposerTarget, 'floorIndex' | 'authorName'>
): string {
  return `@${target.authorName} #${target.floorIndex} `;
}

/**
 * Inserts a quote block cleanly into existing draft Markdown:
 *   - Empty draft -> quote block directly
 *   - Draft with no leading quote yet -> prepends quote before existing body
 *     (ideal when adding a quote to an existing comment being edited or to typed text)
 *   - Draft already starting with a quote -> appends after existing content (multi-quote)
 */
export function insertQuoteIntoMarkdown(prev: string, quoteBlock: string): string {
  const trimmed = prev.trim();
  if (!trimmed) return quoteBlock;
  if (/^>\s*/.test(trimmed)) {
    return `${prev.trimEnd()}\n\n${quoteBlock}`;
  }
  return `${quoteBlock}${prev.replace(/^\n+/, '')}`;
}

/**
 * Inserts an `@author #floor ` mention cleanly without duplicating an existing
 * identical mention.
 */
export function insertReplyMentionIntoMarkdown(prev: string, mention: string): string {
  const marker = mention.trim();
  if (marker && prev.includes(marker)) return prev;
  if (!prev.trim()) return mention;
  return `${mention}\n${prev.replace(/^\n+/, '')}`;
}

/**
 * Pure state transition for reply/quote/edit actions.
 *
 * Preserves `state.editSession` whenever `target.mode` is `'quote'` or `'reply'`
 * so users editing a comment can freely quote or mention any floor and still save
 * their edit via `apiEditComment` instead of creating a new reply.
 */
export function applyComposerTarget(
  state: ComposerDraftState,
  target: ComposerTarget,
  postId: number,
  commentsPerPage = 10
): AppliedComposerResult {
  if (target.mode === 'edit') {
    return {
      content: target.initialMarkdown || '',
      editSession: {
        commentId: target.commentId,
        floorIndex: target.floorIndex,
        authorName: target.authorName,
        initialMarkdown: target.initialMarkdown,
      },
      insertedIntoEditLabel: null,
    };
  }

  if (target.mode === 'quote') {
    const quoteBlock = formatQuoteMarkdown(postId, target, commentsPerPage);
    const nextContent = insertQuoteIntoMarkdown(state.content, quoteBlock);
    return {
      content: nextContent,
      editSession: state.editSession,
      insertedIntoEditLabel: state.editSession
        ? `已插入引用 @${target.authorName} (#${target.floorIndex})`
        : null,
    };
  }

  const mention = formatReplyMention(target);
  const nextContent = insertReplyMentionIntoMarkdown(state.content, mention);
  return {
    content: nextContent,
    editSession: state.editSession,
    insertedIntoEditLabel: state.editSession
      ? `已插入回复 @${target.authorName} (#${target.floorIndex})`
      : null,
  };
}
