import { useEffect, useMemo, useState } from 'preact/hooks';
import type {
  NsSpaceCollectionItem,
  NsSpaceCommentItem,
  NsSpaceDiscussionItem,
  NsSpaceProfile,
  NsUser,
  SpaceTab,
} from '@ns-shared/types/nodeseek';
import {
  apiToggleFollow,
  apiUserCollections,
  apiUserComments,
  apiUserDiscussions,
  apiUserInfo,
  formatRelativeTime,
  peekCachedUserInfo,
  renderBasicMarkdown,
} from '@ns-shared/services/nodeseek-api';
import { getRoleTagClass } from '@ns-shared/services/user-badges';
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

export interface SpaceDrawerProps {
  uid: number | null;
  me: NsUser | null;
  extendedLevelEnabled?: boolean;
  onClose: () => void;
  onOpenPost: (postId: number) => void;
  onMessageUser: (uid: number, name?: string) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

/**
 * Starter user profile drawer.
 * Keeps `section[aria-label="用户主页"]`, `a[href="/space/<uid>"]`, `.ns-sheet-scroll`,
 * `.ns-space-avatar`, and `.ns-num` so extension enhancements automatically attach
 * joined level/days badges, new-account alerts, and user notes.
 */
export function SpaceDrawer({
  uid,
  me,
  extendedLevelEnabled = true,
  onClose,
  onOpenPost,
  onMessageUser,
  onToast,
}: SpaceDrawerProps) {
  const [profile, setProfile] = useState<NsSpaceProfile | null>(null);
  const [tab, setTab] = useState<SpaceTab>('discussions');
  const [discussions, setDiscussions] = useState<NsSpaceDiscussionItem[]>([]);
  const [comments, setComments] = useState<NsSpaceCommentItem[]>([]);
  const [collections, setCollections] = useState<NsSpaceCollectionItem[]>([]);
  const [loading, setLoading] = useState(false);

  const isMe = Boolean(me && uid === me.member_id);

  useEffect(() => {
    if (!uid) {
      setProfile(null);
      setDiscussions([]);
      setComments([]);
      setCollections([]);
      return;
    }
    setTab('discussions');
    const cached = peekCachedUserInfo(uid);
    setProfile(cached);
    let cancelled = false;
    apiUserInfo(uid)
      .then((p) => {
        if (!cancelled && p) setProfile(p);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    setLoading(true);
    const load = async () => {
      try {
        if (tab === 'discussions') {
          const list = await apiUserDiscussions(uid, 1);
          if (!cancelled) setDiscussions(list);
        } else if (tab === 'comments') {
          const list = await apiUserComments(uid, 1);
          if (!cancelled) setComments(list);
        } else if (isMe) {
          const list = await apiUserCollections(1);
          if (!cancelled) setCollections(list);
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [uid, tab, isMe]);

  const joinDays = useMemo(
    () => computeJoinDays(profile?.created_at || profile?.created_at_str),
    [profile?.created_at, profile?.created_at_str]
  );
  const joinDateStr = useMemo(
    () => formatJoinDate(profile?.created_at || profile?.created_at_str),
    [profile?.created_at, profile?.created_at_str]
  );

  const levelInfo = useMemo(
    () => (profile ? computeLevelInfo(profile.coin, profile.rank, extendedLevelEnabled) : null),
    [profile?.coin, profile?.rank, extendedLevelEnabled]
  );

  if (!uid) return null;

  const handleFollow = async () => {
    if (!me) {
      onToast('请先登录后关注', 'warning');
      return;
    }
    const prev = Boolean(profile?.followed);
    try {
      const res = await apiToggleFollow(uid, prev);
      if (res.success) {
        setProfile((p) => (p ? { ...p, followed: !prev } : p));
        onToast(prev ? '已取消关注' : '已关注该用户', 'success');
      } else {
        onToast(res.message || '操作失败', 'error');
      }
    } catch {
      onToast('网络请求失败', 'error');
    }
  };

  return (
    <div
      className="{{CLASS_PREFIX}}-drawer-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="{{CLASS_PREFIX}}-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="用户主页"
      >
        <div className="{{CLASS_PREFIX}}-drawer-head">
          <strong>{profile?.member_name || `UID ${uid}`}</strong>
          <div className="{{CLASS_PREFIX}}-actions">
            <a
              href={`/space/${uid}`}
              target="_blank"
              rel="noopener noreferrer"
              className="{{CLASS_PREFIX}}-btn"
            >
              原主页 ↗
            </a>
            <button type="button" className="{{CLASS_PREFIX}}-btn" onClick={onClose}>
              关闭
            </button>
          </div>
        </div>

        <div className="{{CLASS_PREFIX}}-drawer-body ns-sheet-scroll">
          <div className="{{CLASS_PREFIX}}-space-hero">
            <img
              className="{{CLASS_PREFIX}}-avatar-lg ns-avatar ns-space-avatar"
              src={`/avatar/${uid}.png`}
              alt={profile?.member_name || ''}
              width={64}
              height={64}
            />
            <div className="{{CLASS_PREFIX}}-space-name-row">
              <span>{profile?.member_name || `UID ${uid}`}</span>
              {(profile?.roles || []).map((r) => (
                <span key={r.name} className={`{{CLASS_PREFIX}}-role ns-role-tag ${getRoleTagClass(r.name)}`}>
                  {r.display_text}
                </span>
              ))}
            </div>
            <div className="{{CLASS_PREFIX}}-space-stats ns-num">
              {(levelInfo || joinDays) && (
                <span className={`ns-badge-pair${levelInfo && joinDays ? ' has-days' : ''}`}>
                  {levelInfo && (
                    <span
                      className="{{CLASS_PREFIX}}-lv ns-user-lv-tag is-profile"
                      data-ns-lv-tier={resolveLevelTier(levelInfo.displayLevel)}
                      data-ns-ext-lv-tier={resolveLevelTier(levelInfo.displayLevel)}
                      title={formatLevelTooltip(levelInfo)}
                    >
                      Lv {levelInfo.displayLevel}
                    </span>
                  )}
                  {joinDays && (
                    <span
                      className={`ns-join-days-tag is-profile${!levelInfo ? ' is-standalone' : ''}`}
                      data-ns-days-tier={resolveDaysTier(joinDays)}
                      data-ns-ext-days-tier={resolveDaysTier(joinDays)}
                      title={formatJoinDaysTooltip(joinDays, joinDateStr)}
                    >
                      {joinDays}天
                    </span>
                  )}
                </span>
              )}
              <button
                type="button"
                className="ns-ruling-trigger-btn is-profile"
                title={`查看 ${profile?.member_name || `UID ${uid}`} 的管理记录`}
                onClick={() => openUserRulingModal({ uid, name: profile?.member_name })}
              >
                管理记录
              </button>
              {profile?.coin !== undefined && <span>鸡腿 {profile.coin.toLocaleString()}</span>}
              {profile?.stardust !== undefined && <span>星辰 {profile.stardust}</span>}
            </div>
            {profile?.bio && <p className="{{CLASS_PREFIX}}-meta">{profile.bio}</p>}
            {profile?.readme && profile.readme.trim() !== (profile.bio || '').trim() && (
              <div
                className="{{CLASS_PREFIX}}-prose ns-prose {{CLASS_PREFIX}}-space-readme"
                dangerouslySetInnerHTML={{ __html: renderBasicMarkdown(profile.readme) }}
              />
            )}
            {!isMe && me && (
              <div className="{{CLASS_PREFIX}}-space-btns">
                <button type="button" className="{{CLASS_PREFIX}}-btn" onClick={() => void handleFollow()}>
                  {profile?.followed ? '已关注' : '+ 关注'}
                </button>
                <button
                  type="button"
                  className="{{CLASS_PREFIX}}-btn"
                  onClick={() => {
                    onClose();
                    onMessageUser(uid, profile?.member_name);
                  }}
                >
                  发私信
                </button>
              </div>
            )}
          </div>

          <div className="{{CLASS_PREFIX}}-subtabs">
            <button
              type="button"
              className={`{{CLASS_PREFIX}}-tab${tab === 'discussions' ? ' is-active' : ''}`}
              onClick={() => setTab('discussions')}
            >
              主题帖
            </button>
            <button
              type="button"
              className={`{{CLASS_PREFIX}}-tab${tab === 'comments' ? ' is-active' : ''}`}
              onClick={() => setTab('comments')}
            >
              回复
            </button>
            {isMe && (
              <button
                type="button"
                className={`{{CLASS_PREFIX}}-tab${tab === 'collections' ? ' is-active' : ''}`}
                onClick={() => setTab('collections')}
              >
                收藏
              </button>
            )}
          </div>

          {loading ? (
            <p className="{{CLASS_PREFIX}}-state">加载中…</p>
          ) : tab === 'discussions' ? (
            <ul className="{{CLASS_PREFIX}}-list">
              {discussions.map((d) => (
                <li key={d.post_id} className="{{CLASS_PREFIX}}-row">
                  <button
                    type="button"
                    className="{{CLASS_PREFIX}}-row-btn"
                    onClick={() => {
                      onClose();
                      onOpenPost(d.post_id);
                    }}
                  >
                    <span className="{{CLASS_PREFIX}}-row-title">{d.title}</span>
                    <span className="{{CLASS_PREFIX}}-row-meta">{formatRelativeTime(d.created_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : tab === 'comments' ? (
            <ul className="{{CLASS_PREFIX}}-list">
              {comments.map((cm, idx) => (
                <li key={`${cm.post_id}-${cm.floor_id}-${idx}`} className="{{CLASS_PREFIX}}-row">
                  <button
                    type="button"
                    className="{{CLASS_PREFIX}}-row-btn"
                    onClick={() => {
                      onClose();
                      onOpenPost(cm.post_id);
                    }}
                  >
                    <span className="{{CLASS_PREFIX}}-row-title">{cm.title}</span>
                    <span className="{{CLASS_PREFIX}}-row-meta">
                      #{cm.floor_id} · {cm.text}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="{{CLASS_PREFIX}}-list">
              {collections.map((col) => (
                <li key={col.post_id} className="{{CLASS_PREFIX}}-row">
                  <button
                    type="button"
                    className="{{CLASS_PREFIX}}-row-btn"
                    onClick={() => {
                      onClose();
                      onOpenPost(col.post_id);
                    }}
                  >
                    <span className="{{CLASS_PREFIX}}-row-title">{col.title}</span>
                    <span className="{{CLASS_PREFIX}}-row-meta">
                      {col.author || ''} · {formatRelativeTime(col.created_at)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
