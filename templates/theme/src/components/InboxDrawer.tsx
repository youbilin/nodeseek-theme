import { useEffect, useRef, useState } from 'preact/hooks';
import { StickerPicker } from '@ns-shared/components/StickerPicker';
import type {
  NsDirectMessage,
  NsMessageSummary,
  NsNotificationItem,
  NsUnreadCounts,
  NsUser,
  ThemeBaseSettings,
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
import { extractImagesFromDataTransfer, uploadToNodeImage } from '@ns-shared/services/nodeimage';

export interface InboxDrawerProps {
  open: boolean;
  initialTab?: 'reply' | 'atMe' | 'message';
  initialPeerUid?: number | null;
  initialPeerName?: string;
  user: NsUser | null;
  unreadCounts: NsUnreadCounts;
  settings: ThemeBaseSettings;
  onClose: () => void;
  onOpenPost: (postId: number) => void;
  onOpenSpace: (uid: number) => void;
  onRefreshUnread: () => void;
  onUpdateSettings: (patch: Partial<ThemeBaseSettings>) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

/**
 * Starter Inbox & Direct Messages drawer.
 * Keeps `.ns-dm-list > button.ns-menu-item` with `img.ns-avatar` so extension
 * DM pinning, inline search, and unread/pinned filters work out of the box.
 */
export function InboxDrawer({
  open,
  initialTab = 'reply',
  initialPeerUid = null,
  initialPeerName = '',
  user,
  unreadCounts,
  settings,
  onClose,
  onOpenPost,
  onOpenSpace,
  onRefreshUnread,
  onUpdateSettings,
  onToast,
}: InboxDrawerProps) {
  const [tab, setTab] = useState<'reply' | 'atMe' | 'message'>(initialTab);
  const [loading, setLoading] = useState(false);
  const [replies, setReplies] = useState<NsNotificationItem[]>([]);
  const [mentions, setMentions] = useState<NsNotificationItem[]>([]);
  const [conversations, setConversations] = useState<NsMessageSummary[]>([]);
  const [peerUid, setPeerUid] = useState<number | null>(initialPeerUid);
  const [peerName, setPeerName] = useState(initialPeerName);
  const [messages, setMessages] = useState<NsDirectMessage[]>([]);
  const [dmInput, setDmInput] = useState('');
  const [sending, setSending] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const dmScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    if (initialPeerUid) {
      setTab('message');
      setPeerUid(initialPeerUid);
      if (initialPeerName) setPeerName(initialPeerName);
    } else {
      setTab(initialTab);
    }
  }, [open, initialTab, initialPeerUid, initialPeerName]);

  const loadTab = async (target: 'reply' | 'atMe' | 'message') => {
    if (!user) return;
    setLoading(true);
    try {
      if (target === 'reply') {
        setReplies(await apiReplyToMeList());
      } else if (target === 'atMe') {
        setMentions(await apiAtMeList());
      } else {
        const list = await apiMessageList();
        setConversations(list);
        if (!peerUid && list.length > 0) {
          const first = list[0];
          const isFromMe = first.sender_id === user.member_id;
          setPeerUid(isFromMe ? first.receiver_id : first.sender_id);
          setPeerName(isFromMe ? first.receiver_name : first.sender_name);
        }
      }
    } catch {
      onToast('加载收件箱失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open || !user) return;
    void loadTab(tab);
  }, [open, tab, user?.member_id]);

  const loadThread = async (targetUid: number) => {
    if (!user) return;
    try {
      const res = await apiMessagesWith(targetUid);
      setMessages(res.msgArray);
      if (res.talkTo?.member_name) setPeerName(res.talkTo.member_name);
      const unreadIds = res.msgArray
        .filter((m) => m.viewed === 0 && m.receiver_id === user.member_id && typeof m.id === 'number')
        .map((m) => m.id as number);
      if (unreadIds.length > 0) {
        await apiMarkMessagesRead(unreadIds);
        onRefreshUnread();
      }
      requestAnimationFrame(() => {
        if (dmScrollRef.current) dmScrollRef.current.scrollTop = dmScrollRef.current.scrollHeight;
      });
    } catch {
      onToast('加载对话失败', 'error');
    }
  };

  useEffect(() => {
    if (!open || tab !== 'message' || !peerUid) return;
    void loadThread(peerUid);
  }, [open, tab, peerUid]);

  if (!open) return null;

  const handleMarkAll = async () => {
    const channel = tab === 'reply' ? 'reply-to-me' : tab === 'atMe' ? 'at-me' : 'message';
    if (await apiMarkAllRead(channel)) {
      onToast('已全部标为已读', 'success');
      onRefreshUnread();
      void loadTab(tab);
    }
  };

  const handleSendDm = async () => {
    if (!peerUid || !dmInput.trim() || sending || !user) return;
    setSending(true);
    try {
      const content = dmInput.trim();
      const res = await apiSendMessage(peerUid, content, true);
      if (res.success) {
        setDmInput('');
        setShowStickers(false);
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
        requestAnimationFrame(() => {
          if (dmScrollRef.current) dmScrollRef.current.scrollTop = dmScrollRef.current.scrollHeight;
        });
      } else {
        onToast(res.message || '发送失败', 'error');
      }
    } finally {
      setSending(false);
    }
  };

  const handlePasteImages = async (e: ClipboardEvent) => {
    const files = extractImagesFromDataTransfer(e.clipboardData);
    if (files.length === 0) return;
    e.preventDefault();
    for (const file of files) {
      try {
        const res = await uploadToNodeImage(file, settings, (newKey) =>
          onUpdateSettings({ nodeImageApiKey: newKey })
        );
        const snippet = settings.nodeImageFormat === 'direct' ? res.directUrl : res.markdown;
        setDmInput((prev) => `${prev}${prev ? '\n' : ''}${snippet}`);
        onToast('图片已上传并插入', 'success');
      } catch (err) {
        onToast(err instanceof Error ? err.message : '图片上传失败', 'error');
      }
    }
  };

  const notifList = tab === 'reply' ? replies : mentions;

  return (
    <div
      className="{{CLASS_PREFIX}}-drawer-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="{{CLASS_PREFIX}}-drawer is-wide"
        role="dialog"
        aria-modal="true"
        aria-label="收件箱与私信"
      >
        <div className="{{CLASS_PREFIX}}-drawer-head">
          <strong>收件箱与私信</strong>
          <div className="{{CLASS_PREFIX}}-subtabs">
            <button
              type="button"
              className={`{{CLASS_PREFIX}}-tab${tab === 'reply' ? ' is-active' : ''}`}
              onClick={() => setTab('reply')}
            >
              回复{unreadCounts.reply > 0 ? ` (${unreadCounts.reply})` : ''}
            </button>
            <button
              type="button"
              className={`{{CLASS_PREFIX}}-tab${tab === 'atMe' ? ' is-active' : ''}`}
              onClick={() => setTab('atMe')}
            >
              @我{unreadCounts.atMe > 0 ? ` (${unreadCounts.atMe})` : ''}
            </button>
            <button
              type="button"
              className={`{{CLASS_PREFIX}}-tab${tab === 'message' ? ' is-active' : ''}`}
              onClick={() => setTab('message')}
            >
              私信{unreadCounts.message > 0 ? ` (${unreadCounts.message})` : ''}
            </button>
          </div>
          <div className="{{CLASS_PREFIX}}-actions">
            {user && (
              <button type="button" className="{{CLASS_PREFIX}}-btn" onClick={() => void handleMarkAll()}>
                全标已读
              </button>
            )}
            <button type="button" className="{{CLASS_PREFIX}}-btn" onClick={onClose}>
              关闭
            </button>
          </div>
        </div>

        {!user ? (
          <div className="{{CLASS_PREFIX}}-drawer-body">
            <p className="{{CLASS_PREFIX}}-state">请先登录后查看通知与私信。</p>
          </div>
        ) : tab !== 'message' ? (
          <div className="{{CLASS_PREFIX}}-drawer-body">
            {loading && notifList.length === 0 ? (
              <p className="{{CLASS_PREFIX}}-state">加载中…</p>
            ) : notifList.length === 0 ? (
              <p className="{{CLASS_PREFIX}}-state">暂无通知记录</p>
            ) : (
              <ul className="{{CLASS_PREFIX}}-list">
                {notifList.map((item) => (
                  <li key={item.id} className="{{CLASS_PREFIX}}-row">
                    <button
                      type="button"
                      className="{{CLASS_PREFIX}}-row-btn"
                      onClick={() => {
                        if (!item.viewed) {
                          void apiMarkOneRead(tab === 'atMe' ? 'at-me' : 'reply-to-me', item.id).then(
                            onRefreshUnread
                          );
                        }
                        onClose();
                        onOpenPost(Number(item.post_id));
                      }}
                    >
                      <span className="{{CLASS_PREFIX}}-row-title">{item.title}</span>
                      <span className="{{CLASS_PREFIX}}-row-meta">
                        {item.commenter_name} · #{item.floor_id} · {formatRelativeTime(item.created_at)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="{{CLASS_PREFIX}}-dm-layout">
            <div className="{{CLASS_PREFIX}}-dm-list ns-dm-list">
              {conversations.length === 0 ? (
                <p className="{{CLASS_PREFIX}}-state">暂无私信会话</p>
              ) : (
                conversations.map((conv) => {
                  const isFromMe = conv.sender_id === user.member_id;
                  const cid = isFromMe ? conv.receiver_id : conv.sender_id;
                  const cname = isFromMe ? conv.receiver_name : conv.sender_name;
                  const hasUnread = !isFromMe && conv.viewed === 0;
                  return (
                    <button
                      key={conv.max_id}
                      type="button"
                      className={`{{CLASS_PREFIX}}-dm-item ns-menu-item${peerUid === cid ? ' is-active' : ''}`}
                      onClick={() => {
                        setPeerUid(cid);
                        setPeerName(cname);
                      }}
                    >
                      <img
                        className="{{CLASS_PREFIX}}-avatar ns-avatar"
                        src={`/avatar/${cid}.png`}
                        alt={cname}
                        width={32}
                        height={32}
                        loading="lazy"
                      />
                      <div className="{{CLASS_PREFIX}}-dm-item-body">
                        <div className="{{CLASS_PREFIX}}-dm-item-top">
                          <span>
                            {hasUnread && (
                              <span
                                style={{
                                  display: 'inline-block',
                                  width: '7px',
                                  height: '7px',
                                  borderRadius: '50%',
                                  background: 'var(--{{THEME_ID}}-accent)',
                                  marginRight: '5px',
                                }}
                              />
                            )}
                            {cname}
                          </span>
                          <span className="{{CLASS_PREFIX}}-meta">
                            {formatRelativeTime(conv.created_at)}
                          </span>
                        </div>
                        <div className="{{CLASS_PREFIX}}-dm-snippet">{conv.content}</div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="{{CLASS_PREFIX}}-dm-thread">
              {!peerUid ? (
                <p className="{{CLASS_PREFIX}}-state">从左侧选择联系人开始私信</p>
              ) : (
                <>
                  <div className="{{CLASS_PREFIX}}-dm-thread-head">
                    <button
                      type="button"
                      className="{{CLASS_PREFIX}}-author-line ns-author-line"
                      onClick={() => {
                        onClose();
                        onOpenSpace(peerUid);
                      }}
                    >
                      <img
                        className="{{CLASS_PREFIX}}-avatar ns-avatar"
                        src={`/avatar/${peerUid}.png`}
                        alt={peerName}
                        width={26}
                        height={26}
                      />
                      <strong>{peerName || `UID ${peerUid}`}</strong>
                    </button>
                    <button
                      type="button"
                      className="{{CLASS_PREFIX}}-btn"
                      onClick={() => void loadThread(peerUid)}
                    >
                      刷新
                    </button>
                  </div>

                  <div ref={dmScrollRef} className="{{CLASS_PREFIX}}-dm-messages">
                    {messages.map((m, idx) => {
                      const isMe = m.sender_id === user.member_id;
                      return (
                        <div
                          key={m.id ?? idx}
                          className={`{{CLASS_PREFIX}}-dm-bubble${isMe ? ' is-me' : ''}`}
                        >
                          <div
                            className="{{CLASS_PREFIX}}-prose ns-prose"
                            dangerouslySetInnerHTML={{ __html: renderBasicMarkdown(m.content || '') }}
                          />
                          <div className="{{CLASS_PREFIX}}-meta">{formatRelativeTime(m.created_at)}</div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="{{CLASS_PREFIX}}-dm-compose">
                    {showStickers && (
                      <StickerPicker
                        settings={settings}
                        variant="popover"
                        onSelect={(md) => setDmInput((prev) => `${prev}${md}`)}
                        onSaveNodeImageKey={(key) => onUpdateSettings({ nodeImageApiKey: key })}
                        onToast={(msg, tone) => onToast(msg, tone)}
                        onClose={() => setShowStickers(false)}
                      />
                    )}
                    <textarea
                      className="{{CLASS_PREFIX}}-textarea"
                      rows={2}
                      value={dmInput}
                      placeholder="输入私信内容（支持粘贴截图直传 NodeImage）…"
                      onInput={(e) => setDmInput((e.target as HTMLTextAreaElement).value)}
                      onPaste={(e) => void handlePasteImages(e as unknown as ClipboardEvent)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                          e.preventDefault();
                          void handleSendDm();
                        }
                      }}
                    />
                    <div className="{{CLASS_PREFIX}}-composer-bar">
                      <button
                        type="button"
                        className="{{CLASS_PREFIX}}-btn"
                        onClick={() => setShowStickers((v) => !v)}
                      >
                        表情
                      </button>
                      <button
                        type="button"
                        className="{{CLASS_PREFIX}}-btn"
                        disabled={sending || !dmInput.trim()}
                        onClick={() => void handleSendDm()}
                      >
                        {sending ? '发送中…' : '发送 (Ctrl+Enter)'}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
