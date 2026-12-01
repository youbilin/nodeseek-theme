import { useCallback, useRef, useState } from 'preact/hooks';
import { loadDraft } from '@ns-shared/services/storage';
import {
  loadStoredSessions,
  saveStoredSessions,
  type ClaudeSessionItem,
} from '../services/preferences';

const MAX_UNPINNED_SESSIONS = 12;

export interface TouchSessionInput {
  postId: number;
  title: string;
  categoryKey?: string;
  categoryName?: string;
  authorName?: string;
  commentsCount?: number;
  activePage?: number;
}

function sortSessions(items: ClaudeSessionItem[]): ClaudeSessionItem[] {
  const pinned = items.filter((s) => s.pinned).sort((a, b) => b.lastVisitedAt - a.lastVisitedAt);
  const rest = items
    .filter((s) => !s.pinned)
    .sort((a, b) => b.lastVisitedAt - a.lastVisitedAt)
    .slice(0, MAX_UNPINNED_SESSIONS);
  return [...pinned, ...rest];
}

/**
 * Parallel post session manager inspired by Claude Code Desktop's left Session Rail.
 * Stores metadata + scroll position + draft indicator in-memory & namespaced storage
 * while keeping only ONE active Thread DOM mounted for low heap and 60fps switches.
 */
export function useSessionStore() {
  const [sessions, setSessions] = useState<ClaudeSessionItem[]>(() =>
    loadStoredSessions().map((s) => ({
      ...s,
      hasDraft: Boolean(loadDraft(`reply:${s.postId}`).trim()),
    }))
  );

  // Fast volatile scroll memory so scrolling never writes to storage or triggers renders
  const scrollMapRef = useRef<Map<number, number>>(
    new Map(sessions.map((s) => [s.postId, s.scrollTop || 0]))
  );

  const commit = useCallback((updater: (prev: ClaudeSessionItem[]) => ClaudeSessionItem[]) => {
    setSessions((prev) => {
      const next = sortSessions(updater(prev));
      saveStoredSessions(next);
      return next;
    });
  }, []);

  const touchSession = useCallback(
    (input: TouchSessionInput) => {
      if (!input.postId) return;
      const draftExists = Boolean(loadDraft(`reply:${input.postId}`).trim());
      commit((prev) => {
        const existing = prev.find((s) => s.postId === input.postId);
        const others = prev.filter((s) => s.postId !== input.postId);
        const nextItem: ClaudeSessionItem = {
          postId: input.postId,
          title: input.title || existing?.title || `帖子 #${input.postId}`,
          categoryKey: input.categoryKey ?? existing?.categoryKey ?? '',
          categoryName: input.categoryName ?? existing?.categoryName ?? '',
          authorName: input.authorName ?? existing?.authorName ?? '',
          commentsCount: input.commentsCount ?? existing?.commentsCount ?? 0,
          pinned: existing?.pinned ?? false,
          lastVisitedAt: Date.now(),
          activePage: input.activePage ?? existing?.activePage ?? 1,
          scrollTop: scrollMapRef.current.get(input.postId) ?? existing?.scrollTop ?? 0,
          hasDraft: draftExists,
        };
        return [nextItem, ...others];
      });
    },
    [commit]
  );

  const togglePinSession = useCallback(
    (postId: number) => {
      commit((prev) =>
        prev.map((s) => (s.postId === postId ? { ...s, pinned: !s.pinned } : s))
      );
    },
    [commit]
  );

  const archiveSession = useCallback(
    (postId: number) => {
      scrollMapRef.current.delete(postId);
      commit((prev) => prev.filter((s) => s.postId !== postId));
    },
    [commit]
  );

  const clearUnpinned = useCallback(() => {
    commit((prev) => prev.filter((s) => s.pinned));
  }, [commit]);

  const setSessionDraftFlag = useCallback(
    (postId: number, hasDraft: boolean) => {
      setSessions((prev) => {
        const idx = prev.findIndex((s) => s.postId === postId);
        if (idx === -1 || prev[idx].hasDraft === hasDraft) return prev;
        const copy = [...prev];
        copy[idx] = { ...copy[idx], hasDraft };
        saveStoredSessions(copy);
        return copy;
      });
    },
    []
  );

  const rememberScroll = useCallback((postId: number, scrollTop: number) => {
    if (!postId) return;
    scrollMapRef.current.set(postId, Math.max(0, Math.round(scrollTop)));
  }, []);

  const getSavedScroll = useCallback((postId: number): number => {
    return scrollMapRef.current.get(postId) ?? 0;
  }, []);

  return {
    sessions,
    touchSession,
    togglePinSession,
    archiveSession,
    clearUnpinned,
    setSessionDraftFlag,
    rememberScroll,
    getSavedScroll,
  };
}
