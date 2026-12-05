import { useEffect, useRef, useState } from 'preact/hooks';
import { MarkdownToolbar } from '@ns-shared/components/MarkdownToolbar';
import { StickerPicker } from '@ns-shared/components/StickerPicker';
import {
  applyComposerTarget,
  type ComposerTarget,
  type EditCommentSession,
} from '@ns-shared/utils/reply-composer';
import type { AppleUiSettings, NsCommentItem } from '@ns-shared/types/nodeseek';
import {
  apiEditComment,
  apiNewComment,
  renderBasicMarkdown,
} from '@ns-shared/services/nodeseek-api';
import { clearDraft, loadDraft, saveDraft } from '@ns-shared/services/storage';
import { extractImagesFromDataTransfer, uploadToNodeImage } from '@ns-shared/services/nodeimage';
import { IconClose, IconImage, IconSend, IconSmile } from './Icons';

export type ReplyContextTarget = ComposerTarget;

export interface SessionComposerProps {
  postId: number;
  commentsPerPage?: number;
  locked: boolean;
  loggedIn: boolean;
  settings: AppleUiSettings;
  contextTarget: ReplyContextTarget | null;
  onClearContext: () => void;
  onUpdateSettings: (patch: Partial<AppleUiSettings>) => void;
  onDraftStateChange: (postId: number, hasDraft: boolean) => void;
  onSubmitted: (mode: 'new' | 'edit', editFloor?: number) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error') => void;
}

/**
 * Isolated Claude Code bottom capsule composer.
 * Owns its own text state so keystrokes NEVER trigger re-renders in ThreadCanvas.
 * Preserves active comment edit sessions when the user clicks Quote / Reply on any floor.
 */
