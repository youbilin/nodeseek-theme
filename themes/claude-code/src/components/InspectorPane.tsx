import { useEffect, useRef, useState } from 'preact/hooks';
import type {
  AppleUiSettings,
  NsPostDetail,
  NsSpaceCollectionItem,
  NsSpaceCommentItem,
  NsSpaceDiscussionItem,
  NsSpaceProfile,
  NsUser,
  ReportRenderSize,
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
import {
  REPORT_RENDER_SIZE_OPTIONS,
  applyReportAnsiSizing,
} from '@ns-shared/utils/report-tabs';
import { enhanceRichProse } from '@ns-shared/utils/rich-render';
import type { ArtifactDeck } from '../hooks/useArtifactDeck';
import type { InspectorTab } from '../hooks/usePaneLayout';
import { VoteCard } from './VoteCard';
import { IconClose, IconCopy, IconExternal, IconInbox } from './Icons';

export interface ArtifactSelection {
  kind: 'report' | 'code';
  index: number;
}

export interface InspectorPaneProps {
  open: boolean;
  tab: InspectorTab;
  post: NsPostDetail | null;
  deck: ArtifactDeck;
  selection: ArtifactSelection;
  peekUid: number | null;
  currentUser: NsUser | null;
  settings: AppleUiSettings;
  onSelectTab: (tab: InspectorTab) => void;
  onSelectArtifact: (sel: ArtifactSelection) => void;
  onClose: () => void;
  onJumpFloor: (floor: number) => void;
  onOpenPostById: (postId: number, title?: string) => void;
  onStartDm: (uid: number) => void;
  onOpenImage: (src: string) => void;
  onChangeReportSize: (size: ReportRenderSize) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error') => void;
}

export function InspectorPane(props: InspectorPaneProps) {
  const {
    open,
    tab,
    post,
    deck,
    selection,
    peekUid,
    currentUser,
    settings,
    onSelectTab,
    onSelectArtifact,
    onClose,
    onJumpFloor,
    onOpenPostById,
    onStartDm,
    onOpenImage,
    onChangeReportSize,
    onToast,
  } = props;

  const reportHostRef = useRef<HTMLDivElement>(null);
  const [activeReportSubTab, setActiveReportSubTab] = useState(0);

  // Side Peek User Space state
  const [profile, setProfile] = useState<NsSpaceProfile | null>(() =>
    peekUid ? peekCachedUserInfo(peekUid) : null
  );
  const [spaceTab, setSpaceTab] = useState<SpaceTab>('discussions');
  const [discussions, setDiscussions] = useState<NsSpaceDiscussionItem[]>([]);
  const [userComments, setUserComments] = useState<NsSpaceCommentItem[]>([]);
  const [collections, setCollections] = useState<NsSpaceCollectionItem[]>([]);
  const [spaceLoading, setSpaceLoading] = useState(false);

  useEffect(() => {
    setActiveReportSubTab(0);
  }, [post?.postId, selection.kind, selection.index]);

  // Enhance ANSI / images inside the right Artifact viewer
  const activeGroup =
    selection.kind === 'report' ? deck.reportGroups[selection.index] || deck.reportGroups[0] || null : null;
  const activeTabItem = activeGroup ? activeGroup.tabs[activeReportSubTab] || activeGroup.tabs[0] : null;
  const activeCode =
    selection.kind === 'code' ? deck.codeArtifacts[selection.index] || deck.codeArtifacts[0] || null : null;

  useEffect(() => {
    const el = reportHostRef.current;
    if (!open || tab !== 'artifact' || !el || !activeTabItem) return;
    enhanceRichProse(el, {
      autoFoldLongCode: false,
      reportRenderSize: settings.reportRenderSize,
      onToast,
    });
    requestAnimationFrame(() => applyReportAnsiSizing(el, settings.reportRenderSize));
  }, [open, tab, activeTabItem, settings.reportRenderSize, onToast]);

  // Load Side Peek user profile & reset stale tabs when switching target user
  useEffect(() => {
    if (!open || tab !== 'peek' || !peekUid) return;
    let active = true;
    const warm = peekCachedUserInfo(peekUid);
    setProfile(warm);
    setDiscussions([]);
    setUserComments([]);
    setCollections([]);
    if (!currentUser || peekUid !== currentUser.member_id) {
      setSpaceTab((prev) => (prev === 'collections' ? 'discussions' : prev));
    }
    setSpaceLoading(!warm);
    void apiUserInfo(peekUid)
      .then((info) => {
        if (active && info) setProfile(info);
      })
      .finally(() => {
        if (active) setSpaceLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, tab, peekUid, currentUser?.member_id]);

  useEffect(() => {
    if (!open || tab !== 'peek' || !peekUid) return;
    let active = true;
    if (spaceTab === 'discussions') {
      void apiUserDiscussions(peekUid, 1).then((list) => {
        if (active) setDiscussions(list);
      });
    } else if (spaceTab === 'comments') {
      void apiUserComments(peekUid, 1).then((list) => {
        if (active) setUserComments(list);
      });
    } else if (currentUser && peekUid === currentUser.member_id) {
      void apiUserCollections(1).then((list) => {
        if (active) setCollections(list);
      });
    }
    return () => {
      active = false;
    };
  }, [open, tab, peekUid, spaceTab, currentUser]);

  const handleToggleFollow = async () => {
    if (!profile || !currentUser) return onToast('请先登录', 'error');
    const next = !profile.followed;
    setProfile({ ...profile, followed: next });
    const res = await apiToggleFollow(profile.member_id, Boolean(profile.followed)).catch(() => ({
      success: false,
      message: '操作失败',
    }));
    if (res.success) onToast(next ? '已关注' : '已取消关注', 'success');
    else {
      setProfile({ ...profile, followed: !next });
      onToast(res.message || '操作失败', 'error');
    }
  };

  const copyText = async (txt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      onToast(`${label}已复制`, 'success');
    } catch {
      onToast('复制失败', 'error');
    }
  };

  const profileLv = profile
    ? computeLevelInfo(profile.coin, profile.rank, settings.extendedLevelEnabled)
    : null;
  const profileJoinDays = profile
    ? computeJoinDays(profile.created_at || profile.created_at_str)
    : null;
  const profileJoinDate = profile
    ? formatJoinDate(profile.created_at || profile.created_at_str)
    : null;

  return (
    <aside className={`ns-claude-code-inspector${open ? '' : ' is-closed'}`} aria-label="右侧 Artifact 与上下文面板">
      <div className="ns-claude-code-inspector-inner">
        <div className="ns-claude-code-inspector-head">
        <div className="ns-claude-code-inspector-tabs">
          <button
            type="button"
            className={`ns-claude-code-inspector-tab${tab === 'artifact' ? ' is-active' : ''}`}
            onClick={() => onSelectTab('artifact')}
          >
            Artifact{deck.totalCount > 0 ? ` (${deck.totalCount})` : ''}
          </button>
          <button
            type="button"
            className={`ns-claude-code-inspector-tab${tab === 'context' ? ' is-active' : ''}`}
            onClick={() => onSelectTab('context')}
          >
            大纲
          </button>
          <button
            type="button"
            className={`ns-claude-code-inspector-tab${tab === 'peek' ? ' is-active' : ''}`}
            onClick={() => onSelectTab('peek')}
          >
            侧窥
          </button>
        </div>

        <button
          type="button"
          className="ns-claude-code-btn is-ghost is-icon"
          title="收起右侧面板"
          aria-label="收起右侧面板"
          onClick={onClose}
        >
          <IconClose size={14} />
        </button>
      </div>

      <div className="ns-claude-code-inspector-body">
        {/* TAB 1: Artifacts (ANSI Terminal / Magic Tabs / Code) */}
        {tab === 'artifact' && (
          <>
            {deck.totalCount === 0 ? (
              <div className="ns-claude-code-state">
                <div className="ns-claude-code-state-title">当前会话暂无 Artifact</div>
                <p>当帖子包含 NodeQuality / IPQuality / ANSI 终端报告或长代码块时，会自动提取到这里以便对照阅读。</p>
              </div>
            ) : (
              <>
                {/* Artifact switcher pills */}
                <div className="ns-claude-code-artifact-toolbar">
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {deck.reportGroups.map((g) => {
                      const active = selection.kind === 'report' && selection.index === g.groupIndex;
                      return (
                        <button
                          key={`rg-${g.groupIndex}`}
                          type="button"
                          className={`ns-claude-code-cat-chip${active ? ' is-active' : ''}`}
                          onClick={() => onSelectArtifact({ kind: 'report', index: g.groupIndex })}
                        >
                          {g.kindLabel}
                        </button>
                      );
                    })}
                    {deck.codeArtifacts.map((c, idx) => {
                      const active = selection.kind === 'code' && selection.index === idx;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          className={`ns-claude-code-cat-chip${active ? ' is-active' : ''}`}
                          onClick={() => onSelectArtifact({ kind: 'code', index: idx })}
                        >
                          #{c.floorIndex} {c.language}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeGroup && activeTabItem && (
                  <>
                    <div className="ns-claude-code-artifact-toolbar">
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {activeGroup.tabs.map((t, i) => (
                          <button
                            key={t.index}
                            type="button"
                            className={`ns-claude-code-pill${i === activeReportSubTab ? ' is-active' : ''}`}
                            onClick={() => setActiveReportSubTab(i)}
                          >
                            {t.title}
                          </button>
                        ))}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <select
                          className="ns-claude-code-select"
                          style={{ width: 'auto', height: 26, padding: '0 8px', fontSize: 11.5 }}
                          value={settings.reportRenderSize}
                          onChange={(e) =>
                            onChangeReportSize((e.target as HTMLSelectElement).value as ReportRenderSize)
                          }
                        >
                          {REPORT_RENDER_SIZE_OPTIONS.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.shortLabel}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="ns-claude-code-btn is-sm"
                          onClick={() => void copyText(activeTabItem.plainText, '报告文本')}
                        >
                          <IconCopy size={12} />
                          <span>复制</span>
                        </button>
                      </div>
                    </div>

                    {activeGroup.externalLinks.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                        {activeGroup.externalLinks.map((lk) => (
                          <a
                            key={lk.url}
                            href={lk.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ns-claude-code-btn is-sm"
                          >
                            <span>{lk.label}</span>
                            <IconExternal size={11} />
                          </a>
                        ))}
                      </div>
                    )}

                    <div
                      ref={reportHostRef}
                      className="ns-prose"
                      onClick={(e) => {
                        const target = e.target as HTMLElement | null;
                        if (target?.tagName === 'IMG') {
                          onOpenImage((target as HTMLImageElement).src);
                        }
                      }}
                      dangerouslySetInnerHTML={{ __html: activeTabItem.html }}
                    />
                  </>
                )}

                {activeCode && (
                  <>
                    <div className="ns-claude-code-artifact-toolbar">
                      <span className="ns-claude-code-tag">
                        #{activeCode.floorIndex}F · {activeCode.language} · {activeCode.lines} 行
                      </span>
                      <button
                        type="button"
                        className="ns-claude-code-btn is-sm"
                        onClick={() => void copyText(activeCode.code, '代码块')}
                      >
                        <IconCopy size={12} />
                        <span>复制代码</span>
                      </button>
                    </div>
                    <div className="ns-prose">
                      <pre>
                        <code>{activeCode.code}</code>
                      </pre>
                    </div>
                  </>
                )}
              </>
            )}
          </>
        )}

        {/* TAB 2: Thread Context & Outline */}
        {tab === 'context' && (
          <>
            {!post ? (
              <div className="ns-claude-code-state">
                <div className="ns-claude-code-state-title">未打开帖子会话</div>
                <p>打开任意讨论后，这里会汇总关键楼层大纲、投票与外部链接。</p>
              </div>
            ) : (
              <>
                <div className="ns-claude-code-stat-grid">
                  <div className="ns-claude-code-stat-box">
                    <div className="ns-claude-code-stat-val">{post.views}</div>
                    <div className="ns-claude-code-stat-lbl">浏览</div>
                  </div>
                  <div className="ns-claude-code-stat-box">
                    <div className="ns-claude-code-stat-val">{post.collectionCount}</div>
                    <div className="ns-claude-code-stat-lbl">收藏</div>
                  </div>
                  <div className="ns-claude-code-stat-box">
                    <div className="ns-claude-code-stat-val">{post.postPageCount}p</div>
                    <div className="ns-claude-code-stat-lbl">总页数</div>
                  </div>
                </div>

                {post.voteIds?.map((vid) => (
                  <VoteCard key={vid} voteId={vid} onToast={onToast} />
                ))}

                {deck.outline.length > 0 && (
                  <div style={{ marginTop: 14 }}>
                    <div className="ns-claude-code-label">精选与楼主动态 ({deck.outline.length})</div>
                    {deck.outline.map((entry) => (
                      <button
                        key={entry.commentId}
                        type="button"
                        className="ns-claude-code-outline-item"
                        onClick={() => onJumpFloor(entry.floorIndex)}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                            <span className="ns-claude-code-tag is-award">{entry.tag}</span>
                            <strong>{entry.authorName}</strong>
                            <span className="ns-claude-code-floor-num">#{entry.floorIndex}F</span>
                          </div>
                          <div style={{ color: 'var(--cc-ink-2)', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {entry.snippet || '（富媒体内容）'}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {deck.links.length > 0 && (
                  <div style={{ marginTop: 16 }}>
                    <div className="ns-claude-code-label">帖内链接 ({deck.links.length})</div>
                    {deck.links.map((lk) => (
                      <a
                        key={lk.url}
                        href={lk.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ns-claude-code-outline-item"
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {lk.label}
                        </span>
                        <span className="ns-claude-code-floor-num">#{lk.floorIndex}F</span>
                      </a>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* TAB 3: Side Peek User Space (Never leaves current post!) */}
        {tab === 'peek' && (
          <>
            {!peekUid ? (
              <div className="ns-claude-code-state">
                <div className="ns-claude-code-state-title">Side Peek 侧窥</div>
                <p>点击任意用户名或头像，即可在此并排查阅坛友资料、发帖与发起私信，无需离开当前帖子。</p>
              </div>
            ) : spaceLoading && !profile ? (
              <div className="ns-claude-code-state">正在读取用户资料…</div>
            ) : profile ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                  <img
                    src={`/avatar/${profile.member_id}.png`}
                    alt={profile.member_name}
                    className="ns-claude-code-avatar is-lg"
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 16 }}>{profile.member_name}</strong>
                      {(profileLv || profileJoinDays) && (
                        <span className={`ns-badge-pair${profileLv && profileJoinDays ? ' has-days' : ''}`}>
                          {profileLv && (
                            <span
                              className={`ns-claude-code-lv is-profile${profileLv.isExtended ? ' is-ext' : ''}`}
                              data-ns-lv-tier={resolveLevelTier(profileLv.displayLevel)}
                              data-ns-ext-lv-tier={resolveLevelTier(profileLv.displayLevel)}
                              title={formatLevelTooltip(profileLv)}
                            >
                              Lv{profileLv.displayLevel}
                            </span>
                          )}
                          {profileJoinDays && (
                            <span
                              className={`ns-join-days-tag is-profile${!profileLv ? ' is-standalone' : ''}`}
                              data-ns-days-tier={resolveDaysTier(profileJoinDays)}
                              data-ns-ext-days-tier={resolveDaysTier(profileJoinDays)}
                              title={formatJoinDaysTooltip(profileJoinDays, profileJoinDate)}
                            >
                              {profileJoinDays}天
                            </span>
                          )}
                        </span>
                      )}
                      <button
                        type="button"
                        className="ns-ruling-trigger-btn is-profile"
                        title={`查看 ${profile.member_name} 的管理记录`}
                        onClick={() => openUserRulingModal({ uid: profile.member_id, name: profile.member_name })}
                      >
                        管理记录
                      </button>
                    </div>
                    <div className="ns-claude-code-feed-sub" style={{ marginTop: 3 }}>
                      UID {profile.member_id}
                      {profile.created_at_str ? ` · 加入 ${profile.created_at_str}` : ''}
                    </div>
                  </div>
                </div>

                {profile.bio && (
                  <p style={{ fontSize: 13, color: 'var(--cc-ink-2)', margin: '0 0 12px', lineHeight: 1.55 }}>
                    {profile.bio}
                  </p>
                )}

                <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                  {currentUser && currentUser.member_id !== profile.member_id && (
                    <>
                      <button
                        type="button"
                        className={`ns-claude-code-btn is-sm${profile.followed ? '' : ' is-primary'}`}
                        onClick={() => void handleToggleFollow()}
                      >
                        {profile.followed ? '已关注' : '+ 关注'}
                      </button>
                      <button
                        type="button"
                        className="ns-claude-code-btn is-sm"
                        onClick={() => onStartDm(profile.member_id)}
                      >
                        <IconInbox size={13} />
                        <span>发私信</span>
                      </button>
                    </>
                  )}
                  <a
                    href={`/space/${profile.member_id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ns-claude-code-btn is-ghost is-sm"
                  >
                    <span>主页</span>
                    <IconExternal size={12} />
                  </a>
                </div>

                <div className="ns-claude-code-stat-grid">
                  <div className="ns-claude-code-stat-box">
                    <div className="ns-claude-code-stat-val">{profile.coin ?? '-'}</div>
                    <div className="ns-claude-code-stat-lbl">鸡腿</div>
                  </div>
                  <div className="ns-claude-code-stat-box">
                    <div className="ns-claude-code-stat-val">{profile.stardust ?? '-'}</div>
                    <div className="ns-claude-code-stat-lbl">星辰</div>
                  </div>
                  <div className="ns-claude-code-stat-box">
                    <div className="ns-claude-code-stat-val">{profile.nPost ?? '-'}</div>
                    <div className="ns-claude-code-stat-lbl">主题帖</div>
                  </div>
                </div>

                {profile.readme && (
                  <div
                    className="ns-prose"
                    style={{
                      padding: 10,
                      marginBottom: 12,
                      borderRadius: 10,
                      border: '1px solid var(--cc-border)',
                      background: 'var(--cc-canvas)',
                      fontSize: 13,
                    }}
                    dangerouslySetInnerHTML={{ __html: renderBasicMarkdown(profile.readme) }}
                  />
                )}

                <div className="ns-claude-code-launcher-pills" style={{ marginBottom: 10 }}>
                  <button
                    type="button"
                    className={`ns-claude-code-pill${spaceTab === 'discussions' ? ' is-active' : ''}`}
                    onClick={() => setSpaceTab('discussions')}
                  >
                    主题帖
                  </button>
                  <button
                    type="button"
                    className={`ns-claude-code-pill${spaceTab === 'comments' ? ' is-active' : ''}`}
                    onClick={() => setSpaceTab('comments')}
                  >
                    回复
                  </button>
                  {currentUser && currentUser.member_id === profile.member_id && (
                    <button
                      type="button"
                      className={`ns-claude-code-pill${spaceTab === 'collections' ? ' is-active' : ''}`}
                      onClick={() => setSpaceTab('collections')}
                    >
                      收藏
                    </button>
                  )}
                </div>

                {spaceTab === 'discussions' &&
                  discussions.map((d) => (
                    <button
                      key={d.post_id}
                      type="button"
                      className="ns-claude-code-outline-item"
                      onClick={() => onOpenPostById(d.post_id, d.title)}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {d.title}
                      </span>
                      <span className="ns-claude-code-floor-num">
                        {formatRelativeTime(d.created_at)}
                      </span>
                    </button>
                  ))}

                {spaceTab === 'comments' &&
                  userComments.map((cm, idx) => (
                    <button
                      key={`${cm.post_id}-${cm.floor_id}-${idx}`}
                      type="button"
                      className="ns-claude-code-outline-item"
                      onClick={() => onOpenPostById(cm.post_id, cm.title)}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 550, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {cm.title}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--cc-ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          #{cm.floor_id}F · {cm.text}
                        </div>
                      </div>
                    </button>
                  ))}

                {spaceTab === 'collections' &&
                  collections.map((col) => (
                    <button
                      key={col.post_id}
                      type="button"
                      className="ns-claude-code-outline-item"
                      onClick={() => onOpenPostById(col.post_id, col.title)}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {col.title}
                      </span>
                    </button>
                  ))}
              </>
            ) : (
              <div className="ns-claude-code-state">未能读取该用户资料</div>
            )}
          </>
        )}
      </div>
      </div>
    </aside>
  );
}
