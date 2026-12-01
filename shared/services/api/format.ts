import type { NsCommentItem, StickerGroup } from '../../types/nodeseek';
import { ansiToHtml, escapeHtml } from '../../utils/rich-render';

/* ── Official NodeSeek Stickers ───────────────────────────────────────────── */
export const STICKER_GROUPS: StickerGroup[] = [
  {
    group: 'ac',
    cn_text: 'AC娘',
    files: [
      ...Array.from({ length: 54 }, (_, i) => `${String(i + 1).padStart(2, '0')}.png`),
      ...Array.from({ length: 40 }, (_, i) => `${1001 + i}.png`),
      ...Array.from({ length: 55 }, (_, i) => `${2001 + i}.png`),
    ],
  },
  {
    group: 'yct',
    cn_text: '洋葱头',
    files: Array.from({ length: 22 }, (_, i) => `${String(i + 1).padStart(3, '0')}.gif`),
  },
  {
    group: 'xhj',
    cn_text: '小黄鸡',
    files: [
      '001.png', '002.png', '003.png', '004.gif', '005.png', '006.png', '007.png', '008.gif',
      '009.gif', '010.gif', '011.png', '012.gif', '013.gif', '014.gif', '015.gif', '016.gif',
      '017.gif', '018.gif', '019.gif', '020.gif', '021.gif', '022.png', '023.gif', '024.png',
      '025.png', '026.gif', '027.gif', '028.gif', '029.gif', '030.gif', '031.png', '032.png',
    ],
  },
  {
    group: 'emoji',
    cn_text: 'Fluent',
    is_video: true,
    files: Array.from({ length: 49 }, (_, i) => String(i).padStart(2, '0')),
  },
];

export function stickerMarkdown(group: string, file: string): string {
  const stem = file.replace(/\.[^.]+$/, '');
  return `:${group}${stem}:`;
}

export function stickerPreviewUrl(group: string, file: string, isVideo?: boolean): string {
  if (isVideo) return `/static/image/sticker/${group}/${file}.webm`;
  return `/static/image/sticker/${group}/${file}`;
}

const STICKER_LOOKUP = new Map<string, { url: string; isVideo?: boolean }>();
for (const g of STICKER_GROUPS) {
  for (const f of g.files) {
    const stem = f.replace(/\.[^.]+$/, '');
    STICKER_LOOKUP.set(`${g.group}${stem}`, {
      url: stickerPreviewUrl(g.group, f, g.is_video),
      isVideo: g.is_video,
    });
  }
}

/* ── Safe Lightweight Markdown Renderer (for previews, DMs, Space readme) ── */
const SAFE_URL_RX = /^(?:https?:\/\/|\/)/i;

