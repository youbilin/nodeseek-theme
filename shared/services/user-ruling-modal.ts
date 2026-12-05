/* ==========================================================================
   On-Demand User Management Records (管理记录) Client & Modal

   Queries the built-in read-only ruling index service on demand (zero background
   requests, 60s cache, zero NodeSeek cookies sent). Works uniformly across:
     - Userscripts (`GM_xmlhttpRequest` with `@connect`)
     - MV3 Extension Themes (`GM_xmlhttpRequest` shim -> background XHR proxy)
     - MV3 Extension Native Mode (`chrome.runtime.sendMessage('NS_EXT_XHR')`)
     - Standard `fetch` fallback
   ========================================================================== */

import type { NsRulingItem } from '../types/nodeseek';
import {
  buildRulingPostHref,
  formatRulingAction,
  isWarningRulingLine,
} from '../utils/ruling';

export interface UserRulingTarget {
  uid?: number;
  name?: string;
}

export interface RulingIndexMeta {
  totalRecords: number;
  minId: number;
  maxId: number;
  remoteTotal: number;
  oldestAt: string;
  newestAt: string;
  backfillCursor: number;
  backfillComplete: boolean;
  coveragePct: number;
  lastSyncedAt: string;
  authStatus: string;
}

export interface RulingQueryResult {
  items: NsRulingItem[];
  exactCount: number;
  relatedCount: number;
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
  index: RulingIndexMeta | null;
}

interface CachedEntry {
  result: RulingQueryResult;
  at: number;
}

const RULING_API_BASE = 'https://nsrule.bulo.top';
const CACHE_TTL_MS = 60_000;
const queryCache = new Map<string, CachedEntry>();

interface GmXhrLike {
  (details: {
    method: 'GET';
    url: string;
    headers?: Record<string, string>;
    timeout?: number;
    onload?: (res: { status: number; responseText: string }) => void;
    onerror?: (err: unknown) => void;
    ontimeout?: () => void;
  }): void;
}

interface ChromeRuntimeLike {
  sendMessage?: (msg: unknown) => Promise<{
    ok?: boolean;
    status?: number;
    responseText?: string;
    error?: string;
  }>;
}

/** CSP-safe JSON GET across userscripts, MV3 extension themes, and MV3 native mode. */
async function requestJsonCrossOrigin(url: string): Promise<{ status: number; text: string }> {
  const g = globalThis as unknown as {
    GM_xmlhttpRequest?: GmXhrLike;
    chrome?: { runtime?: ChromeRuntimeLike };
  };

  if (typeof g.GM_xmlhttpRequest === 'function') {
    return new Promise((resolve, reject) => {
      g.GM_xmlhttpRequest!({
        method: 'GET',
        url,
        headers: { Accept: 'application/json' },
        timeout: 15_000,
        onload: (res) => resolve({ status: res.status, text: res.responseText || '' }),
        onerror: () => reject(new Error('管理记录服务暂时无法连接')),
        ontimeout: () => reject(new Error('管理记录查询超时，请稍后重试')),
      });
    });
  }

  if (typeof g.chrome?.runtime?.sendMessage === 'function') {
    try {
      const resp = await g.chrome.runtime.sendMessage({
        type: 'NS_EXT_XHR',
        payload: {
          method: 'GET',
          url,
          headers: { Accept: 'application/json' },
          timeout: 15_000,
        },
      });
      if (resp?.ok) {
        return { status: resp.status || 200, text: resp.responseText || '' };
      }
      if (resp && resp.error && resp.error !== 'TIMEOUT') {
        // Fall through to direct fetch if allowlist hasn't reloaded yet
      } else if (resp?.error === 'TIMEOUT') {
        throw new Error('管理记录查询超时，请稍后重试');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('超时')) throw err;
    }
  }

  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'omit',
  });
  return { status: res.status, text: await res.text() };
}

