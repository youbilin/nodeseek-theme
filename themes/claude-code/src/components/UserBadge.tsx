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
  extendedLevel: boolean;
  inlineRoles?: Array<{ name: string; display_text: string }>;
  showRoles?: boolean;
}

/**
 * Fine-grained per-UID badge subscriber so async level/days/role hydration updates
 * ONLY this leaf badge node instead of re-rendering the entire thread.
 */
export function UserBadge({ uid, userName, extendedLevel, inlineRoles, showRoles = true }: UserBadgeProps) {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!uid || uid <= 0) return;
    return subscribeUserBadgeByUid(uid, () => setTick((t) => t + 1));
  }, [uid]);

  const cached = getCachedUserBadge(uid);
  const roles = (cached?.roles && cached.roles.length > 0 ? cached.roles : inlineRoles) || [];
  const hasLevel = Boolean(
    cached && (cached.hydrated || typeof cached.coin === 'number' || cached.rank > 0)
  );
  const lvInfo = hasLevel && cached
    ? computeLevelInfo(cached.coin, cached.rank, extendedLevel)
    : null;
  const joinDays = cached
    ? cached.joinDays ?? computeJoinDays(cached.createdAt) ?? undefined
    : undefined;
  const joinDateStr = cached
    ? cached.joinDateStr ?? formatJoinDate(cached.createdAt) ?? null
    : null;

  if (!lvInfo && !joinDays && roles.length === 0) return null;

  const lvTier = lvInfo ? resolveLevelTier(lvInfo.displayLevel) : undefined;
  const daysTier = joinDays ? resolveDaysTier(joinDays) : undefined;

  return (
    <>
      {(lvInfo || joinDays) && (
        <span className={`ns-badge-pair${lvInfo && joinDays ? ' has-days' : ''}`}>
          {lvInfo && (
            <span
              className={`ns-claude-code-lv${lvInfo.isExtended ? ' is-ext' : ''}`}
              data-ns-lv-tier={lvTier}
              data-ns-ext-lv-tier={lvTier}
              title={formatLevelTooltip(lvInfo)}
            >
              Lv{lvInfo.displayLevel}
            </span>
          )}
          {joinDays && (
            <span
              className={`ns-join-days-tag is-compact${!lvInfo ? ' is-standalone' : ''}`}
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
          className="ns-ruling-trigger-btn is-compact"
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
      {showRoles &&
        roles.slice(0, 2).map((role) => (
          <span key={role.name} className={`ns-claude-code-role ${getRoleTagClass(role.name)}`}>
            {role.display_text || role.name}
          </span>
        ))}
    </>
  );
}
