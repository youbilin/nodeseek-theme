/* ==========================================================================
   One-Click Markdown Exporter for NodeSeek Posts
   Produces Obsidian / Typora / GitHub-ready Markdown with:
   - Clean YAML Frontmatter metadata
   - Automatic ANSI escape stripping inside ```ansi terminal reports
   - NodeSeek `:::: tabs` / `::: tab-item` conversion to standard headings
   - Relative URL absolutization to https://www.nodeseek.com/...
   - Safe cross-platform filename sanitization
   ========================================================================== */

import type { ExportMdMode, NsCommentItem, NsPostDetail } from '../types/nodeseek';
import { formatExactTime } from '../services/nodeseek-api';
import { stripAnsi } from './rich-render';

const NODESEEK_ORIGIN = 'https://www.nodeseek.com';

function yamlEscape(value: string): string {
  const cleaned = value.replace(/\r?\n/g, ' ').trim();
  return `"${cleaned.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function absolutizeRelativeUrls(md: string): string {
  // Markdown links & images: [text](/path) or ![alt](/path)
  return md.replace(
    /(!?\[[^\]]*\]\()(\/(?!\/)[^)\s]+)(\))/g,
    (_, prefix: string, path: string, suffix: string) => `${prefix}${NODESEEK_ORIGIN}${path}${suffix}`
  );
}

/**
 * Cleans NodeSeek-flavored Markdown into standard portable Markdown:
 * - Converts `:::: tabs` / `::: tab-item Title` blocks into readable `### Title` sections
 * - Strips ANSI escape sequences inside ```ansi code fences into clean ```text blocks
 * - Converts relative NodeSeek URLs into absolute https://www.nodeseek.com/... links
 */
export function cleanNodeSeekMarkdown(
  raw: string,
  options: { cleanRich?: boolean } = { cleanRich: true }
): string {
  if (!raw) return '';
  let md = raw.replace(/\r\n/g, '\n');

  if (options.cleanRich !== false) {
    // 1. Convert :::: tabs / ::: tab-item blocks into standard headings
    md = md.replace(
      /^::::\s*tabs[ \t]*\n([\s\S]*?)^::::[ \t]*$/gm,
      (_, inner: string) => {
        const sections: string[] = [];
        const itemRx = /^:::\s*tab-item[ \t]+([^\n]+)\n([\s\S]*?)^:::[ \t]*$/gm;
        let m: RegExpExecArray | null;
        while ((m = itemRx.exec(inner)) !== null) {
          const title = m[1].trim();
          const body = m[2].trim();
          sections.push(`### ${title}\n\n${body}`);
        }
        return sections.length > 0 ? sections.join('\n\n') : inner;
      }
    );

    // 2. Clean ANSI escape sequences in ```ansi (or any code block containing ESC)
    md = md.replace(/```([\w-]*)\n([\s\S]*?)```/g, (full, lang: string, code: string) => {
      const normLang = String(lang || '').toLowerCase();
      // eslint-disable-next-line no-control-regex
      const hasEsc = /\x1b\[[0-9;?]*[ -/]*[@-~]/.test(code);
      if (normLang === 'ansi' || hasEsc) {
        const plain = stripAnsi(code).replace(/\n$/, '');
        return `\`\`\`text\n${plain}\n\`\`\``;
      }
      return full;
    });
  }

  md = absolutizeRelativeUrls(md);
  return md.trim();
}

/**
 * Fallback converter when a comment lacks raw `markdown`.
 */
function htmlToFallbackMarkdown(html: string): string {
  if (!html) return '';
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src') || '';
      const alt = img.getAttribute('alt') || 'image';
      const abs = src.startsWith('/') ? `${NODESEEK_ORIGIN}${src}` : src;
      img.replaceWith(doc.createTextNode(`![${alt}](${abs})`));
    });
    doc.querySelectorAll('a').forEach((a) => {
      const href = a.getAttribute('href') || '';
      const abs = href.startsWith('/') ? `${NODESEEK_ORIGIN}${href}` : href;
      const text = (a.textContent || abs).trim();
      a.replaceWith(doc.createTextNode(`[${text}](${abs})`));
    });
    doc.querySelectorAll('pre').forEach((pre) => {
      const txt = stripAnsi(pre.textContent || '').trimEnd();
      pre.replaceWith(doc.createTextNode(`\n\`\`\`text\n${txt}\n\`\`\`\n`));
    });
    return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  } catch {
    return html.replace(/<[^>]+>/g, '').trim();
  }
}

function getCommentMarkdown(c: NsCommentItem, cleanRich = true): string {
  if (c.markdown && c.markdown.trim()) {
    return cleanNodeSeekMarkdown(c.markdown, { cleanRich });
  }
  return htmlToFallbackMarkdown(c.html);
}

