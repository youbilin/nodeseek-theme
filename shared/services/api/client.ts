import type { NsPageConfig } from '../../types/nodeseek';

/* ── CSRF Token & Concurrency-limited Fetch Queue ─────────────────────────── */
export function generateCsrfToken(len = 16): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  let out = '';
  for (let i = 0; i < len; i++) out += chars[arr[i] % chars.length];
  return out;
}

const MAX_CONCURRENCY = 2;
let activeRequests = 0;

/* ── Global Rate-Limit Shield (shared by fetchDoc / fetchJson / user-badges) ─ */
let globalRateLimitUntil = 0;

export function notifyGlobalRateLimit(cooldownMs = 15_000): void {
  const safeMs = Math.max(3_000, Math.min(120_000, cooldownMs));
  const until = Date.now() + safeMs;
  if (until > globalRateLimitUntil) {
    globalRateLimitUntil = until;
  }
}

export function getGlobalRateLimitRemainingMs(): number {
  return Math.max(0, globalRateLimitUntil - Date.now());
}

export function isGlobalRateLimited(): boolean {
  return Date.now() < globalRateLimitUntil;
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const secs = Number(headerVal.trim());
  if (Number.isFinite(secs) && secs > 0) {
    return Math.min(90_000, Math.round(secs * 1000));
  }
  const ts = Date.parse(headerVal);
  if (Number.isFinite(ts)) {
    const delta = ts - Date.now();
    if (delta > 0) return Math.min(90_000, delta);
  }
  return null;
}

interface QueuedTask {
  run: () => void;
  cancel: () => void;
  signal?: AbortSignal;
}

const waitQueue: QueuedTask[] = [];

export function getActiveRequestCount(): number {
  return activeRequests;
}

export function isAbortError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  if (err instanceof Error && (err.name === 'AbortError' || err.message === 'ABORTED')) return true;
  return false;
}

function releaseSlot(): void {
  while (waitQueue.length > 0) {
    const next = waitQueue.shift()!;
    if (next.signal?.aborted) {
      next.cancel();
      continue;
    }
    // Hand off active slot directly to queued task so activeRequests never overruns
    next.run();
    return;
  }
  activeRequests = Math.max(0, activeRequests - 1);
}

export async function withConcurrency<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  if (activeRequests >= MAX_CONCURRENCY) {
    await new Promise<void>((resolve, reject) => {
      const task: QueuedTask = {
        run: () => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        },
        cancel: () => {
          signal?.removeEventListener('abort', onAbort);
          reject(new DOMException('Aborted', 'AbortError'));
        },
        signal,
      };
      const onAbort = () => {
        const idx = waitQueue.indexOf(task);
        if (idx >= 0) waitQueue.splice(idx, 1);
        task.cancel();
      };
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      waitQueue.push(task);
    });
    if (signal?.aborted) {
      releaseSlot();
      throw new DOMException('Aborted', 'AbortError');
    }
  } else {
    activeRequests++;
  }
  try {
    return await fn();
  } finally {
    releaseSlot();
  }
}

/* ── Byte-Budgeted True LRU TTL Cache + Request Deduplication ─────────────── */
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  sizeBytes: number;
}

const DEFAULT_MAX_CACHE_ENTRIES = 56;
const DEFAULT_MAX_CACHE_BYTES = 6 * 1024 * 1024; // 6 MB soft heap cap
const LOW_MEM_MAX_CACHE_ENTRIES = 20;
const LOW_MEM_MAX_CACHE_BYTES = 2 * 1024 * 1024; // 2 MB in low-memory mode

let maxCacheEntries = DEFAULT_MAX_CACHE_ENTRIES;
let maxCacheBytes = DEFAULT_MAX_CACHE_BYTES;
let lowMemoryCacheMode = false;
let totalCacheBytes = 0;

const htmlCache = new Map<string, CacheEntry<unknown>>();
const inflightMap = new Map<string, Promise<unknown>>();

// Free expired cached HTML/post payloads when a tab goes into the background
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && htmlCache.size > 0) {
      pruneExpiredCache();
      if (lowMemoryCacheMode) {
        while (htmlCache.size > Math.floor(LOW_MEM_MAX_CACHE_ENTRIES / 2)) {
          const oldest = htmlCache.keys().next().value;
          if (oldest === undefined) break;
          deleteCacheKey(oldest);
        }
      }
    }
  });
}

