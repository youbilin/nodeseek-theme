import { useEffect, useState } from 'preact/hooks';
import {
  getCachedUserBadge,
  getRoleTagClass,
  subscribeUserBadgeByUid,
} from '@ns-shared/services/user-badges';
import {
  computeJoinDays,
  computeLevelInfo,
  formatJoinDate,
  formatJoinDaysTooltip,
  formatLevelTooltip,
  resolveDaysTier,
  resolveLevelTier,
} from '@ns-shared/utils/level';
import { openUserRulingModal } from '@ns-shared/services/user-ruling-modal';
import '@ns-shared/styles/badges.css';

interface UserInlineBadgesProps {
  uid: number;
  userName?: string;
  /** Optional known roles from SSR/JSON (e.g. PostSheet poster.roles) shown immediately before cache hydration */
  fallbackRoles?: Array<{ name: string; display_text: string }>;
  extendedLevelEnabled?: boolean;
  /** Compact variant for floor headers */
  compact?: boolean;
}

export function UserInlineBadges({
  uid,
  userName,
  fallbackRoles,
  extendedLevelEnabled = true,
  compact = false,
}: UserInlineBadgesProps) {
  // Per-UID fine-grained subscription: only this tiny badge re-renders when its own UID resolves!
  const [cached, setCached] = useState(() => getCachedUserBadge(uid));

  useEffect(() => {
    setCached(getCachedUserBadge(uid));
    if (!uid || uid <= 0) return;
    return subscribeUserBadgeByUid(uid, () => {
      setCached(getCachedUserBadge(uid));
    });
  }, [uid]);

  const hasLevelData = Boolean(
    cached && (cached.hydrated || typeof cached.coin === 'number' || cached.rank > 0)
  );
  const lvInfo = hasLevelData && cached
    ? computeLevelInfo(cached.coin, cached.rank, extendedLevelEnabled)
    : null;

  const joinDays = cached
    ? cached.joinDays ?? computeJoinDays(cached.createdAt) ?? undefined
    : undefined;
  const joinDateStr = cached
    ? cached.joinDateStr ?? formatJoinDate(cached.createdAt) ?? null
    : null;

  const roles =
    cached && cached.roles.length > 0
      ? cached.roles
      : fallbackRoles && fallbackRoles.length > 0
        ? fallbackRoles
        : [];

  if (!lvInfo && !joinDays && roles.length === 0) return null;

  const lvTierClass = lvInfo
    ? lvInfo.isExtended
      ? 'is-lv-ext'
      : lvInfo.displayLevel >= 5
        ? 'is-lv-high'
        : lvInfo.displayLevel >= 3
          ? 'is-lv-mid'
          : 'is-lv-low'
    : '';
  const lvTier = lvInfo ? resolveLevelTier(lvInfo.displayLevel) : undefined;
  const daysTier = joinDays ? resolveDaysTier(joinDays) : undefined;

  return (
    <>
      {(lvInfo || joinDays) && (
        <span class={`ns-badge-pair${lvInfo && joinDays ? ' has-days' : ''}`}>
          {lvInfo && (
            <span
              class={`ns-user-lv-tag ns-num ${lvTierClass}${compact ? ' is-compact' : ''}`}
              data-ns-lv-tier={lvTier}
              data-ns-ext-lv-tier={lvTier}
              title={formatLevelTooltip(lvInfo)}
            >
              Lv{lvInfo.displayLevel}
            </span>
          )}
          {joinDays && (
            <span
              class={`ns-join-days-tag ns-num${compact ? ' is-compact' : ''}${!lvInfo ? ' is-standalone' : ''}`}
              data-ns-days-tier={daysTier}
              data-ns-ext-days-tier={daysTier}
              title={formatJoinDaysTooltip(joinDays, joinDateStr)}
            >
              {joinDays}天
            </span>
          )}
        </span>
      )}
      {joinDays && uid > 0 && (
        <button
          type="button"
          class={`ns-ruling-trigger-btn${compact ? ' is-compact' : ''}`}
          title={`查看 ${userName || cached?.name || `UID ${uid}`} 的管理记录`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            openUserRulingModal({ uid, name: userName || cached?.name });
          }}
        >
          管理记录
        </button>
      )}
      {roles.map((r) => (
        <span
          key={`${r.name}:${r.display_text}`}
          class={`ns-role-tag ${getRoleTagClass(r.name)}${compact ? ' is-compact' : ''}`}
          title={`社区头衔：${r.display_text}`}
        >
          {r.display_text}
        </span>
      ))}
    </>
  );
}