export interface BuildMarkdownOptions {
  mode: ExportMdMode;
  cleanRich?: boolean;
  includeFrontmatter?: boolean;
}

export function buildPostMarkdown(
  post: NsPostDetail,
  comments: NsCommentItem[],
  options: BuildMarkdownOptions
): string {
  const { mode, cleanRich = true, includeFrontmatter = true } = options;
  const sorted = [...comments].sort((a, b) => a.floorIndex - b.floorIndex);
  const op = sorted.find((c) => c.floorIndex === 0);
  const replies = sorted.filter((c) => c.floorIndex > 0);
  const includedReplies =
    mode === 'op'
      ? []
      : mode === 'op-replies'
        ? replies.filter((c) => c.poster.uid === post.op.uid)
        : replies;

  const postUrl = `${NODESEEK_ORIGIN}/post-${post.postId}-1`;
  const createdAt = op
    ? op.time.createdDateFormated || formatExactTime(op.time.createdDate) || op.time.createdDateRel
    : '';
  const exportedAt = formatExactTime(new Date().toISOString());

  const lines: string[] = [];

  if (includeFrontmatter) {
    lines.push('---');
    lines.push(`title: ${yamlEscape(post.title)}`);
    lines.push(`post_id: ${post.postId}`);
    lines.push(`url: ${postUrl}`);
    lines.push(`author: ${yamlEscape(`${post.op.name} (UID ${post.op.uid})`)}`);
    lines.push(`category: ${yamlEscape(post.categoryWord || post.category)}`);
    if (createdAt) lines.push(`created_at: ${yamlEscape(createdAt)}`);
    lines.push(`exported_at: ${yamlEscape(exportedAt)}`);
    lines.push(`views: ${post.views}`);
    lines.push(`exported_replies: ${includedReplies.length}`);
    lines.push('---');
    lines.push('');
  }

  lines.push(`# ${post.title}`);
  lines.push('');
  const metaBits = [
    `**作者**：[${post.op.name}](${NODESEEK_ORIGIN}/space/${post.op.uid})`,
    post.categoryWord ? `**版块**：${post.categoryWord}` : '',
    createdAt ? `**发布时间**：${createdAt}` : '',
    `**浏览**：${post.views}`,
    `**原文**：${postUrl}`,
  ].filter(Boolean);
  lines.push(`> ${metaBits.join(' · ')}`);
  lines.push('');

  if (op) {
    lines.push(getCommentMarkdown(op, cleanRich));
  } else {
    lines.push('_（主帖内容为空）_');
  }

  if (includedReplies.length > 0) {
    lines.push('');
    lines.push('---');
    lines.push('');
    const heading =
      mode === 'op-replies'
        ? `## 楼主补充与回复（共 ${includedReplies.length} 条）`
        : `## 讨论评论（共 ${includedReplies.length} 条）`;
    lines.push(heading);
    lines.push('');

    for (const c of includedReplies) {
      const timeStr = c.time.createdDateFormated || formatExactTime(c.time.createdDate) || c.time.createdDateRel;
      const badges: string[] = [];
      if (c.poster.isOp || c.poster.uid === post.op.uid) badges.push('楼主');
      if (c.pined) badges.push('置顶');
      if (c.hot) badges.push('热评');
      const badgeStr = badges.length > 0 ? ` \`${badges.join(' / ')}\`` : '';
      const stats: string[] = [];
      if (c.upvoteCount > 0) stats.push(`👍 ${c.upvoteCount}`);
      if (c.likeCount > 0) stats.push(`🍗 ${c.likeCount}`);
      const statStr = stats.length > 0 ? ` · ${stats.join(' ')}` : '';

      lines.push(`### #${c.floorIndex} · ${c.poster.name}${badgeStr}`);
      lines.push(`*${timeStr}${statStr}*`);
      lines.push('');
      lines.push(getCommentMarkdown(c, cleanRich));
      lines.push('');
    }
  }

  return `${lines.join('\n').trim()}\n`;
}

export function buildSafeMdFilename(post: NsPostDetail, mode: ExportMdMode): string {
  const cleanTitle = (post.title || `post-${post.postId}`)
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
  const cat = (post.categoryWord || '').replace(/[\\/:*?"<>|\s]+/g, '');
  const prefix = cat ? `[${cat}] ` : '';
  const suffix = mode === 'all' ? '_完整讨论' : mode === 'op-replies' ? '_含楼主回复' : '';
  return `${prefix}${cleanTitle}${suffix}_${post.postId}.md`;
}

export function downloadMarkdownFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}
