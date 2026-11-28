/* ==========================================================================
   Zero-Dependency Fuzzy Search Engine for NodeSeek Apple UI
   Supports:
   - Case-insensitive & full-width/half-width normalization
   - Multi-token queries in any order (e.g. "jp 2c4g", "bwg cn2")
   - Exact substring matching with word-boundary bonuses
   - Chinese Pinyin Initials via browser-native Intl.Collator('zh-CN')
     (e.g. "bwg" -> "搬瓦工", "js" -> "技术", "qd" -> "签到", "rb" -> "热榜")
   - Ordered subsequence matching (e.g. "nq" -> "NodeQuality", "cf" -> "CloudFlare")
   - 1-edit-distance typo tolerance for longer tokens (>= 4 chars)
   - Accurate highlight ranges for safe JSX <mark> rendering
   ========================================================================== */

export type HighlightRange = [number, number];

export interface FuzzyMatchResult {
  score: number;
  ranges: HighlightRange[];
}

// Standard 23 Mandarin Pinyin initial boundary characters (excluding i, u, v)
const PINYIN_ANCHORS: ReadonlyArray<[string, string]> = [
  ['a', '阿'],
  ['b', '芭'],
  ['c', '擦'],
  ['d', '搭'],
  ['e', '蛾'],
  ['f', '发'],
  ['g', '噶'],
  ['h', '哈'],
  ['j', '击'],
  ['k', '喀'],
  ['l', '垃'],
  ['m', '妈'],
  ['n', '拿'],
  ['o', '哦'],
  ['p', '啪'],
  ['q', '期'],
  ['r', '然'],
  ['s', '撒'],
  ['t', '塌'],
  ['w', '挖'],
  ['x', '昔'],
  ['y', '压'],
  ['z', '匝'],
];

// High-frequency polyphonic / edge characters on NodeSeek whose collator order may vary
const PINYIN_OVERRIDES: Record<string, string> = {
  重: 'c',
  长: 'c',
  朝: 'c',
  查: 'c',
  超: 'c',
  抽: 'c',
  单: 'd',
  调: 't',
  发: 'f',
  给: 'g',
  广: 'g',
  合: 'h',
  黑: 'h',
  鸡: 'j',
  机: 'j',
  技: 'j',
  精: 'j',
  交: 'j',
  卡: 'k',
  乐: 'l',
  绿: 'l',
  免: 'm',
  秘: 'm',
  哪: 'n',
  拼: 'p',
  评: 'p',
  区: 'q',
  签: 'q',
  情: 'q',
  热: 'r',
  软: 'r',
  日: 'r',
  设: 's',
  商: 's',
  推: 't',
  贴: 't',
  瓦: 'w',
  星: 'x',
  小: 'x',
  新: 'x',
  银: 'y',
  邀: 'y',
  友: 'y',
  置: 'z',
  转: 'z',
  账: 'z',
};

let zhCollator: Intl.Collator | null | undefined;
const pinyinCharCache = new Map<string, string>();

function getZhCollator(): Intl.Collator | null {
  if (zhCollator !== undefined) return zhCollator;
  try {
    zhCollator = new Intl.Collator('zh-CN-u-co-pinyin', { sensitivity: 'base' });
  } catch {
    try {
      zhCollator = new Intl.Collator('zh-CN', { sensitivity: 'base' });
    } catch {
      zhCollator = null;
    }
  }
  return zhCollator;
}

export function getCharPinyinInitial(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code < 0x4e00 || code > 0x9fff) return ch;
  const cached = pinyinCharCache.get(ch);
  if (cached !== undefined) return cached;

  const override = PINYIN_OVERRIDES[ch];
  if (override) {
    pinyinCharCache.set(ch, override);
    return override;
  }

  const collator = getZhCollator();
  if (!collator) {
    pinyinCharCache.set(ch, ch);
    return ch;
  }

  let lo = 0;
  let hi = PINYIN_ANCHORS.length - 1;
  let found = '';
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cmp = collator.compare(ch, PINYIN_ANCHORS[mid][1]);
    if (cmp >= 0) {
      found = PINYIN_ANCHORS[mid][0];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const res = found || ch;
  pinyinCharCache.set(ch, res);
  return res;
}

/**
 * Normalizes a single character (lowercase + fullwidth ASCII -> halfwidth ASCII).
 * Preserves 1-to-1 string index mapping so highlight ranges align with the original text!
 */
function normalizeChar(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code >= 0xff01 && code <= 0xff5e) {
    return String.fromCharCode(code - 0xfee0).toLowerCase();
  }
  if (code === 0x3000) return ' ';
  return ch.toLowerCase();
}

export function normalizeTextKeepLength(str: string): string {
  let out = '';
  for (let i = 0; i < str.length; i++) {
    out += normalizeChar(str[i]);
  }
  return out;
}

function buildPinyinString(norm: string): string {
  let out = '';
  for (let i = 0; i < norm.length; i++) {
    out += getCharPinyinInitial(norm[i]);
  }
  return out;
}

