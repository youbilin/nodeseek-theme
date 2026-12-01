/* ==========================================================================
   Shared Sticker & Emoji SDK — Storage, Custom Stickers & Upload Helpers
   ========================================================================== */

import type { CustomStickerItem, ThemeBaseSettings } from '../types/nodeseek';
import { uploadToNodeImage } from './nodeimage';
import { LOCAL_STICKER_PROTOCOL, sanitizeAltToken } from './sticker-catalog';
import { readNamespacedValue, writeNamespacedValue } from './storage';

export * from './sticker-catalog';

/* ── Custom Stickers Storage & Management ─────────────────────────────────── */
const CUSTOM_STICKERS_SUFFIX = 'custom_stickers_v1';
const MAX_CUSTOM_STICKERS = 120;

const customStickerListeners = new Set<() => void>();
let cachedCustomUrlSet: Set<string> | null = null;

function notifyCustomStickerListeners(items: CustomStickerItem[]): void {
  cachedCustomUrlSet = new Set(items.map((x) => x.url));
  customStickerListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore
    }
  });
}

export function subscribeCustomStickers(cb: () => void): () => void {
  customStickerListeners.add(cb);
  return () => {
    customStickerListeners.delete(cb);
  };
}

export function isSafeStickerUrl(url: string, allowDataUrl = false): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^https?:\/\/\S+$/i.test(trimmed)) return true;
  if (trimmed.startsWith('/static/image/')) return true;
  if (allowDataUrl && /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  return false;
}

