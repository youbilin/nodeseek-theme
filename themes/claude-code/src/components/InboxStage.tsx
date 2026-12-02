import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { StickerPicker } from '@ns-shared/components/StickerPicker';
import { bindStickerImageFallbacks } from '@ns-shared/utils/rich-render';
import type {
  AppleUiSettings,
  NsDirectMessage,
  NsMessageSummary,
  NsNotificationItem,
  NsUnreadCounts,
  NsUser,
} from '@ns-shared/types/nodeseek';
import {
  apiAtMeList,
  apiMarkAllRead,
  apiMarkMessagesRead,
  apiMarkOneRead,
  apiMessageList,
  apiMessagesWith,
  apiReplyToMeList,
  apiSendMessage,
  formatRelativeTime,
  renderBasicMarkdown,
} from '@ns-shared/services/nodeseek-api';
import { IconCheck, IconRefresh, IconSend, IconSmile } from './Icons';

export interface InboxStageProps {
  user: NsUser | null;
  settings: AppleUiSettings;
  initialTab: 'reply' | 'atMe' | 'message';
  initialPeerUid: number | null;
  unreadCounts: NsUnreadCounts;
  onUpdateSettings: (patch: Partial<AppleUiSettings>) => void;
  onDecrementUnread: (channel: 'reply' | 'atMe' | 'message', delta?: number) => void;
  onClearChannelUnread: (channel: 'reply' | 'atMe' | 'message') => void;
  onRefreshUnread: () => Promise<void>;
  onOpenPostFloor: (postId: number, floor?: number, title?: string) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error') => void;
}