function estimateValueBytes(value: unknown): number {
  if (!value || typeof value !== 'object') return 256;
  const obj = value as Record<string, unknown>;
  // Fast estimator for NsPostDetail (biggest payload: comments[].html + markdown)
  if (Array.isArray(obj.comments)) {
    let bytes = 1024;
    for (let i = 0; i < obj.comments.length; i++) {
      const c = obj.comments[i] as { html?: string; markdown?: string; signature?: string } | null;
      if (!c) continue;
      bytes += ((c.html?.length || 0) + (c.markdown?.length || 0) + (c.signature?.length || 0)) * 2 + 512;
    }
    return bytes;
  }
  // FeedPageResult / HotListResult
  if (Array.isArray(obj.items)) {
    return Math.max(2048, obj.items.length * 700);
  }
  if (Array.isArray(value)) {
    return Math.max(1024, value.length * 480);
  }
  // Space profile (may contain readme)
  if (typeof obj.readme === 'string') {
    return obj.readme.length * 2 + 2048;
  }
  return 4096;
}

function deleteCacheKey(key: string): void {
  const existing = htmlCache.get(key);
  if (!existing) return;
  totalCacheBytes = Math.max(0, totalCacheBytes - existing.sizeBytes);
  htmlCache.delete(key);
}

function pruneExpiredCache(now = Date.now()): void {
  for (const [k, entry] of htmlCache) {
    if (now > entry.expiresAt) {
      totalCacheBytes = Math.max(0, totalCacheBytes - entry.sizeBytes);
      htmlCache.delete(k);
    }
  }
}

function enforceCacheBudget(): void {
  while (htmlCache.size > maxCacheEntries || totalCacheBytes > maxCacheBytes) {
    const oldest = htmlCache.keys().next().value;
    if (oldest === undefined) break;
    deleteCacheKey(oldest);
  }
}

/**
 * Configures cache limits for normal vs low-memory/performance mode.
 */
export function configureCacheMode(lowMemory: boolean): void {
  lowMemoryCacheMode = lowMemory;
  maxCacheEntries = lowMemory ? LOW_MEM_MAX_CACHE_ENTRIES : DEFAULT_MAX_CACHE_ENTRIES;
  maxCacheBytes = lowMemory ? LOW_MEM_MAX_CACHE_BYTES : DEFAULT_MAX_CACHE_BYTES;
  pruneExpiredCache();
  enforceCacheBudget();
}

export function cacheGet<T>(key: string): T | null {
  const hit = htmlCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    deleteCacheKey(key);
    return null;
  }
  // Touch entry for true LRU ordering
  htmlCache.delete(key);
  htmlCache.set(key, hit);
  return hit.value as T;
}

export function cacheSet<T>(key: string, value: T, ttlMs = 30_000): void {
  const now = Date.now();
  const effectiveTtl = lowMemoryCacheMode ? Math.min(ttlMs, 20_000) : ttlMs;
  const sizeBytes = estimateValueBytes(value);

  // Skip caching single gigantic payloads that alone exceed half the budget
  if (sizeBytes > maxCacheBytes * 0.65) {
    deleteCacheKey(key);
    return;
  }

  deleteCacheKey(key);
  pruneExpiredCache(now);

  htmlCache.set(key, { value, expiresAt: now + effectiveTtl, sizeBytes });
  totalCacheBytes += sizeBytes;
  enforceCacheBudget();
}

export function invalidateCache(prefix?: string): void {
  if (!prefix) {
    htmlCache.clear();
    totalCacheBytes = 0;
    return;
  }
  for (const k of Array.from(htmlCache.keys())) {
    if (k.startsWith(prefix)) deleteCacheKey(k);
  }
}

export function getCacheEntries(): IterableIterator<[string, CacheEntry<unknown>]> {
  pruneExpiredCache();
  return htmlCache.entries();
}

function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

/**
 * Deduplicates concurrent identical read requests.
 * Callers passing an AbortSignal still reuse an existing shared in-flight request (e.g. hover prefetch),
 * rejecting only their own caller if aborted without cancelling the shared request.
 */
