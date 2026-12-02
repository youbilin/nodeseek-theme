import { useEffect, useRef, useState } from 'preact/hooks';
import { StickerPicker } from '@ns-shared/components/StickerPicker';
import type {
  AppleUiSettings,
  NsDirectMessage,
  NsUser,
} from '@ns-shared/types/nodeseek';
import {
  apiMarkMessagesRead,
  apiMessagesWith,
  apiSendMessage,
  formatRelativeTime,
  renderBasicMarkdown,
} from '@ns-shared/services/nodeseek-api';
import { extractImagesFromDataTransfer, uploadToNodeImage } from '@ns-shared/services/nodeimage';
import { bindStickerImageFallbacks } from '@ns-shared/utils/rich-render';
import type { TgWallpaperMode } from './TgWelcomeCanvas';
import {
  IconChevronLeft,
  IconDoubleCheck,
  IconImage,
  IconPaperPlane,
  IconRefresh,
  IconSmile,
  IconUser,
  IconWallpaper,
} from './Icons';

interface TgDmCanvasProps {
  peerUid: number;
  initialPeerName?: string;
  wallpaper: TgWallpaperMode;
  user: NsUser | null;
  settings: AppleUiSettings;
  onClose: () => void;
  onCycleWallpaper: () => void;
  onOpenSpace: (uid: number) => void;
  onOpenPost: (postId: number, title?: string, floor?: number) => void;
  onOpenLightbox: (images: string[], index: number) => void;
  onRefreshUnread: () => Promise<void> | void;
  onDecrementUnread: (channel: 'reply' | 'atMe' | 'message', delta?: number) => void;
  onMessageSent: () => void;
  onSaveNodeImageKey: (key: string) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function TgDmCanvas({
  peerUid,
  initialPeerName = '',
  wallpaper,
  user,
  settings,
  onClose,
  onCycleWallpaper,
  onOpenSpace,
  onOpenPost,
  onOpenLightbox,
  onRefreshUnread,
  onDecrementUnread,
  onMessageSent,
  onSaveNodeImageKey,
  onToast,
}: TgDmCanvasProps) {
  const [peerName, setPeerName] = useState(initialPeerName);
  const [messages, setMessages] = useState<NsDirectMessage[]>([]);
  const [loadedUid, setLoadedUid] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [input, setInput] = useState('');
  const [showStickers, setShowStickers] = useState(false);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    setPeerName(initialPeerName);
  }, [peerUid, initialPeerName]);

  const loadThread = async (uid: number) => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const res = await apiMessagesWith(uid);
      if (reqId !== reqIdRef.current) return;
      setMessages(res.msgArray);
      setLoadedUid(uid);
      if (res.talkTo?.member_name) setPeerName(res.talkTo.member_name);

      if (user) {
        const unreadIds = res.msgArray
          .filter((m) => m.viewed === 0 && m.receiver_id === user.member_id && typeof m.id === 'number')
          .map((m) => m.id as number);
        if (unreadIds.length > 0) {
          onDecrementUnread('message', unreadIds.length);
          await apiMarkMessagesRead(unreadIds);
          void onRefreshUnread();
        }
      }

      requestAnimationFrame(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      });
    } catch (e) {
      if (reqId !== reqIdRef.current) return;
      onToast(e instanceof Error ? e.message : '加载私信对话失败', 'error');
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    void loadThread(peerUid);
  }, [peerUid, user?.member_id]);

  useEffect(() => {
    bindStickerImageFallbacks(scrollRef.current, '.tg-dm-bubble img');
  }, [loadedUid, messages]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || sending || uploading || !user) return;
    setSending(true);
    try {
      const res = await apiSendMessage(peerUid, text, true);
      if (res.success) {
        setInput('');
        await loadThread(peerUid);
        onMessageSent();
      } else {
        onToast(res.message || '发送私信失败', 'error');
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '发送私信失败', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleUpload = async (files: File[]) => {
    if (files.length === 0) return;
    setUploading(true);
    for (const file of files) {
      try {
        const res = await uploadToNodeImage(file, settings, onSaveNodeImageKey);
        setInput((prev) => (prev ? `${prev}\n${res.markdown}` : res.markdown));
        onToast('图片已上传至 NodeImage', 'success');
      } catch (err) {
        onToast(err instanceof Error ? err.message : '上传失败', 'error');
      }
    }
    setUploading(false);
  };

  return (
    <section class="tg-chat-canvas" data-wallpaper={wallpaper} aria-label={`与 ${peerName || peerUid} 的私信`}>
      {/* Telegram 1-on-1 Chat Header */}
      <div class="tg-chat-header" role="banner">
        <div class="tg-chat-hdr-left">
          <button
            type="button"
            class="tg-hdr-btn"
            onClick={onClose}
            title="返回 (Esc)"
            aria-label="关闭对话"
          >
            <IconChevronLeft size={19} />
          </button>
          <button
            type="button"
            class="tg-hdr-peer"
            onClick={() => onOpenSpace(peerUid)}
            title="打开个人空间"
          >
            <img src={`/avatar/${peerUid}.png`} alt={peerName} class="tg-hdr-avatar" />
            <div class="tg-hdr-meta">
              <div class="tg-hdr-title">{peerName || `UID ${peerUid}`}</div>
              <div class="tg-hdr-sub">NodeSeek 私信对话 · UID {peerUid}</div>
            </div>
          </button>
        </div>

        <div class="tg-chat-hdr-right">
          <button
            type="button"
            class="tg-hdr-btn"
            onClick={() => onOpenSpace(peerUid)}
            title="查看个人空间"
            aria-label="个人空间"
          >
            <IconUser size={16} />
          </button>
          <button
            type="button"
            class={`tg-hdr-btn${loading ? ' is-spinning' : ''}`}
            onClick={() => void loadThread(peerUid)}
            title="刷新对话"
            aria-label="刷新对话"
          >
            <IconRefresh size={16} />
          </button>
          <button
            type="button"
            class="tg-hdr-btn"
            onClick={onCycleWallpaper}
            title="切换聊天壁纸"
            aria-label="切换壁纸"
          >
            <IconWallpaper size={16} />
          </button>
        </div>
      </div>

      {/* Scrollable Telegram DM Message Bubbles */}
      <div
        ref={scrollRef}
        class="tg-chat-scroll"
        onClick={(e) => {
          const t = e.target as HTMLElement;
          if (t.tagName === 'IMG' && !t.classList.contains('sticker')) {
            onOpenLightbox([(t as HTMLImageElement).src], 0);
            return;
          }
          const link = t.closest('a');
          if (link) {
            const m = /\/post-(\d+)-\d+(?:#(\d+))?/.exec(link.getAttribute('href') || '');
            if (m) {
              e.preventDefault();
              onOpenPost(parseInt(m[1], 10), undefined, m[2] ? parseInt(m[2], 10) : undefined);
            }
          }
        }}
      >
        <div class="tg-stream-inner tg-dm-stream">
          {!user ? (
            <div class="tg-service-row">
              <span class="tg-service-pill">请先登录后查看私信</span>
            </div>
          ) : loading || loadedUid !== peerUid ? (
            <div class="tg-service-row">
              <span class="tg-service-pill">正在加载对话记录…</span>
            </div>
          ) : messages.length === 0 ? (
            <div class="tg-service-row">
              <span class="tg-service-pill">开始和 {peerName || `UID ${peerUid}`} 聊天吧</span>
            </div>
          ) : (
            <div class="tg-bubbles-list">
              {messages.map((m, idx) => {
                const isMe = m.sender_id === user.member_id;
                return (
                  <div key={m.id || idx} class={`tg-msg-row tg-dm-row${isMe ? ' is-out' : ' is-in'}`}>
                    {!isMe && (
                      <button
                        type="button"
                        class="tg-msg-avatar-btn"
                        onClick={() => onOpenSpace(peerUid)}
                      >
                        <img src={`/avatar/${peerUid}.png`} alt={peerName} class="tg-msg-avatar" />
                      </button>
                    )}
                    <div class={`tg-bubble tg-dm-bubble${isMe ? ' is-out' : ' is-in'}`}>
                      <div
                        class="ns-prose tg-bubble-prose"
                        dangerouslySetInnerHTML={{ __html: renderBasicMarkdown(m.content || '') }}
                      />
                      <div class="tg-dm-bubble-meta ns-num">
                        <span>{formatRelativeTime(m.created_at)}</span>
                        {isMe && <IconDoubleCheck size={13} class="tg-out-ticks" />}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Telegram Bottom DM Input Bar */}
      {user && (
        <div class="tg-dm-composer" style={{ position: 'relative' }}>
          {showStickers && (
            <StickerPicker
              settings={settings}
              variant="popover"
              popoverAlign="left"
              onSelect={(md) => setInput((prev) => `${prev}${md}`)}
              onSaveNodeImageKey={onSaveNodeImageKey}
              onToast={onToast}
              onClose={() => setShowStickers(false)}
            />
          )}
          <div class="tg-dm-composer-inner">
            <button
              type="button"
              class="tg-hdr-btn"
              title="上传图片至 NodeImage"
              aria-label="上传图片"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              <IconImage size={18} />
            </button>
            <button
              type="button"
              class="tg-hdr-btn"
              style={{ color: showStickers ? 'var(--tg-accent, var(--ns-accent))' : undefined }}
              title="表情包（官方 / 主题 / 自定义）"
              aria-label="表情包"
              onClick={() => setShowStickers((v) => !v)}
            >
              <IconSmile size={18} />
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                const el = e.target as HTMLInputElement;
                const files = el.files ? Array.from(el.files) : [];
                el.value = '';
                void handleUpload(files);
              }}
            />
            <textarea
              class="tg-dm-input"
              rows={1}
              value={input}
              placeholder="输入私信内容…（粘贴图片自动上传，Ctrl+Enter 发送）"
              onInput={(e) => setInput((e.target as HTMLTextAreaElement).value)}
              onPaste={(e) => {
                const imgs = extractImagesFromDataTransfer(e.clipboardData);
                if (imgs.length > 0) {
                  e.preventDefault();
                  void handleUpload(imgs);
                }
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleSend();
                }
              }}
            />
            <button
              type="button"
              class="tg-send-circle"
              disabled={sending || uploading || !input.trim()}
              onClick={() => void handleSend()}
              title="发送私信 (Ctrl+Enter)"
              aria-label="发送私信"
            >
              <IconPaperPlane size={17} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
