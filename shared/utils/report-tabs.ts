/* ==========================================================================
   NodeSeek Forum Tabs & NodeQuality Report Engine
   - Parses NodeSeek `:::: tabs` / `.nsk-magic-tabs` blocks (NodeQuality,
     TcpQuality, HardwareQuality, IPQuality, NetQuality, generic tabs)
   - Also detects standalone long ANSI reports (e.g. NodeQuality / YABS pastes)
   - Provides unified content render size & dock width presets for both
     inline tabs and the Left Expand Panel (ReportDock)
   ========================================================================== */

import type { ReportDockWidth, ReportRenderSize } from '../types/nodeseek';
import { extractRawAnsiFromCodeEl, stripAnsi } from './rich-render';

export type ReportKind = 'nodequality' | 'tcpquality' | 'hardware' | 'ipquality' | 'netquality' | 'generic';

export interface ReportTabItem {
  index: number;
  title: string;
  html: string;
  kind: 'ansi' | 'image' | 'mixed';
  plainText: string;
  maxLineCols: number;
  images: Array<{ src: string; alt: string }>;
}

export interface ReportTabGroup {
  groupIndex: number;
  kind: ReportKind;
  kindLabel: string;
  tabs: ReportTabItem[];
  allImages: boolean;
  hasAnsi: boolean;
  externalLinks: Array<{ label: string; url: string }>;
}

export const REPORT_RENDER_SIZE_OPTIONS: Array<{
  id: ReportRenderSize;
  label: string;
  shortLabel: string;
  desc: string;
}> = [
  { id: 'compact', label: '紧凑', shortLabel: '紧凑', desc: '字号与图表更紧凑，单屏容纳更多内容' },
  { id: 'auto', label: '自适应', shortLabel: '自适应', desc: '终端自动适宽，长图全宽清晰铺满可上下滚动' },
  { id: 'standard', label: '标准', shortLabel: '标准', desc: '均衡字号与全宽图表，日常浏览清晰舒适' },
  { id: 'large', label: '偏大', shortLabel: '偏大', desc: '放大字号与图表，细节更清晰' },
  { id: 'xlarge', label: '超大', shortLabel: '超大', desc: '大字号高清晰度，远看也不费力' },
];

export const REPORT_DOCK_WIDTH_OPTIONS: Array<{
  id: ReportDockWidth;
  label: string;
  desc: string;
}> = [
  { id: 'compact', label: '紧凑 (44%)', desc: '给右侧评论区留出更多空间' },
  { id: 'standard', label: '标准 (52%)', desc: '左右均衡对照' },
  { id: 'wide', label: '宽敞 (62%)', desc: '大屏完整展示宽表格与大图' },
];

const FIXED_ANSI_FONT_PX: Record<Exclude<ReportRenderSize, 'auto'>, number> = {
  compact: 10.5,
  standard: 12.5,
  large: 14,
  xlarge: 15.5,
};

/**
 * Estimates monospace column width of a line (CJK / fullwidth chars count as 2 columns).
 */
export function estimateTerminalCols(plainText: string): number {
  let maxCols = 0;
  for (const line of plainText.split('\n')) {
    let cols = 0;
    for (const ch of line) {
      const cp = ch.codePointAt(0) || 0;
      if (
        (cp >= 0x2e80 && cp <= 0x9fff) ||
        (cp >= 0xac00 && cp <= 0xd7af) ||
        (cp >= 0xf900 && cp <= 0xfaff) ||
        (cp >= 0xfe10 && cp <= 0xfe6f) ||
        (cp >= 0xff00 && cp <= 0xff60) ||
        (cp >= 0xffe0 && cp <= 0xffe6) ||
        cp >= 0x1f300
      ) {
        cols += 2;
      } else {
        cols += 1;
      }
    }
    if (cols > maxCols) maxCols = cols;
  }
  return maxCols;
}

/**
 * Computes optimal monospace font-size (px) so a terminal block of `cols` columns
 * fits cleanly inside `containerWidthPx` without awkward horizontal scrolling.
 */
export function computeAutoFitFontSize(cols: number, containerWidthPx: number): number {
  if (!cols || cols <= 0 || !containerWidthPx || containerWidthPx <= 0) return 12.5;
  const usable = Math.max(240, containerWidthPx - 36);
  const ideal = usable / (cols * 0.61);
  return Math.max(9.5, Math.min(13.5, Math.round(ideal * 10) / 10));
}

/**
 * Resolves the exact monospace font-size (px) for an ANSI terminal block
 * given the user's preferred render size mode and current container width.
 */
export function resolveReportAnsiFontSize(
  size: ReportRenderSize,
  cols: number,
  containerWidthPx: number
): number {
  if (size === 'auto') {
    if (cols >= 56) {
      return computeAutoFitFontSize(cols, containerWidthPx);
    }
    return 12.5;
  }
  return FIXED_ANSI_FONT_PX[size] ?? 12.5;
}

