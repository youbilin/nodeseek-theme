import type { MainViewKind } from '../types/nodeseek';
import type { AssetTab } from './TopBar';
import { OFFICIAL_MAIL_DESC, OFFICIAL_MAIL_LABEL, OFFICIAL_MAIL_URL } from '@ns-shared/utils/official-links';

interface SiteFooterProps {
  onOpenCommunity: (view: Exclude<MainViewKind, 'feed'>) => void;
  onOpenPost: (postId: number, title?: string) => void;
  onOpenAssets: (tab: AssetTab) => void;
}

export function SiteFooter({ onOpenCommunity, onOpenPost, onOpenAssets }: SiteFooterProps) {
  return (
    <div class="ns-site-footer" role="contentinfo" aria-label="站内导航">
      <div class="ns-footer-links">
        <button type="button" onClick={() => onOpenCommunity('ruling')}>管理记录</button>
        <a href="/lucky">幸运抽奖</a>
        <a href="/invite">邀请好友</a>
        <button type="button" onClick={() => onOpenCommunity('providers')}>合作商家</button>
        <button type="button" onClick={() => onOpenCommunity('friends')}>友站链接</button>
        <button type="button" onClick={() => onOpenCommunity('members')}>查找用户</button>
        <button type="button" onClick={() => onOpenAssets('board')}>签到榜</button>
        <span class="ns-footer-sep">·</span>
        <button type="button" onClick={() => onOpenPost(68, '关于 NodeSeek')}>关于本站</button>
        <button type="button" onClick={() => onOpenPost(1, '隐私协议和服务条款')}>隐私协议</button>
        <a
          href={OFFICIAL_MAIL_URL}
          target="_blank"
          rel="noopener noreferrer"
          title={OFFICIAL_MAIL_DESC}
        >
          {OFFICIAL_MAIL_LABEL}
        </a>
        <a href="https://www.deepflood.com" target="_blank" rel="noopener noreferrer">DeepFlood</a>
        <a href="https://rss.nodeseek.com" target="_blank" rel="noopener noreferrer">RSS</a>
        <a href="https://t.me/nodeseekc" target="_blank" rel="noopener noreferrer">电报频道</a>
        <a href="https://t.me/nodeseekg" target="_blank" rel="noopener noreferrer">电报群组</a>
      </div>
      <div class="ns-footer-copy">NodeSeek · Apple Minimalist Shell</div>
    </div>
  );
}
