import type {
  NsAttendanceBoardRow,
  NsCategory,
  NsCreditRow,
  NsFanMember,
  NsFriendItem,
  NsMemberCardItem,
  NsProviderItem,
  NsRulingItem,
  NsSpaceCollectionItem,
  NsSpaceCommentItem,
  NsSpaceDiscussionItem,
  NsSpaceProfile,
  NsStardustRow,
  NsTodayProgress,
} from '../../types/nodeseek';
import { seedFromSpaceProfile, seedUserBadge } from '../user-badges';
import { cacheGet, cacheSet, dedupeInflight, fetchDoc, fetchJson, invalidateCache } from './client';

function toFiniteNumber(val: unknown): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

// Capture the initial SSR member search query once so SPA searches never return stale SSR DOM cards
const INITIAL_SSR_MEMBER_QUERY =
  typeof location !== 'undefined' && location.pathname.startsWith('/member')
    ? (new URLSearchParams(location.search).get('q') || '').trim().toLowerCase()
    : '';

/* ── User Space, Profile & Content Lists ──────────────────────────────────── */
export function peekCachedUserInfo(uid: number): NsSpaceProfile | null {
  return cacheGet<NsSpaceProfile>(`space:profile:${uid}`);
}

export async function apiUserInfo(uid: number, force = false): Promise<NsSpaceProfile | null> {
  const key = `space:profile:${uid}`;
  if (!force) {
    const cached = cacheGet<NsSpaceProfile>(key);
    if (cached) return cached;
  }
  return dedupeInflight(
    key,
    async () => {
      const res = await fetchJson<
        { success?: boolean; detail?: NsSpaceProfile; data?: NsSpaceProfile } & Partial<NsSpaceProfile>
      >(`/api/account/getInfo/${uid}?readme=1`);
      const p = res.detail || res.data || (res.member_id ? (res as NsSpaceProfile) : null);
      if (p) {
        cacheSet(key, p, 90_000);
        seedFromSpaceProfile(p);
      }
      return p || null;
    },
    { bypass: force }
  );
}

export function peekCachedUserDiscussions(uid: number, page = 1): NsSpaceDiscussionItem[] | null {
  return cacheGet<NsSpaceDiscussionItem[]>(`space:disc:${uid}:${page}`);
}

export async function apiUserDiscussions(
  uid: number,
  page = 1,
  force = false
): Promise<NsSpaceDiscussionItem[]> {
  const key = `space:disc:${uid}:${page}`;
  if (!force) {
    const cached = cacheGet<NsSpaceDiscussionItem[]>(key);
    if (cached) return cached;
  }
  return dedupeInflight(
    key,
    async () => {
      const res = await fetchJson<{ success: boolean; discussions?: NsSpaceDiscussionItem[] }>(
        `/api/content/list-discussions?uid=${uid}&page=${page}`
      );
      const list = res.discussions || [];
      cacheSet(key, list, 60_000);
      return list;
    },
    { bypass: force }
  );
}

export function peekCachedUserComments(uid: number, page = 1): NsSpaceCommentItem[] | null {
  return cacheGet<NsSpaceCommentItem[]>(`space:comm:${uid}:${page}`);
}

export async function apiUserComments(
  uid: number,
  page = 1,
  force = false
): Promise<NsSpaceCommentItem[]> {
  const key = `space:comm:${uid}:${page}`;
  if (!force) {
    const cached = cacheGet<NsSpaceCommentItem[]>(key);
    if (cached) return cached;
  }
  return dedupeInflight(
    key,
    async () => {
      const res = await fetchJson<{ success: boolean; comments?: NsSpaceCommentItem[] }>(
        `/api/content/list-comments?uid=${uid}&page=${page}`
      );
      const list = res.comments || [];
      cacheSet(key, list, 60_000);
      return list;
    },
    { bypass: force }
  );
}

export function peekCachedUserCollections(page = 1): NsSpaceCollectionItem[] | null {
  return cacheGet<NsSpaceCollectionItem[]>(`space:col:${page}`);
}

export async function apiUserCollections(page = 1, force = false): Promise<NsSpaceCollectionItem[]> {
  const key = `space:col:${page}`;
  if (!force) {
    const cached = cacheGet<NsSpaceCollectionItem[]>(key);
    if (cached) return cached;
  }
  return dedupeInflight(
    key,
    async () => {
      const res = await fetchJson<{ success: boolean; collections?: NsSpaceCollectionItem[] }>(
        `/api/statistics/list-collection?page=${page}`
      );
      const list = res.collections || [];
      cacheSet(key, list, 60_000);
      return list;
    },
    { bypass: force }
  );
}

