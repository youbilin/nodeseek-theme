import { useEffect, useRef, useState } from 'preact/hooks';
import type {
  NsAttendanceBoardRow,
  NsCreditRow,
  NsFanMember,
  NsStardustRow,
  NsTodayProgress,
  NsUser,
} from '../types/nodeseek';
import type { AssetTab } from './TopBar';
import {
  apiAttendance,
  apiAttendanceBoard,
  apiCreditPage,
  apiFansList,
  apiStardustList,
  apiTodayProgress,
  formatExactTime,
} from '../services/nodeseek-api';
import { IconClose, IconExchange, IconFlame, IconMessage, IconRefresh } from './Icons';

interface AssetsSheetProps {
  tab: AssetTab | null;
  initialFansType?: 'follow' | 'fans';
  user: NsUser | null;
  onChangeTab: (tab: AssetTab) => void;
  onClose: () => void;
  onOpenSpace: (uid: number) => void;
  onMessageUser: (uid: number) => void;
  onOpenTransfer: (uid?: number | null, name?: string) => void;
  onUpdateUser: (patch: Partial<NsUser>) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function AssetsSheet({
  tab,
  initialFansType = 'follow',
  user,
  onChangeTab,
  onClose,
  onOpenSpace,
  onMessageUser,
  onOpenTransfer,
  onUpdateUser,
  onToast,
}: AssetsSheetProps) {
  const [loading, setLoading] = useState(false);
  const [loadedKey, setLoadedKey] = useState('');
  const [progress, setProgress] = useState<NsTodayProgress | null>(null);
  const [credits, setCredits] = useState<NsCreditRow[]>([]);
  const [creditPage, setCreditPage] = useState(1);
  const [stardusts, setStardusts] = useState<NsStardustRow[]>([]);
  const [fansType, setFansType] = useState<'follow' | 'fans'>(initialFansType);
  const [fans, setFans] = useState<NsFanMember[]>([]);
  const [board, setBoard] = useState<NsAttendanceBoardRow[]>([]);
  const [boardPage, setBoardPage] = useState(1);

  const scrollRef = useRef<HTMLDivElement>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    setFansType(initialFansType);
  }, [initialFansType]);

  const currentKey = tab ? `${tab}:${creditPage}:${fansType}:${boardPage}:${user?.member_id || 0}` : '';

  const loadData = async () => {
    if (!tab) return;
    if (tab !== 'board' && !user) return;
    const reqId = ++reqIdRef.current;
    const key = `${tab}:${creditPage}:${fansType}:${boardPage}:${user?.member_id || 0}`;
    setLoading(true);
    try {
      if (tab === 'progress') {
        const data = await apiTodayProgress();
        if (reqId !== reqIdRef.current) return;
        setProgress(data);
      } else if (tab === 'credit') {
        const data = await apiCreditPage(creditPage);
        if (reqId !== reqIdRef.current) return;
        setCredits(data);
      } else if (tab === 'stardust' && user) {
        const data = await apiStardustList(user.member_id);
        if (reqId !== reqIdRef.current) return;
        setStardusts(data);
      } else if (tab === 'fans') {
        const data = await apiFansList(fansType);
        if (reqId !== reqIdRef.current) return;
        setFans(data);
      } else if (tab === 'board') {
        const data = await apiAttendanceBoard(boardPage);
        if (reqId !== reqIdRef.current) return;
        setBoard(data);
      }
      if (reqId === reqIdRef.current) setLoadedKey(key);
    } catch (e) {
      if (reqId !== reqIdRef.current) return;
      onToast(e instanceof Error ? e.message : '加载数据失败', 'error');
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (!tab) {
      reqIdRef.current++;
      return;
    }
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    void loadData();
  }, [tab, creditPage, fansType, boardPage, user?.member_id]);

  const isOpen = tab !== null;
  const isViewLoading = Boolean(tab && (tab === 'board' || user) && (loading || loadedKey !== currentKey));

  return (
    <div class={`ns-sheet-layer${isOpen ? ' is-open' : ''}`} aria-hidden={!isOpen}>
      <div class="ns-sheet-scrim" onClick={onClose} />
      <section class="ns-sheet-panel is-medium" role="dialog" aria-modal="true" aria-label="成长与资产">
        <div class="ns-sheet-header">
          <div class="ns-sheet-header-left">
            <button type="button" class="ns-icon-btn" onClick={onClose} aria-label="关闭">
              <IconClose size={17} />
            </button>
            <strong style={{ fontSize: '15px' }}>成长与资产</strong>
          </div>
          <div class="ns-sheet-header-right">
            {tab === 'stardust' && user && (
              <button
                type="button"
                class="ns-btn ns-btn-primary ns-btn-sm"
                onClick={() => onOpenTransfer(null)}
              >
                <IconExchange size={13} />
                <span>星辰转账</span>
              </button>
            )}
            <button type="button" class="ns-icon-btn" onClick={() => void loadData()} aria-label="刷新">
              <IconRefresh size={15} />
            </button>
          </div>
        </div>

        {/* Tab Strip */}
        <div style={{ padding: '12px 16px 0', display: 'flex', justifyContent: 'center' }}>
          <div class="ns-seg-inline" style={{ overflowX: 'auto' }}>
            {(
              [
                { id: 'progress', label: '进度' },
                { id: 'credit', label: '鸡腿' },
                { id: 'stardust', label: '星辰' },
                { id: 'fans', label: '关注粉丝' },
                { id: 'board', label: '签到榜' },
              ] as Array<{ id: AssetTab; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                class={`ns-seg-inline-btn${tab === t.id ? ' is-active' : ''}`}
                onClick={() => onChangeTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div ref={scrollRef} class="ns-sheet-scroll" style={{ padding: '16px 20px 28px' }}>
          {!user && tab !== 'board' ? (
            <div class="ns-empty">
              <div style={{ fontWeight: 600, color: 'var(--ns-text-primary)' }}>请先登录查看个人资产</div>
              <a href="/signIn.html" class="ns-btn ns-btn-primary ns-btn-sm">
                前往登录
              </a>
            </div>
          ) : isViewLoading ? (
            <div class="ns-grouped-list">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} class="ns-skeleton-row">
                  <div class="ns-skel" style={{ width: '32px', height: '32px', borderRadius: '999px' }} />
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '7px' }}>
                    <div class="ns-skel" style={{ width: `${52 + (idx % 3) * 14}%`, height: '14px' }} />
                    <div class="ns-skel" style={{ width: '30%', height: '11px' }} />
                  </div>
                  <div class="ns-skel" style={{ width: '48px', height: '18px', borderRadius: '6px' }} />
                </div>
              ))}
            </div>
          ) : tab === 'progress' && user ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div class="ns-settings-group" style={{ padding: '16px' }}>
                <div class="ns-progress-row ns-num">
                  <strong>等级进度 Lv{user.rank} → Lv{user.rank + 1}</strong>
                  <span>{user.coin} / {(user.rank + 1) ** 2 * 100}</span>
                </div>
                <div class="ns-progress-bar">
                  <div
                    class="ns-progress-fill"
                    style={{
                      width: `${Math.min(100, Math.max(4, ((user.coin - user.rank ** 2 * 100) / (((user.rank + 1) ** 2 - user.rank ** 2) * 100)) * 100))}%`,
                    }}
                  />
                </div>
                <div class="ns-checkin-row" style={{ marginTop: '12px', marginBottom: 0 }}>
                  <button
                    type="button"
                    class="ns-btn ns-btn-primary ns-btn-sm"
                    onClick={async () => {
                      const res = await apiAttendance(true);
                      onToast(res.message || '签到完成', res.success ? 'success' : 'default');
                      if (typeof res.current === 'number') onUpdateUser({ coin: res.current });
                    }}
                  >
                    <IconFlame size={14} />
                    <span>随机签到</span>
                  </button>
                  <button
                    type="button"
                    class="ns-btn ns-btn-secondary ns-btn-sm"
                    onClick={async () => {
                      const res = await apiAttendance(false);
                      onToast(res.message || '签到完成', res.success ? 'success' : 'default');
                      if (typeof res.current === 'number') onUpdateUser({ coin: res.current });
                    }}
                  >
                    <span>固定 +5 鸡腿</span>
                  </button>
                </div>
              </div>

              {progress && (
                <div class="ns-settings-group ns-num">
                  <div class="ns-setting-row">
                    <span>今日发帖奖励</span>
                    <strong>{progress.postBonusCount} / {progress.maxPostBonusCount} 帖</strong>
                  </div>
                  <div class="ns-setting-row">
                    <span>今日评论奖励</span>
                    <strong>{progress.commentBonusCount} / {progress.maxCommentBonusCount} 条</strong>
                  </div>
                  <div class="ns-setting-row">
                    <span>今日免费投喂鸡腿</span>
                    <strong>已用 {progress.freeLikeUsed} / {progress.maxFreeLike}</strong>
                  </div>
                </div>
              )}
            </div>
          ) : tab === 'credit' ? (
            <>
              <div class="ns-grouped-list ns-num">
                {credits.length === 0 ? (
                  <div class="ns-empty">暂无鸡腿记录</div>
                ) : (
                  credits.map((row, idx) => (
                    <div key={idx} class="ns-setting-row" style={{ padding: '11px 14px' }}>
                      <div>
                        <div style={{ fontSize: '13.5px', fontWeight: 500 }}>{row.reason}</div>
                        <div style={{ fontSize: '11.5px', color: 'var(--ns-text-tertiary)' }}>
                          {formatExactTime(row.createdAt)}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div
                          style={{
                            fontWeight: 650,
                            fontSize: '14px',
                            color: row.delta >= 0 ? 'var(--ns-green)' : 'var(--ns-danger)',
                          }}
                        >
                          {row.delta >= 0 ? `+${row.delta}` : row.delta}
                        </div>
                        <div style={{ fontSize: '11.5px', color: 'var(--ns-text-tertiary)' }}>
                          余额 {row.balance}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div class="ns-pager-bar">
                <button
                  type="button"
                  class="ns-btn ns-btn-secondary ns-btn-sm"
                  disabled={creditPage <= 1}
                  onClick={() => setCreditPage((p) => Math.max(1, p - 1))}
                >
                  上一页
                </button>
                <span class="ns-num" style={{ display: 'inline-flex', alignItems: 'center', fontSize: '12.5px' }}>
                  第 {creditPage} 页
                </span>
                <button
                  type="button"
                  class="ns-btn ns-btn-secondary ns-btn-sm"
                  onClick={() => setCreditPage((p) => p + 1)}
                >
                  下一页
                </button>
              </div>
            </>
          ) : tab === 'stardust' ? (
            <div class="ns-grouped-list ns-num">
              {stardusts.length === 0 ? (
                <div class="ns-empty">暂无星辰流水</div>
              ) : (
                stardusts.map((row) => (
                  <div key={row.id} class="ns-setting-row" style={{ padding: '11px 14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      {row.peerId ? (
                        <img
                          class="ns-avatar"
                          src={`/avatar/${row.peerId}.png`}
                          alt={`UID ${row.peerId}`}
                          width={32}
                          height={32}
                          loading="lazy"
                          style={{ cursor: 'pointer' }}
                          title={`查看 UID ${row.peerId} 主页`}
                          onClick={() => {
                            onClose();
                            onOpenSpace(row.peerId!);
                          }}
                        />
                      ) : null}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '13.5px', fontWeight: 550 }}>{row.reason}</span>
                          {row.peerId && (
                            <button
                              type="button"
                              style={{ fontSize: '11.5px', color: 'var(--ns-accent)' }}
                              onClick={() => {
                                onClose();
                                onOpenSpace(row.peerId!);
                              }}
                            >
                              UID {row.peerId}
                            </button>
                          )}
                        </div>
                        <div style={{ fontSize: '11.5px', color: 'var(--ns-text-tertiary)' }}>
                          {formatExactTime(row.createdAt)} · #{row.id}
                        </div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div
                        style={{
                          fontWeight: 650,
                          fontSize: '14.5px',
                          color: row.amount >= 0 ? 'var(--ns-green)' : 'var(--ns-danger)',
                        }}
                      >
                        {row.amount >= 0 ? `+${row.amount}` : row.amount}
                      </div>
                      {row.balance !== undefined && (
                        <div style={{ fontSize: '11.5px', color: 'var(--ns-text-tertiary)' }}>
                          余额 {row.balance}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : tab === 'fans' ? (
            <>
              <div style={{ display: 'flex', gap: '6px', marginBottom: '12px' }}>
                <button
                  type="button"
                  class={`ns-chip-btn${fansType === 'follow' ? ' is-active' : ''}`}
                  onClick={() => setFansType('follow')}
                >
                  我关注的 {user?.follows !== undefined ? `(${user.follows})` : ''}
                </button>
                <button
                  type="button"
                  class={`ns-chip-btn${fansType === 'fans' ? ' is-active' : ''}`}
                  onClick={() => setFansType('fans')}
                >
                  我的粉丝 {user?.fans !== undefined ? `(${user.fans})` : ''}
                </button>
              </div>
              <div class="ns-grouped-list">
                {fans.length === 0 ? (
                  <div class="ns-empty">
                    {fansType === 'follow' ? '你还没有关注任何用户' : '暂时没有用户关注你'}
                  </div>
                ) : (
                  fans.map((f) => (
                    <div
                      key={f.member_id}
                      class="ns-post-row"
                      style={{ padding: '11px 14px' }}
                      onClick={() => {
                        onClose();
                        onOpenSpace(f.member_id);
                      }}
                    >
                      <img class="ns-avatar" src={`/avatar/${f.member_id}.png`} alt={f.member_name} width={36} height={36} />
                      <div class="ns-post-body">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontWeight: 600, fontSize: '14px' }}>{f.member_name}</span>
                          {f.rank !== undefined && <span class="ns-micro-badge is-pin">Lv{f.rank}</span>}
                        </div>
                        <div class="ns-post-meta ns-num" style={{ marginTop: '2px' }}>
                          {f.nPost !== undefined && <span>主题 {f.nPost}</span>}
                          {f.nComment !== undefined && <span>评论 {f.nComment}</span>}
                          {f.fans !== undefined && <span>粉丝 {f.fans}</span>}
                        </div>
                      </div>
                      <button
                        type="button"
                        class="ns-btn ns-btn-secondary ns-btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMessageUser(f.member_id);
                        }}
                      >
                        <IconMessage size={13} />
                        <span>私信</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <>
              <div class="ns-grouped-list ns-num">
                {board.length === 0 ? (
                  <div class="ns-empty">暂无签到排行数据</div>
                ) : (
                  board.map((row, idx) => {
                    const rankNo = (boardPage - 1) * board.length + idx + 1;
                    return (
                      <div
                        key={row.id || idx}
                        class="ns-post-row"
                        style={{ padding: '10px 14px' }}
                        onClick={() => {
                          if (row.member_id) {
                            onClose();
                            onOpenSpace(row.member_id);
                          }
                        }}
                      >
                        <span
                          style={{
                            width: '30px',
                            fontWeight: 700,
                            color: rankNo <= 3 ? 'var(--ns-amber)' : 'var(--ns-text-tertiary)',
                          }}
                        >
                          #{rankNo}
                        </span>
                        {row.member_id > 0 && (
                          <img
                            class="ns-avatar"
                            src={`/avatar/${row.member_id}.png`}
                            alt={row.member_name}
                            width={30}
                            height={30}
                            loading="lazy"
                          />
                        )}
                        <div class="ns-post-body">
                          <div style={{ fontWeight: 550 }}>{row.member_name}</div>
                          {row.created_at && (
                            <div style={{ fontSize: '11.5px', color: 'var(--ns-text-tertiary)' }}>
                              {formatExactTime(row.created_at)}
                            </div>
                          )}
                        </div>
                        <span class="ns-micro-badge is-amber">+{row.gain} 鸡腿</span>
                      </div>
                    );
                  })
                )}
              </div>
              <div class="ns-pager-bar">
                <button
                  type="button"
                  class="ns-btn ns-btn-secondary ns-btn-sm"
                  disabled={boardPage <= 1}
                  onClick={() => setBoardPage((p) => Math.max(1, p - 1))}
                >
                  上一页
                </button>
                <span class="ns-num" style={{ display: 'inline-flex', alignItems: 'center', fontSize: '12.5px' }}>
                  第 {boardPage} 页
                </span>
                <button
                  type="button"
                  class="ns-btn ns-btn-secondary ns-btn-sm"
                  disabled={board.length === 0}
                  onClick={() => setBoardPage((p) => p + 1)}
                >
                  下一页
                </button>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
