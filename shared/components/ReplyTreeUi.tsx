/* ==========================================================================
   Shared Reply Tree Preact UI Components (Timeline + Tree Dual View)

   Consumed by all 4 upstream themes (apple-ui, modern-board, tg, claude-code)
   and the theme scaffold (`templates/theme`) so every theme shares identical
   cross-page lazy parent loading, inline branch previews, and tree indentation.
   ========================================================================== */

import { useState } from 'preact/hooks';
import type { NsCommentItem } from '../types/nodeseek';
import {
  collectBranchDescendants,
  extractCommentSnippet,
  type ReplyTreeIndex,
  type ReplyTreeNode,
  type ReplyViewMode,
} from '../utils/reply-tree';
import '../styles/reply-tree.css';

export interface ReplyViewToggleProps {
  mode: ReplyViewMode;
  onChange: (mode: ReplyViewMode) => void;
  linkedCount: number;
}

export function ReplyViewToggle({ mode, onChange, linkedCount }: ReplyViewToggleProps) {
  return (
    <div class="ns-rt-toggle" role="tablist" aria-label="评论显示视图">
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'timeline'}
        class={`ns-rt-toggle-btn${mode === 'timeline' ? ' is-active' : ''}`}
        onClick={() => onChange('timeline')}
        title="按楼层时间顺序浏览"
      >
        时间线
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'tree'}
        class={`ns-rt-toggle-btn${mode === 'tree' ? ' is-active' : ''}`}
        onClick={() => onChange('tree')}
        title="按引用/回复层级嵌套浏览（跨页父楼层支持按需点击加载）"
      >
        <span>回复树</span>
        {linkedCount > 0 && <span class="ns-rt-badge">{linkedCount}</span>}
      </button>
    </div>
  );
}

export interface ReplyParentContextProps {
  node: ReplyTreeNode | undefined;
  parentComment: NsCommentItem | undefined;
  loadingPage: number | null;
  onJumpFloor: (floor: number) => void;
  onLoadPage?: (page: number, targetFloor: number) => void;
  /** In tree mode, hide redundant bar when already visually nested directly under loaded parent (unless clamped deep). */
  inTreeMode?: boolean;
}

export function ReplyParentContext({
  node,
  parentComment,
  loadingPage,
  onJumpFloor,
  onLoadPage,
  inTreeMode = false,
}: ReplyParentContextProps) {
  const [previewOpen, setPreviewOpen] = useState(false);

  if (!node || node.parentFloor === null || node.parentFloor < 1) return null;

  // Inside Tree mode, direct children at depth <= 3 are already visually nested right beneath their loaded parent
  if (inTreeMode && node.parentLoaded && node.depth <= 3) {
    return null;
  }

  const targetFloor = node.parentFloor;

  if (parentComment) {
    const snippet = extractCommentSnippet(parentComment.markdown, parentComment.html, 82);
    return (
      <div class="ns-rt-parent-wrap">
        <button
          type="button"
          class="ns-rt-parent-bar"
          onClick={() => setPreviewOpen((v) => !v)}
          title={`点击展开/收起 #${targetFloor} 原文预览`}
        >
          <span class="ns-rt-parent-arrow">↳</span>
          <span class="ns-rt-parent-tag">
            #{targetFloor} {parentComment.poster.name}
          </span>
          <span class="ns-rt-parent-snippet">{snippet}</span>
          <span class="ns-rt-parent-action">{previewOpen ? '收起' : '预览'}</span>
        </button>

        {previewOpen && (
          <div class="ns-rt-preview-card">
            <div class="ns-rt-preview-head">
              <strong>
                #{targetFloor} · {parentComment.poster.name}
              </strong>
              <button
                type="button"
                class="ns-rt-preview-jump"
                onClick={() => onJumpFloor(targetFloor)}
              >
                跳至 #{targetFloor} ↑
              </button>
            </div>
            <div>{extractCommentSnippet(parentComment.markdown, parentComment.html, 260)}</div>
          </div>
        )}
      </div>
    );
  }

  // Cross-page unloaded parent floor (Scheme A lazy fetch on click)
  const estPage = node.missingParentPage || 1;
  const isFetching = loadingPage === estPage;
  return (
    <div class="ns-rt-parent-wrap">
      <button
        type="button"
        class="ns-rt-parent-bar is-missing"
        disabled={isFetching || !onLoadPage}
        onClick={() => onLoadPage?.(estPage, targetFloor)}
        title={`父楼层 #${targetFloor} 位于第 ${estPage} 页，点击仅按需加载该页`}
      >
        <span class="ns-rt-parent-arrow">↳</span>
        <span class="ns-rt-parent-tag">
          回复 #{targetFloor}
          {node.parentAuthorHint ? ` @${node.parentAuthorHint}` : ''}
        </span>
        <span class="ns-rt-parent-snippet">位于第 {estPage} 页（未加载）</span>
        <span class="ns-rt-parent-action">
          {isFetching ? '加载中…' : `加载第 ${estPage} 页`}
        </span>
      </button>
    </div>
  );
}

export interface ReplyBranchFooterProps {
  node: ReplyTreeNode | undefined;
  tree: ReplyTreeIndex;
  commentByFloor: ReadonlyMap<number, NsCommentItem>;
  onJumpFloor: (floor: number) => void;
}

export function ReplyBranchFooter({
  node,
  tree,
  commentByFloor,
  onJumpFloor,
}: ReplyBranchFooterProps) {
  const [expanded, setExpanded] = useState(false);

  if (!node || node.descendantCount <= 0) return null;

  const descendants = expanded ? collectBranchDescendants(tree, node.floorIndex, 32) : [];

  return (
    <div class="ns-rt-branch-wrap">
      <button
        type="button"
        class="ns-rt-branch-pill"
        onClick={() => setExpanded((v) => !v)}
        title={expanded ? '收起该楼层的回复分支' : `查看针对 #${node.floorIndex} 的 ${node.descendantCount} 条回复`}
      >
        <span>💬 {node.descendantCount} 条回复</span>
        <span>{expanded ? '▴' : '▾'}</span>
      </button>

      {expanded && descendants.length > 0 && (
        <div class="ns-rt-branch-list">
          {descendants.map(({ floorIndex, relativeDepth }) => {
            const child = commentByFloor.get(floorIndex);
            if (!child) return null;
            return (
              <button
                key={child.commentId}
                type="button"
                class="ns-rt-branch-item"
                data-rt-rel={relativeDepth}
                onClick={() => onJumpFloor(floorIndex)}
                title={`点击跳转到 #${floorIndex}`}
              >
                <span class="ns-rt-parent-tag">#{floorIndex}</span>
                <strong style={{ flexShrink: 0 }}>{child.poster.name}:</strong>
                <span class="ns-rt-parent-snippet">
                  {extractCommentSnippet(child.markdown, child.html, 100)}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ReplyCollapsedRow({
  parentFloor,
  hiddenCount,
  visualDepth,
  onExpand,
}: {
  parentFloor: number;
  hiddenCount: number;
  visualDepth: number;
  onExpand: (parentFloor: number) => void;
}) {
  return (
    <div class="ns-rt-collapsed-row" data-rt-depth={visualDepth}>
      <button
        type="button"
        class="ns-rt-expand-btn"
        onClick={() => onExpand(parentFloor)}
      >
        <span>↳ 展开 #{parentFloor} 下其余 {hiddenCount} 条分支回复</span>
      </button>
    </div>
  );
}