function isBoundary(norm: string, idx: number): boolean {
  if (idx <= 0) return true;
  const prev = norm[idx - 1];
  return /[\s\-_[\]【】()（）/|:.,·]/.test(prev);
}

function mergeRanges(ranges: HighlightRange[]): HighlightRange[] {
  if (ranges.length <= 1) return ranges;
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const out: HighlightRange[] = [[sorted[0][0], sorted[0][1]]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = out[out.length - 1];
    const cur = sorted[i];
    if (cur[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], cur[1]);
    } else {
      out.push([cur[0], cur[1]]);
    }
  }
  return out;
}

function damerauLevenshteinAtMost1(a: string, b: string): boolean {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  if (a === b) return true;

  let i = 0;
  let j = 0;
  let diffs = 0;
  while (i < la && j < lb) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      diffs++;
      if (diffs > 1) return false;
      // Adjacent transposition (e.g. "cloduflare" <-> "cloudflare", "ngnix" <-> "nginx")
      if (la === lb && i + 1 < la && a[i] === b[j + 1] && a[i + 1] === b[j]) {
        i += 2;
        j += 2;
      } else if (la > lb) {
        i++;
      } else if (lb > la) {
        j++;
      } else {
        i++;
        j++;
      }
    }
  }
  if (i < la || j < lb) diffs++;
  return diffs <= 1;
}

function matchSingleToken(
  norm: string,
  pinyin: string | null,
  token: string,
  allowPinyin: boolean
): FuzzyMatchResult | null {
  if (!token) return { score: 0, ranges: [] };

  // 1. Exact substring match
  const exactIdx = norm.indexOf(token);
  if (exactIdx !== -1) {
    let score = 100 + Math.min(30, token.length * 4);
    if (exactIdx === 0) score += 30;
    else if (isBoundary(norm, exactIdx)) score += 16;
    score -= Math.min(20, exactIdx * 0.25);
    return { score, ranges: [[exactIdx, exactIdx + token.length]] };
  }

  const asciiToken = /^[a-z0-9]+$/.test(token);

  // 2. Pinyin initials contiguous substring match (e.g. "bwg" -> "搬瓦工")
  if (allowPinyin && asciiToken && pinyin && pinyin !== norm) {
    const pyIdx = pinyin.indexOf(token);
    if (pyIdx !== -1) {
      let score = 78 + Math.min(20, token.length * 3);
      if (pyIdx === 0) score += 14;
      else if (isBoundary(norm, pyIdx)) score += 8;
      return { score, ranges: [[pyIdx, pyIdx + token.length]] };
    }
  }

  // 3. Ordered subsequence match on normalized text (e.g. "nq" -> "NodeQuality", "日鸡" -> "日本小鸡")
  const subseq = matchSubsequence(norm, token);
  if (subseq) {
    return subseq;
  }

  // 4. Ordered subsequence match on Pinyin initials (only for tokens >= 2 chars to avoid noise)
  if (allowPinyin && asciiToken && token.length >= 2 && pinyin && pinyin !== norm) {
    const pySub = matchSubsequence(pinyin, token);
    if (pySub) {
      return { score: pySub.score * 0.82, ranges: pySub.ranges };
    }
  }

  // 5. Typo tolerance (Levenshtein <= 1) for Latin/alphanumeric tokens length >= 4
  if (asciiToken && token.length >= 4 && norm.length >= 3) {
    const wordRx = /[a-z0-9]{3,}/g;
    let m: RegExpExecArray | null;
    while ((m = wordRx.exec(norm)) !== null) {
      const word = m[0];
      const start = m.index;
      if (Math.abs(word.length - token.length) <= 1 && damerauLevenshteinAtMost1(word, token)) {
        return { score: 42, ranges: [[start, start + word.length]] };
      }
      // Also check prefix slice inside a longer compound word (e.g. "cloduflare" in "cloudflarecdn")
      if (word.length > token.length) {
        const prefix = word.slice(0, token.length);
        if (damerauLevenshteinAtMost1(prefix, token)) {
          return { score: 38, ranges: [[start, start + token.length]] };
        }
      }
    }
  }

  return null;
}

function matchSubsequence(haystack: string, needle: string): FuzzyMatchResult | null {
  if (needle.length > haystack.length) return null;
  const indices: number[] = [];
  let cursor = 0;
  for (let i = 0; i < needle.length; i++) {
    const ch = needle[i];
    const found = haystack.indexOf(ch, cursor);
    if (found === -1) return null;
    indices.push(found);
    cursor = found + 1;
  }

  // Guard against overly scattered single-letter noise on long titles
  const span = indices[indices.length - 1] - indices[0] + 1;
  if (needle.length >= 2 && span > Math.max(18, needle.length * 7)) {
    return null;
  }

  let consecutive = 0;
  let boundaryHits = 0;
  for (let i = 0; i < indices.length; i++) {
    if (i > 0 && indices[i] === indices[i - 1] + 1) consecutive++;
    if (isBoundary(haystack, indices[i])) boundaryHits++;
  }

  const compactness = needle.length / Math.max(1, span);
  const score = 46 + compactness * 24 + consecutive * 6 + boundaryHits * 5 - indices[0] * 0.15;
  const ranges: HighlightRange[] = indices.map((idx) => [idx, idx + 1]);
  return { score: Math.max(10, score), ranges: mergeRanges(ranges) };
}

