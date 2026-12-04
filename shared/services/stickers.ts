/* ==========================================================================
   Shared Sticker & Emoji SDK — Storage, Custom Stickers & Upload Helpers
   ========================================================================== */

import type { CustomStickerItem, ThemeBaseSettings } from '../types/nodeseek';
import { uploadToNodeImage } from './nodeimage';
import { LOCAL_STICKER_PROTOCOL, sanitizeAltToken } from './sticker-catalog';
import { readNamespacedValue, writeNamespacedValue } from './storage';

declare function GM_getValue<T>(key: string, defaultValue: T): T;
declare function GM_setValue<T>(key: string, value: T): void;

export * from './sticker-catalog';

/* ── Custom Stickers Storage & Management ─────────────────────────────────── */
const CUSTOM_STICKERS_SUFFIX = 'custom_stickers_v1';
const SHARED_STICKERS_KEY = 'ns_shared_custom_stickers_v1';
export const MAX_CUSTOM_STICKERS = 500;
export const DEFAULT_STICKER_GROUP = '默认';
export const EXTERNAL_CUSTOM_STICKERS_SYNC_EVENT = 'ns-ext:custom-stickers-sync';
export const CUSTOM_STICKERS_MUTATED_EVENT = 'ns-stickers:mutated';

const customStickerListeners = new Set<() => void>();
let cachedCustomUrlSet: Set<string> | null = null;
let externalSyncInstalled = false;

function readRawGlobalStickers(key: string): unknown {
  try {
    if (typeof GM_getValue === 'function') {
      const val = GM_getValue<unknown>(key, undefined);
      if (val !== undefined && val !== null) {
        if (typeof val === 'string') {
          try {
            return JSON.parse(val);
          } catch {
            // fall through
          }
        }
        return val;
      }
    }
  } catch {
    // fallback to localStorage
  }
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return undefined;
}

function writeRawGlobalStickers(key: string, value: CustomStickerItem[]): void {
  try {
    if (typeof GM_setValue === 'function') {
      GM_setValue(key, value);
    }
  } catch {
    // ignore
  }
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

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

function ensureExternalSyncListener(): void {
  if (externalSyncInstalled || typeof window === 'undefined') return;
  externalSyncInstalled = true;
  window.addEventListener(EXTERNAL_CUSTOM_STICKERS_SYNC_EVENT, () => {
    try {
      const fresh = loadCustomStickers();
      notifyCustomStickerListeners(fresh);
    } catch {
      // ignore
    }
  });
  window.addEventListener('storage', (e) => {
    if (!e.key) return;
    if (e.key === SHARED_STICKERS_KEY || e.key.endsWith(`_${CUSTOM_STICKERS_SUFFIX}`)) {
      try {
        const fresh = loadCustomStickers();
        notifyCustomStickerListeners(fresh);
      } catch {
        // ignore
      }
    }
  });
}

export function subscribeCustomStickers(cb: () => void): () => void {
  ensureExternalSyncListener();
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

function normalizeGroupName(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_STICKER_GROUP;
  const cleaned = raw.trim().slice(0, 24);
  return cleaned || DEFAULT_STICKER_GROUP;
}

export function normalizeCustomStickerList(raw: unknown): CustomStickerItem[] {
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
      group: normalizeGroupName(rec.group),
      ...(typeof rec.sha256 === 'string' && rec.sha256 ? { sha256: rec.sha256 } : {}),
      ...(typeof rec.mimeType === 'string' && rec.mimeType ? { mimeType: rec.mimeType } : {}),
      ...(typeof rec.size === 'number' && Number.isFinite(rec.size) ? { size: rec.size } : {}),
      ...(rec.hasLocalBackup ? { hasLocalBackup: true } : {}),
      localOnly: Boolean(rec.localOnly || url.startsWith('data:image/')),
    });
    if (valid.length >= MAX_CUSTOM_STICKERS) break;
  }
  return valid;
}

/**
 * Smartly merges two custom sticker lists without losing items added on another device.
 * Deduplicates by exact `url` or matching `sha256`.
 */
