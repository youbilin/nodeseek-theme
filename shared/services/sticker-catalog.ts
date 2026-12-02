/* ==========================================================================
   Pure Sticker Catalog & URL / Markdown Helpers (zero storage/runtime deps)
   ========================================================================== */

import type {
  CustomStickerItem,
  StickerGroup,
  ThemeOfficialStickerGroup,
} from '../types/nodeseek';
import { THEME_OFFICIAL_STICKER_GROUPS } from './generated-sticker-packs';

export { THEME_OFFICIAL_STICKER_GROUPS };

export const THEME_STICKERS_RAW_BASE =
  'https://raw.githubusercontent.com/youbilin/nodeseek-theme/main';
export const THEME_STICKERS_CDN_BASE =
  'https://cdn.jsdelivr.net/gh/youbilin/nodeseek-theme@main';

/* ── 1. Official NodeSeek Stickers ────────────────────────────────────────── */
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

/* ── 2. Official Theme Sticker Packs (Auto-Generated from assets/stickers/*) ─ */
export const DEFAULT_ENABLED_THEME_STICKER_GROUPS: string[] =
  THEME_OFFICIAL_STICKER_GROUPS.map((g) => g.id);

const VALID_THEME_STICKER_IDS = new Set(THEME_OFFICIAL_STICKER_GROUPS.map((g) => g.id));