/** Queries the built-in full-history ruling index API with 60s caching. */
export async function queryRemoteRulings(
  params: {
    uid?: number;
    name?: string;
    q?: string;
    mode?: 'exact' | 'related' | 'all';
    page?: number;
    perPage?: number;
  },
  bypassCache = false
): Promise<RulingQueryResult> {
  const qs = new URLSearchParams();
  if (params.uid && params.uid > 0) qs.set('uid', String(Math.floor(params.uid)));
  if (params.name && params.name.trim()) qs.set('name', params.name.trim());
  if (params.q && params.q.trim()) qs.set('q', params.q.trim());
  if (params.mode) qs.set('mode', params.mode);
  qs.set('page', String(Math.max(1, params.page || 1)));
  qs.set('per_page', String(Math.max(1, Math.min(50, params.perPage || 20))));

  const cacheKey = qs.toString();
  if (!bypassCache) {
    const hit = queryCache.get(cacheKey);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.result;
  }

  const { status, text } = await requestJsonCrossOrigin(`${RULING_API_BASE}/api/ruling?${cacheKey}`);
  if (status === 429) throw new Error('查询过于频繁，请稍后再试');
  if (status < 200 || status >= 300) throw new Error(`管理记录服务响应异常 (HTTP ${status})`);

  let json: {
    success?: boolean;
    message?: string;
    data?: NsRulingItem[];
    exactCount?: number;
    relatedCount?: number;
    total?: number;
    page?: number;
    perPage?: number;
    totalPages?: number;
    index?: RulingIndexMeta;
  };
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('管理记录服务返回格式异常');
  }
  if (!json.success) {
    throw new Error(json.message || '查询管理记录失败');
  }

  const result: RulingQueryResult = {
    items: Array.isArray(json.data) ? json.data : [],
    exactCount: Number(json.exactCount) || 0,
    relatedCount: Number(json.relatedCount) || 0,
    total: Number(json.total) || 0,
    page: Number(json.page) || 1,
    perPage: Number(json.perPage) || 20,
    totalPages: Math.max(1, Number(json.totalPages) || 1),
    index: json.index || null,
  };
  queryCache.set(cacheKey, { result, at: Date.now() });
  return result;
}

function isDarkModeActive(): boolean {
  const ht = document.documentElement.getAttribute('data-ns-theme');
  if (ht === 'dark' || ht === 'light') return ht === 'dark';
  const rt = document.querySelector<HTMLElement>('[data-ns-theme-root]')?.getAttribute('data-theme');
  if (rt === 'dark' || rt === 'light') return rt === 'dark';
  return Boolean(document.body?.classList.contains('dark-layout'));
}

function formatTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function mk<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

let activeCleanup: (() => void) | null = null;