/**
 * Applies the selected report render size to all rendered ANSI terminal blocks within `root`.
 * Batches layout reads before style writes to avoid forced synchronous layout thrashing.
 */
export function applyReportAnsiSizing(root: HTMLElement, size: ReportRenderSize): void {
  const pres = Array.from(root.querySelectorAll<HTMLPreElement>('pre.ns-ansi-pre'));
  if (pres.length === 0) return;

  if (size !== 'auto') {
    const px = resolveReportAnsiFontSize(size, 0, 0);
    for (let i = 0; i < pres.length; i++) {
      const pre = pres[i];
      pre.style.setProperty('font-size', `${px}px`, 'important');
      pre.classList.remove('is-auto-fit');
    }
    return;
  }

  // Phase 1: Batch all layout reads (clientWidth) before any DOM writes
  const containerWidth = root.clientWidth || 540;
  const targets: Array<{ pre: HTMLPreElement; px: number; autoFit: boolean }> = new Array(pres.length);
  for (let i = 0; i < pres.length; i++) {
    const pre = pres[i];
    const cols = Number(pre.dataset.ansiCols || 0);
    const width = pre.parentElement?.clientWidth || containerWidth;
    const px = resolveReportAnsiFontSize('auto', cols, Math.max(260, width - 8));
    targets[i] = { pre, px, autoFit: cols >= 56 };
  }

  // Phase 2: Batch all style writes
  for (let i = 0; i < targets.length; i++) {
    const { pre, px, autoFit } = targets[i];
    pre.style.setProperty('font-size', `${px}px`, 'important');
    pre.classList.toggle('is-auto-fit', autoFit);
  }
}

function detectReportKind(
  tabs: ReportTabItem[],
  postHtml: string
): { kind: ReportKind; kindLabel: string } {
  const allTitles = tabs.map((t) => t.title).join(' ');
  const allPlain = tabs.map((t) => t.plainText).join('\n');
  const allImgUrls = tabs.flatMap((t) => t.images.map((i) => i.src)).join(' ');

  if (
    /tcpquality\./i.test(allImgUrls) ||
    /tcpquality\./i.test(postHtml) ||
    (/IPv4回程/.test(allTitles) && /UDP回程|国际互联|单线程测速/.test(allTitles))
  ) {
    return { kind: 'tcpquality', kindLabel: 'TcpQuality' };
  }
  const hasHw = /硬件质量体检报告|HardwareQuality/i.test(allPlain);
  const hasIp = /IP质量体检报告|IPQuality/i.test(allPlain);
  if (
    (hasHw && hasIp) ||
    /nodequality\.com/i.test(postHtml) ||
    (/基本信息/.test(allTitles) && /IP质量/.test(allTitles) && /回程路由/.test(allTitles))
  ) {
    return { kind: 'nodequality', kindLabel: 'NodeQuality' };
  }
  if (hasHw) return { kind: 'hardware', kindLabel: 'HardwareQuality' };
  if (hasIp) return { kind: 'ipquality', kindLabel: 'IPQuality' };
  if (/网络质量体检报告|NetQuality/i.test(allPlain)) {
    return { kind: 'netquality', kindLabel: 'NetQuality' };
  }
  return { kind: 'generic', kindLabel: '多标签内容' };
}

function extractExternalReportLinks(doc: Document): Array<{ label: string; url: string }> {
  const links: Array<{ label: string; url: string }> = [];
  const seen = new Set<string>();
  doc.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((a) => {
    const href = a.getAttribute('href') || '';
    if (!href || seen.has(href)) return;
    if (/nodequality\.com\/r\//i.test(href)) {
      seen.add(href);
      links.push({ label: 'NodeQuality 原报告', url: href });
    } else if (/tcpquality\.[^/]+\/r\//i.test(href)) {
      seen.add(href);
      links.push({ label: 'TcpQuality 原报告', url: href });
    } else if (/Report\.Check\.Place\//i.test(href)) {
      seen.add(href);
      links.push({ label: 'Check.Place 报告图', url: href });
    } else if (/browser\.geekbench\.com\//i.test(href)) {
      seen.add(href);
      links.push({ label: 'Geekbench 详情', url: href });
    }
  });
  return links.slice(0, 4);
}