export function mergeCustomStickerLists(
  local: readonly CustomStickerItem[],
  incoming: readonly CustomStickerItem[]
): { merged: CustomStickerItem[]; added: number } {
  const normLocal = normalizeCustomStickerList(local);
  const normIncoming = normalizeCustomStickerList(incoming);
  const byUrl = new Set(normLocal.map((x) => x.url));
  const bySha = new Set(normLocal.filter((x) => x.sha256).map((x) => x.sha256!));
  const additions: CustomStickerItem[] = [];

  for (const item of normIncoming) {
    if (byUrl.has(item.url)) continue;
    if (item.sha256 && bySha.has(item.sha256)) continue;
    byUrl.add(item.url);
    if (item.sha256) bySha.add(item.sha256);
    additions.push(item);
  }

  const merged = normalizeCustomStickerList([...additions, ...normLocal]);
  return { merged, added: additions.length };
}

export function loadCustomStickers(): CustomStickerItem[] {
  let sharedList: CustomStickerItem[] = [];
  let legacyList: CustomStickerItem[] = [];
  try {
    sharedList = normalizeCustomStickerList(readRawGlobalStickers(SHARED_STICKERS_KEY));
  } catch {
    sharedList = [];
  }
  try {
    legacyList = normalizeCustomStickerList(readNamespacedValue<unknown>(CUSTOM_STICKERS_SUFFIX, []));
  } catch {
    legacyList = [];
  }

  // Merge any legacy per-theme stickers into the cross-theme shared key seamlessly
  let valid = sharedList;
  if (legacyList.length > 0) {
    const { merged, added } = mergeCustomStickerLists(sharedList, legacyList);
    valid = merged;
    if (added > 0 && sharedList.length === 0) {
      writeRawGlobalStickers(SHARED_STICKERS_KEY, valid);
    }
  }

  cachedCustomUrlSet = new Set(valid.map((x) => x.url));
  return valid;
}

export function saveCustomStickers(
  items: CustomStickerItem[],
  options?: { fromSync?: boolean }
): CustomStickerItem[] {
  const deduped = normalizeCustomStickerList(items);
  // Write to BOTH cross-theme shared key and theme-namespaced key (extension shim maps both to ns_ext_shared_custom_stickers_v1)
  writeRawGlobalStickers(SHARED_STICKERS_KEY, deduped);
  try {
    writeNamespacedValue(CUSTOM_STICKERS_SUFFIX, deduped);
  } catch {
    // ignore if storage namespace not configured yet
  }
  notifyCustomStickerListeners(deduped);
  if (!options?.fromSync && typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(CUSTOM_STICKERS_MUTATED_EVENT));
    } catch {
      // ignore
    }
  }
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
  group?: string;
  sha256?: string;
  mimeType?: string;
  size?: number;
  hasLocalBackup?: boolean;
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
    group: normalizeGroupName(input.group),
    ...(input.sha256 ? { sha256: input.sha256 } : {}),
    ...(input.mimeType ? { mimeType: input.mimeType } : {}),
    ...(typeof input.size === 'number' ? { size: input.size } : {}),
    ...(input.hasLocalBackup ? { hasLocalBackup: true } : {}),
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
  defaultName?: string,
  group?: string
): { added: number; items: CustomStickerItem[] } {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const prev = loadCustomStickers();
  const seen = new Set(prev.map((x) => x.url));
  const created: CustomStickerItem[] = [];
  const targetGroup = normalizeGroupName(group);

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
      group: targetGroup,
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

export function renameCustomSticker(id: string, name: string): CustomStickerItem[] {
  const cleaned = name.trim().slice(0, 40);
  if (!cleaned) return loadCustomStickers();
  const prev = loadCustomStickers();
  return saveCustomStickers(prev.map((x) => (x.id === id ? { ...x, name: cleaned } : x)));
}

export function setCustomStickerGroup(id: string, group: string): CustomStickerItem[] {
  const nextGroup = normalizeGroupName(group);
  const prev = loadCustomStickers();
  return saveCustomStickers(prev.map((x) => (x.id === id ? { ...x, group: nextGroup } : x)));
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
  const items = loadCustomStickers().map(({ name, url, group, sha256, localOnly }) => ({
    name,
    url,
    ...(group && group !== DEFAULT_STICKER_GROUP ? { group } : {}),
    ...(sha256 ? { sha256 } : {}),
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
    const rec = entry as {
      name?: unknown;
      url?: unknown;
      group?: unknown;
      sha256?: unknown;
      localOnly?: unknown;
    };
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
      group: normalizeGroupName(rec.group),
      ...(typeof rec.sha256 === 'string' && rec.sha256 ? { sha256: rec.sha256 } : {}),
      localOnly: Boolean(rec.localOnly || url.startsWith('data:image/')),
    });
  }

  if (created.length === 0) return { added: 0, items: prev };
  const next = saveCustomStickers([...created, ...prev]);
  return { added: created.length, items: next };
}

/* ── Hashing, Animation-Safe Preprocessing & Direct NodeImage Upload ──────── */
const MAX_LOCAL_GIF_BYTES = 720 * 1024;

export async function computeBlobSha256(blob: Blob): Promise<string> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) return '';
    const buf = await blob.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buf);
    const bytes = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < bytes.length; i += 1) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  } catch {
    return '';
  }
}

