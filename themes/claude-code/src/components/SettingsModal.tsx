import { useRef, useState } from 'preact/hooks';
import { StickerSettingsSection } from '@ns-shared/components/StickerSettingsSection';
import type {
  AppleUiSettings,
  ExportMdMode,
  ReportRenderSize,
  ThemeMode,
} from '@ns-shared/types/nodeseek';
import { REPORT_RENDER_SIZE_OPTIONS } from '@ns-shared/utils/report-tabs';
import {
  DEFAULT_CLAUDE_LOGO,
  type ClaudeLogoConfig,
  type ClaudeLogoMode,
  type ClaudePrefs,
} from '../services/preferences';
import { BrandLogo } from './BrandLogo';
import { IconClose, IconImage } from './Icons';

export interface SettingsModalProps {
  open: boolean;
  settings: AppleUiSettings;
  prefs: ClaudePrefs;
  onUpdateSettings: (patch: Partial<AppleUiSettings>) => void;
  onUpdatePrefs: (patch: Partial<ClaudePrefs>) => void;
  onClose: () => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error') => void;
}

const LOGO_PRESETS: Array<{ mode: ClaudeLogoMode; label: string }> = [
  { mode: 'claude-code', label: 'Claude Code（默认）' },
  { mode: 'claude-spark', label: 'Claude 星芒' },
  { mode: 'terminal', label: '终端 Prompt' },
  { mode: 'minimal-ns', label: '极简原版 Logo' },
  { mode: 'custom-text', label: '自定义文字/Emoji' },
  { mode: 'custom-url', label: '自定义图片' },
];

const BG_SWATCHES = ['#d97757', '#1f1e1d', '#2e7d5b', '#35679b', '#a86b15', '#7c4dff'];

