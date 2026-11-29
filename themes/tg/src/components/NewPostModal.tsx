import { useEffect, useRef, useState } from 'preact/hooks';
import type {
  AppleUiSettings,
  NsCategory,
  NsCommentItem,
  NsPostDetail,
  NsUser,
} from '@ns-shared/types/nodeseek';
import {
  STICKER_GROUPS,
  apiEditDiscussion,
  apiNewDiscussion,
  renderBasicMarkdown,
  stickerMarkdown,
  stickerPreviewUrl,
} from '@ns-shared/services/nodeseek-api';
import { extractImagesFromDataTransfer, uploadToNodeImage } from '@ns-shared/services/nodeimage';
import { clearDraft, loadDraft, saveDraft } from '@ns-shared/services/storage';
import { enhanceRichProse } from '@ns-shared/utils/rich-render';
import { IconClose, IconImage, IconSend, IconSmile } from './Icons';

export interface EditDiscussionPayload {
  post: NsPostDetail;
  opComment: NsCommentItem;
}

interface NewPostModalProps {
  open: boolean;
  editData: EditDiscussionPayload | null;
  categories: NsCategory[];
  user: NsUser | null;
  defaultCategory?: string;
  settings: AppleUiSettings;
  onClose: () => void;
  onSuccess: (postId?: number) => void;
  onSaveNodeImageKey: (key: string) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function NewPostModal({
  open,
  editData,
  categories,
  user,
  defaultCategory,
  settings,
  onClose,
  onSuccess,
  onSaveNodeImageKey,
  onToast,
}: NewPostModalProps) {
  const isEdit = Boolean(editData);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('daily');
  const [rank, setRank] = useState(0);
  const [viewMode, setViewMode] = useState<'write' | 'preview' | 'split'>('write');
  const [showStickers, setShowStickers] = useState(false);
  const [stickerGroupIdx, setStickerGroupIdx] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const backdropMouseDownRef = useRef(false);
  const focusTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open || viewMode === 'write' || !previewRef.current) return;
    const t = window.setTimeout(() => {
      if (previewRef.current) {
        enhanceRichProse(previewRef.current, { autoFoldLongCode: false, onToast });
      }
    }, viewMode === 'split' ? 120 : 0);
    return () => window.clearTimeout(t);
  }, [open, viewMode, content, onToast]);

  const usableCats = categories.filter((c) => !c.adminOnly || user?.isAdmin);

  useEffect(() => {
    if (!open) return;
    if (editData) {
      setTitle(editData.post.title);
      setContent(editData.opComment.markdown || '');
      setCategory(editData.post.category || 'daily');
      setRank(editData.post.rank || 0);
    } else {
      setTitle(loadDraft('new-discussion:title'));
      setContent(loadDraft('new-discussion:body'));
      const validDefault =
        defaultCategory &&
        defaultCategory !== 'all' &&
        defaultCategory !== 'hot' &&
        defaultCategory !== 'lottery' &&
        defaultCategory !== 'award' &&
        defaultCategory !== 'search'
          ? defaultCategory
          : 'daily';
      setCategory(validDefault);
      setRank(0);
    }
    setViewMode('write');
    setShowStickers(false);
  }, [open, editData, defaultCategory]);

  useEffect(() => {
    if (!open || isEdit) return;
    const t = setTimeout(() => {
      saveDraft('new-discussion:title', title);
      saveDraft('new-discussion:body', content);
    }, 350);
    return () => clearTimeout(t);
  }, [open, isEdit, title, content]);

  if (!open) return null;

  const maxRank = user?.rank ?? 0;
  const rankOptions = [
    { num: 0, text: '公开' },
    ...Array.from({ length: maxRank }, (_, i) => ({ num: i + 1, text: `Lv${i + 1}` })),
    { num: 255, text: '私有' },
  ];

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
    setUploading(true);
    for (const file of files) {
      const placeholder = `\n![正在上传 ${file.name || '图片'} 到 NodeImage...]()\n`;
      setContent((prev) => prev + placeholder);
      try {
        const res = await uploadToNodeImage(file, settings, onSaveNodeImageKey);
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

  const handleSubmit = async () => {
    if (submitting || uploading) return;
    if (!title.trim()) {
      onToast('请输入帖子标题', 'warning');
      return;
    }
    if (!content.trim()) {
      onToast('请输入帖子内容', 'warning');
      return;
    }
    if (!isEdit && category === 'inside') {
      if (!confirm('发内版需要收取 5 鸡腿手续费，是否继续？')) return;
    }
    if (isEdit && rank === 255 && editData!.post.rank !== 255) {
      if (!confirm('公开帖子设为私有需要收取 10 鸡腿手续费，是否继续？')) return;
    }

    setSubmitting(true);
    try {
      if (isEdit && editData) {
        const res = await apiEditDiscussion({
          postId: editData.post.postId,
          title: title.trim(),
          content,
          rank,
        });
        if (res.success) {
          onToast('帖子修改成功', 'success');
          onSuccess(editData.post.postId);
          onClose();
        } else {
          onToast(res.message || '修改失败', 'error');
        }
      } else {
        const res = await apiNewDiscussion({
          title: title.trim(),
          content,
          category,
          rank,
        });
        if (res.success) {
          clearDraft('new-discussion:title');
          clearDraft('new-discussion:body');
          onToast('发布成功', 'success');
          const m = /\/post-(\d+)-/.exec(res.redirect || '');
          onSuccess(m ? parseInt(m[1], 10) : undefined);
          onClose();
        } else {
          onToast(res.message || '发布失败', 'error');
        }
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '提交失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const activeStickerGroup = STICKER_GROUPS[stickerGroupIdx] || STICKER_GROUPS[0];

  return (
    <div
      class="ns-modal-layer"
      onMouseDown={(e) => {
        backdropMouseDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropMouseDownRef.current && e.target === e.currentTarget) {
          onClose();
        }
        backdropMouseDownRef.current = false;
      }}
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? '编辑帖子' : '发布新帖'}
    >
      <div
        class="ns-modal-card is-wide"
        style={{ maxHeight: '86vh' }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const imgs = extractImagesFromDataTransfer(e.dataTransfer);
          if (imgs.length > 0) {
            e.preventDefault();
            void handleUploadFiles(imgs);
          }
        }}
      >
        {/* Header */}
        <div class="ns-sheet-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button type="button" class="ns-icon-btn" onClick={onClose} aria-label="关闭">
              <IconClose size={17} />
            </button>
            <strong style={{ fontSize: '15px', fontWeight: 600 }}>
              {isEdit ? '编辑主题帖' : '发布新讨论'}
            </strong>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div class="ns-seg-inline">
              {(
                [
                  { id: 'write', label: '编辑' },
                  { id: 'split', label: '对照' },
                  { id: 'preview', label: '预览' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  class={`ns-seg-inline-btn${viewMode === m.id ? ' is-active' : ''}`}
                  onClick={() => setViewMode(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              class="ns-btn ns-btn-primary ns-btn-sm"
              disabled={submitting || uploading}
              onClick={() => void handleSubmit()}
            >
              <IconSend size={13} />
              <span>{submitting ? '提交中…' : isEdit ? '保存更改' : '发布帖子'}</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: '16px 20px', gap: '12px', overflowY: 'auto' }}>
          <input
            type="text"
            value={title}
            placeholder="输入清晰简洁的标题…"
            onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
            style={{
              width: '100%',
              border: 'none',
              outline: 'none',
              background: 'transparent',
              fontSize: '20px',
              fontWeight: 700,
              letterSpacing: '-0.02em',
              padding: '4px 0 8px',
              borderBottom: '0.5px solid var(--ns-border-hairline)',
            }}
          />

          {/* Category & Rank Permission */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
            {!isEdit && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                <span style={{ fontSize: '12px', color: 'var(--ns-text-tertiary)' }}>版块</span>
                {usableCats.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    class={`ns-chip-btn${category === c.key ? ' is-active' : ''}`}
                    style={{ height: '26px', fontSize: '12px', padding: '0 10px' }}
                    onClick={() => setCategory(c.key)}
                  >
                    {c.cn_text}
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '12px', color: 'var(--ns-text-tertiary)' }}>阅读限制</span>
              <select
                class="ns-input"
                style={{ height: '28px', padding: '0 10px', fontSize: '12.5px' }}
                value={rank}
                onChange={(e) => setRank(parseInt((e.target as HTMLSelectElement).value, 10))}
              >
                {rankOptions.map((r) => (
                  <option key={r.num} value={r.num}>
                    {r.text}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Editor / Preview Area */}
          <div
            style={{
              flex: 1,
              minHeight: '280px',
              display: 'grid',
              gridTemplateColumns: viewMode === 'split' ? '1fr 1fr' : '1fr',
              gap: '12px',
            }}
          >
            {viewMode !== 'preview' && (
              <textarea
                ref={textareaRef}
                value={content}
                placeholder="支持 Markdown 语法；直接 Ctrl+V 粘贴或拖拽图片将自动上传到 NodeImage 图床…"
                onInput={(e) => setContent((e.target as HTMLTextAreaElement).value)}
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
                style={{
                  width: '100%',
                  minHeight: '280px',
                  padding: '12px 14px',
                  borderRadius: '12px',
                  border: '0.5px solid var(--ns-border-subtle)',
                  background: 'var(--ns-bg-surface)',
                  fontSize: '14.5px',
                  lineHeight: 1.65,
                  resize: 'vertical',
                  outline: 'none',
                }}
              />
            )}

            {viewMode !== 'write' && (
              <div
                ref={previewRef}
                class="ns-prose"
                style={{
                  minHeight: '280px',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  border: '0.5px solid var(--ns-border-hairline)',
                  background: 'var(--ns-bg-elevated)',
                  overflowY: 'auto',
                }}
                dangerouslySetInnerHTML={{
                  __html: content.trim()
                    ? renderBasicMarkdown(content)
                    : '<p style="color:var(--ns-text-tertiary)">实时预览区域（支持 Markdown、:::: tabs 分页与 ANSI 彩色测评报告）</p>',
                }}
              />
            )}
          </div>

          {/* Toolbar */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                class="ns-btn ns-btn-secondary ns-btn-sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
              >
                <IconImage size={14} />
                <span>{uploading ? '上传中…' : '上传图片'}</span>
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
                class={`ns-btn ns-btn-secondary ns-btn-sm${showStickers ? ' is-active' : ''}`}
                onClick={() => setShowStickers((v) => !v)}
              >
                <IconSmile size={14} />
                <span>表情</span>
              </button>
              <button
                type="button"
                class="ns-chip-btn"
                style={{ height: '28px', fontSize: '12px' }}
                onClick={() => insertAtCursor('**加粗文字**')}
                title="插入加粗"
              >
                <strong>B</strong>
              </button>
              <button
                type="button"
                class="ns-chip-btn"
                style={{ height: '28px', fontSize: '12px' }}
                onClick={() => insertAtCursor('\n```\n代码内容\n```\n')}
                title="插入代码块"
              >
                代码块
              </button>
              <button
                type="button"
                class="ns-chip-btn"
                style={{ height: '28px', fontSize: '12px' }}
                onClick={() => insertAtCursor('\n> 引用内容\n')}
                title="插入引用"
              >
                引用
              </button>
              <button
                type="button"
                class="ns-chip-btn"
                style={{ height: '28px', fontSize: '12px' }}
                onClick={() => insertAtCursor('[链接文字](https://)')}
                title="插入链接"
              >
                链接
              </button>
            </div>

            <span style={{ fontSize: '12px', color: 'var(--ns-text-tertiary)' }}>
              草稿自动保存 · ⌘/Ctrl + Enter 发布
            </span>
          </div>

          {showStickers && (
            <div class="ns-sticker-panel" style={{ marginTop: 0 }}>
              <div class="ns-sticker-tabs">
                {STICKER_GROUPS.map((g, idx) => (
                  <button
                    key={g.group}
                    type="button"
                    class={`ns-chip-btn${idx === stickerGroupIdx ? ' is-active' : ''}`}
                    style={{ height: '25px', fontSize: '12px' }}
                    onClick={() => setStickerGroupIdx(idx)}
                  >
                    {g.cn_text}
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
                        <video src={url} muted loop playsInline width={52} height={52} />
                      ) : (
                        <img src={url} alt={md} loading="lazy" decoding="async" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