export function dedupeInflight<T>(
  key: string,
  factory: () => Promise<T>,
  options?: AbortSignal | { signal?: AbortSignal; bypass?: boolean }
): Promise<T> {
  const signal = options instanceof AbortSignal ? options : options?.signal;
  const bypass = !(options instanceof AbortSignal) && Boolean(options?.bypass);
  if (bypass) return factory();

  const existing = inflightMap.get(key) as Promise<T> | undefined;
  if (existing) {
    return signal ? raceWithAbort(existing, signal) : existing;
  }

  if (signal) {
    return factory();
  }

  const p = factory().finally(() => {
    if (inflightMap.get(key) === p) inflightMap.delete(key);
  });
  inflightMap.set(key, p);
  return p;
}

/* ── Decode NodeSeek #temp-script Base64 JSON ─────────────────────────────── */
const utf8Decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;

function b64DecodeUnicode(str: string): string {
  const binary = atob(str.trim());
  if (utf8Decoder) {
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return utf8Decoder.decode(bytes);
  }
  return decodeURIComponent(
    binary
      .split('')
      .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
      .join('')
  );
}

let earlyCapturedConfig: NsPageConfig | null = null;
let earlyCaptureInstalled = false;

export function extractConfigFromDoc(doc: Document): NsPageConfig | null {
  const el = doc.getElementById('temp-script');
  if (!el || !el.textContent) return null;
  try {
    return JSON.parse(b64DecodeUnicode(el.textContent)) as NsPageConfig;
  } catch {
    return null;
  }
}

/**
 * Captures `#temp-script` at `document-start` BEFORE NodeSeek's own inline
 * script parses and removes it from DOM. Essential for mobile/tablet userscript
 * managers (Safari Userscripts / Stay / Via / etc.) where `unsafeWindow` is
 * unavailable or sandbox-isolated.
 */
export function installEarlyConfigCapture(): void {
  if (earlyCaptureInstalled || typeof document === 'undefined') return;
  earlyCaptureInstalled = true;

  const tryCapture = (): boolean => {
    const parsed = extractConfigFromDoc(document);
    if (parsed) {
      earlyCapturedConfig = parsed;
      return true;
    }
    return false;
  };

  if (tryCapture()) return;

  try {
    const mo = new MutationObserver(() => {
      if (tryCapture()) mo.disconnect();
    });
    mo.observe(document, { childList: true, subtree: true });
    const stop = () => {
      tryCapture();
      mo.disconnect();
    };
    document.addEventListener('DOMContentLoaded', stop, { once: true });
    window.addEventListener('load', stop, { once: true });
  } catch {
    // ignore
  }
}

/**
 * Sandbox-safe runtime page config reader.
 * In Tampermonkey / Violentmonkey / ScriptCat with @grant, `window.__config__` is isolated
 * from the page global; reading `unsafeWindow.__config__` + `#temp-script` (including early
 * document-start capture) avoids losing login state on both desktop and mobile managers.
 */
export function getRuntimePageConfig(): NsPageConfig {
  let fromUnsafe: NsPageConfig | undefined;
  try {
    if (typeof unsafeWindow !== 'undefined' && unsafeWindow && unsafeWindow.__config__) {
      fromUnsafe = unsafeWindow.__config__;
    }
  } catch {
    // ignore restricted sandbox access
  }

  let fromWindow: NsPageConfig | undefined;
  try {
    if (typeof window !== 'undefined' && window.__config__) {
      fromWindow = window.__config__;
    }
  } catch {
    // ignore
  }

  const fromTemp = extractConfigFromDoc(document) || undefined;
  if (fromTemp) earlyCapturedConfig = fromTemp;
  const fromEarly = earlyCapturedConfig || undefined;
  if (!fromEarly && !fromTemp && !fromWindow && !fromUnsafe) return {};
  return {
    ...(fromEarly || {}),
    ...(fromTemp || {}),
    ...(fromWindow || {}),
    ...(fromUnsafe || {}),
  };
}

const freshConfigListeners = new Set<(cfg: NsPageConfig) => void>();

export function subscribeFreshConfig(cb: (cfg: NsPageConfig) => void): () => void {
  freshConfigListeners.add(cb);
  return () => {
    freshConfigListeners.delete(cb);
  };
}