export function isAnsiPreElement(pre: HTMLPreElement): boolean {
  const codeEl = pre.querySelector<HTMLElement>('code');
  return Boolean(
    pre.classList.contains('ns-ansi-pre') ||
      codeEl?.classList.contains('language-ansi') ||
      pre.querySelector('[data-ansicode="27"]') ||
      // eslint-disable-next-line no-control-regex
      /\x1b\[[0-9;]*m/.test(pre.textContent || '')
  );
}

export function getAnsiPlainFromPre(pre: HTMLPreElement): string {
  const codeEl = pre.querySelector<HTMLElement>('code');
  const raw = pre.classList.contains('ns-ansi-rendered')
    ? pre.textContent || ''
    : codeEl
      ? extractRawAnsiFromCodeEl(codeEl)
      : pre.textContent || '';
  return stripAnsi(raw);
}

/**
 * Extracts all structured `:::: tabs` groups (and, if none exist, standalone
 * long ANSI terminal reports) from rendered post HTML.
 * Pure client-side DOMParser call — safe, deterministic, zero side effects.
 */
export function extractTabGroupsFromHtml(html: string): ReportTabGroup[] {
  if (!html) return [];
  const maybeTabs = html.includes('nsk-magic-tabs') || html.includes('ns-magic-tabs');
  const maybeAnsi =
    html.includes('language-ansi') ||
    html.includes('data-ansicode') ||
    html.includes('ns-ansi-pre') ||
    // eslint-disable-next-line no-control-regex
    /\x1b\[[0-9;]*m/.test(html);

  if (!maybeTabs && !maybeAnsi) return [];

  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const externalLinks = extractExternalReportLinks(doc);
    const groups: ReportTabGroup[] = [];

    const wraps = Array.from(doc.querySelectorAll<HTMLElement>('.nsk-magic-tabs, .ns-magic-tabs'));
    wraps.forEach((wrap) => {
      const children = Array.from(wrap.children) as HTMLElement[];
      const tabs: ReportTabItem[] = [];

      for (let i = 0; i < children.length; i++) {
        const el = children[i];
        if (!el.classList.contains('nsk-magic-tab-title')) continue;
        const next = children[i + 1];
        if (!next || !next.classList.contains('nsk-magic-tab-body')) continue;
        i++;

        const title = (el.textContent || `标签 ${tabs.length + 1}`).trim();
        const bodyHtml = next.innerHTML;

        const preEls = Array.from(next.querySelectorAll<HTMLPreElement>('pre'));
        let ansiPlain = '';
        let hasAnsiBlock = false;
        for (const pre of preEls) {
          if (isAnsiPreElement(pre)) {
            hasAnsiBlock = true;
            ansiPlain += (ansiPlain ? '\n' : '') + getAnsiPlainFromPre(pre);
          }
        }

        const imgs = Array.from(next.querySelectorAll<HTMLImageElement>('img:not(.sticker)'))
          .map((img) => ({
            src: img.getAttribute('src') || '',
            alt: img.getAttribute('alt') || title,
          }))
          .filter((img) => Boolean(img.src));

        const textOnly = (next.textContent || '').trim();
        const kind: ReportTabItem['kind'] =
          hasAnsiBlock ? 'ansi' : imgs.length > 0 && textOnly.length < 40 ? 'image' : 'mixed';

        tabs.push({
          index: tabs.length,
          title,
          html: bodyHtml,
          kind,
          plainText: ansiPlain || textOnly,
          maxLineCols: hasAnsiBlock ? estimateTerminalCols(ansiPlain) : 0,
          images: imgs,
        });
      }

      if (tabs.length === 0) return;

      const { kind, kindLabel } = detectReportKind(tabs, html);
      groups.push({
        groupIndex: groups.length,
        kind,
        kindLabel,
        tabs,
        allImages: tabs.every((t) => t.kind === 'image'),
        hasAnsi: tabs.some((t) => t.kind === 'ansi'),
        externalLinks,
      });
    });

    // Fallback: standalone long ANSI terminal reports outside `:::: tabs`
    if (groups.length === 0 && maybeAnsi) {
      const standaloneTabs: ReportTabItem[] = [];
      doc.querySelectorAll<HTMLPreElement>('pre').forEach((pre) => {
        if (pre.closest('.nsk-magic-tabs, .ns-magic-tabs')) return;
        if (!isAnsiPreElement(pre)) return;
        const plain = getAnsiPlainFromPre(pre);
        if (plain.split('\n').length < 12) return;

        let title = `终端报告 ${standaloneTabs.length + 1}`;
        if (/硬件质量体检报告|HardwareQuality/i.test(plain)) title = '硬件质量';
        else if (/IP质量体检报告|IPQuality/i.test(plain)) title = 'IP质量';
        else if (/网络质量体检报告|NetQuality/i.test(plain)) title = '网络质量';
        else if (/NodeQuality/i.test(plain)) title = 'NodeQuality';

        standaloneTabs.push({
          index: standaloneTabs.length,
          title,
          html: pre.outerHTML,
          kind: 'ansi',
          plainText: plain,
          maxLineCols: estimateTerminalCols(plain),
          images: [],
        });
      });

      if (standaloneTabs.length > 0) {
        const { kind, kindLabel } = detectReportKind(standaloneTabs, html);
        groups.push({
          groupIndex: 0,
          kind,
          kindLabel: kind === 'generic' ? '终端报告' : kindLabel,
          tabs: standaloneTabs,
          allImages: false,
          hasAnsi: true,
          externalLinks,
        });
      }
    }

    return groups;
  } catch {
    return [];
  }
}
