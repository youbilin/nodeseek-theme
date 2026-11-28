import { useEffect, useMemo, useState } from 'preact/hooks';
import type {
  AssetTab,
  MainViewKind,
  NsHotPostItem,
  NsRotateTopic,
  NsTodayProgress,
  NsUser,
  ReadingHistoryItem,
  SpaceTab,
} from '@ns-shared/types/nodeseek';
import {
  apiAttendance,
  apiTodayProgress,
  formatRelativeTime,
  prefetchPostPage,
} from '@ns-shared/services/nodeseek-api';
import {
  hasCheckedInToday,
  markCheckedInToday,
  subscribeCheckinStatus,
} from '@ns-shared/services/storage';
import { computeLevelInfo, formatLevelTooltip } from '@ns-shared/utils/level';
import { SiteFooter } from './SiteFooter';
import {
  IconCheck,
  IconDrumstick,
  IconExchange,
  IconExternal,
  IconFlame,
  IconGift,
  IconHistory,
  IconPlus,
  IconSearch,
  IconTrophy,
} from './Icons';

interface WorkbenchCockpitProps {
  user: NsUser | null;
  extendedLevelEnabled: boolean;
  hotItems: NsHotPostItem[];
  rotateTopics: NsRotateTopic[];
  readingHistory: ReadingHistoryItem[];
  onOpenNewPost: () => void;
  onOpenSpotlight: () => void;
  onOpenPost: (postId: number, title?: string) => void;
  onOpenSpace: (uid: number, tab?: SpaceTab) => void;
  onOpenAssets: (tab: AssetTab) => void;
  onOpenCommunity: (view: Exclude<MainViewKind, 'feed'>) => void;
  onOpenTransfer: () => void;
  onSelectCategory: (key: string) => void;
  onClearHistory: () => void;
  onUpdateUser: (patch: Partial<NsUser>) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

let cachedProgressUid: number | null = null;
let cachedProgressVal: NsTodayProgress | null = null;

export function WorkbenchCockpit({
  user,
  extendedLevelEnabled,
  hotItems,
  rotateTopics,
  readingHistory,
  onOpenNewPost,
  onOpenSpotlight,
  onOpenPost,
  onOpenSpace,
  onOpenAssets,
  onOpenCommunity,
  onOpenTransfer,
  onSelectCategory,
  onClearHistory,
  onUpdateUser,
  onToast,
}: WorkbenchCockpitProps) {
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkedInToday, setCheckedInToday] = useState(() => hasCheckedInToday(user?.member_id));
  const [progress, setProgress] = useState<NsTodayProgress | null>(() =>
    user?.member_id && cachedProgressUid === user.member_id ? cachedProgressVal : null
  );

  useEffect(() => {
    const sync = () => setCheckedInToday(hasCheckedInToday(user?.member_id));
    sync();
    return subscribeCheckinStatus(sync);
  }, [user?.member_id]);

