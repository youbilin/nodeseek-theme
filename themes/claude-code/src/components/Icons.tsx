interface IconProps {
  size?: number;
  className?: string;
}

const base = (size = 16, className?: string) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className,
  'aria-hidden': true as const,
});

/** Iconic Anthropic / Claude Code 12-ray warm starburst emblem */
export function IconClaudeStarburst({ size = 18, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 1.8c.55 0 .95.44 1.02 1.04l.56 5.43 3.74-3.98c.39-.42 1.05-.42 1.44 0 .38.4.39 1.04.01 1.45l-3.7 4.02 5.42-.68c.58-.07 1.11.35 1.18.93.07.58-.34 1.11-.92 1.19l-5.38.75 4.86 2.52c.52.27.72.91.45 1.43-.27.52-.91.72-1.43.45l-4.9-2.46 2.46 4.9c.27.52.07 1.16-.45 1.43-.52.27-1.16.07-1.43-.45l-2.52-4.86-.75 5.38c-.08.58-.61.99-1.19.92-.58-.07-1-.6-.93-1.18l.68-5.42-4.02 3.7c-.41.38-1.05.37-1.45-.01-.42-.39-.42-1.05 0-1.44l3.98-3.74-5.43-.56c-.6-.07-1.04-.47-1.04-1.02 0-.55.44-.95 1.04-1.02l5.43-.56-3.98-3.74c-.42-.39-.42-1.05 0-1.44.4-.38 1.04-.39 1.45-.01l4.02 3.7-.68-5.42c-.07-.58.35-1.11.93-1.18.58-.07 1.11.34 1.19.92l.75 5.38 2.52-4.86c.27-.52.91-.72 1.43-.45.52.27.72.91.45 1.43l-2.46 4.9 4.9-2.46c.52-.27 1.16-.07 1.43.45.27.52.07 1.16-.45 1.43l-4.86 2.52" opacity="0" />
      <g>
        <rect x="11.05" y="1.8" width="1.9" height="8.2" rx="0.95" />
        <rect x="11.05" y="1.8" width="1.9" height="8.2" rx="0.95" transform="rotate(30 12 12)" />
        <rect x="11.05" y="1.8" width="1.9" height="8.2" rx="0.95" transform="rotate(60 12 12)" />
        <rect x="11.05" y="1.8" width="1.9" height="8.2" rx="0.95" transform="rotate(90 12 12)" />
        <rect x="11.05" y="1.8" width="1.9" height="8.2" rx="0.95" transform="rotate(120 12 12)" />
        <rect x="11.05" y="1.8" width="1.9" height="8.2" rx="0.95" transform="rotate(150 12 12)" />
        <rect x="11.05" y="1.8" width="1.9" height="8.2" rx="0.95" transform="rotate(180 12 12)" />
        <rect x="11.05" y="1.8" width="1.9" height="8.2" rx="0.95" transform="rotate(210 12 12)" />
        <rect x="11.05" y="1.8" width="1.9" height="8.2" rx="0.95" transform="rotate(240 12 12)" />
        <rect x="11.05" y="1.8" width="1.9" height="8.2" rx="0.95" transform="rotate(270 12 12)" />
        <rect x="11.05" y="1.8" width="1.9" height="8.2" rx="0.95" transform="rotate(300 12 12)" />
        <rect x="11.05" y="1.8" width="1.9" height="8.2" rx="0.95" transform="rotate(330 12 12)" />
        <circle cx="12" cy="12" r="2.7" />
      </g>
    </svg>
  );
}

/** Claude Code Desktop badge: rounded warm terracotta tile with crisp starburst + code cue */
export function IconClaudeCodeMark({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <rect width="28" height="28" rx="7.5" fill="#D97757" />
      <g fill="#FAF9F5" transform="translate(14 14)">
        <rect x="-1" y="-8.6" width="2" height="6.8" rx="1" />
        <rect x="-1" y="-8.6" width="2" height="6.8" rx="1" transform="rotate(36)" />
        <rect x="-1" y="-8.6" width="2" height="6.8" rx="1" transform="rotate(72)" />
        <rect x="-1" y="-8.6" width="2" height="6.8" rx="1" transform="rotate(108)" />
        <rect x="-1" y="-8.6" width="2" height="6.8" rx="1" transform="rotate(144)" />
        <rect x="-1" y="-8.6" width="2" height="6.8" rx="1" transform="rotate(180)" />
        <rect x="-1" y="-8.6" width="2" height="6.8" rx="1" transform="rotate(216)" />
        <rect x="-1" y="-8.6" width="2" height="6.8" rx="1" transform="rotate(252)" />
        <rect x="-1" y="-8.6" width="2" height="6.8" rx="1" transform="rotate(288)" />
        <rect x="-1" y="-8.6" width="2" height="6.8" rx="1" transform="rotate(324)" />
        <circle cx="0" cy="0" r="2.4" />
      </g>
    </svg>
  );
}

