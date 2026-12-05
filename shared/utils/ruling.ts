/* ==========================================================================
   Pure NodeSeek Moderation Ruling Helpers (Zero-DOM, Shared Across Themes & Ext)
   ========================================================================== */

import type { NsCategory, NsRulingItem } from '../types/nodeseek';

export interface RulingFilterTarget {
  uid?: number | null;
  name?: string | null;
}

export interface PartitionedRulings {
  /** Records whose target user matches `uid` or exact case-insensitive `name`. */
  exact: NsRulingItem[];
  /** Additional records returned by NodeSeek's substring search (e.g. similar names/reasons). */
  related: NsRulingItem[];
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

/** Returns true if a formatted ruling action represents a penalty/restriction. */
export function isWarningRulingLine(line: string): boolean {
  return (
    line.includes('禁言') ||
    line.includes('隐藏') ||
    line.includes('锁定') ||
    /-\s*\d/.test(line)
  );
}

/**
 * Splits `/api/admin/ruling` search results into exact target-user hits vs
 * broader substring matches so users immediately see THIS person's records first.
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
    } else {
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