function renderInlineMarkdown(input: string): string {
  if (!input) return '';

  // 1. Protect inline code spans first so symbols inside `...` are never mangled
  const codeSpans: string[] = [];
  let text = input.replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = codeSpans.length;
    codeSpans.push(`<code>${code}</code>`);
    return `@@INLINECODE_${idx}@@`;
  });

  // 2. Markdown images: ![alt](url) or ![alt](url "title") — supports URLs with balanced parens or <url>
  const imgTokens: string[] = [];
  text = text.replace(
    /!\[([^\]]*)\]\(\s*(?:&lt;([^&]+)&gt;|((?:https?:\/\/|\/)[^\s)]*(?:\([^\s)]*\)[^\s)]*)*))(?:\s+(?:&quot;([^&]*)&quot;|&#39;([^&]*)&#39;|'([^']*)'))?\s*\)/g,
    (_, alt, angleUrl, normalUrl, title1, title2, title3) => {
      const src = (angleUrl || normalUrl || '').trim();
      if (!src || !SAFE_URL_RX.test(src)) return _;
      const title = title1 || title2 || title3;
      const titleAttr = title ? ` title="${title}"` : '';
      const idx = imgTokens.length;
      imgTokens.push(`<img src="${src}" alt="${alt || 'image'}"${titleAttr} loading="lazy" decoding="async" class="ns-md-img" />`);
      return `@@MDIMG_${idx}@@`;
    }
  );

  // 3. Markdown links: [label](url) or [label](url "title") — supports nested images like [![alt](img)](href)
  const linkTokens: string[] = [];
  text = text.replace(
    /\[([^\]]+)\]\(\s*(?:&lt;([^&]+)&gt;|((?:https?:\/\/|\/)[^\s)]*(?:\([^\s)]*\)[^\s)]*)*))(?:\s+(?:&quot;([^&]*)&quot;|&#39;([^&]*)&#39;|'([^']*)'))?\s*\)/g,
    (_, label: string, angleHref, normalHref, title1, title2, title3) => {
      const href = (angleHref || normalHref || '').trim();
      if (!href || !SAFE_URL_RX.test(href)) return _;
      const isInternal = href.startsWith('/') || href.includes('nodeseek.com');
      const target = isInternal ? '' : ' target="_blank" rel="noopener noreferrer"';
      const title = title1 || title2 || title3;
      const titleAttr = title ? ` title="${title}"` : '';
      // Style label text BEFORE assembling <a> so URLs containing ** or ~~ are never corrupted
      const styledLabel = label
        .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
        .replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
      const idx = linkTokens.length;
      linkTokens.push(`<a href="${href}"${target}${titleAttr}>${styledLabel}</a>`);
      return `@@MDLINK_${idx}@@`;
    }
  );

  // 4. Autolink bare URLs (safe because images and markdown links are already tokenized)
  text = text.replace(
    /(^|[\s(>：:])(https?:\/\/[^\s<)"']+)/g,
    '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>'
  );

  // 5. Bold / Strikethrough / Italic
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
  text = text.replace(/(^|[^*\w])\*([^*\n]+)\*/g, '$1<em>$2</em>');

  // Restore links, images, and inline code
  text = text.replace(/@@MDLINK_(\d+)@@/g, (_, idx) => linkTokens[Number(idx)] || '');
  text = text.replace(/@@MDIMG_(\d+)@@/g, (_, idx) => imgTokens[Number(idx)] || '');
  text = text.replace(/@@INLINECODE_(\d+)@@/g, (_, idx) => codeSpans[Number(idx)] || '');

  // 6. Official NodeSeek stickers
  text = text.replace(/:([a-z]+\d+):/g, (full, key) => {
    const st = STICKER_LOOKUP.get(key);
    if (!st) return full;
    if (st.isVideo) {
      return `<video autoplay loop muted playsinline class="sticker" width="76" height="76"><source src="${st.url}" type="video/webm" /></video>`;
    }
    return `<img class="sticker" src="${st.url}" alt="${key}" loading="lazy" />`;
  });

  return text;
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((c) => c.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length >= 1 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function renderMarkdownSegment(md: string): string {
  if (!md) return '';
  const codeBlocks: string[] = [];
  let text = md.replace(/\r\n/g, '\n').replace(/```([\w-]*)[ \t]*\n([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    const normLang = String(lang || 'text').toLowerCase();
    // eslint-disable-next-line no-control-regex
    if (normLang === 'ansi' || /\x1b\[[0-9;]*m/.test(code)) {
      codeBlocks.push(
        `<pre class="ns-ansi-pre ns-ansi-rendered"><code class="language-ansi">${ansiToHtml(code.replace(/\n$/, ''))}</code></pre>`
      );
    } else {
      codeBlocks.push(
        `<pre><code class="language-${escapeHtml(normLang)}">${escapeHtml(code.trimEnd())}</code></pre>`
      );
    }
    return `\n@@CODEBLOCK_${idx}@@\n`;
  });

  text = escapeHtml(text);

  const lines = text.split('\n');
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Standalone code block or magic-tab placeholder
    if (/^@@(?:CODEBLOCK|TABBLOCK)_\d+@@$/.test(trimmed)) {
      blocks.push(trimmed);
      i++;
      continue;
    }

    // Horizontal rule: --- / *** / ___
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      blocks.push('<hr />');
      i++;
      continue;
    }

    // Headings: # .. ######
    const headingMatch = /^(#{1,6})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      blocks.push(`<h${level}>${renderInlineMarkdown(headingMatch[2].trim())}</h${level}>`);
      i++;
      continue;
    }

    // Blockquote (consecutive > lines)
    if (/^&gt;(?:\s|$)/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^&gt;(?:\s|$)/.test(lines[i].trim())) {
        quoteLines.push(lines[i].trim().replace(/^&gt;\s?/, ''));
        i++;
      }
      blocks.push(`<blockquote><p>${quoteLines.map((l) => renderInlineMarkdown(l)).join('<br/>')}</p></blockquote>`);
      continue;
    }

    // GFM Table: header row + separator row
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      const sepCells = splitTableRow(lines[i + 1]);
      const aligns = sepCells.map((c) => {
        if (c.startsWith(':') && c.endsWith(':')) return 'center';
        if (c.endsWith(':')) return 'right';
        return 'left';
      });
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        bodyRows.push(splitTableRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers
        .map((h, idx) => `<th style="text-align:${aligns[idx] || 'left'}">${renderInlineMarkdown(h)}</th>`)
        .join('')}</tr></thead>`;
      const tbody =
        bodyRows.length > 0
          ? `<tbody>${bodyRows
              .map(
                (row) =>
                  `<tr>${headers
                    .map(
                      (_, idx) =>
                        `<td style="text-align:${aligns[idx] || 'left'}">${renderInlineMarkdown(row[idx] || '')}</td>`
                    )
                    .join('')}</tr>`
              )
              .join('')}</tbody>`
          : '';
      blocks.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    // Unordered list: - / * / +
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
        i++;
      }
      blocks.push(`<ul>${items.map((it) => `<li>${renderInlineMarkdown(it)}</li>`).join('')}</ul>`);
      continue;
    }

    // Ordered list: 1. / 2. ...
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      blocks.push(`<ol>${items.map((it) => `<li>${renderInlineMarkdown(it)}</li>`).join('')}</ol>`);
      continue;
    }

    // Regular paragraph (consume until blank line or next block construct)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        /^@@(?:CODEBLOCK|TABBLOCK)_\d+@@$/.test(cur) ||
        /^(?:---+|\*\*\*+|___+)$/.test(cur) ||
        /^#{1,6}\s+/.test(cur) ||
        /^&gt;(?:\s|$)/.test(cur) ||
        /^[-*+]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        (cur.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(lines[i]);
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push(`<p>${paraLines.map((l) => renderInlineMarkdown(l)).join('<br/>')}</p>`);
    }
  }

  let out = blocks.join('\n');
  out = out.replace(/@@CODEBLOCK_(\d+)@@/g, (_, idx) => codeBlocks[Number(idx)] || '');
  return out;
}

export function renderBasicMarkdown(md: string): string {
  if (!md) return '';
  const normalized = md.replace(/\r\n/g, '\n');

  // Protect top-level fenced code blocks before parsing :::: tabs so examples inside ``` fences stay intact
  const protectedFences: string[] = [];
  const withFenceGuards = normalized.replace(/```[\w-]*[ \t]*\n[\s\S]*?```/g, (block) => {
    const idx = protectedFences.length;
    protectedFences.push(block);
    return `@@RAWFENCE_${idx}@@`;
  });

  const tabBlocks: string[] = [];

  // Support NodeSeek's `:::: tabs` / `::: tab-item Title` ... `:::` ... `::::` syntax (used by NodeQuality!)
  const withTabPlaceholders = withFenceGuards.replace(
    /^::::\s*tabs[ \t]*\n([\s\S]*?)^::::[ \t]*$/gm,
    (_, inner: string) => {
      const restoredInner = inner.replace(/@@RAWFENCE_(\d+)@@/g, (__, i) => protectedFences[Number(i)] || '');
      const items: Array<{ title: string; body: string }> = [];
      const itemRx = /^:::\s*tab-item[ \t]+([^\n]+)\n([\s\S]*?)^:::[ \t]*$/gm;
      let m: RegExpExecArray | null;
      while ((m = itemRx.exec(restoredInner)) !== null) {
        items.push({ title: m[1].trim(), body: m[2].trim() });
      }
      if (items.length === 0) return restoredInner;
      const idx = tabBlocks.length;
      const html = `<div class="nsk-magic-tabs">${items
        .map(
          (it) =>
            `<div class="nsk-magic-tab-title">${escapeHtml(it.title)}</div><div class="nsk-magic-tab-body">${renderMarkdownSegment(it.body)}</div>`
        )
        .join('')}</div>`;
      tabBlocks.push(html);
      return `\n@@TABBLOCK_${idx}@@\n`;
    }
  );

  const restoredFences = withTabPlaceholders.replace(
    /@@RAWFENCE_(\d+)@@/g,
    (_, idx) => protectedFences[Number(idx)] || ''
  );

  let rendered = renderMarkdownSegment(restoredFences);
  rendered = rendered.replace(/@@TABBLOCK_(\d+)@@/g, (_, idx) => tabBlocks[Number(idx)] || '');
  return rendered;
}

/* ── Time Formatting Helpers ──────────────────────────────────────────────── */
export function formatRelativeTime(isoOrDate?: string, fallback?: string): string {
  if (!isoOrDate) return fallback || '';
  const ts = Date.parse(isoOrDate);
  if (Number.isNaN(ts)) return fallback || isoOrDate;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  if (diffSec < 86400 * 30) return `${Math.floor(diffSec / 86400)} 天前`;
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const nowYear = new Date().getFullYear();
  return y === nowYear ? `${m}-${day}` : `${y}-${m}-${day}`;
}

export function formatExactTime(isoOrDate?: string): string {
  if (!isoOrDate) return '';
  const ts = Date.parse(isoOrDate);
  if (Number.isNaN(ts)) return isoOrDate;
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function hasEditedTime(time?: NsCommentItem['time'] | null): boolean {
  return Boolean(time && (time.editedDate || time.editedDateFormated || time.editedDateRel));
}

export function formatEditedText(time?: NsCommentItem['time'] | null): string {
  if (!hasEditedTime(time) || !time) return '';
  const raw = time.editedDate || time.editedDateFormated;
  if (raw) {
    const ts = Date.parse(raw.includes('T') ? raw : raw.replace(' ', 'T'));
    if (!Number.isNaN(ts)) {
      const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
      if (diffSec < 60) return '编辑于 刚刚';
      if (diffSec < 3600) return `编辑于 ${Math.floor(diffSec / 60)} 分钟前`;
      if (diffSec < 86400) return `编辑于 ${Math.floor(diffSec / 3600)} 小时前`;
      if (diffSec < 86400 * 30) return `编辑于 ${Math.floor(diffSec / 86400)} 天前`;
      const d = new Date(ts);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      const nowYear = new Date().getFullYear();
      return y === nowYear ? `编辑于 ${m}-${day} ${hh}:${mm}` : `编辑于 ${y}-${m}-${day} ${hh}:${mm}`;
    }
  }
  const fallback = (time.editedDateFormated || time.editedDateRel || '').replace(/^edited\s+/i, '').trim();
  return fallback ? `编辑于 ${fallback}` : '已编辑';
}

export function formatEditedTooltip(time?: NsCommentItem['time'] | null): string {
  if (!hasEditedTime(time) || !time) return '';
  const exact = time.editedDateFormated || formatExactTime(time.editedDate) || time.editedDateRel || '';
  const base = exact ? `编辑于 ${exact}` : '已编辑';
  return time.editedBy ? `${base} · 编辑者 ${time.editedBy}` : base;
}