export function IconSidebar({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <line x1="9" y1="4" x2="9" y2="20" />
    </svg>
  );
}

export function IconPanelRight({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <line x1="15" y1="4" x2="15" y2="20" />
    </svg>
  );
}

export function IconArrowLeft({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

export function IconArrowRight({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M9 18l6-6-6-6" />
    </svg>
  );
}

export function IconArrowUp({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 19V5" />
      <path d="M5 12l7-7 7 7" />
    </svg>
  );
}

export function IconArrowDown({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 5v14" />
      <path d="M19 12l-7 7-7-7" />
    </svg>
  );
}

export function IconSearch({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.8-3.8" />
    </svg>
  );
}

export function IconPlus({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function IconTerminal({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <polyline points="4 17 10 11 4 5" />
      <line x1="12" y1="19" x2="20" y2="19" />
    </svg>
  );
}

export function IconCode({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <polyline points="16 18 22 12 16 6" />
      <polyline points="8 6 2 12 8 18" />
    </svg>
  );
}

export function IconLayers({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <polygon points="12 2 2 7 12 12 22 7 12 2" />
      <polyline points="2 17 12 22 22 17" />
      <polyline points="2 12 12 17 22 12" />
    </svg>
  );
}

export function IconInbox({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
      <path d="M5.45 5.11L2 12v6a2 2 0 002 2h16a2 2 0 002-2v-6l-3.45-6.89A2 2 0 0016.76 4H7.24a2 2 0 00-1.79 1.11z" />
    </svg>
  );
}

export function IconFlame({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 2c.7 3.1-1.5 4.9-2.7 6.4-1.2 1.5-2.3 3.1-2.3 5.4A5 5 0 0012 19a5 5 0 005-5.2c0-2.9-1.9-5-3-6.2-.2 1.6-1 2.5-2 2.9 0-2.5.7-5.6 0-8.5z" />
    </svg>
  );
}

export function IconGift({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M12 8v13" />
      <path d="M19 12v7a2 2 0 01-2 2H7a2 2 0 01-2-2v-7" />
      <path d="M7.5 8a2.5 2.5 0 010-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 010 5" />
    </svg>
  );
}

export function IconPin({ size = 13, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 01-1.11 1.79l-1.78.9A2 2 0 005 15.24V16h14v-.76a2 2 0 00-1.11-1.79l-1.78-.9A2 2 0 0115 10.76V6h1V4H8v2h1z" />
    </svg>
  );
}

export function IconClose({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

export function IconSun({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
}

export function IconMoon({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
    </svg>
  );
}

export function IconSettings({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z" />
    </svg>
  );
}

export function IconSend({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  );
}

export function IconRefresh({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M21 12a9 9 0 11-2.64-6.36L21 8" />
      <polyline points="21 3 21 8 16 8" />
    </svg>
  );
}

export function IconImage({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="M21 15l-5-5L5 21" />
    </svg>
  );
}

export function IconBookmark({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z" />
    </svg>
  );
}

export function IconDownload({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

export function IconCopy({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
    </svg>
  );
}

export function IconCheck({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

export function IconExternal({ size = 13, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
      <polyline points="15 3 21 3 21 9" />
      <line x1="10" y1="14" x2="21" y2="3" />
    </svg>
  );
}

export function IconUser({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5" />
    </svg>
  );
}

export function IconChevron({ size = 13, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export function IconWallet({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <rect x="2" y="5" width="20" height="14" rx="3" />
      <path d="M16 12h.01" />
    </svg>
  );
}

export function IconEdit({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4z" />
    </svg>
  );
}

export function IconSmile({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 14s1.5 2 4 2 4-2 4-2" />
      <line x1="9" y1="9" x2="9.01" y2="9" />
      <line x1="15" y1="9" x2="15.01" y2="9" />
    </svg>
  );
}

export function IconCompass({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="12" cy="12" r="9" />
      <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
    </svg>
  );
}

export function IconThumbUp({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M7 10v12H4a2 2 0 01-2-2v-8a2 2 0 012-2h3zm0 0l4-7a2 2 0 013 1.7V9h5.2a2 2 0 012 2.3l-1.3 8a2 2 0 01-2 1.7H7" />
    </svg>
  );
}

export function IconThumbDown({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M17 14V2h3a2 2 0 012 2v8a2 2 0 01-2 2h-3zm0 0l-4 7a2 2 0 01-3-1.7V15H4.8a2 2 0 01-2-2.3l1.3-8a2 2 0 012-1.7H17" />
    </svg>
  );
}

export function IconDrumstick({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M15.4 15.63a7.875 6 135 1 1 6.23-6.23 4.5 3.43 135 0 0-6.23 6.23" />
      <path d="m8.29 12.71-2.6 2.6a2.5 2.5 0 1 0-1.65 4.65A2.5 2.5 0 1 0 8.7 18.3l2.59-2.59" />
    </svg>
  );
}

export function IconSparkle({ size = 13, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
    </svg>
  );
}