  useEffect(() => {
    if (!user?.member_id) {
      setProgress(null);
      return;
    }
    let cancelled = false;
    apiTodayProgress()
      .then((res) => {
        if (!cancelled && res) {
          cachedProgressUid = user.member_id;
          cachedProgressVal = res;
          setProgress(res);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user?.member_id]);

  const levelInfo = useMemo(
    () => (user ? computeLevelInfo(user.coin, user.rank, extendedLevelEnabled) : null),
    [user?.coin, user?.rank, extendedLevelEnabled]
  );

  const handleCheckIn = async (random: boolean) => {
    if (!user || checkingIn || checkedInToday) return;
    setCheckingIn(true);
    try {
      const res = await apiAttendance(random);
      onToast(
        res.message || (res.success ? '签到成功' : '今天已经签到过了'),
        res.success ? 'success' : 'default'
      );
      if (res.success || res.alreadyCheckedIn) {
        markCheckedInToday(user.member_id);
        setCheckedInToday(true);
      }
      if (typeof res.current === 'number') onUpdateUser({ coin: res.current });
      else if (res.success && typeof res.gain === 'number') {
        onUpdateUser({ coin: user.coin + res.gain });
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '签到失败', 'error');
    } finally {
      setCheckingIn(false);
    }
  };

  const hotList = useMemo(() => {
    if (hotItems.length > 0) {
      return hotItems.slice(0, 10).map((it) => ({
        postId: it.postId,
        title: it.title,
        comments: it.commentsCount,
        categoryName: it.categoryName,
      }));
    }
    return rotateTopics.slice(0, 10).map((it) => ({
      postId: it.postId,
      title: it.titleText,
      comments: it.comments,
      categoryName: it.categoryWord,
    }));
  }, [hotItems, rotateTopics]);

  const recentReads = useMemo(() => readingHistory.slice(0, 7), [readingHistory]);

  return (
    <div class="wb-cockpit">
      {/* Flush 46px Stage Header */}
      <div class="wb-pane-header">
        <div class="wb-pane-header-left">
          <span class="wb-pane-title">社区驾驶舱</span>
          <span class="wb-cockpit-hint">点击左侧任意讨论直接在此阅读 · 支持 J/K 键盘切换</span>
        </div>
        <div class="wb-pane-header-right">
          <button type="button" class="wb-btn" onClick={onOpenSpotlight}>
            <IconSearch size={13} /> 命令面板 <kbd class="wb-kbd">⌘K</kbd>
          </button>
          <button type="button" class="wb-btn" onClick={() => onSelectCategory('hot')}>
            <IconFlame size={13} class="wb-ico-hot" /> 完整热榜
          </button>
        </div>
      </div>

      {/* Scrollable Stage Body */}
      <div class="wb-cockpit-scroll">
        <div class="wb-cockpit-inner">
          {/* Top Member Ledger Strip */}
          {user && levelInfo ? (
            <section class="wb-ledger-strip" aria-label="会员概览与签到">
              <div class="wb-ledger-identity">
                <button
                  type="button"
                  class="wb-ledger-user-btn"
                  onClick={() => onOpenSpace(user.member_id, 'discussions')}
                >
                  <img src={`/avatar/${user.member_id}.png`} alt={user.member_name} class="wb-ledger-avatar" />
                  <div class="wb-ledger-meta">
                    <div class="wb-ledger-name-row">
                      <strong>{user.member_name}</strong>
                      <span
                        class={`wb-lv-chip ns-num${levelInfo.isExtended ? ' is-ext' : ''}`}
                        title={formatLevelTooltip(levelInfo)}
                      >
                        Lv{levelInfo.displayLevel}
                      </span>
                      <span class="wb-uid-tag ns-num">#{user.member_id}</span>
                    </div>
                    <div class="wb-ledger-lvbar" onClick={(e) => { e.stopPropagation(); onOpenAssets('progress'); }}>
                      <div class="wb-lvbar-track">
                        <div
                          class="wb-lvbar-fill"
                          style={{ width: `${Math.min(100, Math.max(4, levelInfo.barPct))}%` }}
                        />
                      </div>
                      <span class="wb-lvbar-txt ns-num">
                        {levelInfo.remainingToNext > 0
                          ? `距 Lv${levelInfo.nextLevel} 差 ${levelInfo.remainingToNext.toLocaleString()}`
                          : `Lv${levelInfo.displayLevel} 满级`}
                      </span>
                    </div>
                  </div>
                </button>

                <div class="wb-ledger-checkin">
                  {checkedInToday ? (
                    <button
                      type="button"
                      class="wb-checked-btn"
                      onClick={() => onOpenAssets('board')}
                    >
                      <IconCheck size={13} />
                      <span>今日已签到</span>
                      <em>看榜</em>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        class="wb-btn is-primary"
                        disabled={checkingIn}
                        onClick={() => handleCheckIn(true)}
                      >
                        <IconDrumstick size={13} />
                        <span>{checkingIn ? '签到中...' : '随机签到'}</span>
                      </button>
                      <button
                        type="button"
                        class="wb-btn"
                        disabled={checkingIn}
                        onClick={() => handleCheckIn(false)}
                      >
                        固定 +5
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div class="wb-ledger-metrics">
                <button type="button" class="wb-metric-cell" onClick={() => onOpenAssets('credit')}>
                  <span class="wb-metric-label">鸡腿余额</span>
                  <strong class="wb-metric-val ns-num">{user.coin.toLocaleString()}</strong>
                </button>
                <button type="button" class="wb-metric-cell" onClick={() => onOpenAssets('stardust')}>
                  <span class="wb-metric-label">星辰资产</span>
                  <strong class="wb-metric-val ns-num">{user.stardust.toLocaleString()}</strong>
                </button>
                <button type="button" class="wb-metric-cell" onClick={() => onOpenAssets('progress')}>
                  <span class="wb-metric-label">今日发帖 / 回复奖励</span>
                  <strong class="wb-metric-val ns-num">
                    {progress
                      ? `${progress.postBonusCount}/${progress.maxPostBonusCount} · ${progress.commentBonusCount}/${progress.maxCommentBonusCount}`
                      : '查看配额'}
                  </strong>
                </button>
                <button type="button" class="wb-metric-cell" onClick={onOpenTransfer}>
                  <span class="wb-metric-label">星辰快捷转账</span>
                  <strong class="wb-metric-action">
                    <IconExchange size={13} /> 发起转账
                  </strong>
                </button>
              </div>
            </section>
          ) : (
            <section class="wb-guest-strip">
              <div>
                <h2>欢迎使用 NodeSeek Studio 分屏工作台</h2>
                <p>登录后即可一键签到领鸡腿、查看 Lv7+ 等级进度、实时收发私信并在右侧工作区直接回复讨论。</p>
              </div>
              <div class="wb-guest-btns">
                <a href="/signIn.html" class="wb-btn is-primary">登录账号</a>
                <a href="/register.html" class="wb-btn">注册新号</a>
              </div>
            </section>
          )}

          {/* Split Two-Column Editorial Dashboard Grid */}
          <div class="wb-cockpit-grid">
            {/* Left: Live Hot Trends Top 10 */}
            <section class="wb-panel-block">
              <div class="wb-block-head">
                <div class="wb-block-title">
                  <IconFlame size={14} class="wb-ico-hot" />
                  <span>实时热议榜</span>
                </div>
                <button type="button" class="wb-block-action" onClick={() => onSelectCategory('hot')}>
                  查看完整榜单 →
                </button>
              </div>

              {hotList.length > 0 ? (
                <ol class="wb-hot-table">
                  {hotList.map((item, idx) => (
                    <li key={item.postId} class="wb-hot-row">
                      <a
                        href={`/post-${item.postId}-1`}
                        class="wb-hot-row-link"
                        onMouseEnter={() => prefetchPostPage(item.postId)}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                          e.preventDefault();
                          onOpenPost(item.postId, item.title);
                        }}
                      >
                        <span class={`wb-hot-idx ns-num${idx < 3 ? ` is-top-${idx + 1}` : ''}`}>
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span class="wb-hot-title">{item.title}</span>
                        {item.categoryName && <span class="wb-hot-cat">{item.categoryName}</span>}
                        <span class="wb-hot-replies ns-num">{item.comments}</span>
                      </a>
                    </li>
                  ))}
                </ol>
              ) : (
                <div class="wb-block-empty">正在聚合实时热议讨论...</div>
              )}
            </section>

            {/* Right: Recent Reads + Quick Shortcuts */}
            <div class="wb-cockpit-side">
              <section class="wb-panel-block">
                <div class="wb-block-head">
                  <div class="wb-block-title">
                    <IconHistory size={14} />
                    <span>最近浏览</span>
                  </div>
                  {recentReads.length > 0 && (
                    <button type="button" class="wb-block-action" onClick={onClearHistory}>
                      清空
                    </button>
                  )}
                </div>

                {recentReads.length > 0 ? (
                  <ul class="wb-recent-table">
                    {recentReads.map((item) => (
                      <li key={item.postId}>
                        <a
                          href={`/post-${item.postId}-1`}
                          class="wb-recent-row"
                          onClick={(e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                            e.preventDefault();
                            onOpenPost(item.postId, item.title);
                          }}
                        >
                          <span class="wb-recent-title">{item.title}</span>
                          <span class="wb-recent-sub ns-num">
                            {item.authorName} · {formatRelativeTime(new Date(item.visitedAt).toISOString())}
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div class="wb-block-empty">点击左侧任意讨论后，阅读记录会自动显示在这里。</div>
                )}
              </section>

              <section class="wb-panel-block">
                <div class="wb-block-head">
                  <div class="wb-block-title">
                    <IconTrophy size={14} />
                    <span>常用入口 & 快捷键</span>
                  </div>
                </div>
                <div class="wb-quick-grid">
                  <button type="button" class="wb-quick-cell" onClick={() => onSelectCategory('lottery')}>
                    <IconGift size={13} /> 抽奖聚合
                  </button>
                  <button type="button" class="wb-quick-cell" onClick={() => onOpenAssets('board')}>
                    <IconTrophy size={13} /> 签到榜
                  </button>
                  <a href="/lucky" class="wb-quick-cell">
                    官方开奖 <IconExternal size={11} />
                  </a>
                  <a href="/invite" class="wb-quick-cell">
                    邀请好友 <IconExternal size={11} />
                  </a>
                </div>
                <div class="wb-shortcut-grid">
                  <div><kbd class="wb-kbd">J</kbd> <kbd class="wb-kbd">K</kbd> <span>上下选帖</span></div>
                  <div><kbd class="wb-kbd">W</kbd> <span>专注全屏</span></div>
                  <div><kbd class="wb-kbd">T</kbd> <span>测评对照</span></div>
                  <div><kbd class="wb-kbd">⌘K</kbd> <span>全局搜索</span></div>
                </div>
              </section>
            </div>
          </div>

          <SiteFooter
            onOpenCommunity={onOpenCommunity}
            onOpenPost={onOpenPost}
            onOpenAssets={onOpenAssets}
          />
        </div>
      </div>
    </div>
  );
}