export function loadCustomStickers(): CustomStickerItem[] {
  let raw: unknown = [];
  try {
    raw = readNamespacedValue<unknown>(CUSTOM_STICKERS_SUFFIX, []);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const valid: CustomStickerItem[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<CustomStickerItem>;
    const url = typeof rec.url === 'string' ? rec.url.trim() : '';
    if (!url || !isSafeStickerUrl(url, true) || seen.has(url)) continue;
    seen.add(url);
    valid.push({
      id: typeof rec.id === 'string' && rec.id ? rec.id : `cs-${valid.length}-${Date.now()}`,
      name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim().slice(0, 40) : '自定义表情',
      url,
      addedAt: typeof rec.addedAt === 'number' && Number.isFinite(rec.addedAt) ? rec.addedAt : Date.now(),
      localOnly: Boolean(rec.localOnly || url.startsWith('data:image/')),
    });
  }
  cachedCustomUrlSet = new Set(valid.map((x) => x.url));
  return valid;
}

export function saveCustomStickers(items: CustomStickerItem[]): CustomStickerItem[] {
  const deduped: CustomStickerItem[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const url = (item.url || '').trim();
    if (!url || !isSafeStickerUrl(url, true) || seen.has(url)) continue;
    seen.add(url);
    deduped.push({
      id: item.id || `cs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: (item.name || '自定义表情').trim().slice(0, 40) || '自定义表情',
      url,
      addedAt: item.addedAt || Date.now(),
      localOnly: Boolean(item.localOnly || url.startsWith('data:image/')),
    });
    if (deduped.length >= MAX_CUSTOM_STICKERS) break;
  }
  writeNamespacedValue(CUSTOM_STICKERS_SUFFIX, deduped);
  notifyCustomStickerListeners(deduped);
  return deduped;
}

function inferNameFromUrl(url: string): string {
  if (url.startsWith('data:image/')) return '本地表情';
  try {
    const u = new URL(url, 'https://www.nodeseek.com');
    const seg = decodeURIComponent(u.pathname.split('/').pop() || '');
    const stem = seg.replace(/\.[^.]+$/, '').trim();
    if (stem && stem.length <= 24 && !/^[a-f0-9]{24,}$/i.test(stem)) return stem;
  } catch {
    // ignore
  }
  return '自定义表情';
}

export function addCustomSticker(input: {
  name?: string;
  url: string;
  localOnly?: boolean;
}): { added: boolean; item?: CustomStickerItem; items: CustomStickerItem[] } {
  const url = input.url.trim();
  const prev = loadCustomStickers();
  if (!isSafeStickerUrl(url, Boolean(input.localOnly))) {
    return { added: false, items: prev };
  }
  const existing = prev.find((x) => x.url === url);
  if (existing) {
    return { added: false, item: existing, items: prev };
  }
  const item: CustomStickerItem = {
    id: `cs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: (input.name || '').trim().slice(0, 40) || inferNameFromUrl(url),
    url,
    addedAt: Date.now(),
    localOnly: Boolean(input.localOnly || url.startsWith('data:image/')),
  };
  const next = saveCustomStickers([item, ...prev]);
  return { added: true, item, items: next };
}

/**
 * Parses one or multiple lines of sticker URLs, Markdown images `![name](url)`,
 * or `name|url` pairs and appends new valid custom stickers.
 */
export function addCustomStickersFromText(
  rawText: string,
  defaultName?: string
): { added: number; items: CustomStickerItem[] } {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const prev = loadCustomStickers();
  const seen = new Set(prev.map((x) => x.url));
  const created: CustomStickerItem[] = [];

  for (const line of lines) {
    let name = (defaultName || '').trim();
    let url = '';

    const mdMatch = /!\[([^\]]*)\]\(\s*(https?:\/\/[^\s)]+)\s*\)/i.exec(line);
    if (mdMatch) {
      const rawAlt = mdMatch[1].replace(/^sticker:(?:custom:)?/i, '').trim();
      if (!name && rawAlt) name = rawAlt;
      url = mdMatch[2].trim();
    } else if (line.includes('|')) {
      const pipeIdx = line.indexOf('|');
      const left = line.slice(0, pipeIdx).trim();
      const right = line.slice(pipeIdx + 1).trim();
      if (isSafeStickerUrl(right, false)) {
        if (!name && left) name = left;
        url = right;
      }
    } else {
      const urlMatch = /(https?:\/\/[^\s"'<>)]+)/i.exec(line);
      if (urlMatch) url = urlMatch[1].trim();
    }

    if (!url || !isSafeStickerUrl(url, false) || seen.has(url)) continue;
    seen.add(url);
    created.push({
      id: `cs-${Date.now()}-${created.length}-${Math.random().toString(36).slice(2, 6)}`,
      name: (name || inferNameFromUrl(url)).slice(0, 40),
      url,
      addedAt: Date.now() - created.length,
      localOnly: false,
    });
  }

  if (created.length === 0) return { added: 0, items: prev };
  const next = saveCustomStickers([...created, ...prev]);
  return { added: created.length, items: next };
}

export function removeCustomSticker(id: string): CustomStickerItem[] {
  const prev = loadCustomStickers();
  return saveCustomStickers(prev.filter((x) => x.id !== id));
}

export function pinCustomSticker(id: string): CustomStickerItem[] {
  const prev = loadCustomStickers();
  const target = prev.find((x) => x.id === id);
  if (!target) return prev;
  return saveCustomStickers([target, ...prev.filter((x) => x.id !== id)]);
}

export function updateCustomStickerUrl(
  id: string,
  url: string,
  localOnly = false
): CustomStickerItem[] {
  const prev = loadCustomStickers();
  return saveCustomStickers(
    prev.map((x) => (x.id === id ? { ...x, url, localOnly } : x))
  );
}

export function clearCustomStickers(): CustomStickerItem[] {
  return saveCustomStickers([]);
}

export function exportCustomStickersJson(): string {
  const items = loadCustomStickers().map(({ name, url, localOnly }) => ({
    name,
    url,
    ...(localOnly ? { localOnly: true } : {}),
  }));
  return JSON.stringify(items, null, 2);
}

export function importCustomStickersJson(
  rawJson: string
): { added: number; items: CustomStickerItem[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('JSON 格式无效，请检查导入内容');
  }
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { stickers?: unknown }).stickers)
      ? (parsed as { stickers: unknown[] }).stickers
      : null;
  if (!arr) throw new Error('导入内容应为表情数组 JSON');

  const prev = loadCustomStickers();
  const seen = new Set(prev.map((x) => x.url));
  const created: CustomStickerItem[] = [];

  for (const entry of arr) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as { name?: unknown; url?: unknown; localOnly?: unknown };
    const url = typeof rec.url === 'string' ? rec.url.trim() : '';
    if (!url || !isSafeStickerUrl(url, true) || seen.has(url)) continue;
    seen.add(url);
    created.push({
      id: `cs-${Date.now()}-${created.length}-${Math.random().toString(36).slice(2, 6)}`,
      name:
        typeof rec.name === 'string' && rec.name.trim()
          ? rec.name.trim().slice(0, 40)
          : inferNameFromUrl(url),
      url,
      addedAt: Date.now() - created.length,
      localOnly: Boolean(rec.localOnly || url.startsWith('data:image/')),
    });
  }

  if (created.length === 0) return { added: 0, items: prev };
  const next = saveCustomStickers([...created, ...prev]);
  return { added: created.length, items: next };
}