/** Opens an on-demand modal showing NodeSeek moderation/ruling records for a specific user. */
export function openUserRulingModal(target: UserRulingTarget): void {
  if (typeof document === 'undefined' || !document.body) return;
  activeCleanup?.();

  const uid = target.uid && target.uid > 0 ? Math.floor(target.uid) : 0;
  const userName = (target.name || '').trim();
  let mode: 'exact' | 'related' = 'exact';
  let page = 1;
  let data: RulingQueryResult | null = null;
  let errorMsg: string | null = null;
  let loading = true;
  let closed = false;
  let reqSeq = 0;

  const backdrop = mk('div', 'ns-rm-bg');
  backdrop.setAttribute('data-theme', isDarkModeActive() ? 'dark' : 'light');
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', '用户管理记录');

  const card = mk('div', 'ns-rm-card');
  const head = mk('div', 'ns-rm-head');
  const userBox = mk('div', 'ns-rm-user');
  if (uid > 0) {
    const img = mk('img', 'ns-rm-avatar');
    img.src = `/avatar/${uid}.png`;
    img.alt = userName || `UID ${uid}`;
    userBox.appendChild(img);
  }
  const titleWrap = mk('div');
  titleWrap.style.minWidth = '0';
  const titleEl = mk('div', 'ns-rm-title');
  const subEl = mk('div', 'ns-rm-sub');
  titleWrap.append(titleEl, subEl);
  userBox.appendChild(titleWrap);

  const closeBtn = mk('button', 'ns-rm-close', '×');
  closeBtn.type = 'button';
  closeBtn.title = '关闭 (Esc)';
  closeBtn.setAttribute('aria-label', '关闭管理记录');
  head.append(userBox, closeBtn);

  const tabsBar = mk('div', 'ns-rm-tabs');
  const seg = mk('div', 'ns-rm-seg');
  const exactTab = mk('button', 'ns-rm-tab is-active');
  exactTab.type = 'button';
  const relatedTab = mk('button', 'ns-rm-tab');
  relatedTab.type = 'button';
  seg.append(exactTab, relatedTab);

  const headRight = mk('div', 'ns-rm-pager');
  const refreshBtn = mk('button', 'ns-rm-btn', '刷新');
  refreshBtn.type = 'button';
  headRight.appendChild(refreshBtn);
  if (uid > 0) {
    const spaceA = mk('a', 'ns-rm-link', '主页 ↗');
    spaceA.href = `/space/${uid}`;
    spaceA.target = '_blank';
    spaceA.rel = 'noopener noreferrer';
    headRight.appendChild(spaceA);
  }
  tabsBar.append(seg, headRight);

  const body = mk('div', 'ns-rm-body');
  const foot = mk('div', 'ns-rm-foot');
  const pager = mk('div', 'ns-rm-pager');
  const prevBtn = mk('button', 'ns-rm-btn', '上一页');
  prevBtn.type = 'button';
  const pageInfo = mk('span');
  const nextBtn = mk('button', 'ns-rm-btn', '下一页');
  nextBtn.type = 'button';
  pager.append(prevBtn, pageInfo, nextBtn);

  const fullLink = mk('a', 'ns-rm-link', '前往官方管理记录页 ↗');
  fullLink.href = '/ruling';
  fullLink.target = '_blank';
  fullLink.rel = 'noopener noreferrer';
  foot.append(pager, fullLink);

  card.append(head, tabsBar, body, foot);
  backdrop.appendChild(card);

  const cleanup = () => {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', onKeyDown, true);
    backdrop.remove();
    if (activeCleanup === cleanup) activeCleanup = null;
  };
  activeCleanup = cleanup;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cleanup();
    }
  };

  closeBtn.addEventListener('click', cleanup);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) cleanup();
  });
  window.addEventListener('keydown', onKeyDown, true);

  const render = () => {
    if (closed) return;
    const displayName = userName || (uid > 0 ? `UID ${uid}` : '该用户');
    const idx = data?.index;
    titleEl.textContent = `${displayName} 的管理记录`;

    if (idx) {
      const uidPart = uid > 0 ? `UID ${uid} · ` : '';
      subEl.textContent = idx.backfillComplete
        ? `${uidPart}全量管理日志索引（共 ${idx.totalRecords.toLocaleString()} 条）`
        : `${uidPart}已索引 ${idx.totalRecords.toLocaleString()} / ${(idx.remoteTotal || idx.maxId).toLocaleString()} 条（${idx.coveragePct}% · 历史同步中）`;
    } else {
      subEl.textContent = uid > 0 ? `UID ${uid} · 历史管理记录查询` : '历史管理记录查询';
    }

    exactTab.textContent = `该用户记录 (${data ? data.exactCount : '…'})`;
    relatedTab.textContent = `相似/相关 (${data ? data.relatedCount : '…'})`;
    exactTab.classList.toggle('is-active', mode === 'exact');
    relatedTab.classList.toggle('is-active', mode === 'related');
    refreshBtn.disabled = loading;

    const totalPages = data?.totalPages || 1;
    pageInfo.textContent = data ? `第 ${page} / ${totalPages} 页` : '';
    prevBtn.disabled = loading || page <= 1;
    nextBtn.disabled = loading || page >= totalPages;
    pager.style.visibility = data && totalPages > 1 ? 'visible' : 'hidden';

    body.innerHTML = '';

    if (loading) {
      body.appendChild(mk('div', 'ns-rm-empty', `正在查询「${displayName}」的管理记录…`));
      return;
    }

    if (errorMsg) {
      const box = mk('div', 'ns-rm-empty');
      box.appendChild(mk('div', '', errorMsg));
      const retry = mk('button', 'ns-rm-btn', '重新加载');
      retry.type = 'button';
      retry.addEventListener('click', () => void load(page, true));
      box.appendChild(retry);
      body.appendChild(box);
      return;
    }

    const items = data?.items || [];
    if (items.length === 0) {
      const box = mk('div', 'ns-rm-empty');
      if (mode === 'exact' && page === 1) {
        if (idx && !idx.backfillComplete) {
          box.appendChild(
            mk(
              'div',
              '',
              `当前已索引的 ${idx.totalRecords.toLocaleString()} 条管理记录中未发现该用户`
            )
          );
          box.appendChild(
            mk('div', 'ns-rm-sub', `历史记录持续同步中（当前进度 ${idx.coveragePct}%），稍后覆盖全量`)
          );
        } else {
          box.appendChild(mk('span', 'ns-rm-clean', '✓ 全量管理记录中未发现该用户的处罚记录'));
        }
        if (data && data.relatedCount > 0) {
          const sw = mk('button', 'ns-rm-btn', `查看 ${data.relatedCount} 条相似/相关记录`);
          sw.type = 'button';
          sw.addEventListener('click', () => {
            mode = 'related';
            void load(1);
          });
          box.appendChild(sw);
        }
      } else {
        box.textContent = '暂无匹配的记录';
      }
      body.appendChild(box);
      return;
    }

    for (const item of items) {
      const row = mk('div', 'ns-rm-item');
      const top = mk('div', 'ns-rm-top');
      top.append(
        mk('strong', '', item.target_member_name || `UID ${item.target_member_id}`),
        mk('span', 'ns-rm-sub', `#${item.id} · ${formatTime(item.created_at)}`)
      );
      const pills = mk('div', 'ns-rm-pills');
      for (const line of formatRulingAction(item.request)) {
        pills.appendChild(mk('span', `ns-rm-pill${isWarningRulingLine(line) ? ' is-warn' : ''}`, line));
      }
      const meta = mk('div', 'ns-rm-meta');
      meta.appendChild(mk('span', '', `处理人：${item.admin_member_name || `UID ${item.admin_member_id}`}`));
      const links = mk('div', 'ns-rm-pager');
      if (item.post_id > 0) {
        const postA = mk(
          'a',
          'ns-rm-link',
          item.floor_index > 0 ? `查看 #${item.floor_index} 楼 ↗` : '查看帖子 ↗'
        );
        postA.href = buildRulingPostHref(item);
        postA.target = '_blank';
        postA.rel = 'noopener noreferrer';
        links.appendChild(postA);
      }
      const recA = mk('a', 'ns-rm-link', `官方 #${item.id} ↗`);
      recA.href = `/ruling#/id-${item.id}`;
      recA.target = '_blank';
      recA.rel = 'noopener noreferrer';
      links.appendChild(recA);
      meta.appendChild(links);

      row.append(top, pills, meta);
      body.appendChild(row);
    }
  };

  const load = async (targetPage: number, bypassCache = false) => {
    const seq = ++reqSeq;
    loading = true;
    errorMsg = null;
    page = targetPage;
    render();
    try {
      const res = await queryRemoteRulings(
        { uid, name: userName, mode, page: targetPage, perPage: 20 },
        bypassCache
      );
      if (closed || seq !== reqSeq) return;
      data = res;
    } catch (err) {
      if (closed || seq !== reqSeq) return;
      errorMsg = err instanceof Error ? err.message : '加载管理记录失败';
    } finally {
      if (!closed && seq === reqSeq) {
        loading = false;
        render();
      }
    }
  };

  exactTab.addEventListener('click', () => {
    if (mode !== 'exact') {
      mode = 'exact';
      void load(1);
    }
  });
  relatedTab.addEventListener('click', () => {
    if (mode !== 'related') {
      mode = 'related';
      void load(1);
    }
  });
  refreshBtn.addEventListener('click', () => void load(page, true));
  prevBtn.addEventListener('click', () => {
    if (page > 1) void load(page - 1);
  });
  nextBtn.addEventListener('click', () => {
    if (data && page < data.totalPages) void load(page + 1);
  });

  document.body.appendChild(backdrop);
  void load(1);
}
