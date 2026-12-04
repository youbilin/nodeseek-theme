import { useRef, useState } from 'preact/hooks';
import type { ThemeBaseSettings } from '../types/nodeseek';
import { useStickers } from '../hooks/useStickers';
import {
  DEFAULT_ENABLED_THEME_STICKER_GROUPS,
  themeStickerFallbackUrl,
  themeStickerPreviewUrl,
} from '../services/stickers';
import {
  decodeWebDavSyncToken,
  encodeWebDavSyncToken,
  isExtensionBuildRuntime,
  loadUserscriptWebDavConfig,
  saveUserscriptWebDavConfig,
  syncCustomStickersViaWebDav,
  testUserscriptWebDav,
  type UserscriptWebDavConfig,
} from '../services/webdav-sync';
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
  const [showWebDav, setShowWebDav] = useState(false);
  const [davCfg, setDavCfg] = useState<UserscriptWebDavConfig>(() => loadUserscriptWebDavConfig());
  const [showDavPass, setShowDavPass] = useState(false);
  const [davTokenInput, setDavTokenInput] = useState('');
  const [davBusy, setDavBusy] = useState(false);
  const [davNotice, setDavNotice] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const isExtBuild = isExtensionBuildRuntime();

  const patchDav = (patch: Partial<UserscriptWebDavConfig>) => {
    setDavCfg((prev) => {
      const next = { ...prev, ...patch };
      saveUserscriptWebDavConfig(next);
      return next;
    });
  };

  const handleApplyDavToken = () => {
    const decoded = decodeWebDavSyncToken(davTokenInput);
    if (!decoded) {
      onToast?.('同步口令格式无效（需以 nsdav1: 开头）', 'error');
      return;
    }
    patchDav(decoded);
    setDavTokenInput('');
    onToast?.('已导入跨端 WebDAV 同步配置，点击「双向同步」即可拉取电脑端表情', 'success');
  };

  const handleCopyDavToken = async () => {
    if (!davCfg.endpointUrl.trim()) {
      onToast?.('请先填写 WebDAV 目录地址', 'warning');
      return;
    }
    const token = encodeWebDavSyncToken(davCfg);
    try {
      await navigator.clipboard.writeText(token);
      onToast?.('已复制同步口令，可直接粘贴到另一设备', 'success');
    } catch {
      setDavTokenInput(token);
      onToast?.('已在口令框生成配置，请手动复制', 'default');
    }
  };

  const runDavAction = async (kind: 'test' | 'both' | 'pull' | 'push') => {
    if (davBusy) return;
    setDavBusy(true);
    setDavNotice('');
    try {
      const saved = saveUserscriptWebDavConfig(davCfg);
      setDavCfg(saved);
      const res =
        kind === 'test'
          ? await testUserscriptWebDav(saved)
          : await syncCustomStickersViaWebDav(kind, saved);
      setDavNotice(res.message);
      setDavCfg(loadUserscriptWebDavConfig());
      onToast?.(res.message, res.ok ? 'success' : 'error');
    } finally {
      setDavBusy(false);
    }
  };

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
            {!isExtBuild && (
              <button
                type="button"
                class={`ns-spk-btn${showWebDav || davCfg.endpointUrl ? ' is-primary' : ''}`}
                onClick={() => setShowWebDav((v) => !v)}
              >
                {showWebDav ? '收起云同步' : '跨端同步'}
              </button>
            )}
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

        {!isExtBuild && showWebDav && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '7px',
              marginTop: '6px',
              padding: '10px',
              borderRadius: '10px',
              background: 'var(--spk-bg)',
              border: '1px solid var(--spk-border)',
            }}
          >
            <div class="ns-spk-custom-row" style={{ justifyContent: 'space-between' }}>
              <strong style={{ fontSize: '12.5px' }}>
                Chrome ↔ Safari 跨端同步（WebDAV）
              </strong>
              <button
                type="button"
                class="ns-spk-btn"
                onClick={() => void handleCopyDavToken()}
              >
                复制本机口令
              </button>
            </div>
            <span class="ns-spk-hint">
              与 Chrome 扩展共用同一份 WebDAV 备份文件（默认 nodeseek-theme-suite-backup.json，兼容坚果云 / Alist / Nextcloud），支持电脑端一键复制口令粘贴导入。
            </span>

            <div class="ns-spk-custom-row">
              <input
                type="text"
                class="ns-spk-input"
                placeholder="粘贴电脑端复制的同步口令 (nsdav1:...) 一键填入"
                value={davTokenInput}
                onInput={(e) => setDavTokenInput((e.target as HTMLInputElement).value)}
              />
              <button
                type="button"
                class="ns-spk-btn is-primary"
                disabled={!davTokenInput.trim()}
                onClick={handleApplyDavToken}
              >
                导入口令
              </button>
            </div>

            <input
              type="url"
              class="ns-spk-input"
              placeholder="WebDAV 目录地址（如 https://dav.jianguoyun.com/dav/nodeseek/）"
              value={davCfg.endpointUrl}
              onInput={(e) => patchDav({ endpointUrl: (e.target as HTMLInputElement).value })}
            />
            <div class="ns-spk-custom-row">
              <input
                type="text"
                class="ns-spk-input"
                placeholder="用户名 / 邮箱"
                value={davCfg.username}
                onInput={(e) => patchDav({ username: (e.target as HTMLInputElement).value })}
              />
              <input
                type={showDavPass ? 'text' : 'password'}
                class="ns-spk-input"
                placeholder="应用密码"
                value={davCfg.password}
                onInput={(e) => patchDav({ password: (e.target as HTMLInputElement).value })}
              />
              <button
                type="button"
                class="ns-spk-btn"
                onClick={() => setShowDavPass((v) => !v)}
              >
                {showDavPass ? '隐藏' : '显示'}
              </button>
            </div>
            <div class="ns-spk-custom-row">
              <input
                type="text"
                class="ns-spk-input"
                placeholder="备份文件名（默认 nodeseek-theme-suite-backup.json）"
                value={davCfg.filename}
                onInput={(e) => patchDav({ filename: (e.target as HTMLInputElement).value })}
              />
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontSize: '12px',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                <input
                  type="checkbox"
                  checked={davCfg.autoSync}
                  onChange={(e) =>
                    patchDav({ autoSync: (e.currentTarget as HTMLInputElement).checked })
                  }
                />
                <span>自动同步</span>
              </label>
            </div>
            <div class="ns-spk-custom-row">
              <button
                type="button"
                class="ns-spk-btn"
                disabled={davBusy}
                onClick={() => void runDavAction('test')}
              >
                测试连接
              </button>
              <button
                type="button"
                class="ns-spk-btn is-primary"
                disabled={davBusy}
                onClick={() => void runDavAction('both')}
              >
                {davBusy ? '同步中…' : '双向同步表情'}
              </button>
              <button
                type="button"
                class="ns-spk-btn"
                disabled={davBusy}
                onClick={() => void runDavAction('pull')}
              >
                仅拉取
              </button>
              <button
                type="button"
                class="ns-spk-btn"
                disabled={davBusy}
                onClick={() => void runDavAction('push')}
              >
                仅推送
              </button>
            </div>
            {davNotice && <div class="ns-spk-hint">{davNotice}</div>}
          </div>
        )}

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
