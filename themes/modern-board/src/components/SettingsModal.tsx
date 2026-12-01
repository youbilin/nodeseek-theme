import { useEffect, useRef, useState } from 'preact/hooks';
import { StickerSettingsSection } from '@ns-shared/components/StickerSettingsSection';
import type {
  AppleUiSettings,
  AutoCheckinMode,
  ExportMdMode,
  KeywordFilterRule,
  NsCategory,
  ThemeMode,
} from '@ns-shared/types/nodeseek';
import { DEFAULT_SETTINGS } from '@ns-shared/services/storage';
import { fetchNodeImageApiKey } from '@ns-shared/services/nodeimage';
import { REPORT_RENDER_SIZE_OPTIONS } from '@ns-shared/utils/report-tabs';
import {
  OFFICIAL_MAIL_DESC,
  OFFICIAL_MAIL_LABEL,
  OFFICIAL_MAIL_URL,
} from '@ns-shared/utils/official-links';
import {
  IconClose,
  IconExternal,
  IconPlus,
  IconTrash,
} from './Icons';

interface SettingsModalProps {
  open: boolean;
  initialSection?: 'general' | 'nav' | 'report';
  categories: NsCategory[];
  isAdmin?: boolean;
  settings: AppleUiSettings;
  officialBlockedCount: number;
  readingHistoryCount: number;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppleUiSettings>) => void;
  onClearHistory: () => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

function Switch({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      class={`ns-switch${on ? ' is-on' : ''}`}
      onClick={onToggle}
    />
  );
}

