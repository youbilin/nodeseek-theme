import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { CustomStickerItem, ThemeBaseSettings } from '../types/nodeseek';
import { useStickers } from '../hooks/useStickers';
import {
  customStickerMarkdown,
  stickerMarkdown,
  stickerPreviewUrl,
  themeStickerFallbackUrl,
  themeStickerMarkdown,
  themeStickerPreviewUrl,
} from '../services/stickers';
import '../styles/stickers.css';

export interface StickerPickerProps {
  settings: ThemeBaseSettings;
  onSelect: (markdown: string) => void;
  onSaveNodeImageKey?: (key: string) => void;
  onToast?: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
  onClose?: () => void;
  variant?: 'inline' | 'popover';
  popoverAlign?: 'left' | 'right';
}

type TabKey =
  | `official:${string}`
  | `theme:${string}`
  | 'custom';

export function StickerPicker({
  settings,
  onSelect,
  onSaveNodeImageKey,
  onToast,
  onClose,
  variant = 'inline',
  popoverAlign = 'left',
}: StickerPickerProps) {
  const {
    officialGroups,
    enabledThemeGroups,
    customStickers,
    addFromText,
    addFromFiles,
    syncLocalItem,
    remove,
    pin,
  } = useStickers({ settings, onSaveNodeImageKey });

  const tabs = useMemo(() => {
    const list: Array<{
      key: TabKey;
      label: string;
      badge?: string;
      kind: 'official' | 'theme' | 'custom';
    }> = [];
    for (const g of officialGroups) {
      list.push({ key: `official:${g.group}`, label: g.cn_text, kind: 'official' });
    }
    for (const tg of enabledThemeGroups) {
      list.push({
        key: `theme:${tg.id}`,
        label: tg.name,
        badge: '官方',
        kind: 'theme',
      });
    }
    list.push({
      key: 'custom',
      label: '自定义',
      badge: customStickers.length > 0 ? String(customStickers.length) : undefined,
      kind: 'custom',
    });
    return list;
  }, [officialGroups, enabledThemeGroups, customStickers.length]);

  const [activeTab, setActiveTab] = useState<TabKey>(() => `official:${officialGroups[0]?.group || 'ac'}`);
  const [showAddForm, setShowAddForm] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // If the currently active theme sticker group gets disabled in Settings, fall back cleanly
  useEffect(() => {
    if (!tabs.some((t) => t.key === activeTab)) {
      setActiveTab(tabs[0]?.key || 'custom');
    }
  }, [tabs, activeTab]);

  const handleAddUrl = () => {
    const raw = urlInput.trim();
    if (!raw) return;
    const { added } = addFromText(raw, nameInput.trim() || undefined);
    if (added > 0) {
      setUrlInput('');
      setNameInput('');
      onToast?.(`已添加 ${added} 个自定义表情`, 'success');
    } else {
      onToast?.('未识别到有效的新图片链接（支持 https:// 直链或 Markdown 图片）', 'warning');
    }
  };

  const handleLocalFiles = async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/'));
    if (imgs.length === 0 || uploading) return;
    setUploading(true);
    try {
      const res = await addFromFiles(imgs, {
        allowLocalFallback: true,
        customName: nameInput.trim() || undefined,
      });
      setNameInput('');
      if (res.uploadedCount > 0 && res.localCount === 0) {
        onToast?.(`已上传 ${res.uploadedCount} 个自定义表情至 NodeImage`, 'success');
      } else if (res.uploadedCount > 0 && res.localCount > 0) {
        onToast?.(
          `已上传 ${res.uploadedCount} 个至图床，另 ${res.localCount} 个已本地保存（可用于预览/调试）`,
          'warning'
        );
      } else if (res.localCount > 0) {
        onToast?.(
          `已添加 ${res.localCount} 个本地调试表情（未配置 NodeImage 时仅本地预览，配置后可一键上传图床）`,
          'warning'
        );
      } else if (res.errors.length > 0) {
        onToast?.(res.errors[0], 'error');
      }
    } finally {
      setUploading(false);
    }
  };

  const handleSelectCustom = async (item: CustomStickerItem) => {
    if (item.localOnly && item.url.startsWith('data:image/')) {
      onSelect(` ${customStickerMarkdown(item)} `);
      onToast?.(
        '已插入本地调试表情（建议点击表情右上角 ↑ 上传至 NodeImage 后公开发帖）',
        'warning'
      );
      return;
    }
    onSelect(` ${customStickerMarkdown(item)} `);
  };

  const handleSyncItem = async (item: CustomStickerItem) => {
    if (syncingId) return;
    setSyncingId(item.id);
    try {
      await syncLocalItem(item);
      onToast?.(`「${item.name}」已上传至 NodeImage 图床`, 'success');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : '上传 NodeImage 失败', 'error');
    } finally {
      setSyncingId(null);
    }
  };

  const activeOfficial = activeTab.startsWith('official:')
    ? officialGroups.find((g) => `official:${g.group}` === activeTab)
    : undefined;
  const activeThemeGroup = activeTab.startsWith('theme:')
    ? enabledThemeGroups.find((g) => `theme:${g.id}` === activeTab)
    : undefined;
  const isCustomTab = activeTab === 'custom';

  const panelClass =
    variant === 'popover'
      ? `ns-spk-panel is-popover is-align-${popoverAlign}`
      : 'ns-spk-panel';

  return (
    <div class={panelClass} role="dialog" aria-label="表情面板">
      <div class="ns-spk-head">
        <div class="ns-spk-tabs" role="tablist" aria-label="表情分类">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={tab.key === activeTab}
              class={`ns-spk-tab${tab.key === activeTab ? ' is-active' : ''}`}
              onClick={() => setActiveTab(tab.key)}
            >
              <span>{tab.label}</span>
              {tab.badge && <span class="ns-spk-tab-badge">{tab.badge}</span>}
            </button>
          ))}
        </div>

        {onClose && (
          <div class="ns-spk-head-actions">
            <button
              type="button"
              class="ns-spk-icon-btn"
              title="关闭表情面板"
              aria-label="关闭表情面板"
              onClick={onClose}
            >
              ×
            </button>
          </div>
        )}
      </div>

      {/* 1. NodeSeek Official Stickers */}
      {activeOfficial && (
        <div class="ns-spk-grid">
          {activeOfficial.files.map((file) => {
            const url = stickerPreviewUrl(activeOfficial.group, file, activeOfficial.is_video);
            const md = stickerMarkdown(activeOfficial.group, file);
            return (
              <button
                key={file}
                type="button"
                class="ns-spk-cell"
                title={md}
                onClick={() => onSelect(` ${md} `)}
              >
                {activeOfficial.is_video ? (
                  <video src={url} muted loop playsInline autoPlay width={60} height={60} />
                ) : (
                  <img src={url} alt={md} loading="lazy" decoding="async" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* 2. Theme Official Sticker Pack (e.g. 噜噜18) */}
      {activeThemeGroup && (
        <div class="ns-spk-grid is-large">
          {activeThemeGroup.files.map((file) => {
            const primaryUrl = themeStickerPreviewUrl(activeThemeGroup, file);
            const fallbackUrl = themeStickerFallbackUrl(activeThemeGroup, file);
            const md = themeStickerMarkdown(activeThemeGroup, file);
            const label = `${activeThemeGroup.name} #${file.replace(/\.[^.]+$/, '')}`;
            return (
              <button
                key={file}
                type="button"
                class="ns-spk-cell"
                title={label}
                onClick={() => onSelect(` ${md} `)}
              >
                <img
                  src={primaryUrl}
                  alt={label}
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    const img = e.currentTarget as HTMLImageElement;
                    if (!img.dataset.nsFallbackTried && fallbackUrl && img.src !== fallbackUrl) {
                      img.dataset.nsFallbackTried = '1';
                      img.src = fallbackUrl;
                    }
                  }}
                />
              </button>
            );
          })}
        </div>
      )}

      {/* 3. Custom Stickers */}
      {isCustomTab && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const files = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : [];
            if (files.length > 0) void handleLocalFiles(files);
          }}
        >
          {customStickers.length > 0 && (
            <div class="ns-spk-custom-row" style={{ justifyContent: 'space-between', marginBottom: '6px' }}>
              <span class="ns-spk-hint">点击表情插入 · 悬停可置顶、上传图床或删除</span>
              <button
                type="button"
                class={`ns-spk-icon-btn${showAddForm ? ' is-primary' : ''}`}
                title="添加自定义表情"
                onClick={() => setShowAddForm((v) => !v)}
              >
                {showAddForm ? '收起添加' : '+ 添加表情'}
              </button>
            </div>
          )}

          {(showAddForm || customStickers.length === 0) && (
            <div class="ns-spk-custom-bar" style={{ marginBottom: '8px' }}>
              <div class="ns-spk-custom-row">
                <input
                  type="text"
                  class="ns-spk-input"
                  style={{ maxWidth: '110px', flex: '0 1 110px' }}
                  placeholder="名称（可选）"
                  value={nameInput}
                  onInput={(e) => setNameInput((e.target as HTMLInputElement).value)}
                />
                <input
                  type="text"
                  class="ns-spk-input"
                  placeholder="粘贴图片直链或 Markdown（支持批量换行）"
                  value={urlInput}
                  onInput={(e) => setUrlInput((e.target as HTMLInputElement).value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddUrl();
                    }
                  }}
                />
                <button
                  type="button"
                  class="ns-spk-btn is-primary"
                  disabled={!urlInput.trim()}
                  onClick={handleAddUrl}
                >
                  添加
                </button>
              </div>
              <div class="ns-spk-custom-row" style={{ justifyContent: 'space-between' }}>
                <span class="ns-spk-hint">
                  支持选图 / 拖拽图片（优先上传 NodeImage，未配置时本地保存供调试）
                </span>
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const input = e.currentTarget as HTMLInputElement;
                      const files = input.files ? Array.from(input.files) : [];
                      input.value = '';
                      if (files.length > 0) void handleLocalFiles(files);
                    }}
                  />
                  <button
                    type="button"
                    class="ns-spk-btn"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {uploading ? '处理中…' : '选择本地图片'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {customStickers.length === 0 ? (
            <div class="ns-spk-empty">
              还没有自定义表情，点击上方「选择本地图片」或粘贴图片直链即可添加
            </div>
          ) : (
            <div class="ns-spk-grid is-large">
              {customStickers.map((item) => (
                <div key={item.id} class="ns-spk-cell-wrap">
                  <button
                    type="button"
                    class="ns-spk-cell"
                    title={item.localOnly ? `${item.name}（本地预览）` : item.name}
                    onClick={() => void handleSelectCustom(item)}
                  >
                    <img src={item.url} alt={item.name} loading="lazy" decoding="async" />
                  </button>
                  {item.localOnly && <span class="ns-spk-local-pill">本地</span>}
                  <div class="ns-spk-cell-actions">
                    {item.localOnly && (
                      <button
                        type="button"
                        class="ns-spk-mini-act is-sync"
                        title="上传至 NodeImage 图床"
                        disabled={syncingId === item.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleSyncItem(item);
                        }}
                      >
                        ↑
                      </button>
                    )}
                    <button
                      type="button"
                      class="ns-spk-mini-act"
                      title="置顶该表情"
                      onClick={(e) => {
                        e.stopPropagation();
                        pin(item.id);
                      }}
                    >
                      ★
                    </button>
                    <button
                      type="button"
                      class="ns-spk-mini-act is-danger"
                      title="删除自定义表情"
                      onClick={(e) => {
                        e.stopPropagation();
                        remove(item.id);
                      }}
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
