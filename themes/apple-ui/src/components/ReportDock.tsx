import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ReportDockWidth, ReportRenderSize } from '../types/nodeseek';
import type { ReportTabGroup } from '../utils/report-tabs';
import {
  REPORT_RENDER_SIZE_OPTIONS,
  applyReportAnsiSizing,
} from '../utils/report-tabs';
import { enhanceRichProse } from '../utils/rich-render';
import { IconClose, IconCopy, IconExternal, IconImage, IconSettings } from './Icons';

interface ReportDockProps {
  open: boolean;
  side?: 'left' | 'right';
  postId: number | null;
  groups: ReportTabGroup[];
  activeGroupIdx: number;
  renderSize: ReportRenderSize;
  dockWidth: ReportDockWidth;
  onChangeGroup: (idx: number) => void;
  onChangeRenderSize: (size: ReportRenderSize) => void;
  onOpenSettings: () => void;
  onClose: () => void;
  onOpenLightbox: (images: string[], index: number) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error') => void;
}

export function ReportDock({
  open,
  side = 'left',
  postId,
  groups,
  activeGroupIdx,
  renderSize,
  dockWidth,
  onChangeGroup,
  onChangeRenderSize,
  onOpenSettings,
  onClose,
  onOpenLightbox,
  onToast,
}: ReportDockProps) {
  const safeGroupIdx = Math.min(Math.max(0, activeGroupIdx), Math.max(0, groups.length - 1));
  const group = groups[safeGroupIdx] || null;

  const [activeTabIdx, setActiveTabIdx] = useState(0);
  const [compareAll, setCompareAll] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  // Reset active tab when switching post or tab group
  useEffect(() => {
    setActiveTabIdx(0);
    setCompareAll(false);
  }, [postId, safeGroupIdx, group?.tabs.length, group?.tabs[0]?.title]);

  const activeTab = group?.tabs[activeTabIdx] || group?.tabs[0] || null;

  const allGroupImages = useMemo(() => {
    if (!group) return [];
    const list: string[] = [];
    for (const t of group.tabs) {
      for (const img of t.images) {
        if (img.src) list.push(img.src);
      }
    }
    return list;
  }, [group]);

  // Enhance ANSI / code blocks inside the dock content and apply configured render size
  useEffect(() => {
    const el = contentRef.current;
    if (!open || !el || !group) return;
    enhanceRichProse(el, {
      autoFoldLongCode: false,
      reportRenderSize: renderSize,
      onToast,
    });

    // Tag tall portrait report images (e.g., NodeQuality 回程路由 / Check.Place / TcpQuality long charts)
    // so CSS always renders them full-width & scrollable instead of squishing them to viewport height
    const tagTallImages = () => {
      el.querySelectorAll<HTMLImageElement>('img:not(.sticker)').forEach((img) => {
        const mark = () => {
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            const ratio = img.naturalHeight / img.naturalWidth;
            img.classList.toggle('is-tall-report-img', ratio >= 1.25 || img.naturalHeight >= 900);
          }
        };
        if (img.complete) mark();
        else img.addEventListener('load', mark, { once: true });
      });
    };
    tagTallImages();

    const syncSizing = () => applyReportAnsiSizing(el, renderSize);
    const raf = requestAnimationFrame(syncSizing);

    let ro: ResizeObserver | null = null;
    let resizeRaf: number | null = null;
    if (renderSize === 'auto' && typeof ResizeObserver !== 'undefined') {
      let lastWidth = el.clientWidth;
      ro = new ResizeObserver(() => {
        const w = el.clientWidth;
        if (w === lastWidth) return;
        lastWidth = w;
        if (resizeRaf !== null) cancelAnimationFrame(resizeRaf);
        resizeRaf = requestAnimationFrame(() => {
          resizeRaf = null;
          applyReportAnsiSizing(el, 'auto');
        });
      });
      ro.observe(el);
    }
    return () => {
      cancelAnimationFrame(raf);
      if (resizeRaf !== null) cancelAnimationFrame(resizeRaf);
      ro?.disconnect();
    };
  }, [open, group, activeTabIdx, compareAll, renderSize, dockWidth, onToast]);

  // Reset dock scroll position to top when switching tabs or toggling compare mode
  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTop = 0;
    }
  }, [postId, safeGroupIdx, activeTabIdx, compareAll]);

  // Keyboard 1-9 to switch tabs quickly while dock is open (when not typing)
  useEffect(() => {
    if (!open || !group) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName || '';
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean((e.target as HTMLElement | null)?.isContentEditable)
      ) {
        return;
      }
      if (/^[1-9]$/.test(e.key)) {
        const idx = parseInt(e.key, 10) - 1;
        if (idx < group.tabs.length) {
          e.preventDefault();
          setCompareAll(false);
          setActiveTabIdx(idx);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, group]);

  if (!open || !group) return null;

  const handleCopyPlain = async () => {
    const text = compareAll
      ? group.tabs.map((t) => `=== ${t.title} ===\n${t.plainText}`).join('\n\n')
      : activeTab?.plainText || '';
    if (!text.trim()) {
      onToast('当前标签无文本可复制', 'default');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      onToast('已复制纯文本', 'success');
    } catch {
      onToast('复制失败', 'error');
    }
  };

  const handleBodyClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (target?.tagName === 'IMG' && !target.classList.contains('sticker')) {
      e.preventDefault();
      e.stopPropagation();
      const src = (target as HTMLImageElement).src;
      const idx = Math.max(0, allGroupImages.indexOf(src));
      onOpenLightbox(allGroupImages.length > 0 ? allGroupImages : [src], idx);
    }
  };

  return (
    <aside
      class={`ns-report-dock is-width-${dockWidth}${side === 'right' ? ' is-on-right' : ''}`}
      role="region"
      aria-label={`${group.kindLabel} ${side === 'right' ? '右侧' : '左侧'}展开面板`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top Bar */}
      <div class="ns-report-dock-head">
        <div class="ns-report-dock-title-row">
          <span class="ns-magic-kind-badge">{group.kindLabel}</span>
          {groups.length > 1 && (
            <div class="ns-seg-inline" style={{ height: '24px' }}>
              {groups.map((g, i) => (
                <button
                  key={g.groupIndex}
                  type="button"
                  class={`ns-seg-inline-btn${i === safeGroupIdx ? ' is-active' : ''}`}
                  style={{ height: '20px', fontSize: '11.5px', padding: '0 8px' }}
                  onClick={() => onChangeGroup(i)}
                >
                  #{i + 1} {g.kindLabel}
                </button>
              ))}
            </div>
          )}
        </div>

        <div class="ns-report-dock-actions">
          {/* Quick Render Size Picker (synced with Apple UI Preferences) */}
          <div class="ns-seg-inline ns-report-size-seg" role="group" aria-label="内容渲染大小">
            {REPORT_RENDER_SIZE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                class={`ns-seg-inline-btn${renderSize === opt.id ? ' is-active' : ''}`}
                onClick={() => onChangeRenderSize(opt.id)}
                title={`${opt.label}：${opt.desc}`}
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>

          {group.tabs.length > 1 && (
            <button
              type="button"
              class={`ns-chip-btn${compareAll ? ' is-active' : ''}`}
              style={{ height: '26px', fontSize: '11.5px', padding: '0 9px' }}
              onClick={() => setCompareAll((v) => !v)}
              title="同时平铺展示本组全部标签，方便对比"
            >
              {compareAll ? '单页' : '平铺'}
            </button>
          )}

          {allGroupImages.length > 0 && (
            <button
              type="button"
              class="ns-icon-btn"
              style={{ width: '28px', height: '28px' }}
              onClick={() => onOpenLightbox(allGroupImages, 0)}
              title={`灯箱连续浏览全部 ${allGroupImages.length} 张图`}
              aria-label="图集灯箱"
            >
              <IconImage size={14} />
            </button>
          )}

          {group.hasAnsi && (
            <button
              type="button"
              class="ns-icon-btn"
              style={{ width: '28px', height: '28px' }}
              onClick={() => void handleCopyPlain()}
              title="复制当前纯文本"
              aria-label="复制纯文本"
            >
              <IconCopy size={14} />
            </button>
          )}

          <button
            type="button"
            class="ns-icon-btn"
            style={{ width: '28px', height: '28px' }}
            onClick={onOpenSettings}
            title="在 Apple UI 偏好设置中调整展开宽度与渲染大小"
            aria-label="偏好设置"
          >
            <IconSettings size={14} />
          </button>

          <button
            type="button"
            class="ns-icon-btn"
            style={{ width: '28px', height: '28px' }}
            onClick={onClose}
            title="收起左侧面板 (快捷键 T)"
            aria-label="收起左侧面板"
          >
            <IconClose size={15} />
          </button>
        </div>
      </div>

      {/* Segmented Tabs Switcher (Number keys 1-9 supported) */}
      {group.tabs.length > 1 && (
        <div class="ns-report-dock-tabs" role="tablist">
          {group.tabs.map((tab, idx) => (
            <button
              key={`${tab.index}-${tab.title}`}
              type="button"
              role="tab"
              aria-selected={!compareAll && idx === activeTabIdx}
              class={`ns-report-dock-tab${!compareAll && idx === activeTabIdx ? ' is-active' : ''}`}
              onClick={() => {
                setCompareAll(false);
                setActiveTabIdx(idx);
              }}
              title={`快捷键 ${idx + 1}：${tab.title}`}
            >
              <span class="ns-report-dock-tab-num">{idx + 1}</span>
              <span>{tab.title}</span>
            </button>
          ))}
        </div>
      )}

      {/* Scrollable Report Body */}
      <div
        ref={contentRef}
        class={`ns-report-dock-body ns-prose${compareAll ? ' is-compare-all' : ''}${group.allImages && compareAll ? ' is-image-grid' : ''}`}
        data-report-size={renderSize}
        onClick={handleBodyClick}
      >
        {compareAll ? (
          group.tabs.map((tab) => (
            <section key={`${safeGroupIdx}-all-${tab.index}`} class="ns-report-dock-section">
              <div class="ns-report-dock-section-title">
                <span>{tab.title}</span>
                {tab.kind === 'image' && tab.images[0] && (
                  <button
                    type="button"
                    class="ns-btn ns-btn-ghost ns-btn-sm"
                    style={{ height: '22px', fontSize: '11.5px', padding: '0 6px' }}
                    onClick={() => {
                      const i = Math.max(0, allGroupImages.indexOf(tab.images[0].src));
                      onOpenLightbox(allGroupImages, i);
                    }}
                  >
                    放大看图
                  </button>
                )}
              </div>
              <div dangerouslySetInnerHTML={{ __html: tab.html }} />
            </section>
          ))
        ) : activeTab ? (
          <div
            key={`${safeGroupIdx}-${activeTab.index}`}
            class="ns-report-dock-single"
            dangerouslySetInnerHTML={{ __html: activeTab.html }}
          />
        ) : null}
      </div>

      {/* Footer Quick Links & Shortcut Hint */}
      <div class="ns-report-dock-foot">
        <div class="ns-report-dock-links">
          {group.externalLinks.map((lnk) => (
            <a
              key={lnk.url}
              href={lnk.url}
              target="_blank"
              rel="noopener noreferrer"
              class="ns-report-dock-ext"
            >
              <span>{lnk.label}</span>
              <IconExternal size={11} />
            </a>
          ))}
        </div>
        <span class="ns-report-dock-hint">
          {group.tabs.length > 1
            ? `数字键 1–${Math.min(9, group.tabs.length)} 切标签 · T 收起`
            : '快捷键 T 展开/收起'}
        </span>
      </div>
    </aside>
  );
}
