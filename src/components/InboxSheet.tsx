import { useEffect, useRef, useState } from 'preact/hooks';
import type {
  AppleUiSettings,
  NsDirectMessage,
  NsMessageSummary,
  NsNotificationItem,
  NsUnreadCounts,
  NsUser,
} from '../types/nodeseek';
import {
  apiAtMeList,
  apiMarkAllRead,
  apiMarkOneRead,
  apiMessageList,
  apiMessagesWith,
  apiReplyToMeList,
  apiSendMessage,
  formatRelativeTime,
  renderBasicMarkdown,
} from '../services/nodeseek-api';
import { extractImagesFromDataTransfer, uploadToNodeImage } from '../services/nodeimage';
import { IconCheck, IconClose, IconImage, IconRefresh, IconSend } from './Icons';

interface InboxSheetProps {
  open: boolean;
  initialTab?: 'reply' | 'atMe' | 'message';
  initialPeerUid?: number | null;
  unreadCounts?: NsUnreadCounts;
  user: NsUser | null;
  settings: AppleUiSettings;
  onClose: () => void;
  onOpenPost: (postId: number, title?: string, floor?: number) => void;
  onOpenSpace: (uid: number) => void;
  onOpenLightbox: (images: string[], index: number) => void;
  onRefreshUnread: () => void;
  onSaveNodeImageKey: (key: string) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function InboxSheet({
  open,
  initialTab = 'reply',
  initialPeerUid = null,
  unreadCounts,
  user,
  settings,
  onClose,
  onOpenPost,
  onOpenSpace,
  onOpenLightbox,
  onRefreshUnread,
  onSaveNodeImageKey,
  onToast,
}: InboxSheetProps) {
  const [tab, setTab] = useState<'reply' | 'atMe' | 'message'>(initialTab);
  const [loading, setLoading] = useState(false);
  const [replies, setReplies] = useState<NsNotificationItem[]>([]);
  const [mentions, setMentions] = useState<NsNotificationItem[]>([]);
  const [conversations, setConversations] = useState<NsMessageSummary[]>([]);
  const [activePeerUid, setActivePeerUid] = useState<number | null>(initialPeerUid);
  const [activePeerName, setActivePeerName] = useState<string>('');
  const [threadMsgs, setThreadMsgs] = useState<NsDirectMessage[]>([]);
  const [loadedThreadUid, setLoadedThreadUid] = useState<number | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [dmInput, setDmInput] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);

  const dmScrollRef = useRef<HTMLDivElement>(null);
  const dmEndRef = useRef<HTMLDivElement>(null);
  const dmFileRef = useRef<HTMLInputElement>(null);
  const tabReqIdRef = useRef(0);
  const threadReqIdRef = useRef(0);

