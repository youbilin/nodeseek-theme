import { useEffect, useMemo, useState } from 'preact/hooks';
import type {
  AssetTab,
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
import {
  IconCheck,
  IconDrumstick,
  IconExchange,
  IconExternal,
  IconFlame,
  IconGift,
  IconHistory,
  IconPlus,
  IconSparkles,
  IconTrophy,
} from './Icons';

interface RightWidgetRailProps {
  user: NsUser | null;
  extendedLevelEnabled: boolean;
  hotItems: NsHotPostItem[];
  rotateTopics: NsRotateTopic[];
  readingHistory: ReadingHistoryItem[];
  onOpenNewPost: () => void;
  onOpenPost: (postId: number, title?: string) => void;
  onOpenSpace: (uid: number, tab?: SpaceTab) => void;
  onOpenAssets: (tab: AssetTab) => void;
  onOpenTransfer: () => void;
  onSelectCategory: (key: string) => void;
  onClearHistory: () => void;
  onUpdateUser: (patch: Partial<NsUser>) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function RightWidgetRail({
  user,
  extendedLevelEnabled,
  hotItems,
  rotateTopics,
  readingHistory,
  onOpenNewPost,
  onOpenPost,
  onOpenSpace,
  onOpenAssets,
  onOpenTransfer,
  onSelectCategory,
  onClearHistory,
  onUpdateUser,
  onToast,
}: RightWidgetRailProps) {
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkedInToday, setCheckedInToday] = useState(() => hasCheckedInToday(user?.member_id));
  const [progress, setProgress] = useState<NsTodayProgress | null>(null);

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
        if (!cancelled && res) setProgress(res);
      })
      .catch(() => {
        // non-blocking widget fetch
      });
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

  const hotWidgetList = useMemo(() => {
    if (hotItems.length > 0) {
      return hotItems.slice(0, 8).map((it) => ({
        postId: it.postId,
        title: it.title,
        comments: it.commentsCount,
        categoryName: it.categoryName,
      }));
    }
    return rotateTopics.slice(0, 8).map((it) => ({
      postId: it.postId,
      title: it.titleText,
      comments: it.comments,
      categoryName: it.categoryWord,
    }));
  }, [hotItems, rotateTopics]);

  const recentReads = useMemo(() => readingHistory.slice(0, 5), [readingHistory]);

  return (
    <aside class="nsb-right-rail" aria-label="右侧社区挂件栏">
      {/* 1. Member Dashboard / Guest Card */}
      <section class="nsb-widget-card nsb-user-card">
        {user && levelInfo ? (
          <>
            <div class="nsb-user-card-top">
              <button
                type="button"
                class="nsb-user-card-identity"
                onClick={() => onOpenSpace(user.member_id, 'discussions')}
              >
                <img
                  src={`/avatar/${user.member_id}.png`}
                  alt={user.member_name}
                  class="nsb-user-card-avatar"
                />
                <div class="nsb-user-card-meta">
                  <div class="nsb-user-card-name-row">
                    <span class="nsb-user-card-name">{user.member_name}</span>
                    <span
                      class={`nsb-lv-pill ns-num${levelInfo.isExtended ? ' is-ext' : ''}`}
                      title={formatLevelTooltip(levelInfo)}
                    >
                      Lv{levelInfo.displayLevel}
                    </span>
                  </div>
                  <div class="nsb-user-card-sub ns-num">UID #{user.member_id}</div>
                </div>
              </button>
              <button
                type="button"
                class="nsb-quick-post-btn"
                onClick={onOpenNewPost}
                title="发布新帖"
              >
                <IconPlus size={14} />
                <span>发帖</span>
              </button>
            </div>

            <div class="nsb-level-progress-box" onClick={() => onOpenAssets('progress')} role="button" tabIndex={0}>
              <div class="nsb-level-progress-head">
                <span>等级进度</span>
                <span class="ns-num">
                  {levelInfo.remainingToNext > 0
                    ? `距 Lv${levelInfo.nextLevel} 差 ${levelInfo.remainingToNext.toLocaleString()}`
                    : `Lv${levelInfo.displayLevel} 满级`}
                </span>
              </div>
              <div class="nsb-progress-track">
                <div
                  class="nsb-progress-fill"
                  style={{ width: `${Math.min(100, Math.max(4, levelInfo.barPct))}%` }}
                />
              </div>
            </div>

            <div class="nsb-asset-grid">
              <button
                type="button"
                class="nsb-asset-cell"
                onClick={() => onOpenAssets('credit')}
                title="查看鸡腿收支账簿"
              >
                <span class="nsb-asset-label">鸡腿</span>
                <span class="nsb-asset-val ns-num">{user.coin.toLocaleString()}</span>
              </button>
              <button
                type="button"
                class="nsb-asset-cell"
                onClick={() => onOpenAssets('stardust')}
                title="查看星辰流水"
              >
                <span class="nsb-asset-label">星辰</span>
                <span class="nsb-asset-val ns-num">{user.stardust.toLocaleString()}</span>
              </button>
              <button
                type="button"
                class="nsb-asset-cell"
                onClick={() => onOpenTransfer()}
                title="给社区成员转账星辰"
              >
                <span class="nsb-asset-label">快捷操作</span>
                <span class="nsb-asset-action">
                  <IconExchange size={13} /> 转账
                </span>
              </button>
            </div>

            {progress && (
              <div class="nsb-quota-strip" onClick={() => onOpenAssets('progress')} role="button" tabIndex={0}>
                <div class="nsb-quota-item">
                  <span>今日发帖</span>
                  <strong class="ns-num">
                    {progress.postBonusCount}/{progress.maxPostBonusCount}
                  </strong>
                </div>
                <div class="nsb-quota-item">
                  <span>回复奖励</span>
                  <strong class="ns-num">
                    {progress.commentBonusCount}/{progress.maxCommentBonusCount}
                  </strong>
                </div>
                <div class="nsb-quota-item">
                  <span>免费投喂</span>
                  <strong class="ns-num">
                    {progress.freeLikeUsed}/{progress.maxFreeLike}
                  </strong>
                </div>
              </div>
            )}

            <div class="nsb-checkin-bar">
              {checkedInToday ? (
                <button
                  type="button"
                  class="nsb-checkin-status-btn"
                  onClick={() => onOpenAssets('board')}
                >
                  <IconCheck size={14} />
                  <span>今日已签到</span>
                  <span class="nsb-checkin-board-link">看签到榜</span>
                </button>
              ) : (
                <div class="nsb-checkin-actions">
                  <button
                    type="button"
                    class="nsb-checkin-btn is-primary"
                    disabled={checkingIn}
                    onClick={() => handleCheckIn(true)}
                  >
                    <IconDrumstick size={14} />
                    <span>{checkingIn ? '签到中...' : '试试手气'}</span>
                  </button>
                  <button
                    type="button"
                    class="nsb-checkin-btn"
                    disabled={checkingIn}
                    onClick={() => handleCheckIn(false)}
                  >
                    固定 +5
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          <div class="nsb-guest-card">
            <div class="nsb-guest-title">欢迎来到 NodeSeek</div>
            <p class="nsb-guest-desc">
              主机测评、VPS 交易、网络折腾与开发者交流社区。登录后即可签到领鸡腿、发帖互动与接收私信。
            </p>
            <div class="nsb-guest-actions">
              <a href="/signIn.html" class="nsb-checkin-btn is-primary">登录账号</a>
              <a href="/register.html" class="nsb-checkin-btn">立即注册</a>
            </div>
          </div>
        )}
      </section>

      {/* 2. Live Hot Trends Widget */}
      <section class="nsb-widget-card">
        <div class="nsb-widget-head">
          <div class="nsb-widget-title">
            <IconFlame size={15} class="nsb-widget-ico is-hot" />
            <span>实时热议</span>
          </div>
          <button
            type="button"
            class="nsb-widget-more"
            onClick={() => onSelectCategory('hot')}
          >
            完整榜单
          </button>
        </div>

        {hotWidgetList.length > 0 ? (
          <ol class="nsb-hot-list">
            {hotWidgetList.map((item, idx) => (
              <li key={item.postId} class="nsb-hot-item">
                <a
                  href={`/post-${item.postId}-1`}
                  class="nsb-hot-link"
                  onMouseEnter={() => prefetchPostPage(item.postId)}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    onOpenPost(item.postId, item.title);
                  }}
                >
                  <span class={`nsb-hot-rank ns-num${idx < 3 ? ` is-top-${idx + 1}` : ''}`}>
                    {idx + 1}
                  </span>
                  <span class="nsb-hot-body">
                    <span class="nsb-hot-title">{item.title}</span>
                    <span class="nsb-hot-meta ns-num">
                      {item.categoryName && <span>{item.categoryName}</span>}
                      <span>{item.comments} 回复</span>
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ol>
        ) : (
          <div class="nsb-widget-empty">热议榜单加载中...</div>
        )}
      </section>

      {/* 3. Recent Reads Widget */}
      {recentReads.length > 0 && (
        <section class="nsb-widget-card">
          <div class="nsb-widget-head">
            <div class="nsb-widget-title">
              <IconHistory size={15} class="nsb-widget-ico" />
              <span>最近浏览</span>
            </div>
            <button type="button" class="nsb-widget-more" onClick={onClearHistory}>
              清空
            </button>
          </div>
          <ul class="nsb-recent-list">
            {recentReads.map((item) => (
              <li key={item.postId} class="nsb-recent-item">
                <a
                  href={`/post-${item.postId}-1`}
                  class="nsb-recent-link"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    onOpenPost(item.postId, item.title);
                  }}
                >
                  <span class="nsb-recent-title">{item.title}</span>
                  <span class="nsb-recent-meta">
                    {item.authorName} · {formatRelativeTime(new Date(item.visitedAt).toISOString())}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 4. Quick Tools Widget */}
      <section class="nsb-widget-card nsb-tools-card">
        <div class="nsb-widget-head">
          <div class="nsb-widget-title">
            <IconSparkles size={14} class="nsb-widget-ico" />
            <span>快捷入口</span>
          </div>
        </div>
        <div class="nsb-tools-grid">
          <button
            type="button"
            class="nsb-tool-chip"
            onClick={() => onSelectCategory('lottery')}
          >
            <IconGift size={13} /> 抽奖聚合
          </button>
          <button
            type="button"
            class="nsb-tool-chip"
            onClick={() => onOpenAssets('board')}
          >
            <IconTrophy size={13} /> 今日签到榜
          </button>
          <a href="/lucky" class="nsb-tool-chip">
            官方开奖 <IconExternal size={11} />
          </a>
          <a href="/invite" class="nsb-tool-chip">
            邀请好友 <IconExternal size={11} />
          </a>
        </div>
      </section>
    </aside>
  );
}