export function SettingsModal({
  open,
  initialSection = 'general',
  settings,
  officialBlockedCount,
  readingHistoryCount,
  onClose,
  onUpdateSettings,
  onClearHistory,
  onToast,
}: SettingsModalProps) {
  const [newPattern, setNewPattern] = useState('');
  const [newTarget, setNewTarget] = useState<'title' | 'author' | 'both'>('title');
  const [newIsRegex, setNewIsRegex] = useState(false);
  const [newBlockUser, setNewBlockUser] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [fetchingKey, setFetchingKey] = useState(false);
  const [highlightReport, setHighlightReport] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const reportSectionRef = useRef<HTMLElement>(null);
  const backdropMouseDownRef = useRef(false);

  useEffect(() => {
    if (!open) {
      setHighlightReport(false);
      return;
    }
    if (initialSection === 'report') {
      const scrollTimer = window.setTimeout(() => {
        reportSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 20);
      setHighlightReport(true);
      const t = window.setTimeout(() => setHighlightReport(false), 1100);
      return () => {
        window.clearTimeout(scrollTimer);
        window.clearTimeout(t);
      };
    }
  }, [open, initialSection]);

  if (!open) return null;

  const addKeywordRule = () => {
    const p = newPattern.trim();
    if (!p) return;
    if (newIsRegex) {
      try {
        new RegExp(p, 'i');
      } catch {
        onToast('正则表达式格式有误，请检查', 'error');
        return;
      }
    }
    const rule: KeywordFilterRule = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pattern: p,
      isRegex: newIsRegex,
      target: newTarget,
      enabled: true,
    };
    onUpdateSettings({ keywordFilters: [...settings.keywordFilters, rule] });
    setNewPattern('');
    onToast(`已添加屏蔽规则「${p}」`, 'success');
  };

  const removeKeywordRule = (id: string) => {
    onUpdateSettings({
      keywordFilters: settings.keywordFilters.filter((r) => r.id !== id),
    });
  };

  const toggleKeywordRule = (id: string) => {
    onUpdateSettings({
      keywordFilters: settings.keywordFilters.map((r) =>
        r.id === id ? { ...r, enabled: !r.enabled } : r
      ),
    });
  };

  const addBlockedUser = () => {
    const u = newBlockUser.trim();
    if (!u) return;
    if (settings.blockedUsersLocal.some((x) => x.toLowerCase() === u.toLowerCase())) {
      onToast('该用户已在本地屏蔽列表中', 'default');
      return;
    }
    onUpdateSettings({ blockedUsersLocal: [...settings.blockedUsersLocal, u] });
    setNewBlockUser('');
    onToast(`已屏蔽用户「${u}」`, 'success');
  };

  const handleAutoFetchNodeImageKey = async () => {
    setFetchingKey(true);
    try {
      const key = await fetchNodeImageApiKey();
      onUpdateSettings({ nodeImageApiKey: key });
      onToast('已自动获取并保存 NodeImage API Key', 'success');
    } catch (e) {
      onToast(e instanceof Error ? e.message : '自动获取失败', 'error');
    } finally {
      setFetchingKey(false);
    }
  };

  return (
    <div
      class="ns-modal-layer"
      onMouseDown={(e) => {
        backdropMouseDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropMouseDownRef.current && e.target === e.currentTarget) onClose();
        backdropMouseDownRef.current = false;
      }}
      role="dialog"
      aria-modal="true"
      aria-label="偏好设置"
    >
      <div class="ns-modal-card" style={{ maxWidth: '660px', maxHeight: '84vh' }}>
        <div class="ns-sheet-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button type="button" class="ns-icon-btn" onClick={onClose} aria-label="关闭设置">
              <IconClose size={17} />
            </button>
            <strong style={{ fontSize: '15px', fontWeight: 600 }}>Modern Board 偏好设置</strong>
          </div>
          <button
            type="button"
            class="ns-btn ns-btn-ghost ns-btn-sm"
            onClick={() => {
              if (confirm('恢复默认设置？（保留你的关键词规则与 API Key）')) {
                onUpdateSettings({
                  ...DEFAULT_SETTINGS,
                  keywordFilters: settings.keywordFilters,
                  blockedUsersLocal: settings.blockedUsersLocal,
                  nodeImageApiKey: settings.nodeImageApiKey,
                });
                onToast('已恢复默认偏好', 'success');
              }
            }}
          >
            恢复默认
          </button>
        </div>

        <div ref={bodyRef} class="ns-settings-body">
          {/* 0. 每日自动签到 */}
          <section>
            <h3 class="ns-settings-section-title">每日自动签到</h3>
            <div class="ns-settings-group">
              <div class="ns-setting-row">
                <div>
                  <div class="ns-setting-label">打开 NodeSeek 时自动每日签到</div>
                  <div class="ns-setting-desc">
                    按北京时间（UTC+8）每天仅自动签到一次，跨标签页防重复；支持跨零点自动补签
                  </div>
                </div>
                <Switch
                  on={settings.autoCheckinEnabled}
                  label="开启每日自动签到"
                  onToggle={() => {
                    const next = !settings.autoCheckinEnabled;
                    onUpdateSettings({ autoCheckinEnabled: next });
                    onToast(
                      next
                        ? `已开启每日自动签到（${settings.autoCheckinMode === 'fixed' ? '固定 +5' : '随机'}）`
                        : '已关闭每日自动签到',
                      next ? 'success' : 'default'
                    );
                  }}
                />
              </div>
              {settings.autoCheckinEnabled && (
                <div class="ns-setting-row" style={{ flexWrap: 'wrap' }}>
                  <div>
                    <div class="ns-setting-label">自动签到奖励方式</div>
                    <div class="ns-setting-desc">选择自动签到时领取随机鸡腿或保底固定 +5 鸡腿</div>
                  </div>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    {(
                      [
                        { id: 'random', label: '随机签到' },
                        { id: 'fixed', label: '固定 +5' },
                      ] as Array<{ id: AutoCheckinMode; label: string }>
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        class={`ns-chip-btn${settings.autoCheckinMode === m.id ? ' is-active' : ''}`}
                        onClick={() => onUpdateSettings({ autoCheckinMode: m.id })}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* 1. 广告屏蔽 */}
          <section>
            <h3 class="ns-settings-section-title">广告屏蔽与净化</h3>
            <div class="ns-settings-group">
              <div class="ns-setting-row">
                <div>
                  <div class="ns-setting-label">全站广告屏蔽</div>
                  <div class="ns-setting-desc">屏蔽侧栏推广墙、商业横幅、合作推广链接块</div>
                </div>
                <Switch
                  on={settings.adBlockEnabled}
                  label="全站广告屏蔽"
                  onToggle={() => onUpdateSettings({ adBlockEnabled: !settings.adBlockEnabled })}
                />
              </div>
              <div class="ns-setting-row">
                <div>
                  <div class="ns-setting-label">在「全部」信息流隐藏「推广」版块</div>
                  <div class="ns-setting-desc">仍可随时从「探索 → 推广」或将其固定到顶栏单独查看</div>
                </div>
                <Switch
                  on={settings.hidePromotionInAll}
                  label="在全部中隐藏推广版块"
                  onToggle={() => onUpdateSettings({ hidePromotionInAll: !settings.hidePromotionInAll })}
                />
              </div>
              <div class="ns-setting-row">
                <div>
                  <div class="ns-setting-label">自动隐藏已出 / 已满交易帖</div>
                  <div class="ns-setting-desc">过滤标题含 [已出]、[已售]、[已满]、[已结] 的帖子</div>
                </div>
                <Switch
                  on={settings.hideSoldPosts}
                  label="隐藏已出帖"
                  onToggle={() => onUpdateSettings({ hideSoldPosts: !settings.hideSoldPosts })}
                />
              </div>
            </div>
          </section>

          {/* 2. NodeImage 自动上传 */}
          <section>
            <h3 class="ns-settings-section-title">NodeImage 图床（粘贴 / 拖拽自动上传）</h3>
            <div class="ns-settings-group">
              <div class="ns-setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <div class="ns-setting-label">NodeImage API Key</div>
                    <div class="ns-setting-desc">
                      在回帖/发帖/私信框内直接 Ctrl+V 粘贴截图即可自动上传至 NodeImage
                    </div>
                  </div>
                  <a
                    href="https://www.nodeimage.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="ns-btn ns-btn-ghost ns-btn-sm"
                  >
                    <span>打开 NodeImage</span>
                    <IconExternal size={12} />
                  </a>
                </div>

                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <input
                    type={showKey ? 'text' : 'password'}
                    class="ns-input"
                    style={{ flex: 1, minWidth: '180px' }}
                    value={settings.nodeImageApiKey}
                    placeholder="填写 X-API-Key 或点右侧自动获取"
                    onInput={(e) => onUpdateSettings({ nodeImageApiKey: (e.target as HTMLInputElement).value.trim() })}
                  />
                  <button
                    type="button"
                    class="ns-btn ns-btn-secondary ns-btn-sm"
                    onClick={() => setShowKey((v) => !v)}
                  >
                    {showKey ? '隐藏' : '显示'}
                  </button>
                  <button
                    type="button"
                    class="ns-btn ns-btn-primary ns-btn-sm"
                    disabled={fetchingKey}
                    onClick={() => void handleAutoFetchNodeImageKey()}
                  >
                    {fetchingKey ? '获取中…' : '自动获取 Key'}
                  </button>
                </div>
              </div>

              <div class="ns-setting-row">
                <div>
                  <div class="ns-setting-label">未填 Key 时自动尝试从 NodeImage 获取</div>
                  <div class="ns-setting-desc">需当前浏览器已登录 nodeimage.com</div>
                </div>
                <Switch
                  on={settings.nodeImageAutoFetchKey}
                  label="自动获取 NodeImage API Key"
                  onToggle={() => onUpdateSettings({ nodeImageAutoFetchKey: !settings.nodeImageAutoFetchKey })}
                />
              </div>

              <div class="ns-setting-row">
                <div class="ns-setting-label">插入格式</div>
                <div style={{ display: 'flex', gap: '4px' }}>
                  {(
                    [
                      { id: 'markdown', label: 'Markdown 图片' },
                      { id: 'direct', label: '纯图片直链' },
                    ] as const
                  ).map((fmt) => (
                    <button
                      key={fmt.id}
                      type="button"
                      class={`ns-chip-btn${settings.nodeImageFormat === fmt.id ? ' is-active' : ''}`}
                      onClick={() => onUpdateSettings({ nodeImageFormat: fmt.id })}
                    >
                      {fmt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 2.5 官方主题表情与自定义表情 */}
          <section>
            <h3 class="ns-settings-section-title">表情包（官方主题表情组 & 自定义表情）</h3>
            <div class="ns-settings-group" style={{ padding: '12px 14px' }}>
              <StickerSettingsSection
                settings={settings}
                onUpdateSettings={onUpdateSettings}
                onToast={onToast}
              />
            </div>
          </section>

          {/* 3. 关键词本地屏蔽过滤 */}
          <section>
            <h3 class="ns-settings-section-title">
              关键词本地屏蔽过滤（{settings.keywordFilters.length} 条）
            </h3>
            <div class="ns-settings-group">
              <div class="ns-setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '8px' }}>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    class="ns-input"
                    style={{ flex: 1, minWidth: '160px' }}
                    value={newPattern}
                    placeholder="输入关键词或正则（如 AFF、发卡、抽奖）…"
                    onInput={(e) => setNewPattern((e.target as HTMLInputElement).value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') addKeywordRule();
                    }}
                  />
                  <select
                    class="ns-input"
                    value={newTarget}
                    onChange={(e) =>
                      setNewTarget((e.target as HTMLSelectElement).value as 'title' | 'author' | 'both')
                    }
                  >
                    <option value="title">匹配标题</option>
                    <option value="author">匹配作者</option>
                    <option value="both">标题+作者</option>
                  </select>
                  <button
                    type="button"
                    class={`ns-chip-btn${newIsRegex ? ' is-active' : ''}`}
                    style={{ height: '34px' }}
                    onClick={() => setNewIsRegex((v) => !v)}
                    title="启用正则表达式匹配"
                  >
                    .* 正则
                  </button>
                  <button type="button" class="ns-btn ns-btn-primary ns-btn-sm" style={{ height: '34px' }} onClick={addKeywordRule}>
                    <IconPlus size={14} />
                    <span>添加</span>
                  </button>
                </div>
              </div>

              {settings.keywordFilters.length === 0 ? (
                <div style={{ padding: '14px', textAlign: 'center', fontSize: '12.5px', color: 'var(--ns-text-tertiary)' }}>
                  尚未添加关键词规则
                </div>
              ) : (
                settings.keywordFilters.map((r) => (
                  <div key={r.id} class="ns-setting-row" style={{ padding: '9px 14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                      <code
                        style={{
                          fontFamily: 'var(--ns-font-mono)',
                          fontSize: '12.5px',
                          padding: '2px 7px',
                          borderRadius: '6px',
                          background: 'var(--ns-bg-elevated)',
                          opacity: r.enabled ? 1 : 0.45,
                        }}
                      >
                        {r.pattern}
                      </code>
                      <span style={{ fontSize: '11.5px', color: 'var(--ns-text-tertiary)' }}>
                        {r.target === 'title' ? '标题' : r.target === 'author' ? '作者' : '标题+作者'}
                        {r.isRegex ? ' · 正则' : ''}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Switch on={r.enabled} label={`启用 ${r.pattern}`} onToggle={() => toggleKeywordRule(r.id)} />
                      <button
                        type="button"
                        class="ns-icon-btn"
                        style={{ width: '28px', height: '28px', color: 'var(--ns-danger)' }}
                        onClick={() => removeKeywordRule(r.id)}
                        aria-label={`删除 ${r.pattern}`}
                      >
                        <IconTrash size={14} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* 4. 用户屏蔽 */}
          <section>
            <h3 class="ns-settings-section-title">
              本地屏蔽用户（本地 {settings.blockedUsersLocal.length} 人 · 已同步官方屏蔽 {officialBlockedCount} 人）
            </h3>
            <div class="ns-settings-group">
              <div class="ns-setting-row" style={{ gap: '8px' }}>
                <input
                  type="text"
                  class="ns-input"
                  style={{ flex: 1 }}
                  value={newBlockUser}
                  placeholder="输入用户名添加本地屏蔽…"
                  onInput={(e) => setNewBlockUser((e.target as HTMLInputElement).value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') addBlockedUser();
                  }}
                />
                <button type="button" class="ns-btn ns-btn-secondary ns-btn-sm" style={{ height: '34px' }} onClick={addBlockedUser}>
                  添加屏蔽
                </button>
              </div>
              {settings.blockedUsersLocal.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', padding: '10px 14px' }}>
                  {settings.blockedUsersLocal.map((u) => (
                    <span key={u} class="ns-chip-btn" style={{ height: '26px', gap: '6px' }}>
                      <span>{u}</span>
                      <button
                        type="button"
                        style={{ color: 'var(--ns-danger)', display: 'inline-flex' }}
                        onClick={() =>
                          onUpdateSettings({
                            blockedUsersLocal: settings.blockedUsersLocal.filter((x) => x !== u),
                          })
                        }
                        aria-label={`取消屏蔽 ${u}`}
                      >
                        <IconClose size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* 5. 外观、等级显示与导出增强 */}
          <section>
            <h3 class="ns-settings-section-title">外观、实时等级与导出体验</h3>
            <div class="ns-settings-group">
              <div class="ns-setting-row">
                <div class="ns-setting-label">外观模式</div>
                <div style={{ display: 'flex', gap: '4px' }}>
                  {(
                    [
                      { id: 'auto', label: '跟随系统' },
                      { id: 'light', label: '浅色' },
                      { id: 'dark', label: '深色' },
                    ] as Array<{ id: ThemeMode; label: string }>
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      class={`ns-chip-btn${settings.theme === t.id ? ' is-active' : ''}`}
                      onClick={() => onUpdateSettings({ theme: t.id })}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
              <div class="ns-setting-row">
                <div>
                  <div class="ns-setting-label">鸡腿超过 Lv6 后继续续算等级（Lv7+）</div>
                  <div class="ns-setting-desc">按 NodeSeek 官方公式 100 × Lv² 续算 Lv7 (4,900)、Lv8 (6,400)、Lv9 (8,100)…</div>
                </div>
                <Switch
                  on={settings.extendedLevelEnabled}
                  label="超限等级自动续算"
                  onToggle={() => onUpdateSettings({ extendedLevelEnabled: !settings.extendedLevelEnabled })}
                />
              </div>
              <div class="ns-setting-row" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div class="ns-setting-label">一键保存 Markdown (.md) 默认范围</div>
                  <div class="ns-setting-desc">点击帖子顶栏「MD」按钮或按 S 键立即下载，自动清理 ANSI 码与多标签</div>
                </div>
                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                  {(
                    [
                      { id: 'op', label: '仅主帖' },
                      { id: 'op-replies', label: '主帖+楼主' },
                      { id: 'all', label: '完整讨论' },
                    ] as Array<{ id: ExportMdMode; label: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      class={`ns-chip-btn${settings.defaultMdExportMode === m.id ? ' is-active' : ''}`}
                      onClick={() => onUpdateSettings({ defaultMdExportMode: m.id })}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
              <div class="ns-setting-row">
                <div>
                  <div class="ns-setting-label">自动折叠超长代码块</div>
                  <div class="ns-setting-desc">对超过 18 行的 YABS / 融合怪等测速报告默认折叠，点击展开</div>
                </div>
                <Switch
                  on={settings.autoFoldLongCode}
                  label="自动折叠长代码块"
                  onToggle={() => onUpdateSettings({ autoFoldLongCode: !settings.autoFoldLongCode })}
                />
              </div>
              <div class="ns-setting-row">
                <div>
                  <div class="ns-setting-label">显示楼层个人签名</div>
                  <div class="ns-setting-desc">关闭可让讨论时间线更清爽纯粹</div>
                </div>
                <Switch
                  on={settings.showSignatures}
                  label="显示个人签名"
                  onToggle={() => onUpdateSettings({ showSignatures: !settings.showSignatures })}
                />
              </div>
              <div class="ns-setting-row">
                <div>
                  <div class="ns-setting-label">隐藏已读帖子</div>
                  <div class="ns-setting-desc">列表仅展示尚未阅读的讨论（置顶帖与热榜保留）</div>
                </div>
                <Switch
                  on={settings.hideReadPosts}
                  label="隐藏已读帖子"
                  onToggle={() => onUpdateSettings({ hideReadPosts: !settings.hideReadPosts })}
                />
              </div>
              <div class="ns-setting-row">
                <div>
                  <div class="ns-setting-label">低内存与省电性能模式</div>
                  <div class="ns-setting-desc">
                    关闭多层毛玻璃模糊（backdrop-filter）并将页面缓存上限降至 2MB，显著降低核显/4K 屏显存与长时间挂机内存占用
                  </div>
                </div>
                <Switch
                  on={settings.lowMemoryMode}
                  label="低内存与省电性能模式"
                  onToggle={() => onUpdateSettings({ lowMemoryMode: !settings.lowMemoryMode })}
                />
              </div>
              <div class="ns-setting-row">
                <div>
                  <div class="ns-setting-label">最近阅读历史（已记录 {readingHistoryCount} 篇）</div>
                  <div class="ns-setting-desc">可在 Spotlight (⌘K) 中快速回看或模糊搜索刚读过的帖子</div>
                </div>
                <button
                  type="button"
                  class="ns-btn ns-btn-secondary ns-btn-sm"
                  disabled={readingHistoryCount === 0}
                  onClick={() => {
                    onClearHistory();
                    onToast('已清空最近阅读历史', 'success');
                  }}
                >
                  清空历史
                </button>
              </div>
            </div>
          </section>

          {/* 5.5 帖内多标签与终端报告文字大小 */}
          <section ref={reportSectionRef} class={highlightReport ? 'ns-section-flash' : undefined}>
            <h3 class="ns-settings-section-title">帖内多标签与终端报告</h3>
            <div class="ns-settings-group">
              <div class="ns-setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '8px' }}>
                <div>
                  <div class="ns-setting-label">内容渲染大小</div>
                  <div class="ns-setting-desc">
                    控制帖内多标签与终端报告的文字、行距及图片高度，适配不同屏幕宽度
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {REPORT_RENDER_SIZE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      class={`ns-chip-btn${settings.reportRenderSize === opt.id ? ' is-active' : ''}`}
                      onClick={() => onUpdateSettings({ reportRenderSize: opt.id })}
                      title={opt.desc}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div class="ns-setting-desc">
                  当前：
                  {REPORT_RENDER_SIZE_OPTIONS.find((o) => o.id === settings.reportRenderSize)?.desc ||
                    '按面板宽度自动缩放'}
                </div>
              </div>
            </div>
          </section>

          {/* 6. 账号与官方设置快捷入口 */}
          <section>
            <h3 class="ns-settings-section-title">NodeSeek 账号与官方设置</h3>
            <div class="ns-settings-group">
              <div class="ns-setting-row">
                <div>
                  <div class="ns-setting-label">账号资料、密码、2FA 与官方屏蔽</div>
                  <div class="ns-setting-desc">前往统一 Modern Board 视觉的官方设置中心管理头像、签名、双因素认证与首页版块</div>
                </div>
                <a href="/setting" class="ns-btn ns-btn-secondary ns-btn-sm">
                  <span>打开设置</span>
                  <IconExternal size={12} />
                </a>
              </div>
              <div class="ns-setting-row" style={{ flexWrap: 'wrap', gap: '6px' }}>
                {[
                  { label: '个人信息', hash: '#introduction' },
                  { label: '安全与 IP', hash: '#security' },
                  { label: '双因素 2FA', hash: '#2fa' },
                  { label: '联系方式', hash: '#contact' },
                  { label: '官方屏蔽', hash: '#block' },
                  { label: '首页版块', hash: '#homepage' },
                ].map((item) => (
                  <a
                    key={item.hash}
                    href={`/setting${item.hash}`}
                    class="ns-chip-btn"
                    style={{ height: '26px', fontSize: '12px' }}
                  >
                    {item.label}
                  </a>
                ))}
              </div>
              <div class="ns-setting-row">
                <div>
                  <div class="ns-setting-label">{OFFICIAL_MAIL_LABEL} · seek.li</div>
                  <div class="ns-setting-desc">{OFFICIAL_MAIL_DESC}</div>
                </div>
                <a
                  href={OFFICIAL_MAIL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="ns-btn ns-btn-secondary ns-btn-sm"
                >
                  <span>打开邮箱</span>
                  <IconExternal size={12} />
                </a>
              </div>
            </div>
          </section>

          {/* 7. 快捷键速查 */}
          <section>
            <h3 class="ns-settings-section-title">键盘快捷键</h3>
            <div class="ns-settings-group" style={{ padding: '10px 14px', fontSize: '12.5px', color: 'var(--ns-text-secondary)', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <div><span class="ns-kbd">⌘K</span> / <span class="ns-kbd">/</span> 打开全局命令与模糊搜索</div>
              <div><span class="ns-kbd">F</span> 列表搜索 / 帖内楼层定位</div>
              <div><span class="ns-kbd">H</span> / <span class="ns-kbd">L</span> 进入热门榜单 / 抽奖福利</div>
              <div><span class="ns-kbd">R</span> 刷新当前讨论列表</div>
              <div><span class="ns-kbd">J</span> / <span class="ns-kbd">K</span> 讨论流上下移动并秒切阅读</div>
              <div><span class="ns-kbd">[</span> / <span class="ns-kbd">]</span> 阅读区切换上 / 下一篇</div>
              <div><span class="ns-kbd">S</span> 帖子内一键保存为 .md</div>
              <div><span class="ns-kbd">W</span> 隐藏讨论流 / 专注全屏阅读</div>
              <div><span class="ns-kbd">Enter</span> 在右侧工作区打开选中帖子</div>
              <div><span class="ns-kbd">Esc</span> 逐层关闭浮窗 / 退出专注 / 回驾驶舱</div>
              <div><span class="ns-kbd">Alt+Shift+O</span> 一键切换原版 / 分屏工作台</div>
              <div><span class="ns-kbd">⌘+Enter</span> 发送回复或发布新帖</div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