export function emitFreshConfig(cfg: NsPageConfig | null): void {
  if (!cfg) return;
  freshConfigListeners.forEach((cb) => {
    try {
      cb(cfg);
    } catch {
      // ignore subscriber errors
    }
  });
}

let fallbackConfigPromise: Promise<NsPageConfig | null> | null = null;
export async function fetchRuntimePageConfigFallback(): Promise<NsPageConfig | null> {
  if (fallbackConfigPromise) return fallbackConfigPromise;
  fallbackConfigPromise = (async () => {
    try {
      const targetUrl = `${location.pathname || '/'}${location.search || ''}`;
      const { config } = await fetchDoc(targetUrl);
      if (config) return config;
      const home = await fetchDoc('/');
      return home.config;
    } catch {
      return null;
    } finally {
      fallbackConfigPromise = null;
    }
  })();
  return fallbackConfigPromise;
}

export async function fetchDoc(
  url: string,
  signal?: AbortSignal
): Promise<{ doc: Document; config: NsPageConfig | null; finalUrl: string }> {
  return withConcurrency(async () => {
    const acceptHeader = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
    let res = await fetch(url, {
      credentials: 'same-origin',
      headers: { Accept: acceptHeader },
      signal,
    });
    // Graceful automatic retry on transient HTTP 429 rate-limit (e.g. /search cooldown)
    if (res.status === 429 && !signal?.aborted) {
      const retryMs = parseRetryAfterMs(res.headers.get('Retry-After')) ?? 2_200;
      notifyGlobalRateLimit(Math.max(15_000, retryMs));
      await new Promise<void>((resolve, reject) => {
        const onAbort = () => {
          window.clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        };
        const timer = window.setTimeout(() => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        }, Math.min(4_000, retryMs));
        signal?.addEventListener('abort', onAbort, { once: true });
      });
      res = await fetch(url, {
        credentials: 'same-origin',
        headers: { Accept: acceptHeader },
        signal,
      });
    }
    if (res.status === 429) {
      notifyGlobalRateLimit(30_000);
      throw new Error('请求过于频繁，请稍候片刻后点击重试');
    }
    if (res.status === 403 || res.status === 503) {
      notifyGlobalRateLimit(30_000);
      throw new Error('CF_CHALLENGE');
    }
    if (!res.ok) {
      if (res.status === 404) {
        const errHtml = await res.text().catch(() => '');
        if (errHtml.includes('设为私有') || errHtml.includes('没有阅读权限')) {
          throw new Error('本帖已被作者设为私有，您没有阅读权限');
        }
        if (errHtml.includes('等级') || errHtml.includes('权限')) {
          throw new Error('阅读权限不足，需要更高等级才能查看');
        }
      }
      throw new Error(`HTTP ${res.status}`);
    }
    const html = await res.text();
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (
      html.includes('cf-challenge') &&
      !html.includes('nsk-head') &&
      !html.includes('nsk-frame') &&
      !html.includes('temp-script')
    ) {
      throw new Error('CF_CHALLENGE');
    }
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const config = extractConfigFromDoc(doc);
    emitFreshConfig(config);
    return { doc, config, finalUrl: res.url };
  }, signal);
}

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  return withConcurrency(async () => {
    const res = await fetch(url, {
      credentials: 'same-origin',
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init?.headers || {}),
      },
    });
    if (res.status === 429 || res.status === 503) {
      notifyGlobalRateLimit(parseRetryAfterMs(res.headers.get('Retry-After')) ?? 20_000);
      throw new Error(`请求过于频繁 (HTTP ${res.status})，请稍后重试`);
    }
    if (res.status === 403) {
      notifyGlobalRateLimit(25_000);
      throw new Error('请求被拒绝或需要重新验证，请刷新页面重试');
    }
    if (!res.ok) {
      throw new Error(`请求失败 (HTTP ${res.status})`);
    }
    const data = (await res.json()) as T;
    return data;
  }, init?.signal ?? undefined);
}

export function parseIntSafe(text: string | null | undefined): number {
  if (!text) return 0;
  const cleaned = text.replace(/[^\d]/g, '');
  return cleaned ? parseInt(cleaned, 10) : 0;
}
