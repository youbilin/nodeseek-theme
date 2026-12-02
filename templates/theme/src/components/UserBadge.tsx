import { useEffect, useState } from 'preact/hooks';
import {
  getCachedUserBadge,
  getRoleTagClass,
  subscribeUserBadgeByUid,
} from '@ns-shared/services/user-badges';
import { computeLevelInfo, formatLevelTooltip } from '@ns-shared/utils/level';

export interface UserBadgeProps {
  uid: number;
  fallbackRoles?: Array<{ name: string; display_text: string }>;
  extendedLevelEnabled?: boolean;
  compact?: boolean;
}

/**
 * Shared fine-grained per-UID badge subscriber.
 * Uses `.ns-user-lv-tag` so extension enhancements automatically attach
 * level color tiers and 200-day registration badges right beside it.
 */
export function UserBadge({
  uid,
  fallbackRoles,
  extendedLevelEnabled = true,
  compact = false,
}: UserBadgeProps) {
  const [cached, setCached] = useState(() => getCachedUserBadge(uid));

  useEffect(() => {
    setCached(getCachedUserBadge(uid));
    if (!uid || uid <= 0) return;
    return subscribeUserBadgeByUid(uid, () => {
      setCached(getCachedUserBadge(uid));
    });
  }, [uid]);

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

  return (
    <>
      {lvInfo && (
        <span
          className={`{{CLASS_PREFIX}}-lv ns-user-lv-tag${compact ? ' is-compact' : ''}`}
          title={formatLevelTooltip(lvInfo)}
        >
          Lv{lvInfo.displayLevel}
        </span>
      )}
      {roles.slice(0, 2).map((role) => (
        <span
          key={`${role.name}:${role.display_text}`}
          className={`{{CLASS_PREFIX}}-role ns-role-tag ${getRoleTagClass(role.name)}`}
        >
          {role.display_text || role.name}
        </span>
      ))}
    </>
  );
}
