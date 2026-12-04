/* ==========================================================================
   Cross-Device WebDAV Custom Sticker Sync (Desktop Chrome ↔ Mobile Safari)

   100% schema-compatible with `nodeseek-extension` WebDAV backup:
     - Same default filename: `nodeseek-theme-suite-backup.json`
     - Same JSON envelope: `{ schema: 'nodeseek-extension-backup-v2', data: { ns_ext_shared_custom_stickers_v1: [...] } }`
     - Safe Read-Merge-Write on push so Safari Userscript NEVER clobbers
       Chrome Extension's `ns_ext_settings_v1` / `ns_ext_enhancements_v1`.
     - One-tap Sync Token (`nsdav1:...`) so Mobile Safari users can paste a
       single string copied from Desktop Chrome Extension instead of typing URLs.
   ========================================================================== */

import type { CustomStickerItem } from '../types/nodeseek';
import {
  loadCustomStickers,
  mergeCustomStickerLists,
  normalizeCustomStickerList,
  saveCustomStickers,
} from './stickers';

interface GmWebDavReq {
  method: 'OPTIONS' | 'GET' | 'PUT';
  url: string;
  headers?: Record<string, string>;
  data?: string;
  timeout?: number;
  onload: (res: { status: number; responseText: string }) => void;
  onerror: (err: unknown) => void;
  ontimeout?: () => void;
}

declare function GM_xmlhttpRequest(details: GmWebDavReq): void;
declare function GM_getValue<T>(key: string, defaultValue: T): T;
declare function GM_setValue<T>(key: string, value: T): void;
declare const __NS_EXT_BUILD__: boolean | undefined;

const WEBDAV_CFG_KEY = 'ns_userscript_webdav_sync_v1';
const AUTO_PULL_TS_KEY = 'ns_userscript_webdav_last_auto_pull_v1';
const EXT_STICKERS_DATA_KEY = 'ns_ext_shared_custom_stickers_v1';
const SYNC_TOKEN_PREFIX = 'nsdav1:';
const AUTO_PULL_MIN_INTERVAL_MS = 10 * 60_000;

export interface UserscriptWebDavConfig {
  endpointUrl: string;
  username: string;
  password: string;
  filename: string;
  autoSync: boolean;
  lastSyncAt?: number;
}

export const DEFAULT_USERSCRIPT_WEBDAV_CONFIG: UserscriptWebDavConfig = {
  endpointUrl: '',
  username: '',
  password: '',
  filename: 'nodeseek-theme-suite-backup.json',
  autoSync: true,
};

