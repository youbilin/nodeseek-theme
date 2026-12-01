import { useEffect, useState } from 'preact/hooks';
import {
  getCachedUserBadge,
  getRoleTagClass,
  subscribeUserBadgeByUid,
} from '@ns-shared/services/user-badges';
import { computeLevelInfo } from '@ns-shared/utils/level';

export interface UserBadgeProps {
  uid: number;
  extendedLevel: boolean;
  inlineRoles?: Array<{ name: string; display_text: string }>;
  showRoles?: boolean;
}

/**
 * Fine-grained per-UID badge subscriber so async level/role hydration updates
 * ONLY this leaf badge node instead of re-rendering the entire list or thread.
 */
export function UserBadge({ uid, extendedLevel, inlineRoles, showRoles = true }: UserBadgeProps) {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!uid || uid <= 0) return;
    return subscribeUserBadgeByUid(uid, () => setTick((t) => t + 1));
  }, [uid]);

  const cached = getCachedUserBadge(uid);
  const roles = (cached?.roles && cached.roles.length > 0 ? cached.roles : inlineRoles) || [];
  const hasLevel = Boolean(cached && (typeof cached.coin === 'number' || cached.rank > 0));
  const lvInfo = hasLevel
    ? computeLevelInfo(cached?.coin, cached?.rank, extendedLevel)
    : null;

  if (!lvInfo && roles.length === 0) return null;

  return (
    <>
      {lvInfo && (
        <span
          className={`ns-claude-code-lv${lvInfo.isExtended ? ' is-ext' : ''}`}
          title={
            lvInfo.hasExactCoin
              ? `Lv${lvInfo.displayLevel} · ${lvInfo.coin} 鸡腿`
              : `Lv${lvInfo.displayLevel}`
          }
        >
          Lv{lvInfo.displayLevel}
        </span>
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
