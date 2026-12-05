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

export interface UserBadgeProps {
  uid: number;
  userName?: string;
  fallbackRoles?: Array<{ name: string; display_text: string }>;
  extendedLevelEnabled?: boolean;
  compact?: boolean;
}

/**
 * Shared fine-grained per-UID badge subscriber.
 * Renders joined progressive-prestige `Lv X | N天` badges and community role tags
 * inside opened posts and user profiles (never on feed rows to stay rate-limit-safe).
 */
export function UserBadge({
  uid,
  userName,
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

  const hasLevel = Boolean(
    cached && (cached.hydrated || typeof cached.coin === 'number' || cached.rank > 0)
  );
  const lvInfo = hasLevel && cached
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

  const lvTier = lvInfo ? resolveLevelTier(lvInfo.displayLevel) : undefined;
  const daysTier = joinDays ? resolveDaysTier(joinDays) : undefined;

  return (
    <>
      {(lvInfo || joinDays) && (
        <span className={`ns-badge-pair${lvInfo && joinDays ? ' has-days' : ''}`}>
          {lvInfo && (
            <span
              className={`{{CLASS_PREFIX}}-lv ns-user-lv-tag${compact ? ' is-compact' : ''}`}
              data-ns-lv-tier={lvTier}
              data-ns-ext-lv-tier={lvTier}
              title={formatLevelTooltip(lvInfo)}
            >
              Lv{lvInfo.displayLevel}
            </span>
          )}
          {joinDays && (
            <span
              className={`ns-join-days-tag${compact ? ' is-compact' : ''}${!lvInfo ? ' is-standalone' : ''}`}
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
          className={`ns-ruling-trigger-btn${compact ? ' is-compact' : ''}`}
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
