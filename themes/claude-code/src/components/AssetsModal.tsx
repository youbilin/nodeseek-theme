import { useEffect, useState } from 'preact/hooks';
import type {
  AssetTab,
  NsAttendanceBoardRow,
  NsCreditRow,
  NsFanMember,
  NsStardustRow,
  NsTodayProgress,
  NsUser,
} from '@ns-shared/types/nodeseek';
import {
  apiAttendance,
  apiAttendanceBoard,
  apiCreditPage,
  apiFansList,
  apiSignOut,
  apiStardustList,
  apiStardustPrepare,
  apiStardustSend,
  apiTodayProgress,
  formatRelativeTime,
} from '@ns-shared/services/nodeseek-api';
import { hasCheckedInToday, markCheckedInToday } from '@ns-shared/services/storage';
import { IconClose } from './Icons';

export interface AssetsModalProps {
  open: boolean;
  initialTab: AssetTab;
  user: NsUser | null;
  onUpdateUser: (patch: Partial<NsUser>) => void;
  onPeekUser: (uid: number) => void;
  onClose: () => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error') => void;
}

export function AssetsModal(props: AssetsModalProps) {
  const { open, initialTab, user, onUpdateUser, onPeekUser, onClose, onToast } = props;
  const [tab, setTab] = useState<AssetTab>(initialTab);
  const [progress, setProgress] = useState<NsTodayProgress | null>(null);
  const [credits, setCredits] = useState<NsCreditRow[]>([]);
  const [stardust, setStardust] = useState<NsStardustRow[]>([]);
  const [fansType, setFansType] = useState<'follow' | 'fans'>('follow');
  const [fans, setFans] = useState<NsFanMember[]>([]);
  const [board, setBoard] = useState<NsAttendanceBoardRow[]>([]);
  const [loading, setLoading] = useState(false);

  // Stardust quick transfer
  const [toUid, setToUid] = useState('');
  const [amount, setAmount] = useState('1');
  const [sendingStar, setSendingStar] = useState(false);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    const load = async () => {
      try {
        if (tab === 'progress' && user) {
          const p = await apiTodayProgress();
          if (active) setProgress(p);
        } else if (tab === 'credit' && user) {
          const rows = await apiCreditPage(1);
          if (active) setCredits(rows);
        } else if (tab === 'stardust' && user) {
          const rows = await apiStardustList(user.member_id);
          if (active) setStardust(rows);
        } else if (tab === 'fans' && user) {
          const rows = await apiFansList(fansType);
          if (active) setFans(rows);
        } else if (tab === 'board') {
          const rows = await apiAttendanceBoard(1);
          if (active) setBoard(rows);
        }
      } catch {
        // ignore
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [open, tab, user, fansType]);

  if (!open) return null;

  const doCheckin = async (random: boolean) => {
    if (!user) return;
    try {
      const res = await apiAttendance(random);
      if (res.success || res.alreadyCheckedIn) {
        markCheckedInToday(user.member_id);
        if (typeof res.current === 'number') onUpdateUser({ coin: res.current });
        else if (typeof res.gain === 'number') onUpdateUser({ coin: user.coin + res.gain });
        onToast(res.message || '签到完成', 'success');
      } else {
        onToast(res.message || '签到失败', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '签到失败', 'error');
    }
  };

  const doTransfer = async () => {
    const uidNum = parseInt(toUid.trim(), 10);
    const diff = parseInt(amount.trim(), 10);
    if (!uidNum || !diff || diff <= 0 || sendingStar) return;
    setSendingStar(true);
    try {
      const prep = await apiStardustPrepare(uidNum);
      if (!prep.success) {
        onToast(prep.message || '收款人校验失败', 'error');
        return;
      }
      const res = await apiStardustSend(uidNum, diff);
      if (res.success) {
        onToast(`已向 ${prep.receiver_name || `UID ${uidNum}`} 转出 ${diff} 星辰`, 'success');
        if (user) onUpdateUser({ stardust: Math.max(0, user.stardust - diff) });
        setToUid('');
      } else {
        onToast(res.message || '转账失败', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '转账失败', 'error');
    } finally {
      setSendingStar(false);
    }
  };

  const doSignOut = async () => {
    const ok = await apiSignOut().catch(() => false);
    if (ok) location.reload();
    else onToast('退出登录失败', 'error');
  };

  const checkedIn = hasCheckedInToday(user?.member_id);

  return (
    <div
      className="ns-claude-code-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ns-claude-code-modal is-wide" role="dialog" aria-label="账户与资产中心">
        <div className="ns-claude-code-modal-head">
          <h2 className="ns-claude-code-modal-title">账户资产与签到</h2>
          <button type="button" className="ns-claude-code-btn is-ghost is-icon" onClick={onClose}>
            <IconClose size={15} />
          </button>
        </div>

        <div className="ns-claude-code-settings-tabs">
          {(
            [
              ['progress', '今日进度'],
              ['credit', '鸡腿账簿'],
              ['stardust', '星辰流水'],
              ['fans', '关注 / 粉丝'],
              ['board', '签到榜'],
            ] as Array<[AssetTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`ns-claude-code-pill${tab === id ? ' is-active' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="ns-claude-code-modal-body">
          {loading && <div className="ns-claude-code-state">加载中…</div>}

          {!loading && tab === 'progress' && user && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <strong style={{ fontSize: 15 }}>{user.member_name}</strong>
                  <div className="ns-claude-code-feed-sub">
                    鸡腿 {user.coin} · 星辰 {user.stardust} · {checkedIn ? '今日已签到' : '今日尚未签到'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="ns-claude-code-btn is-primary is-sm"
                    disabled={checkedIn}
                    onClick={() => void doCheckin(true)}
                  >
                    随机签到
                  </button>
                  <button
                    type="button"
                    className="ns-claude-code-btn is-sm"
                    disabled={checkedIn}
                    onClick={() => void doCheckin(false)}
                  >
                    固定 +5
                  </button>
                  <button type="button" className="ns-claude-code-btn is-danger is-sm" onClick={() => void doSignOut()}>
                    退出登录
                  </button>
                </div>
              </div>

              {progress && (
                <div className="ns-claude-code-stat-grid">
                  <div className="ns-claude-code-stat-box">
                    <div className="ns-claude-code-stat-val">
                      {progress.postBonusCount}/{progress.maxPostBonusCount}
                    </div>
                    <div className="ns-claude-code-stat-lbl">发帖奖励</div>
                  </div>
                  <div className="ns-claude-code-stat-box">
                    <div className="ns-claude-code-stat-val">
                      {progress.commentBonusCount}/{progress.maxCommentBonusCount}
                    </div>
                    <div className="ns-claude-code-stat-lbl">回复奖励</div>
                  </div>
                  <div className="ns-claude-code-stat-box">
                    <div className="ns-claude-code-stat-val">
                      {progress.freeLikeUsed}/{progress.maxFreeLike}
                    </div>
                    <div className="ns-claude-code-stat-lbl">免费鸡腿</div>
                  </div>
                </div>
              )}
            </>
          )}

          {!loading && tab === 'credit' && (
            <div>
              {credits.map((row, idx) => (
                <div key={idx} className="ns-claude-code-table-row">
                  <span>{row.reason}</span>
                  <span className="ns-claude-code-feed-sub">
                    {row.delta > 0 ? `+${row.delta}` : row.delta}（余 {row.balance}）· {formatRelativeTime(row.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {!loading && tab === 'stardust' && (
            <>
              <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                <input
                  type="number"
                  className="ns-claude-code-input"
                  placeholder="收款 UID"
                  value={toUid}
                  onInput={(e) => setToUid((e.target as HTMLInputElement).value)}
                />
                <input
                  type="number"
                  className="ns-claude-code-input"
                  style={{ width: 110 }}
                  placeholder="数量"
                  value={amount}
                  onInput={(e) => setAmount((e.target as HTMLInputElement).value)}
                />
                <button
                  type="button"
                  className="ns-claude-code-btn is-primary"
                  disabled={sendingStar || !toUid.trim()}
                  onClick={() => void doTransfer()}
                >
                  转出星辰
                </button>
              </div>
              {stardust.map((row) => (
                <div key={row.id} className="ns-claude-code-table-row">
                  <span>{row.reason}</span>
                  <span className="ns-claude-code-feed-sub">
                    {row.amount > 0 ? `+${row.amount}` : row.amount} · {formatRelativeTime(row.createdAt)}
                  </span>
                </div>
              ))}
            </>
          )}

          {!loading && tab === 'fans' && (
            <>
              <div className="ns-claude-code-launcher-pills" style={{ marginBottom: 10 }}>
                <button
                  type="button"
                  className={`ns-claude-code-pill${fansType === 'follow' ? ' is-active' : ''}`}
                  onClick={() => setFansType('follow')}
                >
                  我关注的
                </button>
                <button
                  type="button"
                  className={`ns-claude-code-pill${fansType === 'fans' ? ' is-active' : ''}`}
                  onClick={() => setFansType('fans')}
                >
                  我的粉丝
                </button>
              </div>
              <div className="ns-claude-code-community-grid">
                {fans.map((m) => (
                  <button
                    key={m.member_id}
                    type="button"
                    className="ns-claude-code-community-card"
                    style={{ textAlign: 'left', cursor: 'pointer' }}
                    onClick={() => {
                      onClose();
                      onPeekUser(m.member_id);
                    }}
                  >
                    <img src={`/avatar/${m.member_id}.png`} alt={m.member_name} className="ns-claude-code-avatar" />
                    <div>
                      <strong>{m.member_name}</strong>
                      <div className="ns-claude-code-feed-sub">Lv{m.rank ?? 0}</div>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}

          {!loading && tab === 'board' && (
            <div>
              {board.map((row, i) => (
                <div key={row.id} className="ns-claude-code-table-row">
                  <button
                    type="button"
                    className="ns-claude-code-author-trigger"
                    onClick={() => {
                      onClose();
                      onPeekUser(row.member_id);
                    }}
                  >
                    <span className="ns-claude-code-tag">#{i + 1}</span>
                    <strong>{row.member_name}</strong>
                  </button>
                  <span className="ns-claude-code-feed-sub">
                    +{row.gain} 鸡腿 · {formatRelativeTime(row.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
