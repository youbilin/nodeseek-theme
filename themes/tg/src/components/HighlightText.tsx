import { splitHighlightSegments, type HighlightRange } from '@ns-shared/utils/fuzzy';

interface HighlightTextProps {
  text: string;
  ranges?: HighlightRange[];
}

export function HighlightText({ text, ranges }: HighlightTextProps) {
  if (!ranges || ranges.length === 0) {
    return <>{text}</>;
  }
  const segs = splitHighlightSegments(text, ranges);
  return (
    <>
      {segs.map((seg, i) =>
        seg.highlighted ? (
          <mark key={i} class="ns-hl">
            {seg.text}
          </mark>
        ) : (
          <span key={i}>{seg.text}</span>
        )
      )}
    </>
  );
}
