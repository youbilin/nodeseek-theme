import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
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
  formatExactTime,
} from '@ns-shared/services/nodeseek-api';
import {
  hasCheckedInToday,
  markCheckedInToday,
  subscribeCheckinStatus,
} from '@ns-shared/services/storage';
import {
  buildLevelMilestones,
  computeLevelInfo,
  estimateDaysToLevel,
  formatLevelTooltip,
} from '@ns-shared/utils/level';
import {
  IconCheck,
  IconClose,
  IconDrumstick,
  IconRefresh,
  IconSparkle,
} from './Icons';

export interface AssetsModalProps {
  open: boolean;
  initialTab: AssetTab;
  user: NsUser | null;
  extendedLevel: boolean;
  onUpdateUser: (patch: Partial<NsUser>) => void;
  onPeekUser: (uid: number) => void;
  onClose: () => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error') => void;
}

const BOARD_PAGE_SIZE = 20;

export function AssetsModal(props: AssetsModalProps) {
  const {
    open,
    initialTab,
    user,
    extendedLevel,
    onUpdateUser,
    onPeekUser,
    onClose,
    onToast,
  } = props;

  const [tab, setTab] = useState<AssetTab>(initialTab);
  const [progress, setProgress] = useState<NsTodayProgress | null>(null);
  const [credits, setCredits] = useState<NsCreditRow[]>([]);
  const [creditPage, setCreditPage] = useState(1);
  const [stardust, setStardust] = useState<NsStardustRow[]>([]);
  const [fansType, setFansType] = useState<'follow' | 'fans'>('follow');
  const [fans, setFans] = useState<NsFanMember[]>([]);
  const [board, setBoard] = useState<NsAttendanceBoardRow[]>([]);
  const [boardPage, setBoardPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Check-in live state
  const [checkedIn, setCheckedIn] = useState(() => hasCheckedInToday(user?.member_id));
  const [checkingIn, setCheckingIn] = useState(false);

  // Stardust quick transfer
  const [toUid, setToUid] = useState('');
  const [amount, setAmount] = useState('1');
  const [sendingStar, setSendingStar] = useState(false);

  useEffect(() => {
    setCheckedIn(hasCheckedInToday(user?.member_id));
    return subscribeCheckinStatus(() => setCheckedIn(hasCheckedInToday(user?.member_id)));
  }, [user?.member_id]);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setCreditPage(1);
      setBoardPage(1);
      setError(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    if (!user && tab !== 'board') {
      setLoading(false);
      setError(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    const load = async () => {
      try {
        if (tab === 'progress' && user) {
          const p = await apiTodayProgress();
          if (active) setProgress(p);
        } else if (tab === 'credit' && user) {
          const rows = await apiCreditPage(creditPage);
          if (active) setCredits(rows);
        } else if (tab === 'stardust' && user) {
          const rows = await apiStardustList(user.member_id);
          if (active) setStardust(rows);
        } else if (tab === 'fans' && user) {
          const rows = await apiFansList(fansType);
          if (active) setFans(rows);
        } else if (tab === 'board') {
          const rows = await apiAttendanceBoard(boardPage);
          if (active) setBoard(rows);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : '数据加载失败，请重试');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [open, tab, user?.member_id, fansType, creditPage, boardPage, reloadNonce]);

  const handleRefresh = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  const levelInfo = useMemo(
    () => (user ? computeLevelInfo(user.coin, user.rank, extendedLevel) : null),
    [user?.coin, user?.rank, extendedLevel]
  );

  const milestones = useMemo(
    () => (user ? buildLevelMilestones(user.coin, extendedLevel) : []),
    [user?.coin, extendedLevel]
  );

  if (!open) return null;

  const doCheckin = async (random: boolean) => {
    if (!user || checkingIn || checkedIn) return;
    setCheckingIn(true);
    try {
      const res = await apiAttendance(random);
      if (res.success || res.alreadyCheckedIn) {
        markCheckedInToday(user.member_id);
        setCheckedIn(true);
        if (typeof res.current === 'number') onUpdateUser({ coin: res.current });
        else if (typeof res.gain === 'number') onUpdateUser({ coin: user.coin + res.gain });
        onToast(res.message || '签到完成', 'success');
        handleRefresh();
      } else {
        onToast(res.message || '签到失败', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '签到失败', 'error');
    } finally {
      setCheckingIn(false);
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
        handleRefresh();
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

  return (
    <div
      className="ns-claude-code-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ns-claude-code-modal is-wide" role="dialog" aria-label="账户资产与签到">
        <div className="ns-claude-code-modal-head">
          <h2 className="ns-claude-code-modal-title">账户资产与签到</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              className="ns-claude-code-btn is-ghost is-icon"
              title="刷新数据"
              aria-label="刷新数据"
              disabled={loading}
              onClick={handleRefresh}
            >
              <IconRefresh size={14} />
            </button>
            <button
              type="button"
              className="ns-claude-code-btn is-ghost is-icon"
              aria-label="关闭"
              onClick={onClose}
            >
              <IconClose size={15} />
            </button>
          </div>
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
          {!user && tab !== 'board' ? (
            <div className="ns-claude-code-state">
              <div className="ns-claude-code-state-title">请先登录查看个人资产</div>
              <p>登录后可查看今日进度、一键签到、查阅鸡腿账簿与星辰流水。</p>
              <a href="/signIn.html" className="ns-claude-code-btn is-primary is-sm" style={{ marginTop: 10 }}>
                前往登录
              </a>
            </div>
          ) : loading ? (
            <div className="ns-claude-code-skel-stack" aria-busy="true">
              {[72, 58, 80, 64].map((w, i) => (
                <div key={i} className="ns-claude-code-skel-row">
                  <div className="ns-claude-code-skel-bar" style={{ width: `${w}%`, height: '13px' }} />
                  <div className="ns-claude-code-skel-bar" style={{ width: `${Math.max(26, w - 34)}%`, height: '10px' }} />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="ns-claude-code-state">
              <div className="ns-claude-code-state-title">{error}</div>
              <button
                type="button"
                className="ns-claude-code-btn is-primary is-sm"
                style={{ marginTop: 10 }}
                onClick={handleRefresh}
              >
                重新加载
              </button>
            </div>
          ) : tab === 'progress' && user && levelInfo ? (
            <div className="ns-claude-code-assets-stack">
              {/* Account & Check-in Banner Card */}
              <div className="ns-claude-code-assets-card">
                <div className="ns-claude-code-assets-hero">
                  <div className="ns-claude-code-assets-user">
                    <img
                      src={`/avatar/${user.member_id}.png`}
                      alt={user.member_name}
                      className="ns-claude-code-avatar is-lg"
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 15.5 }}>{user.member_name}</strong>
                        <span
                          className={`ns-claude-code-lv${levelInfo.isExtended ? ' is-ext' : ''}`}
                          title={formatLevelTooltip(levelInfo)}
                        >
                          Lv{levelInfo.displayLevel}
                        </span>
                        <span className={`ns-claude-code-tag${checkedIn ? ' is-new' : ' is-pin'}`}>
                          {checkedIn ? '今日已签到' : '今日未签到'}
                        </span>
                      </div>
                      <div className="ns-claude-code-assets-balances">
                        <span className="ns-claude-code-inline-stat">
                          <IconDrumstick size={12} />
                          <span>{user.coin.toLocaleString()} 鸡腿</span>
                        </span>
                        <span>·</span>
                        <span className="ns-claude-code-inline-stat">
                          <IconSparkle size={12} />
                          <span>{user.stardust.toLocaleString()} 星辰</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="ns-claude-code-assets-actions">
                    <button
                      type="button"
                      className={`ns-claude-code-btn is-sm${checkedIn ? '' : ' is-primary'}`}
                      disabled={checkingIn || checkedIn}
                      onClick={() => void doCheckin(true)}
                    >
                      {checkedIn ? <IconCheck size={13} /> : <IconDrumstick size={13} />}
                      <span>{checkingIn ? '签到中…' : checkedIn ? '今日已签' : '随机签到'}</span>
                    </button>
                    <button
                      type="button"
                      className="ns-claude-code-btn is-sm"
                      disabled={checkingIn || checkedIn}
                      onClick={() => void doCheckin(false)}
                    >
                      {checkedIn ? '明日再来' : '固定 +5'}
                    </button>
                    <button
                      type="button"
                      className="ns-claude-code-btn is-danger is-sm"
                      onClick={() => void doSignOut()}
                    >
                      退出登录
                    </button>
                  </div>
                </div>

                {/* Level Progress Bar */}
                <div className="ns-claude-code-level-box">
                  <div className="ns-claude-code-level-head">
                    <span>等级进度（100 × Lv²）</span>
                    <span className="ns-claude-code-mono">
                      {levelInfo.coin.toLocaleString()} / {levelInfo.nextLevelCoin.toLocaleString()} 鸡腿
                    </span>
                  </div>
                  <div className="ns-claude-code-progress-track">
                    <div
                      className={`ns-claude-code-progress-fill${levelInfo.isExtended ? ' is-ext' : ''}`}
                      style={{ width: `${levelInfo.barPct}%` }}
                    />
                  </div>
                  <div className="ns-claude-code-level-foot">
                    <span>
                      {levelInfo.remainingToNext > 0
                        ? `距 Lv${levelInfo.nextLevel} 还差 ${levelInfo.remainingToNext.toLocaleString()} 鸡腿（${levelInfo.progressPct.toFixed(1)}%）`
                        : `已达到 Lv${levelInfo.nextLevel} 所需鸡腿`}
                    </span>
                    {levelInfo.remainingToNext > 0 && (
                      <span title="按每日固定签到 +5 鸡腿估算">
                        约 {estimateDaysToLevel(levelInfo.remainingToNext, 5)} 天签满
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Today's Quota Stats */}
              {progress && (
                <div className="ns-claude-code-stat-grid" style={{ margin: 0 }}>
                  <div className="ns-claude-code-stat-box">
                    <div className="ns-claude-code-stat-val">
                      {progress.postBonusCount} / {progress.maxPostBonusCount}
                    </div>
                    <div className="ns-claude-code-stat-lbl">今日发帖奖励</div>
                  </div>
                  <div className="ns-claude-code-stat-box">
                    <div className="ns-claude-code-stat-val">
                      {progress.commentBonusCount} / {progress.maxCommentBonusCount}
                    </div>
                    <div className="ns-claude-code-stat-lbl">今日回复奖励</div>
                  </div>
                  <div className="ns-claude-code-stat-box">
                    <div className="ns-claude-code-stat-val">
                      {progress.freeLikeUsed} / {progress.maxFreeLike}
                    </div>
                    <div className="ns-claude-code-stat-lbl">免费鸡腿已用</div>
                  </div>
                </div>
              )}

              {/* Level Milestones */}
              {milestones.length > 0 && (
                <div className="ns-claude-code-assets-card">
                  <div className="ns-claude-code-level-head" style={{ marginBottom: 10 }}>
                    <strong style={{ fontSize: 13 }}>等级里程碑（100 × Lv²）</strong>
                    <span className="ns-claude-code-feed-sub">
                      {extendedLevel ? '超过 Lv6 自动续算 Lv7+' : '当前按官方 Lv6 封顶'}
                    </span>
                  </div>
                  <div className="ns-claude-code-milestone-grid">
                    {milestones.map((m) => (
                      <div
                        key={m.level}
                        className={`ns-claude-code-milestone${m.isCurrent ? ' is-current' : ''}${m.reached ? ' is-reached' : ''}${m.isExtended ? ' is-ext' : ''}`}
                      >
                        <div className="ns-claude-code-milestone-top">
                          <strong>Lv{m.level}</strong>
                          {m.isExtended && <span className="ns-claude-code-milestone-ext">超限</span>}
                        </div>
                        <div className="ns-claude-code-milestone-coin">
                          {m.requiredCoin.toLocaleString()}
                        </div>
                        <div className="ns-claude-code-milestone-status">
                          {m.isCurrent ? '当前' : m.reached ? '已达成' : `差 ${m.remaining.toLocaleString()}`}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : tab === 'credit' ? (
            <>
              {credits.length === 0 ? (
                <div className="ns-claude-code-state">暂无鸡腿账簿记录</div>
              ) : (
                <div className="ns-claude-code-table-card">
                  {credits.map((row, idx) => (
                    <div key={`${row.createdAt}-${idx}`} className="ns-claude-code-table-row">
                      <div className="ns-claude-code-table-main">
                        <div className="ns-claude-code-table-title">{row.reason}</div>
                        <div className="ns-claude-code-table-sub">
                          {formatExactTime(row.createdAt)}
                        </div>
                      </div>
                      <div className="ns-claude-code-table-right">
                        <div
                          className={`ns-claude-code-table-amount${row.delta >= 0 ? ' is-pos' : ' is-neg'}`}
                        >
                          {row.delta >= 0 ? `+${row.delta}` : row.delta}
                        </div>
                        <div className="ns-claude-code-table-sub">余 {row.balance}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="ns-claude-code-pager">
                <button
                  type="button"
                  className="ns-claude-code-btn is-sm"
                  disabled={creditPage <= 1}
                  onClick={() => setCreditPage((p) => Math.max(1, p - 1))}
                >
                  上一页
                </button>
                <span className="ns-claude-code-feed-sub">第 {creditPage} 页</span>
                <button
                  type="button"
                  className="ns-claude-code-btn is-sm"
                  disabled={credits.length === 0}
                  onClick={() => setCreditPage((p) => p + 1)}
                >
                  下一页
                </button>
              </div>
            </>
          ) : tab === 'stardust' ? (
            <>
              <div className="ns-claude-code-transfer-bar">
                <input
                  type="number"
                  className="ns-claude-code-input"
                  placeholder="收款人 UID"
                  value={toUid}
                  onInput={(e) => setToUid((e.target as HTMLInputElement).value)}
                />
                <input
                  type="number"
                  min={1}
                  className="ns-claude-code-input ns-claude-code-transfer-qty"
                  placeholder="数量"
                  value={amount}
                  onInput={(e) => setAmount((e.target as HTMLInputElement).value)}
                />
                <button
                  type="button"
                  className="ns-claude-code-btn is-primary"
                  style={{ flexShrink: 0 }}
                  disabled={sendingStar || !toUid.trim()}
                  onClick={() => void doTransfer()}
                >
                  {sendingStar ? '转出中…' : '转出星辰'}
                </button>
              </div>
              {stardust.length === 0 ? (
                <div className="ns-claude-code-state">暂无星辰流水记录</div>
              ) : (
                <div className="ns-claude-code-table-card">
                  {stardust.map((row) => (
                    <div key={row.id} className="ns-claude-code-table-row">
                      <div className="ns-claude-code-table-main" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        {row.peerId ? (
                          <img
                            src={`/avatar/${row.peerId}.png`}
                            alt={`UID ${row.peerId}`}
                            className="ns-claude-code-avatar is-sm"
                            loading="lazy"
                            style={{ cursor: 'pointer' }}
                            onClick={() => {
                              onClose();
                              onPeekUser(row.peerId!);
                            }}
                          />
                        ) : null}
                        <div style={{ minWidth: 0 }}>
                          <div className="ns-claude-code-table-title">
                            <span>{row.reason}</span>
                            {row.peerId && (
                              <button
                                type="button"
                                className="ns-claude-code-author-trigger"
                                style={{ marginLeft: 6, color: 'var(--cc-accent)' }}
                                onClick={() => {
                                  onClose();
                                  onPeekUser(row.peerId!);
                                }}
                              >
                                UID {row.peerId}
                              </button>
                            )}
                          </div>
                          <div className="ns-claude-code-table-sub">
                            {formatExactTime(row.createdAt)} · #{row.id}
                          </div>
                        </div>
                      </div>
                      <div className="ns-claude-code-table-right">
                        <div
                          className={`ns-claude-code-table-amount${row.amount >= 0 ? ' is-pos' : ' is-neg'}`}
                        >
                          {row.amount >= 0 ? `+${row.amount}` : row.amount}
                        </div>
                        {row.balance !== undefined && (
                          <div className="ns-claude-code-table-sub">余 {row.balance}</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : tab === 'fans' ? (
            <>
              <div className="ns-claude-code-launcher-pills" style={{ marginBottom: 12 }}>
                <button
                  type="button"
                  className={`ns-claude-code-pill${fansType === 'follow' ? ' is-active' : ''}`}
                  onClick={() => setFansType('follow')}
                >
                  我关注的{user?.follows !== undefined ? ` (${user.follows})` : ''}
                </button>
                <button
                  type="button"
                  className={`ns-claude-code-pill${fansType === 'fans' ? ' is-active' : ''}`}
                  onClick={() => setFansType('fans')}
                >
                  我的粉丝{user?.fans !== undefined ? ` (${user.fans})` : ''}
                </button>
              </div>
              {fans.length === 0 ? (
                <div className="ns-claude-code-state">
                  {fansType === 'follow' ? '你还没有关注任何用户' : '暂时没有用户关注你'}
                </div>
              ) : (
                <div className="ns-claude-code-community-grid">
                  {fans.map((m) => {
                    const fLv = computeLevelInfo(m.coin, m.rank, extendedLevel);
                    return (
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
                        <img
                          src={`/avatar/${m.member_id}.png`}
                          alt={m.member_name}
                          className="ns-claude-code-avatar"
                          loading="lazy"
                        />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {m.member_name}
                            </strong>
                            <span className={`ns-claude-code-lv${fLv.isExtended ? ' is-ext' : ''}`}>
                              Lv{fLv.displayLevel}
                            </span>
                          </div>
                          <div className="ns-claude-code-feed-sub" style={{ marginTop: 2 }}>
                            {m.nPost !== undefined ? `主题 ${m.nPost}` : `UID ${m.member_id}`}
                            {m.fans !== undefined ? ` · 粉丝 ${m.fans}` : ''}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              {board.length === 0 ? (
                <div className="ns-claude-code-state">暂无签到排行数据</div>
              ) : (
                <div className="ns-claude-code-table-card">
                  {board.map((row, i) => {
                    const rankNo = (boardPage - 1) * BOARD_PAGE_SIZE + i + 1;
                    return (
                      <div key={row.id || i} className="ns-claude-code-table-row">
                        <button
                          type="button"
                          className="ns-claude-code-author-trigger"
                          style={{ minWidth: 0, flex: 1, textAlign: 'left' }}
                          onClick={() => {
                            if (row.member_id) {
                              onClose();
                              onPeekUser(row.member_id);
                            }
                          }}
                        >
                          <span className={`ns-claude-code-tag${rankNo <= 3 ? ' is-award' : ''}`}>
                            #{rankNo}
                          </span>
                          {row.member_id > 0 && (
                            <img
                              src={`/avatar/${row.member_id}.png`}
                              alt={row.member_name}
                              className="ns-claude-code-avatar is-sm"
                              loading="lazy"
                            />
                          )}
                          <div style={{ minWidth: 0 }}>
                            <div className="ns-claude-code-table-title">{row.member_name}</div>
                            {row.created_at && (
                              <div className="ns-claude-code-table-sub">
                                {formatExactTime(row.created_at)}
                              </div>
                            )}
                          </div>
                        </button>
                        <span className="ns-claude-code-tag is-pin" style={{ flexShrink: 0 }}>
                          +{row.gain} 鸡腿
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="ns-claude-code-pager">
                <button
                  type="button"
                  className="ns-claude-code-btn is-sm"
                  disabled={boardPage <= 1}
                  onClick={() => setBoardPage((p) => Math.max(1, p - 1))}
                >
                  上一页
                </button>
                <span className="ns-claude-code-feed-sub">第 {boardPage} 页</span>
                <button
                  type="button"
                  className="ns-claude-code-btn is-sm"
                  disabled={board.length === 0}
                  onClick={() => setBoardPage((p) => p + 1)}
                >
                  下一页
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