/**
 * Performs multi-token fuzzy search on a single string.
 * Every space-separated token must match; returns combined score and merged highlight ranges.
 */
export function fuzzyMatch(text: string, query: string): FuzzyMatchResult | null {
  const qNorm = normalizeTextKeepLength(query).trim();
  if (!qNorm) return { score: 1, ranges: [] };
  if (!text) return null;

  const norm = normalizeTextKeepLength(text);
  const tokens = qNorm.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { score: 1, ranges: [] };

  const hasAsciiToken = tokens.some((t) => /^[a-z0-9]+$/.test(t));
  const hasCjk = /[\u4e00-\u9fff]/.test(norm);
  const pinyin = hasAsciiToken && hasCjk ? buildPinyinString(norm) : null;

  let totalScore = 0;
  const allRanges: HighlightRange[] = [];

  for (const tok of tokens) {
    const hit = matchSingleToken(norm, pinyin, tok, hasCjk);
    if (!hit) return null;
    totalScore += hit.score;
    allRanges.push(...hit.ranges);
  }

  // Bonus if full query appears verbatim
  if (tokens.length > 1) {
    const fullIdx = norm.indexOf(qNorm);
    if (fullIdx !== -1) {
      totalScore += 35;
      allRanges.push([fullIdx, fullIdx + qNorm.length]);
    }
  }

  return {
    score: totalScore / tokens.length + Math.min(20, tokens.length * 4),
    ranges: mergeRanges(allRanges),
  };
}

export interface MultiFieldFuzzyResult {
  score: number;
  primaryRanges: HighlightRange[];
}

/**
 * Fuzzy matches a multi-token query across multiple weighted fields (e.g. title + author + category).
 * Every token must match at least one field; returns aggregate score + highlight ranges for field[0].
 */
export function fuzzyMatchMultiField(
  fields: Array<{ text: string; weight?: number }>,
  query: string
): MultiFieldFuzzyResult | null {
  const qNorm = normalizeTextKeepLength(query).trim();
  if (!qNorm) return { score: 1, primaryRanges: [] };

  const tokens = qNorm.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { score: 1, primaryRanges: [] };

  const prepared = fields.map((f) => {
    const norm = normalizeTextKeepLength(f.text || '');
    const hasCjk = /[\u4e00-\u9fff]/.test(norm);
    return {
      norm,
      hasCjk,
      pinyin: null as string | null,
      weight: f.weight ?? 1,
    };
  });

  let totalScore = 0;
  const primaryRanges: HighlightRange[] = [];

  for (const tok of tokens) {
    const isAscii = /^[a-z0-9]+$/.test(tok);
    let bestScore = -1;
    let bestFieldIdx = -1;
    let bestRanges: HighlightRange[] = [];

    for (let i = 0; i < prepared.length; i++) {
      const f = prepared[i];
      if (!f.norm) continue;
      if (isAscii && f.hasCjk && f.pinyin === null) {
        f.pinyin = buildPinyinString(f.norm);
      }
      const hit = matchSingleToken(f.norm, f.pinyin, tok, f.hasCjk);
      if (hit) {
        const weighted = hit.score * f.weight;
        if (weighted > bestScore) {
          bestScore = weighted;
          bestFieldIdx = i;
          bestRanges = hit.ranges;
        }
      }
    }

    if (bestFieldIdx === -1) return null;
    totalScore += bestScore;
    if (bestFieldIdx === 0) {
      primaryRanges.push(...bestRanges);
    }
  }

  return {
    score: totalScore / tokens.length,
    primaryRanges: mergeRanges(primaryRanges),
  };
}

export interface TextHighlightSegment {
  text: string;
  highlighted: boolean;
}

export function splitHighlightSegments(
  text: string,
  ranges?: HighlightRange[]
): TextHighlightSegment[] {
  if (!ranges || ranges.length === 0 || !text) {
    return [{ text, highlighted: false }];
  }
  const merged = mergeRanges(ranges);
  const segs: TextHighlightSegment[] = [];
  let cursor = 0;
  for (const [rawStart, rawEnd] of merged) {
    const start = Math.max(0, Math.min(text.length, rawStart));
    const end = Math.max(start, Math.min(text.length, rawEnd));
    if (start > cursor) {
      segs.push({ text: text.slice(cursor, start), highlighted: false });
    }
    if (end > start) {
      segs.push({ text: text.slice(start, end), highlighted: true });
    }
    cursor = end;
  }
  if (cursor < text.length) {
    segs.push({ text: text.slice(cursor), highlighted: false });
  }
  return segs;
}
