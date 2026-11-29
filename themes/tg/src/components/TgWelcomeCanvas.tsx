import { useEffect, useMemo, useState } from 'preact/hooks';
import type {
  AssetTab,
  MainViewKind,
  NsHotPostItem,
  NsRotateTopic,
  NsUser,
  ReadingHistoryItem,
  SpaceTab,
} from '@ns-shared/types/nodeseek';
import {
  hasCheckedInToday,
  markCheckedInToday,
  subscribeCheckinStatus,
} from '@ns-shared/services/storage';
import { apiAttendance, formatRelativeTime } from '@ns-shared/services/nodeseek-api';
import { computeLevelInfo } from '@ns-shared/utils/level';
import {
  IconCheck,
  IconDrumstick,
  IconEdit,
  IconFlame,
  IconHistory,
  IconPaperPlane,
  IconSearch,
  IconTrash,
  IconWallpaper,
} from './Icons';

export type TgWallpaperMode = 'pattern' | 'gradient' | 'solid';

interface TgWelcomeCanvasProps {
  user: NsUser | null;
  extendedLevelEnabled: boolean;
  wallpaper: TgWallpaperMode;
  hotItems: NsHotPostItem[];
  rotateTopics: NsRotateTopic[];
  readingHistory: ReadingHistoryItem[];
  onCycleWallpaper: () => void;
  onOpenNewPost: () => void;
  onOpenSpotlight: () => void;
  onOpenPost: (postId: number, title?: string) => void;
  onOpenSpace: (uid: number, tab?: SpaceTab) => void;
  onOpenAssets: (tab: AssetTab) => void;
  onOpenCommunity: (view: Exclude<MainViewKind, 'feed'>) => void;
  onSelectCategory: (key: string) => void;
  onClearHistory: () => void;
  onUpdateUser: (patch: Partial<NsUser>) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function TgWelcomeCanvas({
  user,
  extendedLevelEnabled,
  wallpaper,
  hotItems,
  rotateTopics,
  readingHistory,
  onCycleWallpaper,
  onOpenNewPost,
  onOpenSpotlight,
  onOpenPost,
  onOpenSpace,
  onOpenAssets,
  onSelectCategory,
  onClearHistory,
  onUpdateUser,
  onToast,
}: TgWelcomeCanvasProps) {
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkedInToday, setCheckedInToday] = useState(() => hasCheckedInToday(user?.member_id));

  useEffect(() => {
    const sync = () => setCheckedInToday(hasCheckedInToday(user?.member_id));
    sync();
    return subscribeCheckinStatus(sync);
  }, [user?.member_id]);

  const levelInfo = useMemo(
    () => (user ? computeLevelInfo(user.coin, user.rank, extendedLevelEnabled) : null),
    [user?.coin, user?.rank, extendedLevelEnabled]
  );

  const topTrending = useMemo(() => {
    if (hotItems.length > 0) {
      return hotItems.slice(0, 6).map((h) => ({
        postId: h.postId,
        title: h.title,
        authorName: h.authorName,
        authorUid: h.authorUid,
        comments: h.commentsCount,
        categoryName: h.categoryName,
      }));
    }
    return rotateTopics.slice(0, 6).map((r) => ({
      postId: r.postId,
      title: r.titleText,
      authorName: r.op?.name || '',
      authorUid: r.op?.uid || 0,
      comments: r.comments,
      categoryName: r.categoryWord,
    }));
  }, [hotItems, rotateTopics]);

  const handleCheckIn = async (random: boolean) => {
    if (!user || checkingIn || checkedInToday) return;
    setCheckingIn(true);
    try {
      const res = await apiAttendance(random);
      onToast(res.message || (res.success ? '签到成功' : '今天已经签到过了'), res.success ? 'success' : 'default');
      if (res.success || res.alreadyCheckedIn) {
        markCheckedInToday(user.member_id);
        setCheckedInToday(true);
      }
      if (typeof res.current === 'number') onUpdateUser({ coin: res.current });
      else if (res.success && typeof res.gain === 'number') onUpdateUser({ coin: user.coin + res.gain });
    } catch (e) {
      onToast(e instanceof Error ? e.message : '签到失败', 'error');
    } finally {
      setCheckingIn(false);
    }
  };

