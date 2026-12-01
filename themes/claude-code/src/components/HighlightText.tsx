import type { HighlightRange } from '@ns-shared/utils/fuzzy';

export interface HighlightTextProps {
  text: string;
  ranges?: HighlightRange[];
}

export function HighlightText({ text, ranges }: HighlightTextProps) {
  if (!ranges || ranges.length === 0) return <>{text}</>;
  const parts: Array<{ str: string; hit: boolean }> = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start > cursor) parts.push({ str: text.slice(cursor, start), hit: false });
    if (end > start) parts.push({ str: text.slice(start, end), hit: true });
    cursor = Math.max(cursor, end);
  }
  if (cursor < text.length) parts.push({ str: text.slice(cursor), hit: false });

  return (
    <>
      {parts.map((p, i) =>
        p.hit ? (
          <mark key={i} className="ns-claude-code-mark">
            {p.str}
          </mark>
        ) : (
          <span key={i}>{p.str}</span>
        )
      )}
    </>
  );
}
