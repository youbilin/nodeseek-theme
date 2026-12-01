import { readNamespacedValue, writeNamespacedValue } from '@ns-shared/services/storage';

export type ClaudeLogoMode =
  | 'claude-code'
  | 'claude-spark'
  | 'terminal'
  | 'minimal-ns'
  | 'custom-url'
  | 'custom-text';

export interface ClaudeLogoConfig {
  mode: ClaudeLogoMode;
  customUrl: string;
  customText: string;
  customBg: string;
  brandTitle: string;
  brandBadge: string;
}

export interface ClaudePrefs {
  logo: ClaudeLogoConfig;
  editorialSerif: boolean;
  compactList: boolean;
  artifactCollapseDefault: boolean;
  fontSize: 'sm' | 'md' | 'lg';
  sidebarCollapsed: boolean;
  sessionsCollapsed: boolean;
  sidebarWidth: number;
  inspectorWidth: number;
}

export interface ClaudeSessionItem {
  postId: number;
  title: string;
  categoryKey: string;
  categoryName: string;
  authorName: string;
  commentsCount: number;
  pinned: boolean;
  lastVisitedAt: number;
  activePage: number;
  scrollTop: number;
  hasDraft: boolean;
}

export const DEFAULT_CLAUDE_LOGO: ClaudeLogoConfig = {
  mode: 'claude-code',
  customUrl: '',
  customText: '✦',
  customBg: '#d97757',
  brandTitle: 'NodeSeek',
  brandBadge: 'Code',
};

export const DEFAULT_CLAUDE_PREFS: ClaudePrefs = {
  logo: DEFAULT_CLAUDE_LOGO,
  editorialSerif: true,
  compactList: false,
  artifactCollapseDefault: true,
  fontSize: 'md',
  sidebarCollapsed: false,
  sessionsCollapsed: false,
  sidebarWidth: 256,
  inspectorWidth: 460,
};

const PREFS_SUFFIX = 'prefs_v1';
const SESSIONS_SUFFIX = 'sessions_v1';

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(min, Math.min(max, n)));
}

function normalizeLogo(raw: Partial<ClaudeLogoConfig> | undefined): ClaudeLogoConfig {
  const mode = raw?.mode;
  const validModes: ClaudeLogoMode[] = [
    'claude-code',
    'claude-spark',
    'terminal',
    'minimal-ns',
    'custom-url',
    'custom-text',
  ];
  return {
    mode: mode && validModes.includes(mode) ? mode : DEFAULT_CLAUDE_LOGO.mode,
    customUrl: typeof raw?.customUrl === 'string' ? raw.customUrl.trim().slice(0, 120_000) : '',
    customText:
      typeof raw?.customText === 'string' && raw.customText.trim()
        ? raw.customText.trim().slice(0, 4)
        : DEFAULT_CLAUDE_LOGO.customText,
    customBg:
      typeof raw?.customBg === 'string' && /^#[0-9a-f]{3,8}$/i.test(raw.customBg.trim())
        ? raw.customBg.trim()
        : DEFAULT_CLAUDE_LOGO.customBg,
    brandTitle:
      typeof raw?.brandTitle === 'string' && raw.brandTitle.trim()
        ? raw.brandTitle.trim().slice(0, 24)
        : DEFAULT_CLAUDE_LOGO.brandTitle,
    brandBadge:
      typeof raw?.brandBadge === 'string' ? raw.brandBadge.trim().slice(0, 12) : DEFAULT_CLAUDE_LOGO.brandBadge,
  };
}

export function loadClaudePrefs(): ClaudePrefs {
  const raw = readNamespacedValue<Partial<ClaudePrefs>>(PREFS_SUFFIX, {});
  const fontSize = raw.fontSize === 'sm' || raw.fontSize === 'lg' ? raw.fontSize : 'md';
  return {
    logo: normalizeLogo(raw.logo),
    editorialSerif: raw.editorialSerif !== false,
    compactList: Boolean(raw.compactList),
    artifactCollapseDefault: raw.artifactCollapseDefault !== false,
    fontSize,
    sidebarCollapsed: Boolean(raw.sidebarCollapsed),
    sessionsCollapsed: Boolean(raw.sessionsCollapsed),
    sidebarWidth: clampNum(raw.sidebarWidth, 210, 340, DEFAULT_CLAUDE_PREFS.sidebarWidth),
    inspectorWidth: clampNum(raw.inspectorWidth, 340, 720, DEFAULT_CLAUDE_PREFS.inspectorWidth),
  };
}

export function saveClaudePrefs(next: ClaudePrefs): void {
  writeNamespacedValue(PREFS_SUFFIX, next);
}

export function loadStoredSessions(): ClaudeSessionItem[] {
  const raw = readNamespacedValue<unknown>(SESSIONS_SUFFIX, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (it): it is ClaudeSessionItem =>
        Boolean(it && typeof it === 'object' && typeof (it as ClaudeSessionItem).postId === 'number')
    )
    .slice(0, 16);
}

export function saveStoredSessions(list: ClaudeSessionItem[]): void {
  writeNamespacedValue(SESSIONS_SUFFIX, list.slice(0, 16));
}
