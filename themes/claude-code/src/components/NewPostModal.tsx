import { useEffect, useRef, useState } from 'preact/hooks';
import { MarkdownToolbar } from '@ns-shared/components/MarkdownToolbar';
import { StickerPicker } from '@ns-shared/components/StickerPicker';
import type { AppleUiSettings, NsCategory } from '@ns-shared/types/nodeseek';
import {
  apiEditDiscussion,
  apiNewDiscussion,
  renderBasicMarkdown,
} from '@ns-shared/services/nodeseek-api';
import { extractImagesFromDataTransfer, uploadToNodeImage } from '@ns-shared/services/nodeimage';
import { DEFAULT_CATEGORIES } from '@ns-shared/utils/categories';
import { IconClose, IconImage, IconSmile } from './Icons';

export interface EditPostPayload {
  postId: number;
  title: string;
  content: string;
  category: string;
  rank: number;
}

export interface NewPostModalProps {
  open: boolean;
  categories: NsCategory[];
  settings: AppleUiSettings;
  editPayload: EditPostPayload | null;
  onUpdateSettings: (patch: Partial<AppleUiSettings>) => void;
  onClose: () => void;
  onSuccess: (postId?: number) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error') => void;
}

export function NewPostModal(props: NewPostModalProps) {
  const { open, categories, settings, editPayload, onUpdateSettings, onClose, onSuccess, onToast } = props;

  const listCats = (categories.length > 0 ? categories : DEFAULT_CATEGORIES).filter((c) => !c.adminOnly);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('daily');
  const [rank, setRank] = useState(0);
  const [content, setContent] = useState('');
  const [preview, setPreview] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    if (editPayload) {
      setTitle(editPayload.title);
      setCategory(editPayload.category || 'daily');
      setRank(editPayload.rank || 0);
      setContent(editPayload.content);
    } else {
      setTitle('');
      setCategory('daily');
      setRank(0);
      setContent('');
    }
    setPreview(false);
    setShowStickers(false);
  }, [open, editPayload]);

  if (!open) return null;

  const insertSnippet = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setContent((prev) => `${prev}${snippet}`);
      return;
    }
    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    const next = `${content.slice(0, start)}${snippet}${content.slice(end)}`;
    setContent(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleUpload = async (files: File[]) => {
    if (files.length === 0 || uploading) return;
    setUploading(true);
    try {
      for (const file of files) {
        const res = await uploadToNodeImage(file, settings, (key) =>
          onUpdateSettings({ nodeImageApiKey: key })
        );
        const token = settings.nodeImageFormat === 'direct' ? res.directUrl : res.markdown;
        setContent((prev) => `${prev}${prev ? '\n' : ''}${token}\n`);
      }
      onToast('图片已插入正文', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '上传失败', 'error');
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    if (!title.trim() || !content.trim() || submitting) return;
    setSubmitting(true);
    try {
      if (editPayload) {
        const res = await apiEditDiscussion({
          postId: editPayload.postId,
          title: title.trim(),
          content: content.trim(),
          rank,
        });
        if (res.success) {
          onToast('主帖已更新', 'success');
          onClose();
          onSuccess(editPayload.postId);
        } else {
          onToast(res.message || '更新失败', 'error');
        }
      } else {
        const res = await apiNewDiscussion({
          title: title.trim(),
          content: content.trim(),
          category,
          rank,
        });
        if (res.success) {
          onToast('讨论已发布', 'success');
          const m = /\/post-(\d+)/.exec(res.redirect || '');
          onClose();
          onSuccess(m ? parseInt(m[1], 10) : undefined);
        } else {
          onToast(res.message || '发帖失败', 'error');
        }
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '提交失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="ns-claude-code-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ns-claude-code-modal is-wide" role="dialog" aria-label={editPayload ? '编辑主帖' : '发布新讨论'}>
        <div className="ns-claude-code-modal-head">
          <h2 className="ns-claude-code-modal-title">{editPayload ? '编辑讨论' : '新讨论'}</h2>
          <button type="button" className="ns-claude-code-btn is-ghost is-icon" onClick={onClose}>
            <IconClose size={15} />
          </button>
        </div>

        <div className="ns-claude-code-modal-body">
          <div className="ns-claude-code-field">
            <label className="ns-claude-code-label">标题</label>
            <input
              type="text"
              className="ns-claude-code-input"
              placeholder="清晰简洁的讨论标题…"
              value={title}
              onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
            />
          </div>

          <div className="ns-claude-code-row-grid">
            {!editPayload && (
              <div className="ns-claude-code-field">
                <label className="ns-claude-code-label">版块</label>
                <select
                  className="ns-claude-code-select"
                  value={category}
                  onChange={(e) => setCategory((e.target as HTMLSelectElement).value)}
                >
                  {listCats.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.cn_text}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="ns-claude-code-field">
              <label className="ns-claude-code-label">阅读权限</label>
              <select
                className="ns-claude-code-select"
                value={rank}
                onChange={(e) => setRank(Number((e.target as HTMLSelectElement).value))}
              >
                <option value={0}>公开（所有人可见）</option>
                <option value={1}>Lv1+</option>
                <option value={2}>Lv2+</option>
                <option value={3}>Lv3+</option>
                <option value={4}>Lv4+</option>
                <option value={5}>Lv5+</option>
                <option value={6}>Lv6+</option>
                <option value={255}>仅自己可见（私有）</option>
              </select>
            </div>
          </div>

          <div className="ns-claude-code-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label className="ns-claude-code-label" style={{ margin: 0 }}>
                正文（支持 Markdown、粘贴传图）
              </label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  multiple
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const list = Array.from((e.target as HTMLInputElement).files || []);
                    if (list.length > 0) void handleUpload(list);
                    (e.target as HTMLInputElement).value = '';
                  }}
                />
                <button
                  type="button"
                  className="ns-claude-code-btn is-sm"
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                >
                  <IconImage size={13} />
                  <span>{uploading ? '上传中…' : '插图'}</span>
                </button>
                <button
                  type="button"
                  className={`ns-claude-code-btn is-sm${showStickers ? ' is-active' : ''}`}
                  onClick={() => setShowStickers((v) => !v)}
                >
                  <IconSmile size={13} />
                  <span>表情</span>
                </button>
                <button
                  type="button"
                  className={`ns-claude-code-btn is-sm${preview ? ' is-active' : ''}`}
                  onClick={() => setPreview((v) => !v)}
                >
                  {preview ? '返回编辑' : '预览'}
                </button>
                <MarkdownToolbar onInsert={insertSnippet} disabled={uploading} />
              </div>
            </div>

            {preview ? (
              <div
                className="ns-prose"
                style={{
                  minHeight: 180,
                  padding: 12,
                  borderRadius: 10,
                  border: '1px solid var(--cc-border)',
                  background: 'var(--cc-canvas)',
                }}
                dangerouslySetInnerHTML={{ __html: renderBasicMarkdown(content) }}
              />
            ) : (
              <textarea
                ref={textareaRef}
                className="ns-claude-code-textarea"
                placeholder="写下你的想法、测评或交易信息…"
                value={content}
                onInput={(e) => setContent((e.target as HTMLTextAreaElement).value)}
                onPaste={(e) => {
                  const imgs = extractImagesFromDataTransfer(e.clipboardData);
                  if (imgs.length > 0) {
                    e.preventDefault();
                    void handleUpload(imgs);
                  }
                }}
              />
            )}

            {showStickers && (
              <StickerPicker
                settings={settings}
                onSelect={insertSnippet}
                onSaveNodeImageKey={(key) => onUpdateSettings({ nodeImageApiKey: key })}
                onToast={(msg, tone) => onToast(msg, tone === 'warning' ? 'default' : tone)}
                onClose={() => setShowStickers(false)}
              />
            )}
          </div>
        </div>

        <div className="ns-claude-code-modal-foot">
          <button type="button" className="ns-claude-code-btn" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="ns-claude-code-btn is-primary"
            disabled={submitting || !title.trim() || !content.trim()}
            onClick={() => void submit()}
          >
            {submitting ? '提交中…' : editPayload ? '保存修改' : '发布讨论'}
          </button>
        </div>
      </div>
    </div>
  );
}
