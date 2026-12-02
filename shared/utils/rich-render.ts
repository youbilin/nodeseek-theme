/* ==========================================================================
   Rich Post Content Renderer for NodeSeek:
   1. Full ANSI SGR Terminal Color Renderer (HardwareQuality / IPQuality / Check.Place / YABS)
      Handles both raw ESC (\x1b) / BS (\x08) and NodeSeek's <span data-ansicode="27|8"></span>.
   2. Interactive Apple Segmented Tabs for NodeSeek's `:::: tabs` (.nsk-magic-tabs).
   3. Clean Code Block Enhancement (Copy + optional fold for long non-ANSI code blocks).
   ========================================================================== */

import type { ReportRenderSize } from '../types/nodeseek';
import {
  isThemeOrCustomStickerImg,
  resolveLocalThemeStickerUrl,
  resolveStickerCdnFallback,
} from '../services/stickers';
import {
  applyReportAnsiSizing,
  estimateTerminalCols,
  isAnsiPreElement,
  resolveReportAnsiFontSize,
} from './report-tabs';

const ANSI_STD_COLORS: Record<number, string> = {
  0: '#1c1d21', // black (adjusted on dark bg below)
  1: '#ff5f56', // red
  2: '#34d058', // green
  3: '#f5c542', // yellow
  4: '#4da3ff', // blue
  5: '#d27bff', // magenta
  6: '#39d0d8', // cyan
  7: '#e8eaed', // white
};

const ANSI_BRIGHT_COLORS: Record<number, string> = {
  0: '#6e7681',
  1: '#ff7b72',
  2: '#56d364',
  3: '#ffd866',
  4: '#79c0ff',
  5: '#e2a3ff',
  6: '#56d4dd',
  7: '#ffffff',
};

const ANSI_BG_COLORS: Record<number, string> = {
  0: '#1c1d21',
  1: '#d93829',
  2: '#239a3b',
  3: '#c48a10',
  4: '#1f6feb',
  5: '#8957e5',
  6: '#1b8a99',
  7: '#e5e7eb',
};

const ANSI_BRIGHT_BG_COLORS: Record<number, string> = {
  0: '#484f58',
  1: '#f85149',
  2: '#2ea043',
  3: '#d29922',
  4: '#388bfd',
  5: '#a371f7',
  6: '#39c5cf',
  7: '#f6f8fa',
};

