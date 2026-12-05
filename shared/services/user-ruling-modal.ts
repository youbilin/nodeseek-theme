/* ==========================================================================
   On-Demand User Management Records (管理记录) Modal

   Zero-background-request viewer: ONLY queries `/api/admin/ruling/page-<p>?search=<name>`
   when the user clicks a "管理记录" button next to join days.
   ========================================================================== */

import type { NsRulingItem } from '../types/nodeseek';
import {
  buildRulingPostHref,
  formatRulingAction,
  isWarningRulingLine,
  partitionUserRulings,
} from '../utils/ruling';

export interface UserRulingTarget {
  uid?: number;
  name?: string;
}

interface CachedRulingPage {
  items: NsRulingItem[];
  total: number;
  totalPages: number;
  at: number;
}

const CACHE_TTL_MS = 60_000;
const rulingCache = new Map<string, CachedRulingPage>();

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

async function resolveNameByUid(uid: number): Promise<string> {
  try {
    const map = (window as Window & { __NS_EXT_USER_META_MAP__?: Map<number, { name?: string }> })
      .__NS_EXT_USER_META_MAP__;
    const hit = map?.get(uid)?.name?.trim();
    if (hit) return hit;
    const resp = await fetch(`/api/account/getInfo/${uid}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return '';
    const json = (await resp.json()) as {
      detail?: { member_name?: string };
      data?: { member_name?: string };
      member_name?: string;
    };
    return (json.detail?.member_name || json.data?.member_name || json.member_name || '').trim();
  } catch {
    return '';
  }
}

async function fetchRulingPage(search: string, page: number): Promise<CachedRulingPage> {
  const key = `${search.toLowerCase()}::${page}`;
  const hit = rulingCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit;

  const qs = search ? `?search=${encodeURIComponent(search)}` : '';
  const resp = await fetch(`/api/admin/ruling/page-${page}${qs}`, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  if (resp.status === 401 || resp.status === 403) throw new Error('NEED_LOGIN');
  if (resp.status === 429) throw new Error('请求过于频繁，请稍后再试');
  if (!resp.ok) throw new Error(`加载管理记录失败 (HTTP ${resp.status})`);
  const data = (await resp.json()) as {
    success?: boolean;
    data?: NsRulingItem[];
    total?: number;
    message?: string;
  };
  if (!data.success) {
    const msg = data.message || '';
    if (/登录|login|auth/i.test(msg)) throw new Error('NEED_LOGIN');
    throw new Error(msg || '获取管理记录失败');
  }
  const total = data.total || 0;
  const result: CachedRulingPage = {
    items: data.data || [],
    total,
    totalPages: Math.max(1, Math.min(100, Math.ceil(total / 20))),
    at: Date.now(),
  };
  rulingCache.set(key, result);
  return result;
}

let activeCleanup: (() => void) | null = null;

/** Opens an on-demand modal showing NodeSeek moderation/ruling records for a specific user. */
export function openUserRulingModal(target: UserRulingTarget): void {
  if (typeof document === 'undefined' || !document.body) return;
  activeCleanup?.();

  const uid = target.uid && target.uid > 0 ? Math.floor(target.uid) : 0;
  let userName = (target.name || '').trim();
  let page = 1;
  let filterMode: 'exact' | 'all' = 'exact';
  let currentData: CachedRulingPage | null = null;
  let currentError: string | null = null;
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
  const allTab = mk('button', 'ns-rm-tab');
  allTab.type = 'button';
  seg.append(exactTab, allTab);
  tabsBar.appendChild(seg);
  if (uid > 0) {
    const spaceA = mk('a', 'ns-rm-link', '打开主页 ↗');
    spaceA.href = `/space/${uid}`;
    spaceA.target = '_blank';
    spaceA.rel = 'noopener noreferrer';
    tabsBar.appendChild(spaceA);
  }

  const body = mk('div', 'ns-rm-body');
  const foot = mk('div', 'ns-rm-foot');
  const pager = mk('div', 'ns-rm-pager');
  const prevBtn = mk('button', 'ns-rm-btn', '上一页');
  prevBtn.type = 'button';
  const pageInfo = mk('span');
  const nextBtn = mk('button', 'ns-rm-btn', '下一页');
  nextBtn.type = 'button';
  pager.append(prevBtn, pageInfo, nextBtn);

  const fullLink = mk('a', 'ns-rm-link', '前往完整管理记录页 ↗');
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
    titleEl.textContent = `${displayName} 的管理记录`;
    subEl.textContent = uid > 0 ? `UID ${uid} · 官方 /ruling 日志` : '官方 /ruling 日志';

    const items = currentData?.items || [];
    const partitioned = partitionUserRulings(items, { uid, name: userName });
    exactTab.textContent = `该用户记录 (${partitioned.exact.length})`;
    allTab.textContent = `全部检索 (${items.length})`;
    exactTab.classList.toggle('is-active', filterMode === 'exact');
    allTab.classList.toggle('is-active', filterMode === 'all');

    const totalPages = currentData?.totalPages || 1;
    pageInfo.textContent = currentData ? `第 ${page} / ${totalPages} 页` : '';
    prevBtn.disabled = loading || page <= 1;
    nextBtn.disabled = loading || page >= totalPages;
    pager.style.visibility = currentData && totalPages > 1 ? 'visible' : 'hidden';

    body.innerHTML = '';

    if (loading) {
      body.appendChild(mk('div', 'ns-rm-empty', `正在检索「${displayName}」的管理记录…`));
      return;
    }

    if (currentError) {
      const box = mk('div', 'ns-rm-empty');
      box.appendChild(
        mk('div', '', currentError === 'NEED_LOGIN' ? '查看管理记录需要先登录 NodeSeek' : currentError)
      );
      if (currentError === 'NEED_LOGIN') {
        const a = mk('a', 'ns-rm-btn', '前往登录');
        a.href = '/signIn.html';
        box.appendChild(a);
      } else {
        const retry = mk('button', 'ns-rm-btn', '重新加载');
        retry.type = 'button';
        retry.addEventListener('click', () => void load(page, true));
        box.appendChild(retry);
      }
      body.appendChild(box);
      return;
    }

    const shown = filterMode === 'exact' ? partitioned.exact : items;
    if (shown.length === 0) {
      const box = mk('div', 'ns-rm-empty');
      if (filterMode === 'exact' && page === 1) {
        box.appendChild(mk('span', 'ns-rm-clean', '✓ 该用户暂无管理/处罚记录'));
        if (partitioned.related.length > 0) {
          box.appendChild(
            mk('div', 'ns-rm-sub', `本页另有 ${partitioned.related.length} 条相似名称或理由相关记录`)
          );
          const sw = mk('button', 'ns-rm-btn', '查看全部检索');
          sw.type = 'button';
          sw.addEventListener('click', () => {
            filterMode = 'all';
            render();
          });
          box.appendChild(sw);
        }
      } else {
        box.textContent = '本页暂无匹配的管理记录';
      }
      body.appendChild(box);
      return;
    }

    for (const item of shown) {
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
      if (item.post_id > 0) {
        const postA = mk(
          'a',
          'ns-rm-link',
          item.floor_index > 0 ? `查看关联 #${item.floor_index} 楼 ↗` : '查看关联帖子 ↗'
        );
        postA.href = buildRulingPostHref(item);
        postA.target = '_blank';
        postA.rel = 'noopener noreferrer';
        meta.appendChild(postA);
      }
      row.append(top, pills, meta);
      body.appendChild(row);
    }
  };

  const load = async (targetPage: number, bypassCache = false) => {
    const seq = ++reqSeq;
    loading = true;
    currentError = null;
    page = targetPage;
    render();
    try {
      if (!userName && uid > 0) {
        userName = await resolveNameByUid(uid);
        if (closed || seq !== reqSeq) return;
      }
      const query = userName || (uid > 0 ? String(uid) : '');
      if (!query) throw new Error('无法解析该用户的用户名或 UID');
      if (bypassCache) rulingCache.delete(`${query.toLowerCase()}::${targetPage}`);
      const res = await fetchRulingPage(query, targetPage);
      if (closed || seq !== reqSeq) return;
      currentData = res;
    } catch (err) {
      if (closed || seq !== reqSeq) return;
      currentError = err instanceof Error ? err.message : '加载管理记录失败';
    } finally {
      if (!closed && seq === reqSeq) {
        loading = false;
        render();
      }
    }
  };

  exactTab.addEventListener('click', () => {
    filterMode = 'exact';
    render();
  });
  allTab.addEventListener('click', () => {
    filterMode = 'all';
    render();
  });
  prevBtn.addEventListener('click', () => {
    if (page > 1) void load(page - 1);
  });
  nextBtn.addEventListener('click', () => {
    if (currentData && page < currentData.totalPages) void load(page + 1);
  });

  document.body.appendChild(backdrop);
  void load(1);
}