/* ── Follow, Progress, Attendance, Credit, Stardust, Blocklist ────────────── */
export async function apiToggleFollow(
  uid: number,
  currentlyFollowed: boolean
): Promise<{ success: boolean; message?: string }> {
  const res = await fetchJson<{ success: boolean; message?: string }>(
    currentlyFollowed ? '/api/fans/del' : '/api/fans/add',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ followed_member_id: uid }),
    }
  );
  if (res.success) invalidateCache(`space:profile:${uid}`);
  return res;
}

export async function apiTodayProgress(): Promise<NsTodayProgress | null> {
  try {
    const res = await fetchJson<{ success: boolean } & NsTodayProgress>('/api/progress/today');
    return res.success ? res : null;
  } catch {
    return null;
  }
}

const ALREADY_CHECKED_IN_RX = /已.*签|重复|completed|already|今天.*签|请勿重复/i;

export async function apiAttendance(
  random: boolean
): Promise<{ success: boolean; alreadyCheckedIn?: boolean; message?: string; gain?: number; current?: number }> {
  const res = await fetch(`/api/attendance?random=${random ? 'true' : 'false'}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
  });

  if (res.status === 403) {
    throw new Error('请求被拒绝或需要重新验证，请刷新页面重试');
  }

  let body: { success?: boolean; message?: string; gain?: number; current?: number } | null = null;
  try {
    body = (await res.json()) as { success?: boolean; message?: string; gain?: number; current?: number };
  } catch {
    body = null;
  }

  const msg = typeof body?.message === 'string' ? body.message : '';
  const alreadyCheckedIn = ALREADY_CHECKED_IN_RX.test(msg);

  if (res.ok && body) {
    return {
      success: Boolean(body.success),
      alreadyCheckedIn: !body.success && alreadyCheckedIn,
      message: msg || (body.success ? '签到成功' : '今天已经签到过了'),
      gain: typeof body.gain === 'number' ? body.gain : undefined,
      current: typeof body.current === 'number' ? body.current : undefined,
    };
  }

  // NodeSeek returns HTTP 500 with JSON `{ success: false, message: "今天已完成签到，请勿重复操作" }` when already checked in!
  if (alreadyCheckedIn) {
    return {
      success: false,
      alreadyCheckedIn: true,
      message: msg || '今天已经签到过了',
    };
  }

  if (msg) {
    return {
      success: false,
      message: msg,
    };
  }

  throw new Error(`签到请求失败 (HTTP ${res.status})`);
}

export async function apiAttendanceBoard(page = 1): Promise<NsAttendanceBoardRow[]> {
  const res = await fetchJson<{
    success?: boolean;
    list?: NsAttendanceBoardRow[];
    data?: NsAttendanceBoardRow[];
  }>(`/api/attendance/board?page=${page}`);
  return res.list || res.data || [];
}

export async function apiCreditPage(page = 1): Promise<NsCreditRow[]> {
  const res = await fetchJson<{ success?: boolean; data?: Array<[number, number, string, string]> }>(
    `/api/account/credit/page-${page}`
  );
  return (res.data || []).map(([delta, balance, reason, createdAt]) => ({
    delta,
    balance,
    reason,
    createdAt,
  }));
}

const STARDUST_TYPE_LABELS: Record<string, string> = {
  upvote: '收到点赞',
  transfer: '星辰转账',
  system: '系统发放',
  admin: '管理调整',
  invite: '购买邀请码',
  reward: '活动奖励',
};

export async function apiStardustList(memberId: number): Promise<NsStardustRow[]> {
  const res = await fetchJson<{
    success?: boolean;
    records?: Array<Record<string, unknown>>;
    data?: Array<Record<string, unknown>>;
    list?: Array<Record<string, unknown>>;
  }>(`/api/stardust/list?member_id=${memberId}`);
  const arr = res.records || res.data || res.list || [];
  return arr.map((r, i) => {
    const type = typeof r.type === 'string' ? r.type : '';
    const amount = toFiniteNumber(r.diff ?? r.amount ?? r.change ?? r.delta) ?? 0;
    const balance = toFiniteNumber(r.result ?? r.balance);
    const typeLabel = STARDUST_TYPE_LABELS[type] || (type ? type : '星辰变动');
    const reason = String(r.reason ?? r.memo ?? r.desc ?? typeLabel);
    return {
      id: toFiniteNumber(r.id) ?? i,
      amount,
      balance,
      reason,
      type,
      peerId: toFiniteNumber(r.peer_id),
      refId: toFiniteNumber(r.ref_id),
      commentId: toFiniteNumber(r.comment_id),
      createdAt: String(r.created_at ?? r.time ?? ''),
      raw: r,
    };
  });
}

export async function apiStardustPrepare(receiverId: number): Promise<{
  success: boolean;
  receiver_name?: string;
  message?: string;
}> {
  return fetchJson('/api/stardust/payment-prepare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ receiver_id: receiverId, origin: window.location.origin }),
  });
}

export async function apiStardustSend(
  memberId: number,
  diff: number,
  refId?: number
): Promise<{ success: boolean; message?: string }> {
  const payload: Record<string, unknown> = { member_id: memberId, diff };
  if (refId !== undefined) payload.ref_id = refId;
  return fetchJson('/api/stardust/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function apiFansList(type: 'fans' | 'follow' = 'follow'): Promise<NsFanMember[]> {
  const res = await fetchJson<{
    success?: boolean;
    memberList?: NsFanMember[];
    data?: NsFanMember[];
    list?: NsFanMember[];
  }>(`/api/fans/${type}`);
  return res.memberList || res.data || res.list || [];
}

export async function apiBlockList(): Promise<Array<{ block_member_name?: string; member_name?: string; name?: string }>> {
  try {
    const res = await fetchJson<{
      success?: boolean;
      data?: Array<{ block_member_name?: string; member_name?: string; name?: string }>;
    }>('/api/block-list/list');
    return res.data || [];
  } catch {
    return [];
  }
}

/**
 * Signs out the current NodeSeek account.
 * Official NodeSeek endpoint requires POST + `x-csrf-challenge: simple-token`.
 */
export async function apiSignOut(): Promise<boolean> {
  const res = await fetch('/api/account/signOut', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'x-csrf-challenge': 'simple-token',
      'content-type': 'application/json',
    },
  });
  return res.ok;
}

/* ── Community Pages: Ruling, Providers, Friends, Member Search ───────────── */
export async function apiRulingList(
  page = 1,
  search = ''
): Promise<{ items: NsRulingItem[]; totalPages: number; total: number }> {
  const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
  const res = await fetchJson<{ success: boolean; data?: NsRulingItem[]; total?: number; message?: string }>(
    `/api/admin/ruling/page-${page}${qs}`
  );
  if (!res.success) {
    throw new Error(res.message || '获取管理记录失败（可能需要登录）');
  }
  const total = res.total || 0;
  return {
    items: res.data || [],
    total,
    totalPages: Math.max(1, Math.min(100, Math.ceil(total / 20))),
  };
}

export async function apiRulingById(id: number): Promise<NsRulingItem[]> {
  const res = await fetchJson<{ success: boolean; data?: NsRulingItem[]; message?: string }>(
    `/api/admin/ruling/id-${id}`
  );
  if (!res.success) throw new Error(res.message || '未找到该管理记录');
  return res.data || [];
}

export function formatRulingAction(requestJson: string, categories: NsCategory[] = []): string[] {
  try {
    const t = JSON.parse(requestJson) as {
      target?: { uid?: number; id?: number };
      coin?: { reason?: string; coin_diff: number };
      stardust?: { stardust_diff: number };
      postSummary?: {
        title?: string;
        category?: string;
        rank?: number;
        locked?: boolean | number;
        award?: boolean | number;
      };
      hideComment?: { status?: boolean };
      pinComment?: { status?: boolean };
      suspend?: { status?: boolean; value?: number };
    };
    const lines: string[] = [];
    if (t.coin) {
      const reason = t.coin.reason || '违规';
      if (t.coin.coin_diff === 0) {
        lines.push(`因「${reason}」`);
      } else {
        const sign = t.coin.coin_diff < 0 ? '' : '+';
        lines.push(`因「${reason}」${t.coin.coin_diff < 0 ? '被 ' : ''}${sign}${t.coin.coin_diff} 鸡腿`);
      }
    }
    if (t.stardust) {
      const sign = t.stardust.stardust_diff < 0 ? '' : '+';
      lines.push(`${sign}${t.stardust.stardust_diff} 星辰`);
    }
    if (t.postSummary) {
      if (t.postSummary.title) lines.push(`标题改为「${t.postSummary.title}」`);
      if (t.postSummary.category) {
        const cat = categories.find((c) => c.key === t.postSummary!.category);
        lines.push(`移动至「${cat?.cn_text || t.postSummary.category}」版块`);
      }
      if (t.postSummary.rank !== undefined) lines.push(`阅读权限改为 Lv${t.postSummary.rank}`);
      if (t.postSummary.locked !== undefined) lines.push(t.postSummary.locked ? '锁定帖子' : '解锁帖子');
      if (t.postSummary.award !== undefined) lines.push(t.postSummary.award ? '设为推荐阅读' : '取消推荐阅读');
    }
    if (t.hideComment) {
      const scope = t.target?.uid ? '全部' : '';
      lines.push(t.hideComment.status ? `隐藏${scope}内容` : `取消隐藏${scope}内容`);
    }
    if (t.pinComment) {
      lines.push(t.pinComment.status ? '置顶评论' : '取消置顶评论');
    }
    if (t.suspend) {
      lines.push(t.suspend.status ? `禁言 ${t.suspend.value ?? ''} 天` : '取消禁言');
    }
    return lines.length > 0 ? lines : [requestJson];
  } catch {
    return [requestJson];
  }
}

export function parseProvidersFromDoc(doc: Document): NsProviderItem[] {
  const out: NsProviderItem[] = [];
  doc.querySelectorAll('.nsk-providers .provider a').forEach((a) => {
    const href = a.getAttribute('href') || '';
    const m = /\/space\/(\d+)/.exec(href);
    const img = a.querySelector('img');
    const name = (a.getAttribute('title') || img?.getAttribute('alt') || '').trim();
    const logo = img?.getAttribute('src') || '';
    if (name || logo) {
      out.push({
        name: name || (m ? `UID ${m[1]}` : '合作商家'),
        uid: m ? parseInt(m[1], 10) : 0,
        logo,
        href,
      });
    }
  });
  return out;
}

export async function fetchProvidersPage(force = false): Promise<NsProviderItem[]> {
  const key = 'community:providers';
  if (!force) {
    const cached = cacheGet<NsProviderItem[]>(key);
    if (cached) return cached;
  }
  return dedupeInflight(
    key,
    async () => {
      const { doc } = await fetchDoc('/providers');
      const items = parseProvidersFromDoc(doc);
      cacheSet(key, items, 120_000);
      return items;
    },
    { bypass: force }
  );
}

export function parseFriendsFromDoc(doc: Document): NsFriendItem[] {
  const out: NsFriendItem[] = [];
  doc.querySelectorAll('.nsk-friends .friends-container a').forEach((a) => {
    const href = a.getAttribute('href') || '';
    const img = a.querySelector('img');
    const p = a.querySelector('p');
    const name = (p?.textContent || a.getAttribute('title') || '').trim();
    const icon = img?.getAttribute('src') || '';
    if (href && name) out.push({ name, href, icon });
  });
  return out;
}

export async function fetchFriendsPage(force = false): Promise<NsFriendItem[]> {
  const key = 'community:friends';
  if (!force) {
    const cached = cacheGet<NsFriendItem[]>(key);
    if (cached) return cached;
  }
  return dedupeInflight(
    key,
    async () => {
      const { doc } = await fetchDoc('/friends');
      const items = parseFriendsFromDoc(doc);
      cacheSet(key, items, 120_000);
      return items;
    },
    { bypass: force }
  );
}

export function parseMemberCardsFromDoc(doc: Document): NsMemberCardItem[] {
  const out: NsMemberCardItem[] = [];
  const seen = new Set<number>();

  doc.querySelectorAll('.member-list .user-card, .user-card-wrapper .user-card').forEach((card) => {
    const link = card.querySelector<HTMLAnchorElement>('.Username, a[href^="/space/"]');
    const href = link?.getAttribute('href') || '';
    const m = /\/space\/(\d+)/.exec(href);
    if (!m) return;
    const uid = parseInt(m[1], 10);
    if (seen.has(uid)) return;
    seen.add(uid);

    const name = (link?.textContent || '').trim() || `UID ${uid}`;
    const bioEl = card.querySelector('.user-head .menu > div');
    const bio = bioEl?.textContent?.trim() || undefined;
    const text = card.querySelector('.user-stat')?.textContent || '';

    const extractNum = (rx: RegExp): number | undefined => {
      const hit = rx.exec(text);
      return hit ? parseInt(hit[1], 10) : undefined;
    };

    out.push({
      uid,
      name,
      avatar: `/avatar/${uid}.png`,
      bio,
      rank: extractNum(/等级\s*Lv\s*(\d+)/i),
      coin: extractNum(/鸡腿\s*(\d+)/),
      stardust: extractNum(/星辰\s*(\d+)/),
      nPost: extractNum(/主题帖\s*(\d+)/),
      nComment: extractNum(/评论数\s*(\d+)/),
      fans: extractNum(/粉丝\s*(\d+)/),
    });
  });

  if (out.length === 0) {
    doc.querySelectorAll<HTMLAnchorElement>('a[href^="/space/"]').forEach((a) => {
      const m = /\/space\/(\d+)/.exec(a.getAttribute('href') || '');
      if (!m) return;
      const uid = parseInt(m[1], 10);
      if (seen.has(uid)) return;
      const name = (a.textContent || a.getAttribute('title') || '').trim();
      if (!name) return;
      seen.add(uid);
      out.push({ uid, name, avatar: `/avatar/${uid}.png` });
    });
  }

  return out;
}

export async function apiSearchMemberCards(query: string, force = false): Promise<NsMemberCardItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const cacheKey = `member:find:${trimmed.toLowerCase()}`;
  if (!force) {
    const cached = cacheGet<NsMemberCardItem[]>(cacheKey);
    if (cached) return cached;
  }

  const mapList = (list: NsFanMember[]): NsMemberCardItem[] =>
    list.map((m) => {
      if (m.member_id) {
        seedUserBadge({
          uid: m.member_id,
          name: m.member_name,
          rank: m.rank,
          coin: m.coin,
        });
      }
      return {
        uid: m.member_id,
        name: m.member_name,
        avatar: `/avatar/${m.member_id}.png`,
        bio: m.bio || undefined,
        rank: m.rank,
        coin: m.coin,
        stardust: m.stardust,
        nPost: m.nPost,
        nComment: m.nComment,
        follows: m.follows,
        fans: m.fans,
        followed: Boolean(m.followed),
      };
    });

  const matchesInitialSsrQuery =
    Boolean(INITIAL_SSR_MEMBER_QUERY) && INITIAL_SSR_MEMBER_QUERY === trimmed.toLowerCase();

  if (matchesInitialSsrQuery && !force) {
    const mount = document.getElementById('findUser-mount');
    if (mount) {
      const domCards = parseMemberCardsFromDoc(document);
      if (domCards.length > 0) {
        cacheSet(cacheKey, domCards, 60_000);
        return domCards;
      }
    }
  }

  const attemptFetch = async (): Promise<NsMemberCardItem[]> => {
    const res = await fetchJson<{
      success?: boolean;
      memberList?: NsFanMember[];
      data?: NsFanMember[];
      message?: string;
    }>(`/api/account/find/${encodeURIComponent(trimmed)}`);
    const list = res.memberList || res.data || [];
    const mapped = mapList(list);
    cacheSet(cacheKey, mapped, 60_000);
    return mapped;
  };

  try {
    return await attemptFetch();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('429')) {
      await new Promise((r) => setTimeout(r, 1400));
      if (matchesInitialSsrQuery) {
        const domCards = parseMemberCardsFromDoc(document);
        if (domCards.length > 0) {
          cacheSet(cacheKey, domCards, 60_000);
          return domCards;
        }
      }
      try {
        return await attemptFetch();
      } catch {
        throw new Error('搜索用户请求过于频繁（429），请稍候几秒后点击刷新重试');
      }
    }
    throw err;
  }
}

export async function apiSearchMembers(query: string): Promise<Array<{ uid: number; name: string; avatar: string }>> {
  try {
    const cards = await apiSearchMemberCards(query);
    return cards.slice(0, 12).map((c) => ({ uid: c.uid, name: c.name, avatar: c.avatar }));
  } catch {
    return [];
  }
}

export async function resolveMemberUidByName(name: string): Promise<number | null> {
  try {
    const { finalUrl } = await fetchDoc(`/member?t=${encodeURIComponent(name)}`);
    const m = /\/space\/(\d+)/.exec(finalUrl);
    if (m) return parseInt(m[1], 10);
    const list = await apiSearchMemberCards(name);
    const exact = list.find((x) => x.name.toLowerCase() === name.toLowerCase());
    return exact?.uid ?? list[0]?.uid ?? null;
  } catch {
    return null;
  }
}