function xterm256Color(n: number): string | null {
  if (n < 0 || n > 255) return null;
  if (n < 8) return ANSI_STD_COLORS[n];
  if (n < 16) return ANSI_BRIGHT_COLORS[n - 8];
  if (n >= 232) {
    const v = 8 + (n - 232) * 10;
    return `rgb(${v},${v},${v})`;
  }
  const idx = n - 16;
  const r = Math.floor(idx / 36);
  const g = Math.floor((idx % 36) / 6);
  const b = idx % 6;
  const toVal = (c: number) => (c === 0 ? 0 : 55 + c * 40);
  return `rgb(${toVal(r)},${toVal(g)},${toVal(b)})`;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function linkifyEscapedText(escaped: string): string {
  return escaped.replace(
    /(https?:\/\/[^\s<>"'`\])]+)/g,
    '<a href="$1" target="_blank" rel="noopener noreferrer" class="ns-ansi-link">$1</a>'
  );
}

/**
 * Reconstructs raw ANSI text (with real \x1b and \x08 control chars) from a NodeSeek
 * <code class="language-ansi"> element where ESC/BS are stored as <span data-ansicode="27|8">.
 */
export function extractRawAnsiFromCodeEl(codeEl: HTMLElement): string {
  let out = '';
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent || '';
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      const codeAttr = el.getAttribute('data-ansicode');
      if (codeAttr !== null) {
        const n = parseInt(codeAttr, 10);
        if (!Number.isNaN(n)) out += String.fromCharCode(n);
      }
      el.childNodes.forEach(walk);
    }
  };
  codeEl.childNodes.forEach(walk);
  return out;
}

/**
 * Strips ANSI escape sequences and resolves backspaces for clean clipboard copy.
 */
export function stripAnsi(raw: string): string {
  // eslint-disable-next-line no-control-regex
  const noEsc = raw.replace(/\r\n/g, '\n').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');
  return noEsc
    .split('\n')
    .map((line) => {
      const chars: string[] = [];
      for (const ch of line) {
        if (ch === '\x08') {
          if (chars.length > 0) chars.pop();
        } else {
          chars.push(ch);
        }
      }
      return chars.join('');
    })
    .join('\n');
}

// Sticky CSI sequence matcher matching exact ANSI CSI grammar
// eslint-disable-next-line no-control-regex
const CSI_STICKY_RX = /\x1b\[[0-9;?]*[ -/]*[@-~]/y;

/**
 * Resolves terminal backspace (\x08) characters while preserving ANSI escape sequences.
 */
function resolveBackspaces(input: string): string {
  const lines = input.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  return lines
    .map((line) => {
      if (!line.includes('\x08')) return line;
      const tokens: Array<{ type: 'esc' | 'ch'; val: string; deleted?: boolean }> = [];
      let i = 0;
      while (i < line.length) {
        if (line.charCodeAt(i) === 27 && line[i + 1] === '[') {
          CSI_STICKY_RX.lastIndex = i;
          const m = CSI_STICKY_RX.exec(line);
          if (m) {
            tokens.push({ type: 'esc', val: m[0] });
            i += m[0].length;
            continue;
          }
        }
        if (line.charCodeAt(i) === 8) {
          for (let j = tokens.length - 1; j >= 0; j--) {
            if (tokens[j].type === 'ch' && !tokens[j].deleted) {
              tokens[j].deleted = true;
              break;
            }
          }
          i++;
          continue;
        }
        tokens.push({ type: 'ch', val: line[i] });
        i++;
      }
      let out = '';
      for (let k = 0; k < tokens.length; k++) {
        if (!tokens[k].deleted) out += tokens[k].val;
      }
      return out;
    })
    .join('\n');
}

interface SgrState {
  fg: string | null;
  bg: string | null;
  bold: boolean;
  dim: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
}

function defaultState(): SgrState {
  return {
    fg: null,
    bg: null,
    bold: false,
    dim: false,
    italic: false,
    underline: false,
    strike: false,
  };
}

const LIGHT_BG_HEX = new Set(['#e5e7eb', '#f6f8fa', '#c48a10', '#d29922', '#39c5cf']);

function buildStyleAttr(s: SgrState): string {
  const parts: string[] = [];
  let fg = s.fg;
  // On our dark terminal canvas (#141519), raw black text (#1c1d21) without a light background becomes invisible
  if (fg === '#1c1d21' && (!s.bg || !LIGHT_BG_HEX.has(s.bg))) {
    fg = '#8b949e';
  }
  if (fg) parts.push(`color:${fg}`);
  if (s.bg) parts.push(`background-color:${s.bg}`);
  if (s.bold) parts.push('font-weight:700');
  if (s.dim) parts.push('opacity:0.72');
  if (s.italic) parts.push('font-style:italic');
  if (s.underline && s.strike) parts.push('text-decoration:underline line-through');
  else if (s.underline) parts.push('text-decoration:underline');
  else if (s.strike) parts.push('text-decoration:line-through');
  return parts.join(';');
}

/**
 * Converts raw ANSI SGR terminal output into crisp styled HTML spans.
 */
export function ansiToHtml(raw: string): string {
  const normalized = resolveBackspaces(raw);
  // Match CSI sequences: ESC [ params finalByte
  // eslint-disable-next-line no-control-regex
  const rx = /\x1b\[([0-9;?]*)([@-~])/g;
  const state = defaultState();
  let lastIndex = 0;
  let out = '';
  let match: RegExpExecArray | null;

  const emitChunk = (chunk: string) => {
    if (!chunk) return;
    const escaped = linkifyEscapedText(escapeHtml(chunk));
    const style = buildStyleAttr(state);
    if (style) {
      out += `<span style="${style}">${escaped}</span>`;
    } else {
      out += escaped;
    }
  };

  while ((match = rx.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      emitChunk(normalized.slice(lastIndex, match.index));
    }
    lastIndex = rx.lastIndex;

    const paramsStr = match[1];
    const cmd = match[2];
    if (cmd !== 'm') continue; // ignore non-SGR CSI cursor/erase commands

    const codes = paramsStr === '' ? [0] : paramsStr.split(';').map((x) => (x === '' ? 0 : parseInt(x, 10)));
    for (let i = 0; i < codes.length; i++) {
      const c = codes[i];
      if (Number.isNaN(c) || c === 0) {
        Object.assign(state, defaultState());
      } else if (c === 1) {
        state.bold = true;
      } else if (c === 2) {
        state.dim = true;
      } else if (c === 3) {
        state.italic = true;
      } else if (c === 4) {
        state.underline = true;
      } else if (c === 9) {
        state.strike = true;
      } else if (c === 22) {
        state.bold = false;
        state.dim = false;
      } else if (c === 23) {
        state.italic = false;
      } else if (c === 24) {
        state.underline = false;
      } else if (c === 29) {
        state.strike = false;
      } else if (c >= 30 && c <= 37) {
        state.fg = ANSI_STD_COLORS[c - 30];
      } else if (c === 39) {
        state.fg = null;
      } else if (c >= 40 && c <= 47) {
        state.bg = ANSI_BG_COLORS[c - 40];
      } else if (c === 49) {
        state.bg = null;
      } else if (c >= 90 && c <= 97) {
        state.fg = ANSI_BRIGHT_COLORS[c - 90];
      } else if (c >= 100 && c <= 107) {
        state.bg = ANSI_BRIGHT_BG_COLORS[c - 100];
      } else if (c === 38 || c === 48) {
        const isFg = c === 38;
        const mode = codes[i + 1];
        if (mode === 5 && codes[i + 2] !== undefined) {
          const col = xterm256Color(codes[i + 2]);
          if (col) {
            if (isFg) state.fg = col;
            else state.bg = col;
          }
          i += 2;
        } else if (mode === 2 && codes[i + 4] !== undefined) {
          const col = `rgb(${codes[i + 2]},${codes[i + 3]},${codes[i + 4]})`;
          if (isFg) state.fg = col;
          else state.bg = col;
          i += 4;
        }
      }
    }
  }

  if (lastIndex < normalized.length) {
    emitChunk(normalized.slice(lastIndex));
  }

  return out;
}

/**
 * Enhances a rendered prose container in-place (idempotent):
 * - Converts `.nsk-magic-tabs` into interactive Apple segmented tabs
 * - Renders `code.language-ansi` (or blocks containing ESC / data-ansicode) into macOS dark terminal output
 * - Adds copy/fold toolbars to regular code blocks
 */
export function enhanceRichProse(
  root: HTMLElement,
  options: {
    autoFoldLongCode: boolean;
    reportRenderSize?: ReportRenderSize;
    onToast?: (text: string, tone?: 'default' | 'success' | 'error') => void;
    onDockTabs?: (groupIndex: number) => void;
  }
): void {
  const renderSize: ReportRenderSize = options.reportRenderSize || 'auto';

  // 1. Enhance NodeSeek Magic Tabs (:::: tabs / ::: tab-item)
  const existingEnhancedTabs = root.querySelectorAll('.ns-magic-tabs[data-ns-tabs-enhanced]').length;
  const tabWraps = Array.from(root.querySelectorAll<HTMLElement>('.nsk-magic-tabs:not([data-ns-tabs-enhanced])'));
  tabWraps.forEach((wrap, localIdx) => {
    const groupIndex = existingEnhancedTabs + localIdx;
    wrap.setAttribute('data-ns-tabs-enhanced', '1');
    wrap.setAttribute('data-ns-tab-group', String(groupIndex));
    wrap.setAttribute('data-report-size', renderSize);
    // Swap class to our isolated .ns-magic-tabs so NodeSeek's native CSS (e.g. "Only tab item is allowed in tabs" ::before) never bleeds in!
    wrap.classList.remove('nsk-magic-tabs', 'enabled');
    wrap.classList.add('ns-magic-tabs');
    const children = Array.from(wrap.children) as HTMLElement[];
    const pairs: Array<{ titleEl: HTMLElement; bodyEl: HTMLElement; label: string }> = [];

    for (let i = 0; i < children.length; i++) {
      const el = children[i];
      if (el.classList.contains('nsk-magic-tab-title')) {
        const next = children[i + 1];
        if (next && next.classList.contains('nsk-magic-tab-body')) {
          pairs.push({
            titleEl: el,
            bodyEl: next,
            label: (el.textContent || `标签 ${pairs.length + 1}`).trim(),
          });
          i++;
        }
      }
    }

    if (pairs.length === 0) return;

    // Inspect content types for concise badge label
    let combinedAnsiPlain = '';
    let imageOnlyCount = 0;
    for (const p of pairs) {
      const pre = p.bodyEl.querySelector<HTMLPreElement>('pre');
      const codeEl = pre?.querySelector<HTMLElement>('code');
      const isAnsi = Boolean(
        pre &&
          (pre.classList.contains('ns-ansi-pre') ||
            codeEl?.classList.contains('language-ansi') ||
            pre.querySelector('[data-ansicode="27"]') ||
            // eslint-disable-next-line no-control-regex
            /\x1b\[[0-9;]*m/.test(pre.textContent || ''))
      );
      if (isAnsi && pre) {
        const raw = pre.classList.contains('ns-ansi-rendered')
          ? pre.textContent || ''
          : codeEl
            ? extractRawAnsiFromCodeEl(codeEl)
            : pre.textContent || '';
        combinedAnsiPlain += '\n' + stripAnsi(raw);
      } else if (p.bodyEl.querySelector('img:not(.sticker)') && (p.bodyEl.textContent || '').trim().length < 40) {
        imageOnlyCount++;
      }
      // Stamp visible label for Compare-All mode
      p.bodyEl.setAttribute('data-tab-label', p.label);
    }
    const allImages = imageOnlyCount === pairs.length;
    if (allImages) wrap.classList.add('is-image-tabs');

    // Top utility header inside the tabs card
    const topMeta = document.createElement('div');
    topMeta.className = 'ns-magic-meta';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'ns-magic-meta-left';
    const badge = document.createElement('span');
    badge.className = 'ns-magic-kind-badge';
    badge.textContent = combinedAnsiPlain
      ? /硬件质量体检报告/.test(combinedAnsiPlain) && /IP质量体检报告/.test(combinedAnsiPlain)
        ? 'NodeQuality'
        : /硬件质量体检报告/.test(combinedAnsiPlain)
          ? 'HardwareQuality'
          : /IP质量体检报告/.test(combinedAnsiPlain)
            ? 'IPQuality'
            : '终端报告'
      : allImages
        ? '图集对比'
        : '多标签';
    const countSpan = document.createElement('span');
    countSpan.className = 'ns-magic-count';
    countSpan.textContent = `${pairs.length} 项`;
    titleWrap.appendChild(badge);
    titleWrap.appendChild(countSpan);
    topMeta.appendChild(titleWrap);

    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'ns-magic-meta-actions';

    // Compare-All toggle button
    const compareBtn = document.createElement('button');
    compareBtn.type = 'button';
    compareBtn.className = 'ns-magic-action-btn';
    compareBtn.textContent = '平铺对比';
    compareBtn.title = '同时展开全部标签页进行对照';
    compareBtn.onclick = (ev) => {
      ev.stopPropagation();
      const on = wrap.classList.toggle('is-compare-all');
      compareBtn.classList.toggle('is-active', on);
      compareBtn.textContent = on ? '单页切换' : '平铺对比';
      const curSize = (wrap.getAttribute('data-report-size') as ReportRenderSize) || 'auto';
      if (curSize === 'auto') {
        requestAnimationFrame(() => applyReportAnsiSizing(wrap, curSize));
      }
    };
    actionsWrap.appendChild(compareBtn);

    // Optional Left Expand Panel button (available inside PostSheet)
    if (options.onDockTabs) {
      const dockBtn = document.createElement('button');
      dockBtn.type = 'button';
      dockBtn.className = 'ns-magic-action-btn is-primary';
      dockBtn.textContent = '左侧展开';
      dockBtn.title = '在左侧面板展开此多标签内容，边看内容边刷评论 (快捷键 T)';
      dockBtn.onclick = (ev) => {
        ev.stopPropagation();
        options.onDockTabs?.(groupIndex);
      };
      actionsWrap.appendChild(dockBtn);
    }

    topMeta.appendChild(actionsWrap);

    const bar = document.createElement('div');
    bar.className = 'ns-magic-tabbar';
    bar.setAttribute('role', 'tablist');

    const activate = (idx: number, resyncAnsi = false) => {
      wrap.classList.remove('is-compare-all');
      compareBtn.classList.remove('is-active');
      compareBtn.textContent = '平铺对比';
      pairs.forEach((p, i) => {
        p.bodyEl.classList.toggle('is-active', i === idx);
      });
      bar.querySelectorAll<HTMLButtonElement>('.ns-magic-tab-btn').forEach((btn, i) => {
        const active = i === idx;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
      });
      if (resyncAnsi) {
        const curSize = (wrap.getAttribute('data-report-size') as ReportRenderSize) || 'auto';
        if (curSize === 'auto') {
          requestAnimationFrame(() => applyReportAnsiSizing(wrap, curSize));
        }
      }
    };

    pairs.forEach((p, idx) => {
      p.titleEl.style.display = 'none';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ns-magic-tab-btn${idx === 0 ? ' is-active' : ''}`;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(idx === 0));
      btn.textContent = p.label;
      btn.onclick = (ev) => {
        ev.stopPropagation();
        activate(idx, true);
      };
      bar.appendChild(btn);
    });

    const firstChild = wrap.firstChild;
    wrap.insertBefore(topMeta, firstChild);
    wrap.insertBefore(bar, firstChild);
    activate(0);
  });

  // Sync data-report-size on already-enhanced inline tabs when preference changes
  root.querySelectorAll<HTMLElement>('.ns-magic-tabs').forEach((wrap) => {
    wrap.setAttribute('data-report-size', renderSize);
  });

  // Ensure prose images decode asynchronously, lazy-load, tag theme/custom stickers,
  // prefer bundled extension assets when present, and bind CDN mirror fallbacks.
  bindStickerImageFallbacks(root, '.ns-prose img');

  // 2. Enhance ANSI Terminal Blocks & Regular Code Blocks
  const hasAnyMagicTabs = root.querySelector('.ns-magic-tabs, .nsk-magic-tabs') !== null;
  root.querySelectorAll<HTMLPreElement>('pre:not([data-ns-enhanced])').forEach((pre) => {
    if (!pre.closest('.ns-prose')) return;
    pre.setAttribute('data-ns-enhanced', '1');
    const codeEl = pre.querySelector<HTMLElement>('code');
    const isAnsi = isAnsiPreElement(pre);

    if (isAnsi) {
      let plainForCopy = '';
      if (!pre.classList.contains('ns-ansi-rendered')) {
        const rawAnsi = codeEl ? extractRawAnsiFromCodeEl(codeEl) : pre.textContent || '';
        plainForCopy = stripAnsi(rawAnsi);
        const renderedHtml = ansiToHtml(rawAnsi);
        if (codeEl) {
          codeEl.innerHTML = renderedHtml;
        } else {
          pre.innerHTML = `<code class="language-ansi">${renderedHtml}</code>`;
        }
        pre.classList.add('ns-ansi-pre', 'ns-ansi-rendered');
      } else {
        plainForCopy = pre.textContent || '';
      }

      const maxCols = estimateTerminalCols(plainForCopy);
      const lineCount = plainForCopy.split('\n').length;
      pre.dataset.ansiCols = String(maxCols);

      const width = pre.clientWidth || pre.parentElement?.clientWidth || root.clientWidth || 720;
      const px = resolveReportAnsiFontSize(renderSize, maxCols, Math.max(260, width - 8));
      pre.style.setProperty('font-size', `${px}px`, 'important');
      pre.classList.toggle('is-auto-fit', renderSize === 'auto' && maxCols >= 56);

      const bar = document.createElement('div');
      bar.className = 'ns-code-toolbar ns-ansi-toolbar';

      // Standalone long ANSI report (only when extractTabGroupsFromHtml falls back to standalone ANSI)
      const inMagicTab = Boolean(pre.closest('.ns-magic-tabs, .nsk-magic-tabs, .ns-report-dock'));
      if (options.onDockTabs && !inMagicTab && !hasAnyMagicTabs && lineCount >= 12) {
        const dockBtn = document.createElement('button');
        dockBtn.type = 'button';
        dockBtn.className = 'ns-btn ns-btn-secondary ns-btn-sm';
        dockBtn.textContent = '左侧展开';
        dockBtn.title = '在左侧面板展开此报告 (快捷键 T)';
        dockBtn.onclick = (ev) => {
          ev.stopPropagation();
          options.onDockTabs?.(0);
        };
        bar.appendChild(dockBtn);
      }

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'ns-btn ns-btn-secondary ns-btn-sm';
      copyBtn.textContent = '复制文本';
      copyBtn.onclick = async (ev) => {
        ev.stopPropagation();
        try {
          await navigator.clipboard.writeText(plainForCopy);
          copyBtn.textContent = '已复制';
          setTimeout(() => {
            copyBtn.textContent = '复制文本';
          }, 1400);
        } catch {
          options.onToast?.('复制失败', 'error');
        }
      };
      bar.appendChild(copyBtn);
      pre.insertAdjacentElement('afterend', bar);
      return;
    }

    // Regular (non-ANSI) code block
    const codeText = pre.textContent || '';
    const lineCount = codeText.split('\n').length;
    const inMagicTab = Boolean(pre.closest('.ns-magic-tabs, .nsk-magic-tabs'));
    const shouldFold = options.autoFoldLongCode && !inMagicTab && lineCount > 18;
    if (shouldFold) pre.classList.add('is-folded');

    const bar = document.createElement('div');
    bar.className = 'ns-code-toolbar';

    if (shouldFold) {
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'ns-btn ns-btn-secondary ns-btn-sm';
      toggleBtn.textContent = `展开完整代码 (${lineCount} 行)`;
      toggleBtn.onclick = (ev) => {
        ev.stopPropagation();
        const folded = pre.classList.toggle('is-folded');
        toggleBtn.textContent = folded ? `展开完整代码 (${lineCount} 行)` : '折叠代码';
      };
      bar.appendChild(toggleBtn);
    }

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'ns-btn ns-btn-secondary ns-btn-sm';
    copyBtn.textContent = '复制代码';
    copyBtn.onclick = async (ev) => {
      ev.stopPropagation();
      try {
        await navigator.clipboard.writeText(codeText);
        copyBtn.textContent = '已复制';
        setTimeout(() => {
          copyBtn.textContent = '复制代码';
        }, 1400);
      } catch {
        options.onToast?.('复制失败', 'error');
      }
    };
    bar.appendChild(copyBtn);
    pre.insertAdjacentElement('afterend', bar);
  });
}

/**
 * Optimises rendered images inside prose / DM / preview containers:
 *  - Tags built-in & custom stickers with `.sticker.ns-large-sticker`
 *  - Rewrites known built-in theme sticker URLs to local extension assets (0ms) when available
 *  - Binds multi-hop mirror fallbacks (local -> jsDelivr <-> GitHub raw) and recovers
 *    images that already failed before the effect ran.
 */
export function bindStickerImageFallbacks(
  root: ParentNode | null | undefined,
  selector = 'img'
): void {
  if (!root) return;
  root.querySelectorAll<HTMLImageElement>(selector).forEach((img) => {
    if (!img.getAttribute('decoding')) img.decoding = 'async';
    if (!img.getAttribute('loading')) img.loading = 'lazy';

    const attrSrc = (img.getAttribute('src') || '').trim();
    const rawSrc = attrSrc || img.src || '';
    const alt = img.getAttribute('alt') || '';

    if (!img.classList.contains('sticker') && isThemeOrCustomStickerImg(rawSrc, alt)) {
      img.classList.add('sticker', 'ns-large-sticker');
    }

    const localThemeSrc = resolveLocalThemeStickerUrl(rawSrc);
    if (localThemeSrc && localThemeSrc !== rawSrc && !img.dataset.nsLocalApplied) {
      img.dataset.nsLocalApplied = '1';
      const fallback = resolveStickerCdnFallback(localThemeSrc) || rawSrc;
      if (fallback && fallback !== localThemeSrc && !img.getAttribute('data-ns-fallback-src')) {
        img.setAttribute('data-ns-fallback-src', fallback);
      }
      img.src = localThemeSrc;
    }

    if (img.dataset.nsCdnBound) return;
    const currentSrc = (img.getAttribute('src') || img.src || '').trim();
    const initialFallback =
      (img.getAttribute('data-ns-fallback-src') || '').trim() ||
      resolveStickerCdnFallback(currentSrc);
    if (!initialFallback) return;

    img.dataset.nsCdnBound = '1';
    const tried = new Set<string>([currentSrc, img.src].filter(Boolean));
    const tryNextFallback = () => {
      const candidates = [
        (img.getAttribute('data-ns-fallback-src') || '').trim(),
        resolveStickerCdnFallback((img.getAttribute('src') || '').trim()) || '',
        resolveStickerCdnFallback(img.src || '') || '',
      ];
      for (const next of candidates) {
        if (next && !tried.has(next)) {
          tried.add(next);
          img.src = next;
          return;
        }
      }
    };

    img.addEventListener('error', tryNextFallback);
    if (img.complete && img.naturalWidth === 0) {
      tryNextFallback();
    }
  });
}