async function compressLogoFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      if (file.type === 'image/svg+xml' && rawUrl.length < 48_000) {
        resolve(rawUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('图片格式不支持'));
      img.onload = () => {
        const size = 96;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(rawUrl.slice(0, 100_000));
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

function ToggleRow(props: {
  title: string;
  desc: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="ns-claude-code-setting-row">
      <div>
        <div className="ns-claude-code-setting-title">{props.title}</div>
        <div className="ns-claude-code-setting-desc">{props.desc}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={props.checked}
        className={`ns-claude-code-switch${props.checked ? ' is-on' : ''}`}
        onClick={() => props.onChange(!props.checked)}
      />
    </div>
  );
}

export function SettingsModal(props: SettingsModalProps) {
  const { open, settings, prefs, onUpdateSettings, onUpdatePrefs, onClose, onToast } = props;
  const [tab, setTab] = useState<'logo' | 'reading' | 'stickers' | 'filter' | 'advanced'>('logo');
  const [newKw, setNewKw] = useState('');
  const [newBlockUser, setNewBlockUser] = useState('');
  const logoFileRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const updateLogo = (patch: Partial<ClaudeLogoConfig>) => {
    onUpdatePrefs({ logo: { ...prefs.logo, ...patch } });
  };

  const handleUploadLogo = async (file: File | undefined) => {
    if (!file) return;
    try {
      const dataUrl = await compressLogoFileToDataUrl(file);
      updateLogo({ mode: 'custom-url', customUrl: dataUrl });
      onToast('自定义 Logo 已更新', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Logo 上传失败', 'error');
    }
  };

  const addKeywordRule = () => {
    const pattern = newKw.trim();
    if (!pattern) return;
    onUpdateSettings({
      keywordFilters: [
        ...settings.keywordFilters,
        { id: String(Date.now()), pattern, target: 'both', enabled: true },
      ],
    });
    setNewKw('');
  };

  const addBlockedUser = () => {
    const name = newBlockUser.trim();
    if (!name || settings.blockedUsersLocal.includes(name)) return;
    onUpdateSettings({ blockedUsersLocal: [...settings.blockedUsersLocal, name] });
    setNewBlockUser('');
  };

  return (
    <div
      className="ns-claude-code-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ns-claude-code-modal is-wide" role="dialog" aria-label="设置与自定义 Logo">
        <div className="ns-claude-code-modal-head">
          <h2 className="ns-claude-code-modal-title">NodeSeek Claude Code 设置</h2>
          <button type="button" className="ns-claude-code-btn is-ghost is-icon" onClick={onClose}>
            <IconClose size={15} />
          </button>
        </div>

        <div className="ns-claude-code-settings-tabs">
          {(
            [
              ['logo', 'Logo 与品牌'],
              ['reading', '外观与阅读'],
              ['stickers', '表情包'],
              ['filter', '过滤与屏蔽'],
              ['advanced', '签到与高级'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`ns-claude-code-pill${tab === id ? ' is-active' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="ns-claude-code-modal-body">
          {/* TAB 1: Custom Logo Studio */}
          {tab === 'logo' && (
            <>
              <div className="ns-claude-code-logo-preview-bar">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <BrandLogo config={prefs.logo} size={28} />
                </div>
                <button
                  type="button"
                  className="ns-claude-code-btn is-sm"
                  onClick={() => {
                    onUpdatePrefs({ logo: DEFAULT_CLAUDE_LOGO });
                    onToast('已恢复默认 Claude Code Logo', 'success');
                  }}
                >
                  恢复默认
                </button>
              </div>

              <div className="ns-claude-code-label">选择 Logo 样式（默认 Claude Code 图标）</div>
              <div className="ns-claude-code-logo-grid">
                {LOGO_PRESETS.map((preset) => (
                  <button
                    key={preset.mode}
                    type="button"
                    className={`ns-claude-code-logo-option${prefs.logo.mode === preset.mode ? ' is-active' : ''}`}
                    onClick={() => updateLogo({ mode: preset.mode })}
                  >
                    <BrandLogo
                      config={{ ...prefs.logo, mode: preset.mode }}
                      size={32}
                      showWordmark={false}
                    />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>

              {prefs.logo.mode === 'custom-url' && (
                <div className="ns-claude-code-field">
                  <label className="ns-claude-code-label">自定义图片 URL 或本地上传</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="text"
                      className="ns-claude-code-input"
                      placeholder="https://... 或点击右侧上传本地 PNG/SVG/WebP"
                      value={prefs.logo.customUrl}
                      onInput={(e) => updateLogo({ customUrl: (e.target as HTMLInputElement).value })}
                    />
                    <input
                      ref={logoFileRef}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => void handleUploadLogo((e.target as HTMLInputElement).files?.[0])}
                    />
                    <button
                      type="button"
                      className="ns-claude-code-btn"
                      onClick={() => logoFileRef.current?.click()}
                    >
                      <IconImage size={14} />
                      <span>上传</span>
                    </button>
                  </div>
                </div>
              )}

              {prefs.logo.mode === 'custom-text' && (
                <div className="ns-claude-code-row-grid" style={{ marginBottom: 14 }}>
                  <div className="ns-claude-code-field">
                    <label className="ns-claude-code-label">自定义文字 / Emoji（1~3 字）</label>
                    <input
                      type="text"
                      className="ns-claude-code-input"
                      maxLength={4}
                      value={prefs.logo.customText}
                      onInput={(e) => updateLogo({ customText: (e.target as HTMLInputElement).value })}
                    />
                  </div>
                  <div className="ns-claude-code-field">
                    <label className="ns-claude-code-label">徽标底色</label>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
                      {BG_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 999,
                            background: hex,
                            border:
                              prefs.logo.customBg === hex
                                ? '2px solid var(--cc-ink)'
                                : '1px solid var(--cc-border)',
                            cursor: 'pointer',
                          }}
                          aria-label={hex}
                          onClick={() => updateLogo({ customBg: hex })}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="ns-claude-code-row-grid">
                <div className="ns-claude-code-field">
                  <label className="ns-claude-code-label">顶栏品牌名称</label>
                  <input
                    type="text"
                    className="ns-claude-code-input"
                    value={prefs.logo.brandTitle}
                    onInput={(e) => updateLogo({ brandTitle: (e.target as HTMLInputElement).value })}
                  />
                </div>
                <div className="ns-claude-code-field">
                  <label className="ns-claude-code-label">胶囊角标（留空隐藏）</label>
                  <input
                    type="text"
                    className="ns-claude-code-input"
                    placeholder="Code"
                    value={prefs.logo.brandBadge}
                    onInput={(e) => updateLogo({ brandBadge: (e.target as HTMLInputElement).value })}
                  />
                </div>
              </div>
            </>
          )}

          {/* TAB 2: Appearance & Reading */}
          {tab === 'reading' && (
            <>
              <div className="ns-claude-code-setting-row">
                <div>
                  <div className="ns-claude-code-setting-title">主题外观</div>
                  <div className="ns-claude-code-setting-desc">Warm Parchment 暖纸浅色 / Stone Charcoal 暖炭深色</div>
                </div>
                <select
                  className="ns-claude-code-select"
                  style={{ width: 140 }}
                  value={settings.theme}
                  onChange={(e) =>
                    onUpdateSettings({ theme: (e.target as HTMLSelectElement).value as ThemeMode })
                  }
                >
                  <option value="auto">跟随系统</option>
                  <option value="light">暖纸浅色</option>
                  <option value="dark">暖炭深色</option>
                </select>
              </div>

              <ToggleRow
                title="人文衬线阅读模式（Claude 风格）"
                desc="帖子主标题与主帖正文使用人文衬线字体，关闭则全站纯无衬线"
                checked={prefs.editorialSerif}
                onChange={(v) => onUpdatePrefs({ editorialSerif: v })}
              />

              <ToggleRow
                title="紧凑列表密度"
                desc="缩小广场帖子行间距，单屏浏览更多讨论"
                checked={prefs.compactList}
                onChange={(v) => onUpdatePrefs({ compactList: v })}
              />

              <ToggleRow
                title="测评报告默认折叠为 Artifact 卡片"
                desc="开启后 NodeQuality/ANSI 报告默认收为精简卡，一键在右侧面板对照看评论并显著省内存"
                checked={prefs.artifactCollapseDefault}
                onChange={(v) => onUpdatePrefs({ artifactCollapseDefault: v })}
              />

              <div className="ns-claude-code-setting-row">
                <div>
                  <div className="ns-claude-code-setting-title">正文字号</div>
                  <div className="ns-claude-code-setting-desc">调整主帖与楼层正文阅读字号</div>
                </div>
                <select
                  className="ns-claude-code-select"
                  style={{ width: 120 }}
                  value={prefs.fontSize}
                  onChange={(e) =>
                    onUpdatePrefs({ fontSize: (e.target as HTMLSelectElement).value as ClaudePrefs['fontSize'] })
                  }
                >
                  <option value="sm">精炼 (14px)</option>
                  <option value="md">标准 (15px)</option>
                  <option value="lg">舒适 (16.5px)</option>
                </select>
              </div>

              <div className="ns-claude-code-setting-row">
                <div>
                  <div className="ns-claude-code-setting-title">ANSI 测评终端缩放</div>
                  <div className="ns-claude-code-setting-desc">控制 NodeQuality / YABS 终端报告字体尺寸</div>
                </div>
                <select
                  className="ns-claude-code-select"
                  style={{ width: 130 }}
                  value={settings.reportRenderSize}
                  onChange={(e) =>
                    onUpdateSettings({
                      reportRenderSize: (e.target as HTMLSelectElement).value as ReportRenderSize,
                    })
                  }
                >
                  {REPORT_RENDER_SIZE_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>

              <ToggleRow
                title="自动折叠长代码块"
                desc="正文内超过 18 行的普通代码块自动折叠（并同步提取到右侧 Artifact）"
                checked={settings.autoFoldLongCode}
                onChange={(v) => onUpdateSettings({ autoFoldLongCode: v })}
              />

              <ToggleRow
                title="显示扩展等级 (Lv7+)"
                desc="根据鸡腿数实时突破官方 Lv6 封顶显示真实等级"
                checked={settings.extendedLevelEnabled}
                onChange={(v) => onUpdateSettings({ extendedLevelEnabled: v })}
              />

              <ToggleRow
                title="显示楼层用户签名"
                desc="在帖子楼层底部展示作者的个人签名"
                checked={settings.showSignatures}
                onChange={(v) => onUpdateSettings({ showSignatures: v })}
              />
            </>
          )}

          {/* TAB 3: Filters */}
          {tab === 'filter' && (
            <>
              <ToggleRow
                title="屏蔽原站推广横幅"
                desc="移除广告位与推广推荐卡片"
                checked={settings.adBlockEnabled}
                onChange={(v) => onUpdateSettings({ adBlockEnabled: v })}
              />
              <ToggleRow
                title="在「全部 / 热榜」隐藏推广版块帖子"
                desc="仅隐藏推广区帖子，不影响抽奖福利"
                checked={settings.hidePromotionInAll}
                onChange={(v) => onUpdateSettings({ hidePromotionInAll: v })}
              />
              <ToggleRow
                title="隐藏已出 / 已售交易帖"
                desc="自动过滤标题含「已出」「已售」「已收」的帖"
                checked={settings.hideSoldPosts}
                onChange={(v) => onUpdateSettings({ hideSoldPosts: v })}
              />
              <ToggleRow
                title="隐藏已读讨论"
                desc="已点开过的帖子不再重复占据广场列表"
                checked={settings.hideReadPosts}
                onChange={(v) => onUpdateSettings({ hideReadPosts: v })}
              />

              <div className="ns-claude-code-field" style={{ marginTop: 14 }}>
                <label className="ns-claude-code-label">关键词过滤规则</label>
                <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                  <input
                    type="text"
                    className="ns-claude-code-input"
                    placeholder="输入要屏蔽的关键词…"
                    value={newKw}
                    onInput={(e) => setNewKw((e.target as HTMLInputElement).value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') addKeywordRule();
                    }}
                  />
                  <button type="button" className="ns-claude-code-btn is-primary" onClick={addKeywordRule}>
                    添加
                  </button>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {settings.keywordFilters.map((r) => (
                    <span key={r.id} className="ns-claude-code-pill">
                      <span>{r.pattern}</span>
                      <button
                        type="button"
                        style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
                        onClick={() =>
                          onUpdateSettings({
                            keywordFilters: settings.keywordFilters.filter((x) => x.id !== r.id),
                          })
                        }
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              <div className="ns-claude-code-field">
                <label className="ns-claude-code-label">本地屏蔽用户</label>
                <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                  <input
                    type="text"
                    className="ns-claude-code-input"
                    placeholder="输入用户名…"
                    value={newBlockUser}
                    onInput={(e) => setNewBlockUser((e.target as HTMLInputElement).value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') addBlockedUser();
                    }}
                  />
                  <button type="button" className="ns-claude-code-btn" onClick={addBlockedUser}>
                    屏蔽
                  </button>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {settings.blockedUsersLocal.map((u) => (
                    <span key={u} className="ns-claude-code-pill">
                      <span>{u}</span>
                      <button
                        type="button"
                        style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
                        onClick={() =>
                          onUpdateSettings({
                            blockedUsersLocal: settings.blockedUsersLocal.filter((x) => x !== u),
                          })
                        }
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* TAB 4: Automation, NodeImage & Export */}
          {tab === 'advanced' && (
            <>
              <ToggleRow
                title="每日自动签到（北京时间 UTC+8）"
                desc="登录后每天自动完成签到并同步鸡腿余额"
                checked={settings.autoCheckinEnabled}
                onChange={(v) => onUpdateSettings({ autoCheckinEnabled: v })}
              />

              <div className="ns-claude-code-setting-row">
                <div>
                  <div className="ns-claude-code-setting-title">自动签到模式</div>
                  <div className="ns-claude-code-setting-desc">随机拼手气或稳定 +5 鸡腿</div>
                </div>
                <select
                  className="ns-claude-code-select"
                  style={{ width: 130 }}
                  value={settings.autoCheckinMode}
                  onChange={(e) =>
                    onUpdateSettings({
                      autoCheckinMode: (e.target as HTMLSelectElement).value as 'random' | 'fixed',
                    })
                  }
                >
                  <option value="random">随机鸡腿</option>
                  <option value="fixed">固定 +5</option>
                </select>
              </div>

              <div className="ns-claude-code-setting-row">
                <div>
                  <div className="ns-claude-code-setting-title">Markdown 导出范围</div>
                  <div className="ns-claude-code-setting-desc">点击帖子导出按钮时的默认导出粒度</div>
                </div>
                <select
                  className="ns-claude-code-select"
                  style={{ width: 150 }}
                  value={settings.defaultMdExportMode}
                  onChange={(e) =>
                    onUpdateSettings({
                      defaultMdExportMode: (e.target as HTMLSelectElement).value as ExportMdMode,
                    })
                  }
                >
                  <option value="op">仅主帖</option>
                  <option value="op-replies">主帖 + 楼主回复</option>
                  <option value="all">全部已加载楼层</option>
                </select>
              </div>

              <ToggleRow
                title="低内存模式"
                desc="缩减内存缓存上限，适合长时间多标签常驻"
                checked={settings.lowMemoryMode}
                onChange={(v) => onUpdateSettings({ lowMemoryMode: v })}
              />

              <div className="ns-claude-code-field" style={{ marginTop: 12 }}>
                <label className="ns-claude-code-label">NodeImage 图床 API Key（留空且登录 nodeimage.com 可自动获取）</label>
                <input
                  type="password"
                  className="ns-claude-code-input"
                  placeholder="留空自动获取…"
                  value={settings.nodeImageApiKey}
                  onInput={(e) => onUpdateSettings({ nodeImageApiKey: (e.target as HTMLInputElement).value })}
                />
              </div>

              <div className="ns-claude-code-setting-desc" style={{ marginTop: 12, lineHeight: 1.7 }}>
                <strong>快捷键速查：</strong>
                <code>⌘K</code> 命令面板 · <code>⌘\</code> 切换左栏 · <code>⌘;</code> 切换右侧面板 ·{' '}
                <code>J / K</code> 列表上下 · <code>Enter</code> 打开帖子 · <code>N</code> 发新帖 ·{' '}
                <code>R</code> 刷新 · <code>Esc</code> 返回
              </div>
            </>
          )}

          {/* TAB: Stickers (Theme Official & Custom) */}
          {tab === 'stickers' && (
            <StickerSettingsSection
              settings={settings}
              onUpdateSettings={onUpdateSettings}
              onToast={(msg, tone) =>
                onToast(msg, tone === 'warning' ? 'default' : tone)
              }
            />
          )}
        </div>

        <div className="ns-claude-code-modal-foot">
          <button type="button" className="ns-claude-code-btn is-primary" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