  return (
    <div class="tg-chat-canvas tg-welcome-canvas" data-wallpaper={wallpaper}>
      <div class="tg-welcome-top-actions">
        <button
          type="button"
          class="tg-service-pill is-clickable"
          onClick={onCycleWallpaper}
          title="切换聊天壁纸样式"
        >
          <IconWallpaper size={13} />
          <span>
            {wallpaper === 'pattern' ? '经典图案壁纸' : wallpaper === 'gradient' ? '柔和渐变' : '纯净单色'}
          </span>
        </button>
      </div>

      <div class="tg-welcome-center">
        {/* Authentic Telegram Empty Selection Pill */}
        <div class="tg-service-pill tg-welcome-hint">
          <IconPaperPlane size={14} />
          <span>选择左侧讨论或私信开始阅读</span>
        </div>

        {/* Compact Quick Hub Card (looks like a Telegram pinned bot / saved-messages card) */}
        <div class="tg-welcome-card">
          <div class="tg-welcome-card-head">
            <div class="tg-welcome-identity">
              {user ? (
                <img
                  src={`/avatar/${user.member_id}.png`}
                  alt={user.member_name}
                  class="tg-welcome-avatar"
                  onClick={() => onOpenSpace(user.member_id)}
                />
              ) : (
                <div class="tg-welcome-orb">
                  <IconPaperPlane size={20} />
                </div>
              )}
              <div>
                <div class="tg-welcome-title">
                  {user ? `欢迎回来，${user.member_name}` : 'NodeSeek TG 客户端'}
                </div>
                <div class="tg-welcome-sub ns-num">
                  {user && levelInfo ? (
                    <>
                      <button type="button" class="tg-inline-link" onClick={() => onOpenAssets('progress')}>
                        Lv{levelInfo.displayLevel}
                      </button>
                      <span>·</span>
                      <button type="button" class="tg-inline-link" onClick={() => onOpenAssets('credit')}>
                        🍗 {user.coin.toLocaleString()}
                      </button>
                      <span>·</span>
                      <button type="button" class="tg-inline-link" onClick={() => onOpenAssets('stardust')}>
                        ✦ {user.stardust.toLocaleString()}
                      </button>
                    </>
                  ) : (
                    <span>Telegram 风格三栏社区客户端 · 零闪烁瞬时浏览</span>
                  )}
                </div>
              </div>
            </div>

            <div class="tg-welcome-quick-btns">
              {user && !checkedInToday && (
                <button
                  type="button"
                  class="tg-btn is-primary"
                  disabled={checkingIn}
                  onClick={() => void handleCheckIn(true)}
                  title="随机每日签到"
                >
                  <IconDrumstick size={14} />
                  <span>签到</span>
                </button>
              )}
              {user && checkedInToday && (
                <span class="tg-checked-tag">
                  <IconCheck size={13} /> 已签到
                </span>
              )}
              {user && (
                <button type="button" class="tg-btn" onClick={onOpenNewPost}>
                  <IconEdit size={14} />
                  <span>发新帖</span>
                </button>
              )}
              <button type="button" class="tg-btn" onClick={onOpenSpotlight}>
                <IconSearch size={14} />
                <span>搜索</span>
              </button>
            </div>
          </div>

          {/* Hot & Recent Two-Column Compact Digest */}
          {(topTrending.length > 0 || readingHistory.length > 0) && (
            <div class="tg-welcome-grid">
              {topTrending.length > 0 && (
                <div class="tg-welcome-col">
                  <div class="tg-welcome-col-head">
                    <span class="tg-welcome-col-title">
                      <IconFlame size={14} class="tg-ico-hot" /> 今日热议
                    </span>
                    <button
                      type="button"
                      class="tg-inline-link"
                      onClick={() => onSelectCategory('hot')}
                    >
                      全部榜单 →
                    </button>
                  </div>
                  <div class="tg-welcome-list">
                    {topTrending.map((item, idx) => (
                      <button
                        key={item.postId}
                        type="button"
                        class="tg-welcome-row"
                        onClick={() => onOpenPost(item.postId, item.title)}
                      >
                        <span class={`tg-welcome-rank ns-num${idx < 3 ? ` is-top-${idx + 1}` : ''}`}>
                          {idx + 1}
                        </span>
                        <span class="tg-welcome-row-title">{item.title}</span>
                        <span class="tg-welcome-row-meta ns-num">{item.comments}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {readingHistory.length > 0 && (
                <div class="tg-welcome-col">
                  <div class="tg-welcome-col-head">
                    <span class="tg-welcome-col-title">
                      <IconHistory size={14} /> 最近阅读
                    </span>
                    <button
                      type="button"
                      class="tg-inline-link is-muted"
                      onClick={() => {
                        if (confirm('清空最近阅读记录？')) onClearHistory();
                      }}
                    >
                      <IconTrash size={12} /> 清空
                    </button>
                  </div>
                  <div class="tg-welcome-list">
                    {readingHistory.slice(0, 6).map((h) => (
                      <button
                        key={h.postId}
                        type="button"
                        class="tg-welcome-row"
                        onClick={() => onOpenPost(h.postId, h.title)}
                      >
                        <span class="tg-welcome-row-cat">{h.categoryName || '讨论'}</span>
                        <span class="tg-welcome-row-title">{h.title}</span>
                        <span class="tg-welcome-row-meta ns-num">
                          {formatRelativeTime(new Date(h.visitedAt).toISOString())}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div class="tg-welcome-shortcuts">
            <span><kbd class="tg-kbd">⌘K</kbd> 搜索</span>
            <span><kbd class="tg-kbd">J</kbd>/<kbd class="tg-kbd">K</kbd> 切换讨论</span>
            <span><kbd class="tg-kbd">F</kbd> 帖内搜索</span>
            <span><kbd class="tg-kbd">W</kbd> 全屏专注</span>
            <span><kbd class="tg-kbd">R</kbd> 刷新</span>
          </div>
        </div>
      </div>
    </div>
  );
}
