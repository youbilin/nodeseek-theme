import { useRef, useState } from 'preact/hooks';
import type { ThemeBaseSettings } from '../types/nodeseek';
import { useStickers } from '../hooks/useStickers';
import {
  DEFAULT_ENABLED_THEME_STICKER_GROUPS,
  themeStickerFallbackUrl,
  themeStickerPreviewUrl,
} from '../services/stickers';
import '../styles/stickers.css';

export interface StickerSettingsSectionProps {
  settings: ThemeBaseSettings;
  onUpdateSettings: (patch: Partial<ThemeBaseSettings>) => void;
  onToast?: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function StickerSettingsSection({
  settings,
  onUpdateSettings,
  onToast,
}: StickerSettingsSectionProps) {
  const {
    allThemeGroups,
    customStickers,
    addFromText,
    addFromFiles,
    syncLocalItem,
    remove,
    pin,
    clearAll,
    exportJson,
    importJson,
  } = useStickers({
    settings,
    onSaveNodeImageKey: (key) => onUpdateSettings({ nodeImageApiKey: key }),
  });

  const [batchText, setBatchText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [showJsonImport, setShowJsonImport] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const enabledSet = new Set(
    Array.isArray(settings.enabledThemeStickerGroups)
      ? settings.enabledThemeStickerGroups
      : DEFAULT_ENABLED_THEME_STICKER_GROUPS
  );

  const toggleGroup = (groupId: string) => {
    const next = new Set(enabledSet);
    if (next.has(groupId)) next.delete(groupId);
    else next.add(groupId);
    onUpdateSettings({ enabledThemeStickerGroups: Array.from(next) });
  };

  const handleBatchAdd = () => {
    const raw = batchText.trim();
    if (!raw) return;
    const { added } = addFromText(raw);
    if (added > 0) {
      setBatchText('');
      onToast?.(`已导入 ${added} 个自定义表情`, 'success');
    } else {
      onToast?.('未找到可添加的新图片链接', 'warning');
    }
  };

  const handleFiles = async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/'));
    if (imgs.length === 0 || uploading) return;
    setUploading(true);
    try {
      const res = await addFromFiles(imgs, { allowLocalFallback: false });
      if (res.uploadedCount > 0 && res.errors.length === 0) {
        const dedupSuffix =
          res.deduplicatedCount > 0 ? `（跳过 ${res.deduplicatedCount} 张重复）` : '';
        onToast?.(`已直传 ${res.uploadedCount} 个自定义表情至 NodeImage${dedupSuffix}`, 'success');
      } else if (res.deduplicatedCount > 0 && res.uploadedCount === 0 && res.errors.length === 0) {
        onToast?.(`检测到 ${res.deduplicatedCount} 张相同表情已存在，已自动去重`, 'default');
      } else if (res.uploadedCount > 0 && res.errors.length > 0) {
        onToast?.(
          `成功上传 ${res.uploadedCount} 个，失败 ${res.errors.length} 个：${res.errors[0]}`,
          'warning'
        );
      } else if (res.errors.length > 0) {
        onToast?.(`上传 NodeImage 失败：${res.errors[0]}`, 'error');
      }
    } finally {
      setUploading(false);
    }
  };

  const handleExport = async () => {
    const json = exportJson();
    try {
      await navigator.clipboard.writeText(json);
      onToast?.(`已复制 ${customStickers.length} 个自定义表情 JSON 到剪贴板`, 'success');
    } catch {
      setShowJsonImport(true);
      setJsonInput(json);
      onToast?.('请在下方文本框中复制 JSON', 'default');
    }
  };

  const handleImportJson = () => {
    try {
      const { added } = importJson(jsonInput);
      if (added > 0) {
        setJsonInput('');
        setShowJsonImport(false);
        onToast?.(`已导入 ${added} 个自定义表情`, 'success');
      } else {
        onToast?.('没有发现新的有效表情条目', 'warning');
      }
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : '导入失败', 'error');
    }
  };

