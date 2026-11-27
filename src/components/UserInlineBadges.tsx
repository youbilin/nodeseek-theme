import { useEffect, useState } from 'preact/hooks';
import {
  getCachedUserBadge,
  getRoleTagClass,
  getUserBadgeVersion,
  subscribeUserBadges,
} from '../services/user-badges';
import { computeLevelInfo, formatLevelTooltip } from '../utils/level';

/**
 * Lightweight hook that subscribes a container (FeedView / PostSheet) to user badge cache updates.
 */
export function useUserBadgesVersion(): number {
  const [ver, setVer] = useState(() => getUserBadgeVersion());
  useEffect(() => {
    setVer(getUserBadgeVersion());
    return subscribeUserBadges(() => setVer(getUserBadgeVersion()));
  }, []);
  return ver;
}

interface UserInlineBadgesProps {
  uid: number;
  /** Optional known roles from SSR/JSON (e.g. PostSheet poster.roles) shown immediately before cache hydration */
  fallbackRoles?: Array<{ name: string; display_text: string }>;
  extendedLevelEnabled?: boolean;
  /** Compact variant for feed post list rows */
  compact?: boolean;
}

export function UserInlineBadges({
  uid,
  fallbackRoles,
  extendedLevelEnabled = true,
  compact = false,
}: UserInlineBadgesProps) {
  const cached = getCachedUserBadge(uid);

  const lvInfo = cached
    ? computeLevelInfo(cached.coin, cached.rank, extendedLevelEnabled)
    : null;

  const roles =
    cached && cached.roles.length > 0
      ? cached.roles
      : fallbackRoles && fallbackRoles.length > 0
        ? fallbackRoles
        : [];

  if (!lvInfo && roles.length === 0) return null;

  const lvTierClass = lvInfo
    ? lvInfo.isExtended
      ? 'is-lv-ext'
      : lvInfo.displayLevel >= 5
        ? 'is-lv-high'
        : lvInfo.displayLevel >= 3
          ? 'is-lv-mid'
          : 'is-lv-low'
    : '';

  return (
    <>
      {lvInfo && (
        <span
          class={`ns-user-lv-tag ns-num ${lvTierClass}${compact ? ' is-compact' : ''}`}
          title={formatLevelTooltip(lvInfo)}
        >
          Lv{lvInfo.displayLevel}
        </span>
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
