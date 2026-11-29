import type { JSX } from 'preact';

interface IconProps {
  size?: number;
  class?: string;
}

const base = (size: number, children: JSX.Element | JSX.Element[], cls?: string) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.75"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    class={cls}
    style={{ flexShrink: 0 }}
  >
    {children}
  </svg>
);

export const IconSearch = ({ size = 16, class: cls }: IconProps) =>
  base(size, (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ), cls);

export const IconBell = ({ size = 17, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </>
  ), cls);

export const IconPlus = ({ size = 17, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ), cls);

export const IconClose = ({ size = 17, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </>
  ), cls);

export const IconChevronDown = ({ size = 14, class: cls }: IconProps) =>
  base(size, <path d="m6 9 6 6 6-6" />, cls);

export const IconChevronUp = ({ size = 15, class: cls }: IconProps) =>
  base(size, <path d="m18 15-6-6-6 6" />, cls);

export const IconChevronLeft = ({ size = 16, class: cls }: IconProps) =>
  base(size, <path d="m15 18-6-6 6-6" />, cls);

export const IconChevronRight = ({ size = 16, class: cls }: IconProps) =>
  base(size, <path d="m9 18 6-6-6-6" />, cls);

export const IconExpand = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M15 3h6v6" />
      <path d="M9 21H3v-6" />
      <path d="m21 3-7 7" />
      <path d="m3 21 7-7" />
    </>
  ), cls);

export const IconExternal = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </>
  ), cls);

export const IconThumbUp = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <path d="M7 10v12H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h3Zm0 0 4-7a2 2 0 0 1 3 1.7V9h5.2a2 2 0 0 1 2 2.3l-1.3 8a2 2 0 0 1-2 1.7H7" />
  ), cls);

export const IconThumbDown = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <path d="M17 14V2h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-3Zm0 0-4 7a2 2 0 0 1-3-1.7V15H4.8a2 2 0 0 1-2-2.3l1.3-8a2 2 0 0 1 2-1.7H17" />
  ), cls);

export const IconFlame = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <path d="M12 22c4.5 0 7-3 7-7.2 0-3.2-2-5.7-3.6-7.6-.5 1.8-1.6 2.8-2.4 3.2C13 6.8 11.4 3.8 9.2 2c.2 2.8-.9 4.9-2.2 6.6C5.7 10.3 5 12.2 5 14.8 5 19 7.5 22 12 22Z" />
  ), cls);

export const IconDrumstick = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M15.4 15.63a7.875 6 135 1 1 6.23-6.23 4.5 3.43 135 0 0-6.23 6.23" />
      <path d="m8.29 12.71-2.6 2.6a2.5 2.5 0 1 0-1.65 4.65A2.5 2.5 0 1 0 8.7 18.3l2.59-2.59" />
    </>
  ), cls);

export const IconBookmark = ({ size = 15, class: cls, filled = false }: IconProps & { filled?: boolean }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    stroke-width="1.75"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    class={cls}
    style={{ flexShrink: 0 }}
  >
    <path d="m19 21-7-4.5L5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16Z" />
  </svg>
);

export const IconReply = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M9 14 4 9l5-5" />
      <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
    </>
  ), cls);

export const IconQuote = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M10 11H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6c0 2.5-1.5 4.5-4 5.5" />
      <path d="M20 11h-4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6c0 2.5-1.5 4.5-4 5.5" />
    </>
  ), cls);

export const IconImage = ({ size = 16, class: cls }: IconProps) =>
  base(size, (
    <>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="m21 15-5-5L5 21" />
    </>
  ), cls);

export const IconSmile = ({ size = 16, class: cls }: IconProps) =>
  base(size, (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 14.5s1.2 1.8 3.5 1.8 3.5-1.8 3.5-1.8" />
      <circle cx="9" cy="10" r="0.8" fill="currentColor" />
      <circle cx="15" cy="10" r="0.8" fill="currentColor" />
    </>
  ), cls);

export const IconSend = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="m22 2-7 20-4-9-9-4Z" />
      <path d="M22 2 11 13" />
    </>
  ), cls);

export const IconSettings = ({ size = 16, class: cls }: IconProps) =>
  base(size, (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </>
  ), cls);

export const IconSun = ({ size = 16, class: cls }: IconProps) =>
  base(size, (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
    </>
  ), cls);

export const IconMoon = ({ size = 16, class: cls }: IconProps) =>
  base(size, <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />, cls);

export const IconRefresh = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M3 12a9 9 0 0 1 15.3-6.3L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-15.3 6.3L3 16" />
      <path d="M8 16H3v5" />
    </>
  ), cls);

export const IconShield = ({ size = 15, class: cls }: IconProps) =>
  base(size, <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />, cls);

export const IconFilter = ({ size = 15, class: cls }: IconProps) =>
  base(size, <path d="M3 6h18M7 12h10M10 18h4" />, cls);

