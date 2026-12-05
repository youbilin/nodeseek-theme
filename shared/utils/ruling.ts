/* ==========================================================================
   Pure NodeSeek Moderation Ruling Helpers (Zero-DOM, Shared Across Themes & Ext)
   ========================================================================== */

import type { NsCategory, NsRulingItem } from '../types/nodeseek';
import { DEFAULT_CATEGORIES } from './categories';

export interface RulingFilterTarget {
  uid?: number | null;
  name?: string | null;
}

export interface PartitionedRulings {
  /** Records whose target user matches `uid` or exact case-insensitive `name`. */
  exact: NsRulingItem[];
  /** Additional records whose target/admin/reason contains the query substring. */
  related: NsRulingItem[];
}

/** Detects NodeSeek's non-admin restriction error on `/api/admin/ruling?search=...`. */
export function isSearchNotAllowedMessage(message: string | null | undefined): boolean {
  if (!message) return false;
  return /not\s+allowed\s+to\s+search|禁止搜索|无权搜索|不允许搜索/i.test(message);
}

/**
 * Board slug → Chinese label. Callers that already loaded NodeSeek categories win;
 * otherwise (管理记录 modal, client-side search) fall back to the built-in map
 * so actions read `移动至「交易」版块` instead of `移动至「trade」版块`.
 */
export function resolveCategoryCnText(key: string, categories: readonly NsCategory[] = []): string {
  const normalized = key.trim().toLowerCase();
  if (!normalized) return key;
  const pools: ReadonlyArray<readonly NsCategory[]> =
    categories.length > 0 ? [categories, DEFAULT_CATEGORIES] : [DEFAULT_CATEGORIES];
  for (const pool of pools) {
    const hit = pool.find((c) => (c.key || '').trim().toLowerCase() === normalized);
    const label = hit?.cn_text?.trim();
    if (label) return label;
  }
  return key;
}

/** Formats NodeSeek ruling JSON (`item.request`) into readable Chinese action pills. */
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
        lines.push(`移动至「${resolveCategoryCnText(t.postSummary.category, categories)}」版块`);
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

/** Returns true if a formatted ruling action represents a penalty/restriction. */
export function isWarningRulingLine(line: string): boolean {
  return (
    line.includes('禁言') ||
    line.includes('隐藏') ||
    line.includes('锁定') ||
    /-\s*\d/.test(line)
  );
}

/** Deduplicates ruling records by `id`, sorted newest (`id` descending) first. */
export function mergeRulingItems(
  existing: readonly NsRulingItem[],
  incoming: readonly NsRulingItem[],
  maxItems = 2500
): NsRulingItem[] {
  const byId = new Map<number, NsRulingItem>();
  for (const item of existing) {
    if (item && typeof item.id === 'number') byId.set(item.id, item);
  }
  for (const item of incoming) {
    if (item && typeof item.id === 'number') byId.set(item.id, item);
  }
  const merged = Array.from(byId.values()).sort((a, b) => b.id - a.id);
  return merged.length > maxItems ? merged.slice(0, maxItems) : merged;
}

/** Case-insensitive client-side search across target, admin, IDs, and action text. */
export function matchesRulingQuery(item: NsRulingItem, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const cleanId = q.startsWith('#') ? q.slice(1) : q;
  if (cleanId && /^\d+$/.test(cleanId)) {
    if (String(item.id) === cleanId || String(item.target_member_id) === cleanId) return true;
  }
  if ((item.target_member_name || '').toLowerCase().includes(q)) return true;
  if ((item.admin_member_name || '').toLowerCase().includes(q)) return true;
  if ((item.request || '').toLowerCase().includes(q)) return true;
  return formatRulingAction(item.request).some((line) => line.toLowerCase().includes(q));
}

/**
 * Splits ruling records into exact target-user hits (`uid` or exact username)
 * vs broader substring matches (similar names / mentioned in reason / admin).
 */
export function partitionUserRulings(
  items: readonly NsRulingItem[],
  target: RulingFilterTarget
): PartitionedRulings {
  const uid = target.uid && target.uid > 0 ? Math.floor(target.uid) : 0;
  const normName = (target.name || '').trim().toLowerCase();
  const exact: NsRulingItem[] = [];
  const related: NsRulingItem[] = [];

  for (const item of items) {
    const uidMatch = uid > 0 && item.target_member_id === uid;
    const nameMatch =
      Boolean(normName) &&
      (item.target_member_name || '').trim().toLowerCase() === normName;
    if (uidMatch || nameMatch) {
      exact.push(item);
    } else if (
      (normName && matchesRulingQuery(item, normName)) ||
      (uid > 0 && item.admin_member_id === uid)
    ) {
      related.push(item);
    }
  }
  return { exact, related };
}

/** Builds a direct NodeSeek link to the ruling's associated post & floor. */
export function buildRulingPostHref(item: Pick<NsRulingItem, 'post_id' | 'floor_index'>): string {
  const floor = Number.isFinite(item.floor_index) ? item.floor_index : 0;
  const page = floor > 0 ? Math.floor((floor - 1) / 10) + 1 : 1;
  return floor > 0 ? `/post-${item.post_id}-${page}#${floor}` : `/post-${item.post_id}-1`;
}