  return (
    <div class="ns-spk-settings">
      {/* 1. Theme Official Sticker Pack Checkboxes */}
      <div>
        <div class="ns-spk-hint" style={{ marginBottom: '6px' }}>
          勾选需要在当前主题表情面板中显示的内置表情包：
        </div>
        <div class="ns-spk-pack-list">
          {allThemeGroups.map((group) => {
            const checked = enabledSet.has(group.id);
            const coverSrc = themeStickerPreviewUrl(group, group.coverFile);
            const fallbackSrc = themeStickerFallbackUrl(group, group.coverFile);
            return (
              <label
                key={group.id}
                class={`ns-spk-pack-card${checked ? ' is-checked' : ''}`}
              >
                <div class="ns-spk-pack-left">
                  <img
                    src={coverSrc}
                    alt={group.name}
                    class="ns-spk-pack-thumb"
                    loading="lazy"
                    onError={(e) => {
                      const img = e.currentTarget as HTMLImageElement;
                      if (!img.dataset.nsFallbackTried && fallbackSrc && img.src !== fallbackSrc) {
                        img.dataset.nsFallbackTried = '1';
                        img.src = fallbackSrc;
                      }
                    }}
                  />
                  <div>
                    <div class="ns-spk-pack-title">
                      <span>{group.name}</span>
                      <span class="ns-spk-tab-badge">{group.files.length} 张</span>
                    </div>
                    <div class="ns-spk-pack-desc">{group.description}</div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  class="ns-spk-checkbox"
                  checked={checked}
                  aria-label={`显示内置表情包 ${group.name}`}
                  onChange={() => toggleGroup(group.id)}
                />
              </label>
            );
          })}
        </div>
      </div>

      {/* 2. Custom Stickers Manager */}
      <div class="ns-spk-custom-bar">
        <div class="ns-spk-custom-row" style={{ justifyContent: 'space-between' }}>
          <strong style={{ fontSize: '13px' }}>
            自定义表情（已保存 {customStickers.length} 个）
          </strong>
          <div class="ns-spk-custom-row">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                const input = e.currentTarget as HTMLInputElement;
                const files = input.files ? Array.from(input.files) : [];
                input.value = '';
                if (files.length > 0) void handleFiles(files);
              }}
            />
            <button
              type="button"
              class="ns-spk-btn is-primary"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              {uploading ? '上传中…' : '选择本地图片'}
            </button>
            <button type="button" class="ns-spk-btn" onClick={() => void handleExport()}>
              导出 JSON
            </button>
            <button
              type="button"
              class="ns-spk-btn"
              onClick={() => setShowJsonImport((v) => !v)}
            >
              {showJsonImport ? '收起 JSON' : '导入 JSON'}
            </button>
            {customStickers.length > 0 && (
              <button
                type="button"
                class="ns-spk-btn is-danger"
                onClick={() => {
                  if (confirm(`确认清空全部 ${customStickers.length} 个自定义表情？`)) {
                    clearAll();
                    onToast?.('已清空自定义表情', 'default');
                  }
                }}
              >
                清空
              </button>
            )}
          </div>
        </div>

        <textarea
          class="ns-spk-textarea"
          placeholder="每行一条图片直链、Markdown（![名称](https://...)）或 名称|https://..."
          value={batchText}
          onInput={(e) => setBatchText((e.target as HTMLTextAreaElement).value)}
        />
        <div class="ns-spk-custom-row" style={{ justifyContent: 'space-between' }}>
          <span class="ns-spk-hint">
            本地选图会优先上传到 NodeImage 获得公网直链；未配置图床时自动存为本地调试表情
          </span>
          <button
            type="button"
            class="ns-spk-btn is-primary"
            disabled={!batchText.trim()}
            onClick={handleBatchAdd}
          >
            批量添加链接
          </button>
        </div>

        {showJsonImport && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
            <textarea
              class="ns-spk-textarea"
              placeholder='粘贴自定义表情 JSON 数组，如 [{"name":"可爱","url":"https://..."}]'
              value={jsonInput}
              onInput={(e) => setJsonInput((e.target as HTMLTextAreaElement).value)}
            />
            <div class="ns-spk-custom-row" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                class="ns-spk-btn is-primary"
                disabled={!jsonInput.trim()}
                onClick={handleImportJson}
              >
                确认导入 JSON
              </button>
            </div>
          </div>
        )}

        {customStickers.length > 0 && (
          <div class="ns-spk-settings-grid">
            {customStickers.map((item) => (
              <div key={item.id} class="ns-spk-cell-wrap">
                <div
                  class="ns-spk-cell"
                  style={{ minHeight: '76px', background: 'var(--spk-bg)', cursor: 'default' }}
                  title={item.localOnly ? `${item.name}（本地预览）` : `${item.name}\n${item.url}`}
                >
                  <img
                    src={item.url}
                    alt={item.name}
                    loading="lazy"
                    decoding="async"
                    style={{ maxWidth: '64px', maxHeight: '64px', borderRadius: '6px' }}
                  />
                </div>
                {item.localOnly && <span class="ns-spk-local-pill">本地</span>}
                <div class="ns-spk-cell-actions">
                  {item.localOnly && (
                    <button
                      type="button"
                      class="ns-spk-mini-act is-sync"
                      title="上传至 NodeImage 图床"
                      disabled={syncingId === item.id}
                      onClick={async () => {
                        setSyncingId(item.id);
                        try {
                          await syncLocalItem(item);
                          onToast?.(`「${item.name}」已上传至 NodeImage`, 'success');
                        } catch (err) {
                          onToast?.(
                            err instanceof Error ? err.message : '上传 NodeImage 失败',
                            'error'
                          );
                        } finally {
                          setSyncingId(null);
                        }
                      }}
                    >
                      ↑
                    </button>
                  )}
                  <button
                    type="button"
                    class="ns-spk-mini-act"
                    title="置顶"
                    onClick={() => pin(item.id)}
                  >
                    ★
                  </button>
                  <button
                    type="button"
                    class="ns-spk-mini-act is-danger"
                    title="删除"
                    onClick={() => remove(item.id)}
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