  const previewSnippet = (raw: string) =>
    raw
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '[图片]')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 44);

  useEffect(() => {
    if (!open) return;
    setTab(initialPeerUid ? 'message' : initialTab);
    if (initialPeerUid) setActivePeerUid(initialPeerUid);
  }, [open, initialTab, initialPeerUid]);

  const loadTab = async (targetTab: 'reply' | 'atMe' | 'message') => {
    const reqId = ++tabReqIdRef.current;
    setLoading(true);
    try {
      if (targetTab === 'reply') {
        const data = await apiReplyToMeList();
        if (reqId !== tabReqIdRef.current) return;
        setReplies(data);
      } else if (targetTab === 'atMe') {
        const data = await apiAtMeList();
        if (reqId !== tabReqIdRef.current) return;
        setMentions(data);
      } else {
        const list = await apiMessageList();
        if (reqId !== tabReqIdRef.current) return;
        setConversations(list);
        if (!activePeerUid && list.length > 0 && user) {
          const first = list[0];
          const peerUid = first.sender_id === user.member_id ? first.receiver_id : first.sender_id;
          const peerName = first.sender_id === user.member_id ? first.receiver_name : first.sender_name;
          setActivePeerUid(peerUid);
          setActivePeerName(peerName);
        }
      }
    } catch (e) {
      if (reqId !== tabReqIdRef.current) return;
      onToast(e instanceof Error ? e.message : '加载消息失败', 'error');
    } finally {
      if (reqId === tabReqIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (!open || !user) return;
    void loadTab(tab);
  }, [open, tab, user?.member_id]);

  const loadThread = async (peerUid: number) => {
    const reqId = ++threadReqIdRef.current;
    setLoadingThread(true);
    try {
      const res = await apiMessagesWith(peerUid);
      if (reqId !== threadReqIdRef.current) return;
      setThreadMsgs(res.msgArray);
      setLoadedThreadUid(peerUid);
      if (res.talkTo?.member_name) setActivePeerName(res.talkTo.member_name);
      onRefreshUnread();
      requestAnimationFrame(() => {
        if (dmScrollRef.current) {
          dmScrollRef.current.scrollTop = dmScrollRef.current.scrollHeight;
        }
      });
    } catch (e) {
      if (reqId !== threadReqIdRef.current) return;
      onToast(e instanceof Error ? e.message : '加载对话失败', 'error');
    } finally {
      if (reqId === threadReqIdRef.current) setLoadingThread(false);
    }
  };

  useEffect(() => {
    if (!open || tab !== 'message' || !activePeerUid) return;
    void loadThread(activePeerUid);
  }, [open, tab, activePeerUid]);

  const handleMarkAllRead = async () => {
    const channel = tab === 'reply' ? 'reply-to-me' : tab === 'atMe' ? 'at-me' : 'message';
    try {
      const ok = await apiMarkAllRead(channel);
      if (ok) {
        onToast('已全部标为已读', 'success');
        void loadTab(tab);
        onRefreshUnread();
      }
    } catch {
      onToast('标记已读失败', 'error');
    }
  };

  const handleSendDm = async () => {
    const text = dmInput.trim();
    if (!text || !activePeerUid || sending || uploading) return;
    setSending(true);
    try {
      const res = await apiSendMessage(activePeerUid, text, true);
      if (res.success) {
        setDmInput('');
        await loadThread(activePeerUid);
      } else {
        onToast(res.message || '发送私信失败', 'error');
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '发送私信失败', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleDmUpload = async (files: File[]) => {
    if (files.length === 0) return;
    setUploading(true);
    for (const file of files) {
      try {
        const res = await uploadToNodeImage(file, settings, onSaveNodeImageKey);
        setDmInput((prev) => (prev ? `${prev}\n${res.markdown}` : res.markdown));
        onToast('图片已上传至 NodeImage', 'success');
      } catch (err) {
        onToast(err instanceof Error ? err.message : '上传失败', 'error');
      }
    }
    setUploading(false);
  };

  const renderNotifList = (items: NsNotificationItem[], channel: 'reply-to-me' | 'at-me') => {
    if (loading && items.length === 0) {
      return <div class="ns-empty">正在加载通知…</div>;
    }
    if (items.length === 0) {
      return <div class="ns-empty">暂无通知记录</div>;
    }
    return (
      <div class="ns-grouped-list" style={{ margin: '16px' }}>
        {items.map((item) => (
          <div
            key={item.id}
            class={`ns-post-row${item.viewed ? ' is-read' : ''}`}
            onClick={() => {
              if (!item.viewed) {
                void apiMarkOneRead(channel, item.id).then(onRefreshUnread);
              }
              onClose();
              onOpenPost(item.post_id, item.title, item.floor_id);
            }}
          >
            <img
              class="ns-avatar"
              src={`/avatar/${item.commenter_id}.png`}
              alt={item.commenter_name}
              width={34}
              height={34}
              loading="lazy"
              onClick={(e) => {
                e.stopPropagation();
                onOpenSpace(item.commenter_id);
              }}
            />
            <div class="ns-post-body">
              <div style={{ fontSize: '13.5px', fontWeight: item.viewed ? 450 : 600 }}>
                <span>{item.commenter_name}</span>
                <span style={{ color: 'var(--ns-text-tertiary)', fontWeight: 400, margin: '0 6px' }}>
                  {channel === 'at-me' ? '提到了你' : '回复了你'}
                </span>
                <span class="ns-num" style={{ color: 'var(--ns-accent)', fontSize: '12px' }}>
                  #{item.floor_id}
                </span>
              </div>
              <div
                style={{
                  fontSize: '13px',
                  color: 'var(--ns-text-secondary)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  marginTop: '2px',
                }}
              >
                {item.title}
              </div>
            </div>
            <div class="ns-post-right">
              {!item.viewed && (
                <span
                  style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    background: 'var(--ns-accent)',
                  }}
                />
              )}
              <span class="ns-post-time">{formatRelativeTime(item.created_at)}</span>
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div class={`ns-sheet-layer${open ? ' is-open' : ''}`} aria-hidden={!open}>
      <div class="ns-sheet-scrim" onClick={onClose} />
      <section class="ns-sheet-panel" role="dialog" aria-modal="true" aria-label="收件箱与私信">
        <div class="ns-sheet-header">
          <div class="ns-sheet-header-left">
            <button type="button" class="ns-icon-btn" onClick={onClose} aria-label="关闭收件箱">
              <IconClose size={17} />
            </button>
            <strong style={{ fontSize: '15px', fontWeight: 600 }}>收件箱</strong>
          </div>

          <div class="ns-seg-inline">
            {(
              [
                { id: 'reply', label: '回复我的', count: unreadCounts?.reply || 0 },
                { id: 'atMe', label: '@我', count: unreadCounts?.atMe || 0 },
                { id: 'message', label: '私信', count: unreadCounts?.message || 0 },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                class={`ns-seg-inline-btn${tab === t.id ? ' is-active' : ''}`}
                onClick={() => setTab(t.id)}
              >
                <span>{t.label}</span>
                {t.count > 0 && <span class="ns-tab-badge ns-num">{t.count}</span>}
              </button>
            ))}
          </div>

          <div class="ns-sheet-header-right">
            <button
              type="button"
              class="ns-btn ns-btn-ghost ns-btn-sm"
              onClick={() => void handleMarkAllRead()}
              title="将当前分类全部标为已读"
            >
              <IconCheck size={14} />
              <span>全部已读</span>
            </button>
            <button
              type="button"
              class="ns-icon-btn"
              onClick={() => void loadTab(tab)}
              aria-label="刷新"
            >
              <IconRefresh size={15} />
            </button>
          </div>
        </div>

        {/* Body */}
        {!user ? (
          <div class="ns-empty" style={{ flex: 1 }}>
            <div style={{ fontWeight: 600, color: 'var(--ns-text-primary)' }}>请先登录查看收件箱与私信</div>
            <a href="/signIn.html" class="ns-btn ns-btn-primary ns-btn-sm">
              前往登录
            </a>
          </div>
        ) : (
          <>
            {tab === 'reply' && (
              <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
                {renderNotifList(replies, 'reply-to-me')}
              </div>
            )}

            {tab === 'atMe' && (
              <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
                {renderNotifList(mentions, 'at-me')}
              </div>
            )}

            {tab === 'message' && (
          <div class="ns-dm-layout" style={{ flex: 1, minHeight: 0 }}>
            {/* Conversation List */}
            <div class="ns-dm-list">
              {loading && conversations.length === 0 ? (
                <div class="ns-empty" style={{ padding: '24px 8px', fontSize: '12.5px' }}>加载会话中…</div>
              ) : conversations.length === 0 ? (
                <div class="ns-empty" style={{ padding: '24px 8px', fontSize: '12.5px' }}>暂无私信会话</div>
              ) : (
                conversations.map((conv) => {
                  const isFromMe = conv.sender_id === user.member_id;
                  const peerUid = isFromMe ? conv.receiver_id : conv.sender_id;
                  const peerName = isFromMe ? conv.receiver_name : conv.sender_name;
                  const active = activePeerUid === peerUid;
                  return (
                    <button
                      key={conv.max_id}
                      type="button"
                      class={`ns-menu-item${active ? ' is-active' : ''}`}
                      style={{ padding: '9px 10px', marginBottom: '2px' }}
                      onClick={() => {
                        setActivePeerUid(peerUid);
                        setActivePeerName(peerName);
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0, flex: 1 }}>
                        <img
                          class="ns-avatar"
                          src={`/avatar/${peerUid}.png`}
                          alt={peerName}
                          width={34}
                          height={34}
                          loading="lazy"
                        />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px' }}>
                            <span style={{ fontWeight: 600, fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {peerName}
                            </span>
                            <span style={{ fontSize: '11px', color: 'var(--ns-text-tertiary)', flexShrink: 0 }}>
                              {formatRelativeTime(conv.created_at)}
                            </span>
                          </div>
                          <div
                            style={{
                              fontSize: '12px',
                              color: 'var(--ns-text-tertiary)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              marginTop: '1px',
                            }}
                          >
                            {previewSnippet(conv.content)}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* iMessage Thread */}
            <div class="ns-dm-thread">
              {activePeerUid ? (
                <>
                  <div
                    style={{
                      padding: '10px 16px',
                      borderBottom: '0.5px solid var(--ns-border-hairline)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div
                      class="ns-author-line"
                      onClick={() => onOpenSpace(activePeerUid)}
                    >
                      <img
                        class="ns-avatar"
                        src={`/avatar/${activePeerUid}.png`}
                        alt={activePeerName}
                        width={28}
                        height={28}
                      />
                      <strong style={{ fontSize: '14px' }}>{activePeerName || `UID ${activePeerUid}`}</strong>
                    </div>
                    <button
                      type="button"
                      class="ns-icon-btn"
                      onClick={() => void loadThread(activePeerUid)}
                      title="刷新对话"
                    >
                      <IconRefresh size={14} />
                    </button>
                  </div>

                  <div
                    ref={dmScrollRef}
                    class="ns-dm-messages"
                    onClick={(e) => {
                      const t = e.target as HTMLElement;
                      if (t.tagName === 'IMG' && !t.classList.contains('sticker')) {
                        onOpenLightbox([(t as HTMLImageElement).src], 0);
                        return;
                      }
                      const link = t.closest('a');
                      if (link) {
                        const m = /\/post-(\d+)-\d+/.exec(link.getAttribute('href') || '');
                        if (m) {
                          e.preventDefault();
                          onClose();
                          onOpenPost(parseInt(m[1], 10));
                        }
                      }
                    }}
                  >
                    {loadingThread || loadedThreadUid !== activePeerUid ? (
                      <div class="ns-empty">加载对话记录…</div>
                    ) : threadMsgs.length === 0 ? (
                      <div class="ns-empty">开始和 {activePeerName} 聊天吧</div>
                    ) : (
                      threadMsgs.map((m, idx) => {
                        const isMe = m.sender_id === user.member_id;
                        return (
                          <div key={m.id || idx} class={`ns-imsg-row${isMe ? ' is-me' : ' is-peer'}`}>
                            <div
                              class="ns-imsg-bubble"
                              dangerouslySetInnerHTML={{ __html: renderBasicMarkdown(m.content || '') }}
                            />
                            <span class="ns-imsg-time">{formatRelativeTime(m.created_at)}</span>
                          </div>
                        );
                      })
                    )}
                    <div ref={dmEndRef} />
                  </div>

                  {/* DM Composer */}
                  <div class="ns-composer-dock" style={{ padding: '10px 14px' }}>
                    <div
                      class="ns-composer-box"
                      style={{ display: 'flex', alignItems: 'flex-end', gap: '8px', padding: '6px 10px' }}
                    >
                      <button
                        type="button"
                        class="ns-icon-btn"
                        style={{ width: '30px', height: '30px' }}
                        title="上传图片至 NodeImage"
                        disabled={uploading}
                        onClick={() => dmFileRef.current?.click()}
                      >
                        <IconImage size={16} />
                      </button>
                      <input
                        ref={dmFileRef}
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const input = e.target as HTMLInputElement;
                          const files = input.files ? Array.from(input.files) : [];
                          input.value = '';
                          void handleDmUpload(files);
                        }}
                      />
                      <textarea
                        class="ns-composer-textarea"
                        rows={1}
                        value={dmInput}
                        placeholder="发一条私信…（支持粘贴图片上传，Ctrl+Enter 发送）"
                        onInput={(e) => setDmInput((e.target as HTMLTextAreaElement).value)}
                        onPaste={(e) => {
                          const imgs = extractImagesFromDataTransfer(e.clipboardData);
                          if (imgs.length > 0) {
                            e.preventDefault();
                            void handleDmUpload(imgs);
                          }
                        }}
                        onKeyDown={(e) => {
                          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                            e.preventDefault();
                            void handleSendDm();
                          }
                        }}
                      />
                      <button
                        type="button"
                        class="ns-btn ns-btn-primary ns-btn-sm"
                        disabled={sending || uploading || !dmInput.trim()}
                        onClick={() => void handleSendDm()}
                      >
                        <IconSend size={13} />
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div class="ns-empty">选择左侧会话开始聊天</div>
              )}
            </div>
          </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
