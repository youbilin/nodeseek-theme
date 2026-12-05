import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { StickerSettingsSection } from '@ns-shared/components/StickerSettingsSection';
import type {
  AppleUiSettings,
  AutoCheckinMode,
  ExportMdMode,
  KeywordFilterRule,
  NsCategory,
  ThemeMode,
} from '../types/nodeseek';
import { DEFAULT_PRIMARY_NAV_KEYS, DEFAULT_SETTINGS } from '../services/storage';
import { fetchNodeImageApiKey } from '../services/nodeimage';
import { REPORT_DOCK_WIDTH_OPTIONS, REPORT_RENDER_SIZE_OPTIONS } from '../utils/report-tabs';
import {
  OFFICIAL_MAIL_DESC,
  OFFICIAL_MAIL_LABEL,
  OFFICIAL_MAIL_URL,
} from '@ns-shared/utils/official-links';
import { getAllNavCategoryOptions } from './TopBar';
import {
  IconChevronLeft,
  IconChevronRight,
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
  categories,
  isAdmin,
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
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [highlightNav, setHighlightNav] = useState(false);
  const [highlightReport, setHighlightReport] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const navSectionRef = useRef<HTMLElement>(null);
  const reportSectionRef = useRef<HTMLElement>(null);
  const backdropMouseDownRef = useRef(false);

  const allNavOptions = useMemo(
    () => getAllNavCategoryOptions(categories, isAdmin),
    [categories, isAdmin]
  );

  const navMap = useMemo(() => {
    const m = new Map(allNavOptions.map((o) => [o.key, o]));
    return m;
  }, [allNavOptions]);

  const pinnedKeys = useMemo(() => {
    const raw =
      Array.isArray(settings.primaryNavKeys) && settings.primaryNavKeys.length > 0
        ? settings.primaryNavKeys
        : DEFAULT_PRIMARY_NAV_KEYS;
    const valid = Array.from(new Set(raw)).filter((k) => navMap.has(k));
    return valid.length > 0 ? valid : [allNavOptions[0]?.key || 'all'];
  }, [settings.primaryNavKeys, navMap, allNavOptions]);

  const unpinnedOptions = useMemo(() => {
    const set = new Set(pinnedKeys);
    return allNavOptions.filter((o) => !set.has(o.key));
  }, [allNavOptions, pinnedKeys]);

  const isNavCustomized = useMemo(() => {
    if (pinnedKeys.length !== DEFAULT_PRIMARY_NAV_KEYS.length) return true;
    return pinnedKeys.some((k, i) => k !== DEFAULT_PRIMARY_NAV_KEYS[i]);
  }, [pinnedKeys]);

  useEffect(() => {
    if (!open) {
      setHighlightNav(false);
      setHighlightReport(false);
      return;
    }
    if (initialSection === 'nav') {
      const scrollTimer = window.setTimeout(() => {
        if (bodyRef.current) bodyRef.current.scrollTop = 0;
        navSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 20);
      setHighlightNav(true);
      const t = window.setTimeout(() => setHighlightNav(false), 1100);
      return () => {
        window.clearTimeout(scrollTimer);
        window.clearTimeout(t);
      };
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

  const moveNavKey = (key: string, dir: -1 | 1) => {
    const idx = pinnedKeys.indexOf(key);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= pinnedKeys.length) return;
    const next = [...pinnedKeys];
    [next[idx], next[target]] = [next[target], next[idx]];
    onUpdateSettings({ primaryNavKeys: next });
  };

  const reorderNavKey = (fromKey: string, toKey: string) => {
    if (!fromKey || !toKey || fromKey === toKey) return;
    const fromIdx = pinnedKeys.indexOf(fromKey);
    const toIdx = pinnedKeys.indexOf(toKey);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...pinnedKeys];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onUpdateSettings({ primaryNavKeys: next });
  };

  const removeNavKey = (key: string) => {
    if (pinnedKeys.length <= 1) {
      onToast('顶部导航栏至少保留 1 个版块', 'warning');
      return;
    }
    onUpdateSettings({ primaryNavKeys: pinnedKeys.filter((k) => k !== key) });
  };

  const addNavKey = (key: string) => {
    if (pinnedKeys.includes(key)) return;
    onUpdateSettings({ primaryNavKeys: [...pinnedKeys, key] });
  };

  const resetNavKeys = () => {
    onUpdateSettings({ primaryNavKeys: [...DEFAULT_PRIMARY_NAV_KEYS] });
    onToast('已恢复默认顶部导航', 'success');
  };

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
            <strong style={{ fontSize: '15px', fontWeight: 600 }}>Apple UI 偏好设置</strong>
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
          {/* 1. 顶部大类导航自定义 */}
          <section ref={navSectionRef} class={highlightNav ? 'ns-section-flash' : undefined}>
            <div class="ns-settings-section-head">
              <h3 class="ns-settings-section-title">
                顶部大类导航（已固定 {pinnedKeys.length} 个）
              </h3>
              {isNavCustomized && (
                <button
                  type="button"
                  class="ns-btn ns-btn-ghost ns-btn-sm"
                  style={{ height: '24px', padding: '0 8px', fontSize: '11.5px' }}
                  onClick={resetNavKeys}
                >
                  恢复默认导航
                </button>
              )}
            </div>
            <div class="ns-settings-group">
              <div class="ns-setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '10px' }}>
                <div>
                  <div class="ns-setting-label">已固定到顶栏</div>
                  <div class="ns-setting-desc">
                    支持拖拽排序或点击箭头调整位置，移除的版块会自动归入「探索」菜单，随时可找回
                  </div>
                </div>
                <div class="ns-nav-pinned-list" role="list" aria-label="已固定的顶部导航版块">
                  {pinnedKeys.map((key, idx) => {
                    const opt = navMap.get(key);
                    if (!opt) return null;
                    const isDragging = dragKey === key;
                    const isOver = dragOverKey === key && dragKey !== key;
                    return (
                      <div
                        key={key}
                        role="listitem"
                        draggable
                        class={`ns-nav-pin-item${isDragging ? ' is-dragging' : ''}${isOver ? ' is-drag-over' : ''}`}
                        onDragStart={(e) => {
                          setDragKey(key);
                          if (e.dataTransfer) {
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', key);
                          }
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (dragOverKey !== key) setDragOverKey(key);
                        }}
                        onDragLeave={() => {
                          if (dragOverKey === key) setDragOverKey(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const from = dragKey || e.dataTransfer?.getData('text/plain') || '';
                          reorderNavKey(from, key);
                          setDragKey(null);
                          setDragOverKey(null);
                        }}
                        onDragEnd={() => {
                          setDragKey(null);
                          setDragOverKey(null);
                        }}
                      >
                        <span class="ns-nav-pin-label">{opt.label}</span>
                        <span class="ns-nav-pin-actions">
                          <button
                            type="button"
                            class="ns-nav-mini-btn"
                            disabled={idx === 0}
                            onClick={() => moveNavKey(key, -1)}
                            title="向左移动"
                            aria-label={`将 ${opt.label} 向左移动`}
                          >
                            <IconChevronLeft size={12} />
                          </button>
                          <button
                            type="button"
                            class="ns-nav-mini-btn"
                            disabled={idx === pinnedKeys.length - 1}
                            onClick={() => moveNavKey(key, 1)}
                            title="向右移动"
                            aria-label={`将 ${opt.label} 向右移动`}
                          >
                            <IconChevronRight size={12} />
                          </button>
                          <button
                            type="button"
                            class="ns-nav-mini-btn is-remove"
                            disabled={pinnedKeys.length <= 1}
                            onClick={() => removeNavKey(key)}
                            title={pinnedKeys.length <= 1 ? '至少保留 1 个版块' : '从顶栏移至探索菜单'}
                            aria-label={`从顶栏移除 ${opt.label}`}
                          >
                            <IconClose size={11} />
                          </button>
                        </span>
                      </div>
                    );
                  })}
                </div>
                {pinnedKeys.length > 9 && (
                  <div class="ns-setting-desc">
                    提示：当前固定版块较多，顶栏支持滚轮/触控板横向滑动浏览。
                  </div>
                )}
              </div>

              <div class="ns-setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '8px' }}>
                <div class="ns-setting-label">
                  可添加的版块{unpinnedOptions.length > 0 ? `（点击固定到顶栏）` : ''}
                </div>
                {unpinnedOptions.length === 0 ? (
                  <div class="ns-setting-desc">全部版块均已固定到顶部导航栏</div>
                ) : (
                  <div class="ns-nav-pool">
                    {unpinnedOptions.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        class="ns-nav-pool-chip"
                        onClick={() => addNavKey(opt.key)}
                        title={`将「${opt.fullLabel}」固定到顶部导航栏`}
                      >
                        <IconPlus size={12} />
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* 1.5 每日自动签到 */}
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

          {/* 2. 广告屏蔽 */}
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
                  <div class="ns-setting-label">顶栏实时显示等级与鸡腿胶囊</div>
                  <div class="ns-setting-desc">头像旁实时展示当前等级、鸡腿数与微进度条，签到或互动后立即更新</div>
                </div>
                <Switch
                  on={settings.showTopBarLevel}
                  label="顶栏显示实时等级胶囊"
                  onToggle={() => onUpdateSettings({ showTopBarLevel: !settings.showTopBarLevel })}
                />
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
                  <div class="ns-setting-label">宽屏沉浸阅读抽屉（1280px）</div>
                  <div class="ns-setting-desc">记住加宽状态，阅读测评报告与长代码块更舒展</div>
                </div>
                <Switch
                  on={settings.postSheetExpanded}
                  label="宽屏沉浸阅读"
                  onToggle={() => onUpdateSettings({ postSheetExpanded: !settings.postSheetExpanded })}
                />
              </div>
              <div class="ns-setting-row" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div class="ns-setting-label">帖子抽屉展开方向</div>
                  <div class="ns-setting-desc">阅读抽屉从屏幕左侧或右侧滑出。打开测评分屏时，报告面板会停在另一侧</div>
                </div>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button
                    type="button"
                    class={`ns-chip-btn${settings.postSheetSide !== 'left' ? ' is-active' : ''}`}
                    onClick={() => onUpdateSettings({ postSheetSide: 'right' })}
                  >
                    从右侧
                  </button>
                  <button
                    type="button"
                    class={`ns-chip-btn${settings.postSheetSide === 'left' ? ' is-active' : ''}`}
                    onClick={() => onUpdateSettings({ postSheetSide: 'left' })}
                  >
                    从左侧
                  </button>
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

          {/* 5.5 多标签与 NodeQuality 报告展示 */}
          <section ref={reportSectionRef} class={highlightReport ? 'ns-section-flash' : undefined}>
            <h3 class="ns-settings-section-title">多标签与 NodeQuality 报告</h3>
            <div class="ns-settings-group">
              <div class="ns-setting-row">
                <div>
                  <div class="ns-setting-label">自动在左侧展开多标签 / NodeQuality 报告</div>
                  <div class="ns-setting-desc">
                    宽屏下打开含多标签或 NodeQuality 报告的帖子时，自动在左侧展开对照，边看内容边刷评论（快捷键 T）
                  </div>
                </div>
                <Switch
                  on={settings.autoSplitReportTabs}
                  label="自动在左侧展开多标签报告"
                  onToggle={() => onUpdateSettings({ autoSplitReportTabs: !settings.autoSplitReportTabs })}
                />
              </div>

              <div class="ns-setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '8px' }}>
                <div>
                  <div class="ns-setting-label">内容渲染大小</div>
                  <div class="ns-setting-desc">
                    控制多标签与终端报告的文字、行距及图片高度，解决太大要频繁下滑或太小看不清的问题（同步应用于左侧展开与帖内卡片）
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

              <div class="ns-setting-row" style={{ flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <div class="ns-setting-label">左侧展开面板宽度</div>
                  <div class="ns-setting-desc">调整宽屏下左侧报告面板与右侧评论区的占比</div>
                </div>
                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                  {REPORT_DOCK_WIDTH_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      class={`ns-chip-btn${settings.reportDockWidth === opt.id ? ' is-active' : ''}`}
                      onClick={() => onUpdateSettings({ reportDockWidth: opt.id })}
                      title={opt.desc}
                    >
                      {opt.label}
                    </button>
                  ))}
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
                  <div class="ns-setting-desc">前往统一 Apple 视觉的官方设置中心管理头像、签名、双因素认证与首页版块</div>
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
              <div><span class="ns-kbd">⌘K</span> / <span class="ns-kbd">/</span> 打开 Spotlight 模糊搜索</div>
              <div><span class="ns-kbd">F</span> 列表模糊筛选 / 帖内搜索</div>
              <div><span class="ns-kbd">H</span> 一键进入热门榜单</div>
              <div><span class="ns-kbd">R</span> 刷新当前列表 / 热榜</div>
              <div><span class="ns-kbd">J</span> / <span class="ns-kbd">K</span> 列表中上下移动</div>
              <div><span class="ns-kbd">[</span> / <span class="ns-kbd">]</span> 抽屉内切换上 / 下一篇</div>
              <div><span class="ns-kbd">S</span> 帖子内一键保存为 .md</div>
              <div><span class="ns-kbd">W</span> 切换抽屉宽屏阅读模式</div>
              <div><span class="ns-kbd">T</span> / <span class="ns-kbd">1–9</span> 左侧展开多标签 / 切标签</div>
              <div><span class="ns-kbd">Enter</span> 打开选中帖子抽屉</div>
              <div><span class="ns-kbd">Esc</span> 关闭当前抽屉 / 浮窗</div>
              <div><span class="ns-kbd">Alt+Shift+O</span> 一键切换原版 / 新版</div>
              <div><span class="ns-kbd">⌘+Enter</span> 发送回复或发布新帖</div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