export function SessionComposer(props: SessionComposerProps) {
  const {
    postId,
    commentsPerPage = 10,
    locked,
    loggedIn,
    settings,
    contextTarget,
    onClearContext,
    onUpdateSettings,
    onDraftStateChange,
    onSubmitted,
    onToast,
  } = props;

  const draftKey = `reply:${postId}`;
  const [text, setText] = useState(() => loadDraft(draftKey));
  const [editSession, setEditSession] = useState<EditCommentSession | null>(null);
  const [lastInsertedNote, setLastInsertedNote] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [stickerOpen, setStickerOpen] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const draftTimerRef = useRef<number | null>(null);
  const pendingDraftRef = useRef<{ key: string; val: string } | null>(null);
  const textRef = useRef(text);
  textRef.current = text;
  const editSessionRef = useRef<EditCommentSession | null>(editSession);
  editSessionRef.current = editSession;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  const flushPendingDraft = () => {
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    if (pendingDraftRef.current) {
      const { key, val } = pendingDraftRef.current;
      pendingDraftRef.current = null;
      saveDraft(key, val);
    }
  };

  // Sync draft & clear edit session when switching sessions
  useEffect(() => {
    flushPendingDraft();
    const saved = loadDraft(`reply:${postId}`);
    setText(saved);
    textRef.current = saved;
    setEditSession(null);
    editSessionRef.current = null;
    setLastInsertedNote(null);
    setPreview(false);
    setStickerOpen(false);
  }, [postId]);

  useEffect(() => flushPendingDraft, []);

  // Apply quote-reply or edit-comment context while preserving active edit sessions
  useEffect(() => {
    if (!contextTarget) return;
    const applied = applyComposerTarget(
      { content: textRef.current, editSession: editSessionRef.current },
      contextTarget,
      postId,
      commentsPerPage
    );
    setEditSession(applied.editSession);
    editSessionRef.current = applied.editSession;
    setText(applied.content);
    textRef.current = applied.content;
    setLastInsertedNote(applied.insertedIntoEditLabel);
    if (applied.insertedIntoEditLabel && applied.editSession) {
      onToastRef.current(
        `正在编辑 #${applied.editSession.floorIndex} 楼 · ${applied.insertedIntoEditLabel}`,
        'default'
      );
    }
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      }
    });
  }, [contextTarget, postId, commentsPerPage]);

  const updateText = (val: string) => {
    setText(val);
    if (!editSessionRef.current) {
      onDraftStateChange(postId, Boolean(val.trim()));
      pendingDraftRef.current = { key: draftKey, val };
      if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = window.setTimeout(() => {
        draftTimerRef.current = null;
        if (pendingDraftRef.current) {
          const { key, val: latest } = pendingDraftRef.current;
          pendingDraftRef.current = null;
          saveDraft(key, latest);
        }
      }, 350);
    }
  };

  const insertSnippet = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      updateText(text ? `${text}\n${snippet}` : snippet);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const next = `${text.slice(0, start)}${snippet}${text.slice(end)}`;
    updateText(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleUploadFiles = async (files: File[]) => {
    if (files.length === 0 || uploading) return;
    setUploading(true);
    try {
      for (const file of files) {
        const res = await uploadToNodeImage(file, settings, (key) =>
          onUpdateSettings({ nodeImageApiKey: key })
        );
        const token = settings.nodeImageFormat === 'direct' ? res.directUrl : res.markdown;
        insertSnippet(`${token}\n`);
      }
      onToast(`已上传 ${files.length} 张图片`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '图片上传失败', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    const content = text.trim();
    if (!content || sending || locked || !loggedIn) return;
    const activeEdit = editSessionRef.current;
    setSending(true);
    try {
      const res = activeEdit
        ? await apiEditComment({
            postId,
            commentId: activeEdit.commentId,
            content,
          })
        : await apiNewComment(postId, content);

      if (res.success) {
        if (activeEdit) {
          setEditSession(null);
          editSessionRef.current = null;
          setLastInsertedNote(null);
          const restored = loadDraft(draftKey);
          setText(restored);
          textRef.current = restored;
        } else {
          if (draftTimerRef.current !== null) {
            window.clearTimeout(draftTimerRef.current);
            draftTimerRef.current = null;
          }
          pendingDraftRef.current = null;
          clearDraft(draftKey);
          onDraftStateChange(postId, false);
          setText('');
          textRef.current = '';
        }
        setPreview(false);
        onClearContext();
        onToast(activeEdit ? '评论已更新' : '回复已发布', 'success');
        onSubmitted(activeEdit ? 'edit' : 'new', activeEdit?.floorIndex);
      } else {
        onToast(res.message || '发送失败', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '发送失败', 'error');
    } finally {
      setSending(false);
    }
  };

  const activeContextLabel = editSession
    ? lastInsertedNote
      ? `正在编辑 #${editSession.floorIndex} 楼 · ${lastInsertedNote}`
      : `正在编辑 #${editSession.floorIndex} 楼（可点引用/回复插入，保存仍修改原楼层）`
    : contextTarget
      ? contextTarget.mode === 'quote'
        ? `引用 @${contextTarget.authorName} · #${contextTarget.floorIndex}F`
        : `回复 @${contextTarget.authorName} · #${contextTarget.floorIndex}F`
      : null;

  return (
    <div className="ns-claude-code-composer-dock">
      <div className="ns-claude-code-composer-card">
        {activeContextLabel && (
          <div className="ns-claude-code-context-chip">
            <span>{activeContextLabel}</span>
            <button
              type="button"
              style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
              aria-label={editSession ? '取消编辑' : '取消上下文'}
              onClick={() => {
                if (editSession) {
                  setEditSession(null);
                  editSessionRef.current = null;
                  setLastInsertedNote(null);
                  const restored = loadDraft(draftKey);
                  setText(restored);
                  textRef.current = restored;
                }
                onClearContext();
              }}
            >
              <IconClose size={12} />
            </button>
          </div>
        )}

        {preview && text.trim() && (
          <div
            className="ns-claude-code-composer-preview ns-prose"
            dangerouslySetInnerHTML={{ __html: renderBasicMarkdown(text) }}
          />
        )}

        <textarea
          ref={textareaRef}
          className="ns-claude-code-composer-input"
          rows={1}
          disabled={locked || !loggedIn || sending}
          value={text}
          placeholder={
            !loggedIn
              ? '请先登录 NodeSeek 后参与讨论…'
              : locked
                ? '本帖已锁定，暂不支持回复'
                : '输入回复内容，支持 Markdown、直接粘贴传图… (⌘↵ / Ctrl+↵ 发送)'
          }
          onInput={(e) => updateText((e.target as HTMLTextAreaElement).value)}
          onPaste={(e) => {
            const imgs = extractImagesFromDataTransfer(e.clipboardData);
            if (imgs.length > 0) {
              e.preventDefault();
              void handleUploadFiles(imgs);
            }
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              void handleSubmit();
            }
          }}
        />

        <div className="ns-claude-code-composer-bar">
          <div className="ns-claude-code-composer-tools">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                const list = Array.from((e.target as HTMLInputElement).files || []);
                if (list.length > 0) void handleUploadFiles(list);
                (e.target as HTMLInputElement).value = '';
              }}
            />
            <button
              type="button"
              className="ns-claude-code-btn is-ghost is-sm"
              disabled={!loggedIn || locked || uploading}
              title="上传图片 (NodeImage)"
              onClick={() => fileInputRef.current?.click()}
            >
              <IconImage size={14} />
              <span>{uploading ? '上传中…' : '图片'}</span>
            </button>

            <button
              type="button"
              className={`ns-claude-code-btn is-ghost is-sm${stickerOpen ? ' is-active' : ''}`}
              disabled={!loggedIn || locked}
              title="插入表情（官方 / 主题 / 自定义）"
              onClick={() => setStickerOpen((v) => !v)}
            >
              <IconSmile size={14} />
              <span>表情</span>
            </button>

            <button
              type="button"
              className={`ns-claude-code-btn is-ghost is-sm${preview ? ' is-active' : ''}`}
              disabled={!text.trim()}
              onClick={() => setPreview((v) => !v)}
            >
              {preview ? '编辑' : '预览'}
            </button>

            <MarkdownToolbar onInsert={insertSnippet} disabled={!loggedIn || locked || sending} />

            {stickerOpen && (
              <StickerPicker
                settings={settings}
                variant="popover"
                popoverAlign="left"
                onSelect={(md) => insertSnippet(md)}
                onSaveNodeImageKey={(key) => onUpdateSettings({ nodeImageApiKey: key })}
                onToast={(msg, tone) =>
                  onToast(msg, tone === 'warning' ? 'default' : tone)
                }
                onClose={() => setStickerOpen(false)}
              />
            )}
          </div>

          <div className="ns-claude-code-composer-submit">
            {loggedIn && !locked && (
              <span className="ns-claude-code-composer-hint">
                {editSession ? '保存修改 · ⌘↵' : '⌘↵'}
              </span>
            )}
            <button
              type="button"
              className="ns-claude-code-send-btn"
              title={sending ? '发送中…' : editSession ? '保存修改 (⌘↵)' : '发送回复 (⌘↵)'}
              aria-label={editSession ? '保存修改' : '发送回复'}
              disabled={!loggedIn || locked || sending || !text.trim()}
              onClick={() => void handleSubmit()}
            >
              <IconSend size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function buildQuoteTarget(
  comment: NsCommentItem,
  mode: 'reply' | 'quote' = 'reply'
): ReplyContextTarget {
  return {
    mode,
    floorIndex: comment.floorIndex,
    commentId: comment.commentId,
    authorName: comment.poster.name,
    snippet: mode === 'quote' ? (comment.markdown || '').trim().slice(0, 140) : undefined,
  };
}