export function InboxStage(props: InboxStageProps) {
  const {
    user,
    settings,
    initialTab,
    initialPeerUid,
    unreadCounts,
    onUpdateSettings,
    onDecrementUnread,
    onClearChannelUnread,
    onRefreshUnread,
    onOpenPostFloor,
    onToast,
  } = props;

  const [tab, setTab] = useState<'reply' | 'atMe' | 'message'>(initialTab);
  const [replies, setReplies] = useState<NsNotificationItem[]>([]);
  const [mentions, setMentions] = useState<NsNotificationItem[]>([]);
  const [peers, setPeers] = useState<NsMessageSummary[]>([]);
  const [peerUid, setPeerUid] = useState<number | null>(initialPeerUid);
  const [peerName, setPeerName] = useState('');
  const [messages, setMessages] = useState<NsDirectMessage[]>([]);
  const [dmInput, setDmInput] = useState('');
  const [showStickers, setShowStickers] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const dmMessagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (tab !== 'message') return;
    bindStickerImageFallbacks(dmMessagesRef.current, '.ns-claude-code-dm-bubble img');
  }, [tab, peerUid, messages]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialPeerUid) {
      setTab('message');
      setPeerUid(initialPeerUid);
    }
  }, [initialPeerUid]);

  const loadTab = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      if (tab === 'reply') setReplies(await apiReplyToMeList());
      else if (tab === 'atMe') setMentions(await apiAtMeList());
      else setPeers(await apiMessageList());
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加载消息失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [tab, user, onToast]);

  useEffect(() => {
    void loadTab();
  }, [loadTab]);

  // Load direct message conversation & mark unread messages as read using exact backend schema
  useEffect(() => {
    if (!user || tab !== 'message' || !peerUid) return;
    let active = true;
    void apiMessagesWith(peerUid)
      .then(async (res) => {
        if (!active) return;
        setMessages(res.msgArray);
        if (res.talkTo?.member_name) setPeerName(res.talkTo.member_name);
        const unreadIds = res.msgArray
          .filter((m) => m.viewed === 0 && m.receiver_id === user.member_id && typeof m.id === 'number')
          .map((m) => m.id!);
        if (unreadIds.length > 0) {
          onDecrementUnread('message', unreadIds.length);
          await apiMarkMessagesRead(unreadIds);
          setPeers((prev) =>
            prev.map((p) =>
              p.sender_id === peerUid || p.receiver_id === peerUid ? { ...p, viewed: 1 } : p
            )
          );
          void onRefreshUnread();
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, tab, peerUid, onDecrementUnread, onRefreshUnread]);

  const handleOpenNotif = async (item: NsNotificationItem, kind: 'reply' | 'atMe') => {
    if (item.viewed === 0) {
      const apiChannel = kind === 'atMe' ? 'at-me' : 'reply-to-me';
      onDecrementUnread(kind, 1);
      if (kind === 'reply') {
        setReplies((prev) => prev.map((r) => (r.id === item.id ? { ...r, viewed: 1 } : r)));
      } else {
        setMentions((prev) => prev.map((r) => (r.id === item.id ? { ...r, viewed: 1 } : r)));
      }
      await apiMarkOneRead(apiChannel, item.id);
      void onRefreshUnread();
    }
    onOpenPostFloor(item.post_id, item.floor_id, item.title);
  };

  const handleMarkAll = async () => {
    const channel = tab === 'reply' ? 'reply-to-me' : tab === 'atMe' ? 'at-me' : 'message';
    onClearChannelUnread(tab);
    const ok = await apiMarkAllRead(channel).catch(() => false);
    if (ok) {
      if (tab === 'reply') setReplies((prev) => prev.map((r) => ({ ...r, viewed: 1 })));
      if (tab === 'atMe') setMentions((prev) => prev.map((r) => ({ ...r, viewed: 1 })));
      if (tab === 'message') setPeers((prev) => prev.map((p) => ({ ...p, viewed: 1 })));
      onToast('已全部标记已读', 'success');
      void onRefreshUnread();
    }
  };

  const handleSendDm = async () => {
    const content = dmInput.trim();
    if (!content || !peerUid || !user || sending) return;
    setSending(true);
    try {
      const res = await apiSendMessage(peerUid, content, true);
      if (res.success) {
        setDmInput('');
        setMessages((prev) => [
          ...prev,
          {
            sender_id: user.member_id,
            receiver_id: peerUid,
            content,
            created_at: new Date().toISOString(),
            viewed: 1,
          },
        ]);
      } else {
        onToast(res.message || '私信发送失败', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '私信发送失败', 'error');
    } finally {
      setSending(false);
    }
  };

  if (!user) {
    return (
      <div className="ns-claude-code-state">
        <div className="ns-claude-code-state-title">请先登录查看收件箱与私信</div>
        <a href="/signIn.html" className="ns-claude-code-btn is-primary is-sm">
          前往登录
        </a>
      </div>
    );
  }

  const list = tab === 'reply' ? replies : mentions;

  return (
    <section className="ns-claude-code-inbox-wrap">
      <div className="ns-claude-code-inbox-head">
        <div className="ns-claude-code-launcher-pills">
          <button
            type="button"
            className={`ns-claude-code-pill${tab === 'reply' ? ' is-active' : ''}`}
            onClick={() => setTab('reply')}
          >
            回复我的{unreadCounts.reply > 0 ? ` (${unreadCounts.reply})` : ''}
          </button>
          <button
            type="button"
            className={`ns-claude-code-pill${tab === 'atMe' ? ' is-active' : ''}`}
            onClick={() => setTab('atMe')}
          >
            @提到我{unreadCounts.atMe > 0 ? ` (${unreadCounts.atMe})` : ''}
          </button>
          <button
            type="button"
            className={`ns-claude-code-pill${tab === 'message' ? ' is-active' : ''}`}
            onClick={() => setTab('message')}
          >
            私信会话{unreadCounts.message > 0 ? ` (${unreadCounts.message})` : ''}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="ns-claude-code-btn is-sm" onClick={() => void handleMarkAll()}>
            <IconCheck size={13} />
            <span>本频道全标已读</span>
          </button>
          <button type="button" className="ns-claude-code-btn is-ghost is-icon" onClick={() => void loadTab()}>
            <IconRefresh size={14} />
          </button>
        </div>
      </div>

      {tab !== 'message' ? (
        loading && list.length === 0 ? (
          <div className="ns-claude-code-state">正在同步通知…</div>
        ) : list.length === 0 ? (
          <div className="ns-claude-code-state">暂无通知记录</div>
        ) : (
          <div>
            {list.map((item) => (
              <div
                key={item.id}
                className={`ns-claude-code-notif-item${item.viewed === 0 ? ' is-unread' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => void handleOpenNotif(item, tab)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleOpenNotif(item, tab);
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 4 }}>{item.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--cc-ink-2)' }}>
                    <strong>{item.commenter_name}</strong> · #{item.floor_id}F ·{' '}
                    {formatRelativeTime(item.created_at)}
                  </div>
                </div>
                {item.viewed === 0 && <span className="ns-claude-code-tag is-award">未读</span>}
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="ns-claude-code-dm-grid">
          <div className="ns-claude-code-dm-peers">
            {peers.length === 0 ? (
              <div className="ns-claude-code-sessions-empty">暂无私信联系人</div>
            ) : (
              peers.map((p) => {
                const otherUid = p.sender_id === user.member_id ? p.receiver_id : p.sender_id;
                const otherName = p.sender_id === user.member_id ? p.receiver_name : p.sender_name;
                const unread = p.viewed === 0 && p.receiver_id === user.member_id;
                return (
                  <button
                    key={otherUid}
                    type="button"
                    className={`ns-claude-code-dm-peer${peerUid === otherUid ? ' is-active' : ''}`}
                    onClick={() => {
                      setPeerUid(otherUid);
                      setPeerName(otherName);
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: 13 }}>{otherName}</strong>
                      {unread && <span className="ns-claude-code-unread-dot">新</span>}
                    </div>
                    <span
                      style={{
                        fontSize: 11.5,
                        color: 'var(--cc-ink-3)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {p.content}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="ns-claude-code-dm-chat">
            {!peerUid ? (
              <div className="ns-claude-code-state">从左侧选择一位联系人开始私信对话</div>
            ) : (
              <>
                <div className="ns-claude-code-modal-head">
                  <strong>{peerName || `UID ${peerUid}`}</strong>
                </div>
                <div ref={dmMessagesRef} className="ns-claude-code-dm-messages">
                  {messages.map((m, idx) => {
                    const isMe = m.sender_id === user.member_id;
                    return (
                      <div
                        key={m.id ?? idx}
                        className={`ns-claude-code-dm-bubble${isMe ? ' is-me' : ''}`}
                      >
                        <div
                          className="ns-prose"
                          dangerouslySetInnerHTML={{ __html: renderBasicMarkdown(m.content) }}
                        />
                        <div style={{ fontSize: 10.5, color: 'var(--cc-ink-3)', marginTop: 4 }}>
                          {formatRelativeTime(m.created_at)}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="ns-claude-code-dm-compose" style={{ position: 'relative' }}>
                  {showStickers && (
                    <StickerPicker
                      settings={settings}
                      variant="popover"
                      popoverAlign="left"
                      onSelect={(md) => setDmInput((prev) => `${prev}${md}`)}
                      onSaveNodeImageKey={(key) => onUpdateSettings({ nodeImageApiKey: key })}
                      onToast={(msg, tone) =>
                        onToast(msg, tone === 'warning' ? 'default' : tone)
                      }
                      onClose={() => setShowStickers(false)}
                    />
                  )}
                  <button
                    type="button"
                    className={`ns-claude-code-btn is-ghost is-icon${showStickers ? ' is-active' : ''}`}
                    title="表情包（官方 / 主题 / 自定义）"
                    onClick={() => setShowStickers((v) => !v)}
                  >
                    <IconSmile size={15} />
                  </button>
                  <input
                    type="text"
                    className="ns-claude-code-input"
                    value={dmInput}
                    placeholder="输入私信内容，回车发送…"
                    onInput={(e) => setDmInput((e.target as HTMLInputElement).value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendDm();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="ns-claude-code-send-btn"
                    disabled={sending || !dmInput.trim()}
                    onClick={() => void handleSendDm()}
                  >
                    <IconSend size={13} />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
