import type {
  NsDirectMessage,
  NsMessageSummary,
  NsNotificationItem,
  NsUnreadCounts,
} from '../../types/nodeseek';
import { fetchJson } from './client';

/* ── Unread Count ─────────────────────────────────────────────────────────── */
export async function apiUnreadCount(): Promise<NsUnreadCounts | null> {
  try {
    const res = await fetchJson<{
      success?: boolean;
      unreadCount?: NsUnreadCounts;
      unViewedCount?: NsUnreadCounts;
      message?: number;
      atMe?: number;
      reply?: number;
      all?: number;
    }>('/api/notification/unread-count');
    const obj = res.unreadCount || res.unViewedCount;
    if (obj) {
      const message = Math.max(0, Number(obj.message || 0));
      const atMe = Math.max(0, Number(obj.atMe || 0));
      const reply = Math.max(0, Number(obj.reply || 0));
      const all = Math.max(0, Number(obj.all ?? message + atMe + reply));
      return { message, atMe, reply, all };
    }
    if (typeof res.all === 'number') {
      const message = Math.max(0, res.message || 0);
      const atMe = Math.max(0, res.atMe || 0);
      const reply = Math.max(0, res.reply || 0);
      return { message, atMe, reply, all: Math.max(0, res.all || 0) };
    }
    return null;
  } catch {
    return null;
  }
}

/* ── Replies & Mentions ───────────────────────────────────────────────────── */
export async function apiAtMeList(): Promise<NsNotificationItem[]> {
  const res = await fetchJson<{ success: boolean; data?: NsNotificationItem[]; message?: string }>(
    '/api/notification/at-me/list'
  );
  return res.data || [];
}

export async function apiReplyToMeList(): Promise<NsNotificationItem[]> {
  const res = await fetchJson<{ success: boolean; data?: NsNotificationItem[]; message?: string }>(
    '/api/notification/reply-to-me/list'
  );
  return res.data || [];
}

/**
 * Marks all notifications in a channel as read.
 * Official NodeSeek endpoint: POST /api/notification/{channel}/markViewed?all=true
 */
export async function apiMarkAllRead(channel: 'at-me' | 'reply-to-me' | 'message'): Promise<boolean> {
  const res = await fetchJson<{ success: boolean }>(`/api/notification/${channel}/markViewed?all=true`, {
    method: 'POST',
  });
  return Boolean(res.success);
}

/**
 * Marks one or more notifications as read using NodeSeek's exact backend payload schema:
 * - reply-to-me: { replys: number[] }
 * - at-me:       { atMe: number[] }
 */
export async function apiMarkOneRead(
  channel: 'at-me' | 'reply-to-me',
  id: number | number[]
): Promise<boolean> {
  const ids = (Array.isArray(id) ? id : [id]).filter((n) => Number.isFinite(n) && n > 0);
  if (ids.length === 0) return false;
  const payload = channel === 'at-me' ? { atMe: ids } : { replys: ids };
  try {
    const res = await fetchJson<{ success: boolean }>(`/api/notification/${channel}/markViewed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return Boolean(res.success);
  } catch {
    return false;
  }
}

/**
 * Marks one or more direct messages as read using NodeSeek's exact backend payload schema:
 * POST /api/notification/message/markViewed -> { messages: number[] }
 */
export async function apiMarkMessagesRead(messageIds: number[]): Promise<boolean> {
  const ids = messageIds.filter((n) => Number.isFinite(n) && n > 0);
  if (ids.length === 0) return false;
  try {
    const res = await fetchJson<{ success: boolean }>('/api/notification/message/markViewed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: ids }),
    });
    return Boolean(res.success);
  } catch {
    return false;
  }
}

/* ── Direct Messages ──────────────────────────────────────────────────────── */
export async function apiMessageList(): Promise<NsMessageSummary[]> {
  const res = await fetchJson<{ success: boolean; msgArray?: NsMessageSummary[]; data?: NsMessageSummary[] }>(
    '/api/notification/message/list'
  );
  return res.msgArray || res.data || [];
}

export async function apiMessagesWith(uid: number): Promise<{
  talkTo?: { member_id: number; member_name: string };
  msgArray: NsDirectMessage[];
}> {
  const res = await fetchJson<{
    success: boolean;
    talkTo?: { member_id: number; member_name: string };
    msgArray?: NsDirectMessage[];
  }>(`/api/notification/message/with/${uid}`);
  return { talkTo: res.talkTo, msgArray: res.msgArray || [] };
}

export async function apiSendMessage(
  receiverUid: number,
  content: string,
  markdown = true
): Promise<{ success: boolean; message?: string }> {
  return fetchJson('/api/notification/message/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ receiverUid, content, markdown }),
  });
}