async function isAnimatedWebp(blob: Blob): Promise<boolean> {
  if (blob.type !== 'image/webp') return false;
  try {
    const header = new Uint8Array(await blob.slice(0, 64).arrayBuffer());
    // Look for ASCII 'ANIM' or 'ANMF' chunk inside RIFF WEBP header
    for (let i = 12; i + 4 <= header.length; i += 1) {
      if (
        header[i] === 0x41 &&
        header[i + 1] === 0x4e &&
        header[i + 2] === 0x49 &&
        header[i + 3] === 0x4d
      ) {
        return true;
      }
    }
  } catch {
    // assume animated if unreadable
    return true;
  }
  return false;
}

/**
 * Optionally resizes very large static images (> 2MB) while ALWAYS keeping
 * animated GIFs and animated WebPs 100% lossless and untouched.
 */
export async function prepareStickerFileForUpload(
  file: File,
  options?: { compressLargeStatic?: boolean; maxStaticBytes?: number; maxSide?: number }
): Promise<File> {
  if (!options?.compressLargeStatic) return file;
  if (file.type === 'image/gif' || file.type === 'image/avif') return file;
  if (file.type === 'image/webp' && (await isAnimatedWebp(file))) return file;

  const maxBytes = options.maxStaticBytes ?? 2 * 1024 * 1024;
  if (file.size <= maxBytes) return file;

  const maxSide = options.maxSide ?? 512;
  return new Promise<File>((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const outMime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const ext = outMime === 'image/jpeg' ? 'jpg' : 'webp';
          const stem = file.name.replace(/\.[^.]+$/, '') || 'sticker';
          resolve(new File([blob], `${stem}.${ext}`, { type: outMime }));
        },
        outMime,
        0.9
      );
    };
    img.src = objectUrl;
  });
}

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
    group?: string;
    compressLargeStatic?: boolean;
    onSaveNodeImageKey?: (key: string) => void;
    /** Defaults to false: local stickers upload directly to NodeImage instead of creating broken ns-local-sticker:// links. */
    allowLocalFallback?: boolean;
  }
): Promise<{
  item?: CustomStickerItem;
  uploaded: boolean;
  deduplicated?: boolean;
  fallbackReason?: string;
}> {
  const name = (options?.customName || '').trim() || cleanFileStem(file.name || '');
  const uploadFile = await prepareStickerFileForUpload(file, {
    compressLargeStatic: options?.compressLargeStatic,
  });
  const sha256 = await computeBlobSha256(uploadFile);

  if (sha256) {
    const existing = loadCustomStickers().find((x) => x.sha256 === sha256 && !x.localOnly);
    if (existing) {
      return { item: existing, uploaded: false, deduplicated: true };
    }
  }

  try {
    const res = await uploadToNodeImage(uploadFile, settings, options?.onSaveNodeImageKey);
    const { item } = addCustomSticker({
      name,
      url: res.directUrl,
      group: options?.group,
      sha256: sha256 || undefined,
      mimeType: uploadFile.type || file.type || 'image/png',
      size: uploadFile.size,
      localOnly: false,
    });
    return { item, uploaded: true };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'NodeImage 上传失败';
    if (!options?.allowLocalFallback) {
      throw new Error(reason);
    }
    const dataUrl = await compressFileToLocalStickerDataUrl(uploadFile);
    const { item } = addCustomSticker({
      name,
      url: dataUrl,
      group: options?.group,
      sha256: sha256 || undefined,
      mimeType: uploadFile.type || file.type || 'image/png',
      size: uploadFile.size,
      localOnly: true,
    });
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