export function isExtensionBuildRuntime(): boolean {
  try {
    return typeof __NS_EXT_BUILD__ !== 'undefined' && Boolean(__NS_EXT_BUILD__);
  } catch {
    return false;
  }
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

export function normalizeUserscriptWebDavConfig(raw: unknown): UserscriptWebDavConfig {
  const input = isPlainRecord(raw) ? (raw as Partial<UserscriptWebDavConfig>) : {};
  const rawName = typeof input.filename === 'string' ? input.filename.trim() : '';
  const safeName =
    rawName && !rawName.includes('..') && !rawName.includes('/') && !rawName.includes('\\')
      ? rawName
      : DEFAULT_USERSCRIPT_WEBDAV_CONFIG.filename;
  return {
    endpointUrl: typeof input.endpointUrl === 'string' ? input.endpointUrl.trim() : '',
    username: typeof input.username === 'string' ? input.username.trim() : '',
    password: typeof input.password === 'string' ? input.password : '',
    filename: safeName,
    autoSync: input.autoSync !== false,
    lastSyncAt:
      typeof input.lastSyncAt === 'number' && Number.isFinite(input.lastSyncAt)
        ? input.lastSyncAt
        : undefined,
  };
}

export function loadUserscriptWebDavConfig(): UserscriptWebDavConfig {
  try {
    if (typeof GM_getValue === 'function') {
      const val = GM_getValue<unknown>(WEBDAV_CFG_KEY, undefined);
      if (val !== undefined && val !== null) {
        const parsed = typeof val === 'string' ? JSON.parse(val) : val;
        return normalizeUserscriptWebDavConfig(parsed);
      }
    }
  } catch {
    // fallback
  }
  try {
    const raw = localStorage.getItem(WEBDAV_CFG_KEY);
    if (raw) return normalizeUserscriptWebDavConfig(JSON.parse(raw));
  } catch {
    // ignore
  }
  return { ...DEFAULT_USERSCRIPT_WEBDAV_CONFIG };
}

export function saveUserscriptWebDavConfig(
  patch: Partial<UserscriptWebDavConfig>
): UserscriptWebDavConfig {
  const next = normalizeUserscriptWebDavConfig({
    ...loadUserscriptWebDavConfig(),
    ...patch,
  });
  try {
    if (typeof GM_setValue === 'function') {
      GM_setValue(WEBDAV_CFG_KEY, next);
    }
  } catch {
    // ignore
  }
  try {
    localStorage.setItem(WEBDAV_CFG_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToUtf8(b64: string): string {
  const bin = atob(b64.trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

export function encodeWebDavSyncToken(cfg: UserscriptWebDavConfig): string {
  const clean = normalizeUserscriptWebDavConfig(cfg);
  const compact = {
    e: clean.endpointUrl,
    u: clean.username,
    p: clean.password,
    f: clean.filename,
  };
  return `${SYNC_TOKEN_PREFIX}${utf8ToBase64(JSON.stringify(compact))}`;
}

export function decodeWebDavSyncToken(
  token: string
): Partial<UserscriptWebDavConfig> | null {
  const trimmed = (token || '').trim();
  if (!trimmed.startsWith(SYNC_TOKEN_PREFIX)) return null;
  try {
    const decoded = JSON.parse(base64ToUtf8(trimmed.slice(SYNC_TOKEN_PREFIX.length))) as {
      e?: string;
      u?: string;
      p?: string;
      f?: string;
    };
    if (!decoded || typeof decoded.e !== 'string' || !decoded.e.trim()) return null;
    return {
      endpointUrl: decoded.e.trim(),
      username: typeof decoded.u === 'string' ? decoded.u.trim() : '',
      password: typeof decoded.p === 'string' ? decoded.p : '',
      filename: typeof decoded.f === 'string' && decoded.f.trim() ? decoded.f.trim() : DEFAULT_USERSCRIPT_WEBDAV_CONFIG.filename,
    };
  } catch {
    return null;
  }
}

function resolveFileUrl(cfg: UserscriptWebDavConfig): { ok: true; fileUrl: string } | { ok: false; error: string } {
  const raw = cfg.endpointUrl.trim();
  if (!raw) return { ok: false, error: '请先填写 WebDAV 目录地址' };
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, error: 'WebDAV 地址格式无效，需以 https:// 或 http:// 开头' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: '仅支持 https:// 或 http:// 地址' };
  }
  const basePath = parsed.pathname.endsWith('/') ? parsed.pathname : `${parsed.pathname}/`;
  const safeName = encodeURIComponent(cfg.filename || DEFAULT_USERSCRIPT_WEBDAV_CONFIG.filename);
  return { ok: true, fileUrl: `${parsed.origin}${basePath}${safeName}` };
}

function buildAuthHeader(cfg: UserscriptWebDavConfig): Record<string, string> {
  if (!cfg.username && !cfg.password) return {};
  return { Authorization: `Basic ${utf8ToBase64(`${cfg.username}:${cfg.password}`)}` };
}

function webDavRequest(opts: Omit<GmWebDavReq, 'onload' | 'onerror' | 'ontimeout'>): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    if (typeof GM_xmlhttpRequest === 'function') {
      GM_xmlhttpRequest({
        ...opts,
        timeout: opts.timeout ?? 20_000,
        onload: (res) => resolve({ status: res.status, text: res.responseText || '' }),
        onerror: (err) => reject(new Error(String(err || 'WebDAV 请求失败，请检查网络或允许跨域连接'))),
        ontimeout: () => reject(new Error('WebDAV 连接超时')),
      });
      return;
    }
    fetch(opts.url, {
      method: opts.method,
      headers: opts.headers,
      body: opts.data,
    })
      .then(async (r) => resolve({ status: r.status, text: await r.text() }))
      .catch((e) => reject(e instanceof Error ? e : new Error('WebDAV 请求失败')));
  });
}

function extractStickersFromRemotePayload(parsed: unknown): CustomStickerItem[] {
  if (Array.isArray(parsed)) return normalizeCustomStickerList(parsed);
  if (!isPlainRecord(parsed)) return [];
  if (Array.isArray(parsed.stickers)) return normalizeCustomStickerList(parsed.stickers);
  const data = isPlainRecord(parsed.data) ? parsed.data : null;
  if (!data) return [];

  let collected: CustomStickerItem[] = [];
  if (Array.isArray(data[EXT_STICKERS_DATA_KEY])) {
    collected = normalizeCustomStickerList(data[EXT_STICKERS_DATA_KEY]);
  }
  for (const [k, v] of Object.entries(data)) {
    if (k === EXT_STICKERS_DATA_KEY || !k.endsWith('_custom_stickers_v1')) continue;
    if (Array.isArray(v)) {
      collected = mergeCustomStickerLists(collected, normalizeCustomStickerList(v)).merged;
    }
  }
  return collected;
}

function filterSyncableStickers(items: readonly CustomStickerItem[]): CustomStickerItem[] {
  // Never push large base64 data: URLs into shared WebDAV JSON
  return items.filter((it) => !it.localOnly && !it.url.startsWith('data:image/'));
}

export interface StickerWebDavResult {
  ok: boolean;
  message: string;
  pulledAdded?: number;
  totalCount?: number;
}

export async function testUserscriptWebDav(
  cfg: UserscriptWebDavConfig = loadUserscriptWebDavConfig()
): Promise<StickerWebDavResult> {
  const target = resolveFileUrl(cfg);
  if (!target.ok) return { ok: false, message: target.error };
  try {
    const res = await webDavRequest({
      method: 'OPTIONS',
      url: cfg.endpointUrl,
      headers: buildAuthHeader(cfg),
    });
    if (res.status >= 200 && res.status < 300 || res.status === 405 || res.status === 207) {
      return { ok: true, message: `WebDAV 连接正常 (HTTP ${res.status})` };
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: `鉴权失败 (HTTP ${res.status})，请检查用户名与应用密码` };
    }
    return { ok: false, message: `服务器返回 HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : '连接测试失败' };
  }
}

export async function syncCustomStickersViaWebDav(
  direction: 'pull' | 'push' | 'both',
  cfgInput?: UserscriptWebDavConfig
): Promise<StickerWebDavResult> {
  const cfg = normalizeUserscriptWebDavConfig(cfgInput ?? loadUserscriptWebDavConfig());
  const target = resolveFileUrl(cfg);
  if (!target.ok) return { ok: false, message: target.error };

  const headers = buildAuthHeader(cfg);

  try {
    let remoteRawObj: Record<string, unknown> | null = null;
    let remoteStickers: CustomStickerItem[] = [];
    let remoteExists = false;

    const getRes = await webDavRequest({
      method: 'GET',
      url: target.fileUrl,
      headers: { ...headers, Accept: 'application/json' },
    });

    if (getRes.status === 401 || getRes.status === 403) {
      return { ok: false, message: `WebDAV 鉴权失败 (HTTP ${getRes.status})，请检查用户名与应用密码` };
    }
    if (getRes.status >= 200 && getRes.status < 300 && getRes.text.trim()) {
      remoteExists = true;
      try {
        const parsed: unknown = JSON.parse(getRes.text);
        if (isPlainRecord(parsed)) remoteRawObj = parsed;
        remoteStickers = extractStickersFromRemotePayload(parsed);
      } catch {
        return { ok: false, message: `云端文件 ${cfg.filename} 不是合法 JSON` };
      }
    } else if (getRes.status !== 404) {
      return { ok: false, message: `拉取云端失败 (HTTP ${getRes.status})` };
    }

    const localStickers = loadCustomStickers();

    if (direction === 'pull') {
      if (!remoteExists) {
        return { ok: false, message: `云端未找到 ${cfg.filename}，请先在电脑端上传备份` };
      }
      const { merged, added } = mergeCustomStickerLists(localStickers, remoteStickers);
      if (added > 0) {
        saveCustomStickers(merged, { fromSync: true });
      }
      saveUserscriptWebDavConfig({ lastSyncAt: Date.now() });
      return {
        ok: true,
        pulledAdded: added,
        totalCount: merged.length,
        message:
          added > 0
            ? `已从云端合并 ${added} 个自定义表情（共 ${merged.length} 个）`
            : `本地已是最新（共 ${merged.length} 个自定义表情）`,
      };
    }

    // Push or Bi-directional Sync (always read-merge-write so Chrome extension settings are preserved!)
    const mergedResult =
      direction === 'both'
        ? mergeCustomStickerLists(localStickers, remoteStickers)
        : { merged: localStickers, added: 0 };

    if (direction === 'both' && mergedResult.added > 0) {
      saveCustomStickers(mergedResult.merged, { fromSync: true });
    }

    const syncable = filterSyncableStickers(mergedResult.merged);
    const existingData =
      remoteRawObj && isPlainRecord(remoteRawObj.data) ? { ...remoteRawObj.data } : {};
    existingData[EXT_STICKERS_DATA_KEY] = syncable;

    const payloadObj =
      remoteRawObj && typeof remoteRawObj.schema === 'string'
        ? {
            ...remoteRawObj,
            exportedAt: new Date().toISOString(),
            data: existingData,
          }
        : {
            schema: 'nodeseek-extension-backup-v2',
            exportedAt: new Date().toISOString(),
            data: existingData,
          };

    const putRes = await webDavRequest({
      method: 'PUT',
      url: target.fileUrl,
      headers: {
        ...headers,
        'Content-Type': 'application/json; charset=utf-8',
      },
      data: JSON.stringify(payloadObj, null, 2),
    });

    if (putRes.status < 200 || putRes.status >= 300) {
      return {
        ok: false,
        message:
          putRes.status === 401 || putRes.status === 403
            ? `上传鉴权失败 (HTTP ${putRes.status})`
            : `上传失败 (HTTP ${putRes.status})，请确认 WebDAV 目录已存在`,
      };
    }

    saveUserscriptWebDavConfig({ lastSyncAt: Date.now() });
    return {
      ok: true,
      pulledAdded: mergedResult.added,
      totalCount: mergedResult.merged.length,
      message:
        direction === 'both'
          ? `双向同步完成：拉取新增 ${mergedResult.added} 个，已推送 ${syncable.length} 个云端表情`
          : `已推送 ${syncable.length} 个自定义表情至 WebDAV`,
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'WebDAV 同步失败' };
  }
}

let autoPushTimer: number | null = null;
let autoSyncStarted = false;

export function maybeAutoPullStickersFromWebDav(): void {
  if (isExtensionBuildRuntime() || autoSyncStarted) return;
  autoSyncStarted = true;
  const cfg = loadUserscriptWebDavConfig();
  if (!cfg.autoSync || !cfg.endpointUrl.trim()) return;
  try {
    const last = Number(localStorage.getItem(AUTO_PULL_TS_KEY) || '0');
    if (Number.isFinite(last) && Date.now() - last < AUTO_PULL_MIN_INTERVAL_MS) return;
    localStorage.setItem(AUTO_PULL_TS_KEY, String(Date.now()));
  } catch {
    // ignore
  }
  void syncCustomStickersViaWebDav('pull', cfg).catch(() => {});
}

export function scheduleAutoPushStickersToWebDav(): void {
  if (isExtensionBuildRuntime()) return;
  const cfg = loadUserscriptWebDavConfig();
  if (!cfg.autoSync || !cfg.endpointUrl.trim()) return;
  if (autoPushTimer !== null) window.clearTimeout(autoPushTimer);
  autoPushTimer = window.setTimeout(() => {
    autoPushTimer = null;
    void syncCustomStickersViaWebDav('both').catch(() => {});
  }, 3000);
}
