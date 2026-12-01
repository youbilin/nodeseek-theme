import { useMemo } from 'preact/hooks';
import type { NsCommentItem, NsPostDetail } from '@ns-shared/types/nodeseek';
import {
  extractTabGroupsFromHtml,
  isAnsiPreElement,
  type ReportTabGroup,
} from '@ns-shared/utils/report-tabs';

export interface CodeArtifactItem {
  id: string;
  floorIndex: number;
  language: string;
  lines: number;
  code: string;
  preview: string;
}

export interface ThreadLinkItem {
  url: string;
  label: string;
  floorIndex: number;
}

export interface FloorOutlineEntry {
  floorIndex: number;
  commentId: number;
  authorName: string;
  tag: 'OP' | '置顶' | '热评';
  snippet: string;
}

export interface ArtifactDeck {
  reportGroups: ReportTabGroup[];
  codeArtifacts: CodeArtifactItem[];
  links: ThreadLinkItem[];
  outline: FloorOutlineEntry[];
  totalCount: number;
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts structured Artifacts (NodeQuality/ANSI report tab groups, long code blocks),
 * curated links, and key floor outline from a post detail for the Right Inspector Pane.
 */
export function useArtifactDeck(
  post: NsPostDetail | null,
  comments: NsCommentItem[]
): ArtifactDeck {
  return useMemo(() => {
    if (!post || comments.length === 0) {
      return { reportGroups: [], codeArtifacts: [], links: [], outline: [], totalCount: 0 };
    }

    const op = comments.find((c) => c.floorIndex === 0) || comments[0];
    const reportGroups = op?.html ? extractTabGroupsFromHtml(op.html) : [];

    const codeArtifacts: CodeArtifactItem[] = [];
    const links: ThreadLinkItem[] = [];
    const seenUrls = new Set<string>();
    const outline: FloorOutlineEntry[] = [];

    try {
      const parser = new DOMParser();

      for (const c of comments) {
        const isOp = c.floorIndex === 0 || c.poster.uid === post.op.uid;
        if (c.floorIndex > 0 && (c.pined || c.hot || isOp)) {
          outline.push({
            floorIndex: c.floorIndex,
            commentId: c.commentId,
            authorName: c.poster.name,
            tag: c.pined ? '置顶' : c.hot ? '热评' : 'OP',
            snippet: stripTags(c.html || c.markdown || '').slice(0, 72),
          });
        }

        if (!c.html) continue;
        const hasCodeOrLink = c.html.includes('<pre') || c.html.includes('<a ');
        if (!hasCodeOrLink) continue;

        const doc = parser.parseFromString(c.html, 'text/html');

        // Extract standalone non-ANSI code blocks >= 8 lines as browsable Code Artifacts
        if (codeArtifacts.length < 16) {
          doc.querySelectorAll<HTMLPreElement>('pre').forEach((pre, idx) => {
            if (codeArtifacts.length >= 16) return;
            if (pre.closest('.nsk-magic-tabs, .ns-magic-tabs')) return;
            if (isAnsiPreElement(pre)) return;
            const text = (pre.textContent || '').trimEnd();
            const lineCount = text.split('\n').length;
            if (lineCount < 8) return;
            const codeEl = pre.querySelector('code');
            const cls = codeEl?.className || '';
            const langMatch = /language-([\w-]+)/i.exec(cls);
            const language = (langMatch?.[1] || 'text').toLowerCase();
            codeArtifacts.push({
              id: `code-${c.floorIndex}-${idx}`,
              floorIndex: c.floorIndex,
              language,
              lines: lineCount,
              code: text,
              preview: text.split('\n').slice(0, 2).join(' · ').slice(0, 72),
            });
          });
        }

        // Extract external links (prioritize OP & first 30 floors)
        if (links.length < 24 && (c.floorIndex === 0 || links.length < 16)) {
          doc.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((a) => {
            if (links.length >= 24) return;
            const href = (a.getAttribute('href') || '').trim();
            if (!/^https?:\/\//i.test(href) || seenUrls.has(href)) return;
            seenUrls.add(href);
            const text = (a.textContent || '').trim();
            links.push({
              url: href,
              label: text && text !== href ? text.slice(0, 56) : href.replace(/^https?:\/\//i, '').slice(0, 56),
              floorIndex: c.floorIndex,
            });
          });
        }
      }
    } catch {
      // ignore malformed HTML
    }

    return {
      reportGroups,
      codeArtifacts,
      links,
      outline: outline.slice(0, 32),
      totalCount: reportGroups.length + codeArtifacts.length,
    };
  }, [post, comments]);
}
