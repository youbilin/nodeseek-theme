import { useEffect, useRef, useState } from 'preact/hooks';
import { MarkdownToolbar } from '@ns-shared/components/MarkdownToolbar';
import { StickerPicker } from '@ns-shared/components/StickerPicker';
import {
  applyComposerTarget,
  type ComposerTarget,
  type EditCommentSession,
} from '@ns-shared/utils/reply-composer';
import type { AppleUiSettings } from '@ns-shared/types/nodeseek';
import { renderBasicMarkdown } from '@ns-shared/services/nodeseek-api';
import { extractImagesFromDataTransfer, uploadToNodeImage } from '@ns-shared/services/nodeimage';
import { clearDraft, loadDraft, saveDraft } from '@ns-shared/services/storage';
import { IconClose, IconEye, IconImage, IconSend, IconSmile } from './Icons';

export type ReplyTarget = ComposerTarget;

interface ReplyComposerProps {
  postId: number;
  commentsPerPage?: number;
  locked?: boolean;
  isLoggedIn: boolean;
  replyTarget: ReplyTarget | null;
  settings: AppleUiSettings;
  onClearTarget: () => void;
  onSubmitComment: (content: string, editCommentId?: number, editFloor?: number) => Promise<boolean>;
  onSaveNodeImageKey: (key: string) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function ReplyComposer({
  postId,
  commentsPerPage = 10,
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
  const [editSession, setEditSession] = useState<EditCommentSession | null>(null);
  const [lastInsertedNote, setLastInsertedNote] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const focusTimerRef = useRef<number | null>(null);
  const contentRef = useRef(content);
  contentRef.current = content;
  const editSessionRef = useRef<EditCommentSession | null>(editSession);
  editSessionRef.current = editSession;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  useEffect(() => {
    return () => {
      if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
    };
  }, []);

  // Sync draft & reset edit session when switching posts
  useEffect(() => {
    setContent(loadDraft(`post:${postId}`));
    setEditSession(null);
    editSessionRef.current = null;
    setLastInsertedNote(null);
    setExpanded(false);
    setShowStickers(false);
    setShowPreview(false);
  }, [postId]);

  // React to reply/quote/edit target selection while preserving active edit sessions
  useEffect(() => {
    if (!replyTarget) return;
    setExpanded(true);
    const applied = applyComposerTarget(
      { content: contentRef.current, editSession: editSessionRef.current },
      replyTarget,
      postId,
      commentsPerPage
    );
    setEditSession(applied.editSession);
    editSessionRef.current = applied.editSession;
    setContent(applied.content);
    contentRef.current = applied.content;
    setLastInsertedNote(applied.insertedIntoEditLabel);
    if (applied.insertedIntoEditLabel && applied.editSession) {
      onToastRef.current(
        `正在编辑 #${applied.editSession.floorIndex} 楼 · ${applied.insertedIntoEditLabel}`,
        'default'
      );
    }
    const t = window.setTimeout(() => {
      const ta = textareaRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      }
    }, 30);
    return () => window.clearTimeout(t);
  }, [replyTarget, postId, commentsPerPage]);

  // Persist draft (never overwrite unsent reply draft while editing an existing comment)
  useEffect(() => {
    if (editSession) return;
    const t = setTimeout(() => saveDraft(draftKey, content), 350);
    return () => clearTimeout(t);
  }, [content, draftKey, editSession]);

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
    const activeEdit = editSessionRef.current;
    setSubmitting(true);
    try {
      const ok = await onSubmitComment(
        trimmed,
        activeEdit?.commentId,
        activeEdit?.floorIndex
      );
      if (ok) {
        if (activeEdit) {
          setEditSession(null);
          editSessionRef.current = null;
          setLastInsertedNote(null);
          setContent(loadDraft(draftKey));
        } else {
          setContent('');
          clearDraft(draftKey);
        }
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

  const activeBannerText = editSession
    ? lastInsertedNote
      ? `正在编辑 #${editSession.floorIndex} 楼 · ${lastInsertedNote}`
      : `正在编辑 #${editSession.floorIndex} 楼（可点任意楼层引用/回复插入，保存仍修改原楼层）`
    : replyTarget
      ? replyTarget.mode === 'quote'
        ? `引用回复 @${replyTarget.authorName} (#${replyTarget.floorIndex})`
        : `回复 @${replyTarget.authorName} (#${replyTarget.floorIndex})`
      : null;

  return (
    <div
      class="ns-composer-dock"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      {activeBannerText && (
        <div class="ns-composer-reply-bar">
          <span>{activeBannerText}</span>
          <button
            type="button"
            class="ns-icon-btn"
            style={{ width: '22px', height: '22px', color: 'inherit' }}
            onClick={() => {
              if (editSession) {
                setEditSession(null);
                editSessionRef.current = null;
                setLastInsertedNote(null);
                setContent(loadDraft(draftKey));
              }
              onClearTarget();
            }}
            aria-label={editSession ? '取消编辑' : '取消回复对象'}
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
                title="表情包（官方 / 主题 / 自定义）"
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

              <MarkdownToolbar onInsert={insertAtCursor} disabled={submitting || uploading} />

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
                <span>{submitting ? '发送中…' : editSession ? '保存修改' : '发送'}</span>
              </button>
            </div>
          </div>
        )}

      </div>

      {showStickers && (
        <StickerPicker
          settings={settings}
          variant="popover"
          popoverAlign="right"
          onSelect={(md) => insertAtCursor(md)}
          onSaveNodeImageKey={onSaveNodeImageKey}
          onToast={onToast}
          onClose={() => setShowStickers(false)}
        />
      )}
    </div>
  );
}
