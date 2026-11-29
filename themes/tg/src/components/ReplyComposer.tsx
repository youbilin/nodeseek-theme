import { useEffect, useRef, useState } from 'preact/hooks';
import type { AppleUiSettings } from '@ns-shared/types/nodeseek';
import {
  STICKER_GROUPS,
  renderBasicMarkdown,
  stickerMarkdown,
  stickerPreviewUrl,
} from '@ns-shared/services/nodeseek-api';
import { extractImagesFromDataTransfer, uploadToNodeImage } from '@ns-shared/services/nodeimage';
import { clearDraft, loadDraft, saveDraft } from '@ns-shared/services/storage';
import { IconClose, IconEye, IconImage, IconSend, IconSmile } from './Icons';

export interface ReplyTarget {
  mode: 'reply' | 'quote' | 'edit';
  floorIndex: number;
  commentId: number;
  authorName: string;
  snippet?: string;
  initialMarkdown?: string;
}

interface ReplyComposerProps {
  postId: number;
  locked?: boolean;
  isLoggedIn: boolean;
  replyTarget: ReplyTarget | null;
  settings: AppleUiSettings;
  onClearTarget: () => void;
  onSubmitComment: (content: string, editCommentId?: number) => Promise<boolean>;
  onSaveNodeImageKey: (key: string) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function ReplyComposer({
  postId,
  locked,
  isLoggedIn,
  replyTarget,
  settings,
  onClearTarget,
  onSubmitComment,
  onSaveNodeImageKey,
  onToast,
}: ReplyComposerProps) {
  const draftKey = `post:${postId}`;
  const [content, setContent] = useState(() => loadDraft(draftKey));
  const [expanded, setExpanded] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [stickerGroupIdx, setStickerGroupIdx] = useState(0);
  const [showPreview, setShowPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const focusTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
    };
  }, []);

  // Sync draft when switching posts
  useEffect(() => {
    setContent(loadDraft(`post:${postId}`));
    setExpanded(false);
    setShowStickers(false);
    setShowPreview(false);
  }, [postId]);

  // React to reply/quote/edit target selection
  useEffect(() => {
    if (!replyTarget) return;
    setExpanded(true);
    if (replyTarget.mode === 'edit') {
      setContent(replyTarget.initialMarkdown || '');
    } else if (replyTarget.mode === 'quote') {
      const prefix = `> @${replyTarget.authorName} [#${replyTarget.floorIndex}](https://www.nodeseek.com/post-${postId}-${replyTarget.floorIndex === 0 ? 1 : Math.floor((replyTarget.floorIndex - 1) / 10) + 1}#${replyTarget.floorIndex})\n> ${(replyTarget.snippet || '').replace(/\n/g, '\n> ')}\n\n`;
      setContent((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${prefix}` : prefix));
    } else {
      const mention = `@${replyTarget.authorName} #${replyTarget.floorIndex} `;
      setContent((prev) => {
        if (prev.startsWith(mention)) return prev;
        return prev.trim() ? `${mention}\n${prev}` : mention;
      });
    }
    const t = window.setTimeout(() => {
      const ta = textareaRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      }
    }, 30);
    return () => window.clearTimeout(t);
  }, [replyTarget, postId]);

  // Persist draft (not during edit mode)
  useEffect(() => {
    if (replyTarget?.mode === 'edit') return;
    const t = setTimeout(() => saveDraft(draftKey, content), 350);
    return () => clearTimeout(t);
  }, [content, draftKey, replyTarget?.mode]);

  // Auto-resize textarea
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(200, Math.max(expanded ? 64 : 26, ta.scrollHeight))}px`;
  }, [content, expanded]);

  const insertAtCursor = (text: string) => {
    const ta = textareaRef.current;
    if (!ta) {
      setContent((prev) => prev + text);
      return;
    }
    const start = ta.selectionStart ?? content.length;
    const end = ta.selectionEnd ?? content.length;
    const next = content.slice(0, start) + text + content.slice(end);
    setContent(next);
    setExpanded(true);
    if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
    focusTimerRef.current = window.setTimeout(() => {
      focusTimerRef.current = null;
      ta.focus();
      const pos = start + text.length;
      ta.setSelectionRange(pos, pos);
    }, 0);
  };

  const handleUploadFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setExpanded(true);
    setUploading(true);
    for (const file of files) {
      const placeholder = `\n![正在上传 ${file.name || '图片'} 到 NodeImage...]()\n`;
      setContent((prev) => prev + placeholder);
      try {
        const res = await uploadToNodeImage(file, settings, (freshKey) => {
          onSaveNodeImageKey(freshKey);
        });
        const inserted =
          settings.nodeImageFormat === 'direct' ? `\n${res.directUrl}\n` : `\n${res.markdown}\n`;
        setContent((prev) => prev.replace(placeholder, inserted));
        onToast('图片已上传至 NodeImage', 'success');
      } catch (err) {
        setContent((prev) => prev.replace(placeholder, ''));
        onToast(err instanceof Error ? err.message : 'NodeImage 上传失败', 'error');
      }
    }
    setUploading(false);
  };

  const handlePaste = (e: ClipboardEvent) => {
    const imgs = extractImagesFromDataTransfer(e.clipboardData);
    if (imgs.length > 0) {
      e.preventDefault();
      void handleUploadFiles(imgs);
    }
  };

  const handleDrop = (e: DragEvent) => {
    const imgs = extractImagesFromDataTransfer(e.dataTransfer);
    if (imgs.length > 0) {
      e.preventDefault();
      void handleUploadFiles(imgs);
    }
  };

  const handleSend = async () => {
    const trimmed = content.trim();
    if (!trimmed || submitting || uploading) return;
    setSubmitting(true);
    try {
      const ok = await onSubmitComment(
        trimmed,
        replyTarget?.mode === 'edit' ? replyTarget.commentId : undefined
      );
      if (ok) {
        setContent('');
        clearDraft(draftKey);
        onClearTarget();
        setShowStickers(false);
        setShowPreview(false);
        setExpanded(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!isLoggedIn) {
    return (
      <div class="ns-composer-dock">
        <div
          class="ns-composer-box"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 14px' }}
        >
          <span style={{ fontSize: '13px', color: 'var(--ns-text-secondary)' }}>登录后可参与回复与互动</span>
          <a href="/signIn.html" class="ns-btn ns-btn-primary ns-btn-sm">
            去登录
          </a>
        </div>
      </div>
    );
  }

  if (locked) {
    return (
      <div class="ns-composer-dock">
        <div
          class="ns-composer-box"
          style={{ textAlign: 'center', fontSize: '13px', color: 'var(--ns-text-tertiary)', padding: '10px' }}
        >
          该帖子已锁定，暂不支持新回复
        </div>
      </div>
    );
  }

  const activeStickerGroup = STICKER_GROUPS[stickerGroupIdx] || STICKER_GROUPS[0];

  return (
    <div
      class="ns-composer-dock"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      {replyTarget && (
        <div class="ns-composer-reply-bar">
          <span>
            {replyTarget.mode === 'edit'
              ? `正在编辑 #${replyTarget.floorIndex} 楼`
              : replyTarget.mode === 'quote'
                ? `引用回复 @${replyTarget.authorName} (#${replyTarget.floorIndex})`
                : `回复 @${replyTarget.authorName} (#${replyTarget.floorIndex})`}
          </span>
          <button
            type="button"
            class="ns-icon-btn"
            style={{ width: '22px', height: '22px', color: 'inherit' }}
            onClick={() => {
              if (replyTarget.mode === 'edit') setContent(loadDraft(draftKey));
              onClearTarget();
            }}
            aria-label="取消回复对象"
          >
            <IconClose size={13} />
          </button>
        </div>
      )}

      <div class="ns-composer-box">
        {showPreview ? (
          <div
            class="ns-prose"
            style={{ minHeight: '64px', maxHeight: '200px', overflowY: 'auto', padding: '4px 2px', fontSize: '14px' }}
            dangerouslySetInnerHTML={{
              __html: content.trim()
                ? renderBasicMarkdown(content)
                : '<p style="color:var(--ns-text-tertiary)">暂无内容可预览</p>',
            }}
          />
        ) : (
          <textarea
            ref={textareaRef}
            class="ns-composer-textarea"
            rows={expanded ? 3 : 1}
            value={content}
            placeholder="写下你的回复… 支持粘贴或拖拽图片自动上传 NodeImage"
            onFocus={() => setExpanded(true)}
            onInput={(e) => setContent((e.target as HTMLTextAreaElement).value)}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleSend();
              }
            }}
          />
        )}

        {(expanded || content.trim().length > 0) && (
          <div class="ns-composer-toolbar">
            <div class="ns-composer-tools ns-composer-tools-anchor">
              <button
                type="button"
                class="ns-icon-btn"
                style={{ width: '30px', height: '30px' }}
                title="上传图片至 NodeImage（支持粘贴/拖拽）"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
              >
                <IconImage size={16} />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => {
                  const input = e.target as HTMLInputElement;
                  const files = input.files ? Array.from(input.files) : [];
                  input.value = '';
                  void handleUploadFiles(files);
                }}
              />

              <button
                type="button"
                class="ns-icon-btn"
                style={{
                  width: '30px',
                  height: '30px',
                  color: showStickers ? 'var(--ns-accent)' : undefined,
                  background: showStickers ? 'var(--ns-accent-soft)' : undefined,
                }}
                title="官方表情包"
                onClick={() => setShowStickers((v) => !v)}
              >
                <IconSmile size={16} />
              </button>

              <button
                type="button"
                class="ns-icon-btn"
                style={{
                  width: '30px',
                  height: '30px',
                  color: showPreview ? 'var(--ns-accent)' : undefined,
                  background: showPreview ? 'var(--ns-accent-soft)' : undefined,
                }}
                title="切换预览"
                onClick={() => setShowPreview((v) => !v)}
              >
                <IconEye size={16} />
              </button>

              {uploading && (
                <span style={{ fontSize: '12px', color: 'var(--ns-accent)', marginLeft: '4px' }}>
                  正在上传至 NodeImage…
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '11.5px', color: 'var(--ns-text-tertiary)' }}>⌘/Ctrl + Enter</span>
              <button
                type="button"
                class="ns-btn ns-btn-primary ns-btn-sm"
                disabled={submitting || uploading || !content.trim()}
                onClick={() => void handleSend()}
              >
                <IconSend size={13} />
                <span>{submitting ? '发送中…' : replyTarget?.mode === 'edit' ? '保存修改' : '发送'}</span>
              </button>
            </div>
          </div>
        )}

      </div>

      {showStickers && (
        <div class="ns-sticker-panel" role="dialog" aria-label="官方表情包">
          <div class="ns-sticker-head">
            <span class="ns-sticker-title">官方表情包</span>
            <button
              type="button"
              class="ns-sticker-close"
              onClick={() => setShowStickers(false)}
              aria-label="关闭表情面板"
            >
              <IconClose size={13} />
            </button>
          </div>
          <div class="ns-sticker-body">
            <div class="ns-sticker-tabs" role="tablist" aria-label="表情分类">
              {STICKER_GROUPS.map((g, idx) => (
                <button
                  key={g.group}
                  type="button"
                  role="tab"
                  aria-selected={idx === stickerGroupIdx}
                  class={`ns-sticker-tab${idx === stickerGroupIdx ? ' is-active' : ''}`}
                  title={g.cn_text}
                  onClick={() => setStickerGroupIdx(idx)}
                >
                  {g.cn_text.slice(0, 2)}
                </button>
              ))}
            </div>
            <div class="ns-sticker-grid">
              {activeStickerGroup.files.map((file) => {
                const url = stickerPreviewUrl(activeStickerGroup.group, file, activeStickerGroup.is_video);
                const md = stickerMarkdown(activeStickerGroup.group, file);
                return (
                  <button
                    key={file}
                    type="button"
                    class="ns-sticker-cell"
                    title={md}
                    onClick={() => insertAtCursor(` ${md} `)}
                  >
                    {activeStickerGroup.is_video ? (
                      <video src={url} muted loop playsInline width={44} height={44} />
                    ) : (
                      <img src={url} alt={md} loading="lazy" decoding="async" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
