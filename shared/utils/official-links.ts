/**
 * NodeSeek 官方服务与外链常量。
 *
 * 所有主题（apple-ui / modern-board / tg）统一从本模块读取，避免同一 URL
 * 在多套主题的 TopBar / AppRail / TgFolderRail / SiteFooter / Spotlight 中
 * 各自硬编码一份而导致文案与外链漂移。
 */

export interface OfficialLink {
  /** 稳定 ID，用于 Spotlight 命令、埋点与 React key */
  id: string;
  /** 展示名（中文） */
  label: string;
  /** 一句话说明，用于菜单副标题 / 设置页描述 */
  desc: string;
  /** 目标地址 */
  href: string;
  /** 是否新标签页打开（站内路径为 false，跨域为 true） */
  external: boolean;
}

/** 官方邮箱（NodeSeek Mail · seek.li） */
export const OFFICIAL_MAIL_URL = 'https://seek.li/';
export const OFFICIAL_MAIL_LABEL = '官方邮箱';
export const OFFICIAL_MAIL_DESC = 'NodeSeek Mail · 社区专属邮箱，支持别名收信与 IMAP / SMTP';

/** 官方服务清单（顺序即菜单展示顺序） */
export const OFFICIAL_LINKS: OfficialLink[] = [
  {
    id: 'mail',
    label: OFFICIAL_MAIL_LABEL,
    desc: OFFICIAL_MAIL_DESC,
    href: OFFICIAL_MAIL_URL,
    external: true,
  },
  {
    id: 'lucky',
    label: '幸运抽奖',
    desc: '官方开奖与抽奖工具',
    href: '/lucky',
    external: false,
  },
  {
    id: 'invite',
    label: '邀请好友',
    desc: '生成邀请码并获取鸡腿奖励',
    href: '/invite',
    external: false,
  },
  {
    id: 'setting',
    label: '账号与安全',
    desc: '头像、签名、密码与双因素认证',
    href: '/setting',
    external: false,
  },
  {
    id: 'rss',
    label: 'RSS 订阅',
    desc: '按版块订阅 NodeSeek 讨论流',
    href: 'https://rss.nodeseek.com',
    external: true,
  },
  {
    id: 'deepflood',
    label: 'DeepFlood',
    desc: '官方社区备份与镜像',
    href: 'https://www.deepflood.com',
    external: true,
  },
  {
    id: 'telegram-channel',
    label: '电报频道',
    desc: '官方公告与推送频道',
    href: 'https://t.me/nodeseekc',
    external: true,
  },
  {
    id: 'telegram-group',
    label: '电报群组',
    desc: '官方社区交流群',
    href: 'https://t.me/nodeseekg',
    external: true,
  },
];

/** 按 id 取官方外链，缺失时返回 undefined */
export function getOfficialLink(id: string): OfficialLink | undefined {
  return OFFICIAL_LINKS.find((item) => item.id === id);
}

/** 新标签页打开官方邮箱（popup 拦截时退化为同标签跳转） */
export function openOfficialMail(): void {
  const win = window.open(OFFICIAL_MAIL_URL, '_blank', 'noopener,noreferrer');
  if (!win) location.href = OFFICIAL_MAIL_URL;
}