export function normalizeEnabledThemeStickerGroups(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...DEFAULT_ENABLED_THEME_STICKER_GROUPS];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && VALID_THEME_STICKER_IDS.has(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

export function getEnabledThemeStickerGroups(
  enabledIds?: string[] | null
): ThemeOfficialStickerGroup[] {
  const allowed = new Set(
    Array.isArray(enabledIds) ? enabledIds : DEFAULT_ENABLED_THEME_STICKER_GROUPS
  );
  return THEME_OFFICIAL_STICKER_GROUPS.filter((g) => allowed.has(g.id));
}

function getDevStickerBaseOverride(): string {
  try {
    const win = window as Window & { __NS_STICKER_ASSET_BASE__?: string };
    if (typeof win.__NS_STICKER_ASSET_BASE__ === 'string' && win.__NS_STICKER_ASSET_BASE__.trim()) {
      return win.__NS_STICKER_ASSET_BASE__.replace(/\/+$/, '');
    }
  } catch {
    // ignore
  }
  return '';
}

/** Lookup table from any known public theme sticker URL (GitHub raw / jsDelivr / hosted)
 *  to its relative asset path inside the repo & extension bundle (e.g. `assets/stickers/lulu18/01.gif`). */
const THEME_STICKER_PUBLIC_URL_TO_REL = new Map<string, string>();
for (const group of THEME_OFFICIAL_STICKER_GROUPS) {
  const rel = group.basePath.replace(/^\/+|\/+$/g, '');
  const rawBase = (group.rawBase || THEME_STICKERS_RAW_BASE).replace(/\/+$/, '');
  const cdnBase = (group.cdnBase || THEME_STICKERS_CDN_BASE).replace(/\/+$/, '');
  for (const file of group.files) {
    const relPath = `${rel}/${file}`;
    THEME_STICKER_PUBLIC_URL_TO_REL.set(`${THEME_STICKERS_RAW_BASE}/${relPath}`, relPath);
    THEME_STICKER_PUBLIC_URL_TO_REL.set(`${THEME_STICKERS_CDN_BASE}/${relPath}`, relPath);
    THEME_STICKER_PUBLIC_URL_TO_REL.set(`${rawBase}/${relPath}`, relPath);
    THEME_STICKER_PUBLIC_URL_TO_REL.set(`${cdnBase}/${relPath}`, relPath);
    const hosted = group.hostedUrls?.[file];
    if (typeof hosted === 'string' && /^https?:\/\/\S+$/i.test(hosted.trim())) {
      THEME_STICKER_PUBLIC_URL_TO_REL.set(hosted.trim(), relPath);
    }
  }
}

/** Public permanent URL inserted into posted Markdown so all NodeSeek users see it.
 *  Prefers optional fast NodeImage/CDN URL from `pack.json#hostedUrls` when present,
 *  falling back to jsDelivr CDN (accessible across mainland China without a proxy)
 *  with GitHub raw as automatic mirror fallback. */
export function themeStickerPublicUrl(group: ThemeOfficialStickerGroup, file: string): string {
  const hosted = group.hostedUrls?.[file];
  if (typeof hosted === 'string' && /^https?:\/\/\S+$/i.test(hosted.trim())) {
    return hosted.trim();
  }
  const base = (group.cdnBase || group.rawBase || THEME_STICKERS_CDN_BASE).replace(/\/+$/, '');
  const rel = group.basePath.replace(/^\/+|\/+$/g, '');
  return `${base}/${rel}/${file}`;
}

/** Display URL for picker preview (honors optional extension/dev local asset base, otherwise public URL). */
export function themeStickerPreviewUrl(group: ThemeOfficialStickerGroup, file: string): string {
  const override = getDevStickerBaseOverride();
  if (override) {
    const rel = group.basePath.replace(/^\/+|\/+$/g, '');
    return `${override}/${rel}/${file}`;
  }
  return themeStickerPublicUrl(group, file);
}

/** Fallback mirror URL when the primary preview URL fails to load. */
export function themeStickerFallbackUrl(group: ThemeOfficialStickerGroup, file: string): string {
  const override = getDevStickerBaseOverride();
  const publicUrl = themeStickerPublicUrl(group, file);
  if (override) return publicUrl;
  const rel = group.basePath.replace(/^\/+|\/+$/g, '');
  const rawUrl = `${(group.rawBase || THEME_STICKERS_RAW_BASE).replace(/\/+$/, '')}/${rel}/${file}`;
  if (publicUrl !== rawUrl) return rawUrl;
  const cdnUrl = `${(group.cdnBase || THEME_STICKERS_CDN_BASE).replace(/\/+$/, '')}/${rel}/${file}`;
  return cdnUrl;
}

/** Resolves a known built-in theme sticker URL to the bundled extension local asset URL
 *  (`chrome-extension://.../assets/stickers/...`) when available for instant 0ms rendering. */
export function resolveLocalThemeStickerUrl(src: string): string | null {
  if (!src) return null;
  const override = getDevStickerBaseOverride();
  if (!override) return null;
  const trimmed = src.trim();
  if (trimmed.startsWith(`${override}/`)) return trimmed;
  const relPath = THEME_STICKER_PUBLIC_URL_TO_REL.get(trimmed);
  if (!relPath) return null;
  return `${override}/${relPath}`;
}

/** Resolves an alternate mirror URL for built-in theme stickers (GitHub raw <-> jsDelivr,
 *  or extension-local -> jsDelivr) so broken images recover cleanly everywhere. */
export function resolveStickerCdnFallback(src: string): string | null {
  if (!src) return null;
  const trimmed = src.trim();
  const override = getDevStickerBaseOverride();
  if (override && trimmed.startsWith(`${override}/assets/stickers/`)) {
    return `${THEME_STICKERS_CDN_BASE}/${trimmed.slice(override.length + 1)}`;
  }
  if (trimmed.startsWith(`${THEME_STICKERS_RAW_BASE}/`)) {
    return `${THEME_STICKERS_CDN_BASE}/${trimmed.slice(THEME_STICKERS_RAW_BASE.length + 1)}`;
  }
  if (trimmed.startsWith(`${THEME_STICKERS_CDN_BASE}/`)) {
    return `${THEME_STICKERS_RAW_BASE}/${trimmed.slice(THEME_STICKERS_CDN_BASE.length + 1)}`;
  }
  for (const group of THEME_OFFICIAL_STICKER_GROUPS) {
    const rawBase = (group.rawBase || '').replace(/\/+$/, '');
    const cdnBase = (group.cdnBase || '').replace(/\/+$/, '');
    if (rawBase && trimmed.startsWith(`${rawBase}/`)) {
      return `${cdnBase || THEME_STICKERS_CDN_BASE}/${trimmed.slice(rawBase.length + 1)}`;
    }
    if (cdnBase && trimmed.startsWith(`${cdnBase}/`)) {
      return `${rawBase || THEME_STICKERS_RAW_BASE}/${trimmed.slice(cdnBase.length + 1)}`;
    }
  }
  return null;
}

export function sanitizeAltToken(input: string, fallback: string): string {
  const cleaned = input
    .replace(/[\r\n\[\]()]/g, ' ')
    .replace(/\s+/g, '-')
    .trim()
    .slice(0, 32);
  return cleaned || fallback;
}

export function themeStickerMarkdown(group: ThemeOfficialStickerGroup, file: string): string {
  const stem = file.replace(/\.[^.]+$/, '');
  return `![sticker:${group.id}:${stem}](${themeStickerPublicUrl(group, file)})`;
}

export const LOCAL_STICKER_PROTOCOL = 'ns-local-sticker://';

export function customStickerMarkdown(item: CustomStickerItem): string {
  const token = sanitizeAltToken(item.name, 'emoji');
  if (item.localOnly || item.url.startsWith('data:image/')) {
    return `![sticker:custom:${token}](${LOCAL_STICKER_PROTOCOL}${item.id})`;
  }
  return `![sticker:custom:${token}](${item.url})`;
}