/* ── Local Image Upload / Debug Fallback ──────────────────────────────────── */
const MAX_LOCAL_GIF_BYTES = 720 * 1024;

export function compressFileToLocalStickerDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取本地图片失败'));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      if (!rawUrl.startsWith('data:image/')) {
        reject(new Error('仅支持图片文件（PNG / JPG / GIF / WebP）'));
        return;
      }
      if (file.type === 'image/gif' && file.size <= MAX_LOCAL_GIF_BYTES) {
        resolve(rawUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawUrl);
      img.onload = () => {
        const maxSide = 240;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const mime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
        resolve(canvas.toDataURL(mime, 0.88));
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const mimeMatch = /^data:([^;]+);base64$/i.exec(parts[0] || '');
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(parts[1] || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function cleanFileStem(filename: string): string {
  const stem = filename.replace(/\.[^.]+$/, '').trim();
  if (!stem || /^[a-f0-9]{20,}$/i.test(stem)) return '自定义表情';
  return stem.slice(0, 24);
}

export async function addCustomStickerFromFile(
  file: File,
  settings: ThemeBaseSettings,
  options?: {
    customName?: string;
    onSaveNodeImageKey?: (key: string) => void;
    allowLocalFallback?: boolean;
  }
): Promise<{ item?: CustomStickerItem; uploaded: boolean; fallbackReason?: string }> {
  const name = (options?.customName || '').trim() || cleanFileStem(file.name || '');

  try {
    const res = await uploadToNodeImage(file, settings, options?.onSaveNodeImageKey);
    const { item } = addCustomSticker({ name, url: res.directUrl, localOnly: false });
    return { item, uploaded: true };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'NodeImage 上传失败';
    if (!options?.allowLocalFallback) {
      throw new Error(reason);
    }
    const dataUrl = await compressFileToLocalStickerDataUrl(file);
    const { item } = addCustomSticker({ name, url: dataUrl, localOnly: true });
    return { item, uploaded: false, fallbackReason: reason };
  }
}

export async function syncLocalStickerToNodeImage(
  item: CustomStickerItem,
  settings: ThemeBaseSettings,
  onSaveNodeImageKey?: (key: string) => void
): Promise<string> {
  if (!item.url.startsWith('data:image/')) return item.url;
  const blob = dataUrlToBlob(item.url);
  const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  const file = new File([blob], `${sanitizeAltToken(item.name, 'sticker')}.${ext}`, {
    type: blob.type,
  });
  const res = await uploadToNodeImage(file, settings, onSaveNodeImageKey);
  updateCustomStickerUrl(item.id, res.directUrl, false);
  return res.directUrl;
}

export function resolveLocalStickerUrl(src: string): string | null {
  if (!src || !src.startsWith(LOCAL_STICKER_PROTOCOL)) return null;
  const id = src.slice(LOCAL_STICKER_PROTOCOL.length).trim();
  if (!id) return null;
  const found = loadCustomStickers().find((x) => x.id === id);
  return found ? found.url : null;
}

/* ── Sticker Image Detection for Prose / Preview Rendering ────────────────── */
export function isThemeOrCustomStickerImg(src: string, alt?: string | null): boolean {
  const safeAlt = (alt || '').trim().toLowerCase();
  if (safeAlt.startsWith('sticker:')) return true;
  const safeSrc = (src || '').trim();
  if (!safeSrc) return false;
  if (safeSrc.startsWith(LOCAL_STICKER_PROTOCOL)) return true;
  if (safeSrc.includes('/assets/stickers/')) return true;
  if (!cachedCustomUrlSet) {
    try {
      loadCustomStickers();
    } catch {
      return false;
    }
  }
  return Boolean(cachedCustomUrlSet && cachedCustomUrlSet.has(safeSrc));
}
