import type { StickerGroup } from '../../types/nodeseek';
import { ansiToHtml } from '../../utils/rich-render';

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
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMarkdownSegment(md: string): string {
  if (!md) return '';
  const codeBlocks: string[] = [];
  let text = md.replace(/\r\n/g, '\n').replace(/```([\w-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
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
    return `@@CODEBLOCK_${idx}@@`;
  });

  text = escapeHtml(text);

  text = text.replace(/^### (.+)$/gm, '<h3>$1</h3>');
  text = text.replace(/^## (.+)$/gm, '<h2>$1</h2>');
  text = text.replace(/^# (.+)$/gm, '<h1>$1</h1>');
  text = text.replace(/^&gt; ?(.+)$/gm, '<blockquote><p>$1</p></blockquote>');

  // Markdown images: ![alt](url) or ![alt](url "title")
  const imgTokens: string[] = [];
  text = text.replace(
    /!\[([^\]]*)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)(?:\s+(?:&quot;[^&]*&quot;|'[^']*'))?\)/g,
    (_, alt, src) => {
      const idx = imgTokens.length;
      imgTokens.push(`<img src="${src}" alt="${alt || 'image'}" loading="lazy" class="ns-md-img" />`);
      return `@@MDIMG_${idx}@@`;
    }
  );

  // Markdown links: [label](url) or [label](url "title") — supports nested images like [![alt](img)](href "title")!
  text = text.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)(?:\s+(?:&quot;([^&]*)&quot;|'([^']*)'))?\)/g,
    (_, label, href, title1, title2) => {
      const isInternal = href.startsWith('/') || href.includes('nodeseek.com');
      const target = isInternal ? '' : ' target="_blank" rel="noopener noreferrer"';
      const title = title1 || title2;
      const titleAttr = title ? ` title="${title}"` : '';
      return `<a href="${href}"${target}${titleAttr}>${label}</a>`;
    }
  );

  text = text.replace(/(^|[\s(>])(https?:\/\/[^\s<)"]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  text = text.replace(/@@MDIMG_(\d+)@@/g, (_, idx) => imgTokens[Number(idx)] || '');
  text = text.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
  text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');

  text = text.replace(/:([a-z]+\d+):/g, (full, key) => {
    const st = STICKER_LOOKUP.get(key);
    if (!st) return full;
    if (st.isVideo) {
      return `<video autoplay loop muted playsinline class="sticker" width="44" height="44"><source src="${st.url}" type="video/webm" /></video>`;
    }
    return `<img class="sticker" src="${st.url}" alt="${key}" loading="lazy" />`;
  });

  text = text
    .split(/\n{2,}/)
    .map((para) => {
      const trimmed = para.trim();
      if (!trimmed) return '';
      if (/^<(h[1-3]|blockquote|pre|div)|^@@CODEBLOCK_|^@@TABBLOCK_/.test(trimmed)) return trimmed;
      return `<p>${trimmed.replace(/\n/g, '<br/>')}</p>`;
    })
    .join('\n');

  text = text.replace(/@@CODEBLOCK_(\d+)@@/g, (_, idx) => codeBlocks[Number(idx)] || '');
  return text;
}

export function renderBasicMarkdown(md: string): string {
  if (!md) return '';
  const normalized = md.replace(/\r\n/g, '\n');
  const tabBlocks: string[] = [];

  // Support NodeSeek's `:::: tabs` / `::: tab-item Title` ... `:::` ... `::::` syntax (used by NodeQuality!)
  const withTabPlaceholders = normalized.replace(
    /^::::\s*tabs[ \t]*\n([\s\S]*?)^::::[ \t]*$/gm,
    (_, inner: string) => {
      const items: Array<{ title: string; body: string }> = [];
      const itemRx = /^:::\s*tab-item[ \t]+([^\n]+)\n([\s\S]*?)^:::[ \t]*$/gm;
      let m: RegExpExecArray | null;
      while ((m = itemRx.exec(inner)) !== null) {
        items.push({ title: m[1].trim(), body: m[2].trim() });
      }
      if (items.length === 0) return inner;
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

  let rendered = renderMarkdownSegment(withTabPlaceholders);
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