export const IconUser = ({ size = 16, class: cls }: IconProps) =>
  base(size, (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </>
  ), cls);

export const IconMessage = ({ size = 16, class: cls }: IconProps) =>
  base(size, <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />, cls);

export const IconCheck = ({ size = 15, class: cls }: IconProps) =>
  base(size, <path d="m20 6-11 11-5-5" />, cls);

export const IconEdit = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
    </>
  ), cls);

export const IconPin = ({ size = 14, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="m12 17 0 5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1Z" />
    </>
  ), cls);

export const IconSparkles = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
  ), cls);

export const IconTrash = ({ size = 14, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M3 6h18" />
      <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
    </>
  ), cls);

export const IconCopy = ({ size = 14, class: cls }: IconProps) =>
  base(size, (
    <>
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </>
  ), cls);

export const IconSplitLeft = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M10 4v16" />
    </>
  ), cls);

export const IconEye = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ), cls);

export const IconExchange = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="m17 2 4 4-4 4" />
      <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
      <path d="m7 22-4-4 4-4" />
      <path d="M21 13v1a4 4 0 0 1-4 4H3" />
    </>
  ), cls);

export const IconScale = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
      <path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
      <path d="M7 21h10" />
      <path d="M12 3v18" />
      <path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" />
    </>
  ), cls);

export const IconGift = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M12 8v13" />
      <path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
      <path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5" />
    </>
  ), cls);

export const IconKey = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <circle cx="7.5" cy="15.5" r="4.5" />
      <path d="m11 12 9-9" />
      <path d="m18 5 3 3" />
      <path d="m15 8 2 2" />
    </>
  ), cls);

export const IconStore = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7" />
      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
      <path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4" />
      <path d="M2 7h20" />
    </>
  ), cls);

export const IconLink = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </>
  ), cls);

export const IconUsers = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ), cls);

export const IconTrophy = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </>
  ), cls);

export const IconGlobe = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
      <path d="M2 12h20" />
    </>
  ), cls);

export const IconCode = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <polyline points="16 18 22 12 16 6" />
      <polyline points="8 6 2 12 8 18" />
    </>
  ), cls);

export const IconDownload = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </>
  ), cls);

export const IconFileText = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <line x1="10" y1="9" x2="8" y2="9" />
    </>
  ), cls);

export const IconTrending = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
      <polyline points="16 7 22 7 22 13" />
    </>
  ), cls);

export const IconHistory = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l4 2" />
    </>
  ), cls);

export const IconArrowUp = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M12 19V5" />
      <path d="m5 12 7-7 7 7" />
    </>
  ), cls);

export const IconArrowDown = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M12 5v14" />
      <path d="m19 12-7 7-7-7" />
    </>
  ), cls);

export const IconLock = ({ size = 13, class: cls }: IconProps) =>
  base(size, (
    <>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ), cls);

export const IconMenu = ({ size = 18, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M4 6h16" />
      <path d="M4 12h16" />
      <path d="M4 18h16" />
    </>
  ), cls);

export const IconFolder = ({ size = 18, class: cls }: IconProps) =>
  base(size, (
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
  ), cls);

export const IconChats = ({ size = 19, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
    </>
  ), cls);

export const IconDoubleCheck = ({ size = 14, class: cls }: IconProps) =>
  base(size, (
    <>
      <path d="M2 12.5 6.5 17 16 7" />
      <path d="m9.5 13 3 3L22 7" />
    </>
  ), cls);

export const IconWallpaper = ({ size = 16, class: cls }: IconProps) =>
  base(size, (
    <>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <path d="M3 16l5-5 4 4 3-3 6 6" />
      <circle cx="9" cy="8.5" r="1.5" />
    </>
  ), cls);

export const IconPaperPlane = ({ size = 17, class: cls }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    class={cls}
    style={{ flexShrink: 0 }}
  >
    <path d="M20.665 3.717 2.935 10.554c-1.21.486-1.203 1.161-.222 1.462l4.552 1.42 10.532-6.645c.498-.303.953-.14.579.192l-8.533 7.701h-.002l.002.001-.314 4.692c.46 0 .663-.211.921-.46l2.211-2.15 4.599 3.397c.848.467 1.457.227 1.668-.785l3.019-14.228c.309-1.239-.473-1.8-1.282-1.434Z" />
  </svg>
);

export const IconMoreVert = ({ size = 17, class: cls }: IconProps) =>
  base(size, (
    <>
      <circle cx="12" cy="5" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="12" cy="19" r="1.25" fill="currentColor" stroke="none" />
    </>
  ), cls);

export const IconMail = ({ size = 15, class: cls }: IconProps) =>
  base(size, (
    <>
      <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
      <path d="m3 7 8.15 5.5a1.5 1.5 0 0 0 1.7 0L21 7" />
    </>
  ), cls);
