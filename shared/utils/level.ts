/* ==========================================================================
   NodeSeek Real-Time Level Calculator & Extended Level Engine (Lv7+)
   Official formula: coin_required(Lv) = Lv^2 * 100
   Official cap: Lv6 (3,600 drumsticks). Beyond Lv6, seamlessly continues
   computing Lv7 (4,900), Lv8 (6,400), Lv9 (8,100), Lv10 (10,000)...
   ========================================================================== */

export const OFFICIAL_MAX_LEVEL = 6;

export interface LevelInfo {
  /** Real-time level derived from coin (or officialRank fallback if coin unknown) */
  rawLevel: number;
  /** Official NodeSeek capped level (<= 6) */
  officialLevel: number;
  /** Displayed level (extended Lv7+ when enabled, else capped at Lv6) */
  displayLevel: number;
  /** Whether user's drumsticks exceed official Lv6 cap and extended mode is active */
  isExtended: boolean;
  /** Whether coin is known (enables real-time progress bar & exact countdown) */
  hasExactCoin: boolean;
  coin: number;
  /** Minimum coin threshold for displayLevel */
  currentMinCoin: number;
  /** Next level target (displayLevel + 1) */
  nextLevel: number;
  /** Coin threshold for nextLevel */
  nextLevelCoin: number;
  /** Coins accumulated inside the current level band */
  inLevelCoin: number;
  /** Total coins spanning the current level band */
  spanCoin: number;
  /** Coins still needed to reach nextLevel */
  remainingToNext: number;
  /** Exact percentage [0, 100] */
  progressPct: number;
  /** Visual progress bar width [4, 100] */
  barPct: number;
}

export function coinForLevel(level: number): number {
  const n = Math.max(0, Math.floor(level));
  return n * n * 100;
}

export function levelFromCoin(coin: number): number {
  if (!Number.isFinite(coin) || coin <= 0) return 0;
  return Math.floor(Math.sqrt(coin / 100));
}

export function computeLevelInfo(
  coin?: number,
  officialRank?: number,
  allowExtended = true
): LevelInfo {
  const hasExactCoin = typeof coin === 'number' && Number.isFinite(coin);
  const safeCoin = hasExactCoin ? Math.max(0, Math.floor(coin!)) : coinForLevel(officialRank ?? 0);
  const rawLevel = hasExactCoin ? levelFromCoin(safeCoin) : Math.max(0, Math.floor(officialRank ?? 0));
  const officialLevel =
    typeof officialRank === 'number' && Number.isFinite(officialRank) && !hasExactCoin
      ? Math.max(0, Math.floor(officialRank))
      : Math.min(rawLevel, OFFICIAL_MAX_LEVEL);

  const displayLevel = allowExtended ? rawLevel : officialLevel;
  const isExtended = Boolean(allowExtended && rawLevel > OFFICIAL_MAX_LEVEL);

  const currentMinCoin = coinForLevel(displayLevel);
  const nextLevel = displayLevel + 1;
  const nextLevelCoin = coinForLevel(nextLevel);
  const spanCoin = Math.max(1, nextLevelCoin - currentMinCoin);
  const inLevelCoin = Math.max(0, safeCoin - currentMinCoin);
  const remainingToNext = Math.max(0, nextLevelCoin - safeCoin);

  // If extended mode is OFF and user already exceeded official cap Lv6, bar stays full at 100%
  const cappedOverflow = !allowExtended && safeCoin >= nextLevelCoin;
  const progressPct = cappedOverflow
    ? 100
    : Math.max(0, Math.min(100, (inLevelCoin / spanCoin) * 100));
  const barPct = safeCoin <= currentMinCoin ? 4 : Math.max(4, Math.min(100, progressPct));

  return {
    rawLevel,
    officialLevel,
    displayLevel,
    isExtended,
    hasExactCoin,
    coin: safeCoin,
    currentMinCoin,
    nextLevel,
    nextLevelCoin,
    inLevelCoin,
    spanCoin,
    remainingToNext,
    progressPct,
    barPct,
  };
}

export interface LevelMilestone {
  level: number;
  requiredCoin: number;
  reached: boolean;
  isCurrent: boolean;
  isExtended: boolean;
  remaining: number;
}

export function buildLevelMilestones(
  coin: number,
  allowExtended = true
): LevelMilestone[] {
  const info = computeLevelInfo(coin, undefined, allowExtended);
  const maxShown = allowExtended
    ? Math.max(OFFICIAL_MAX_LEVEL + 4, info.displayLevel + 3)
    : OFFICIAL_MAX_LEVEL;
  const start = info.displayLevel > 7 ? Math.max(OFFICIAL_MAX_LEVEL, info.displayLevel - 2) : 1;

  const list: LevelMilestone[] = [];
  for (let lv = start; lv <= maxShown; lv++) {
    const req = coinForLevel(lv);
    list.push({
      level: lv,
      requiredCoin: req,
      reached: info.coin >= req,
      isCurrent: lv === info.displayLevel,
      isExtended: lv > OFFICIAL_MAX_LEVEL,
      remaining: Math.max(0, req - info.coin),
    });
  }
  return list;
}

export function estimateDaysToLevel(remainingCoins: number, dailyGain = 5): number {
  if (remainingCoins <= 0) return 0;
  return Math.ceil(remainingCoins / Math.max(1, dailyGain));
}

export function formatLevelTooltip(info: LevelInfo): string {
  const parts = [`当前 Lv${info.displayLevel}`];
  if (info.hasExactCoin) {
    parts.push(`鸡腿 ${info.coin.toLocaleString()}`);
    if (info.remainingToNext > 0) {
      parts.push(`距 Lv${info.nextLevel} 还差 ${info.remainingToNext.toLocaleString()} 鸡腿 (${info.progressPct.toFixed(1)}%)`);
    } else if (!info.isExtended && info.coin >= coinForLevel(OFFICIAL_MAX_LEVEL + 1)) {
      parts.push(`可在设置开启超限等级续算`);
    }
  }
  return parts.join(' · ');
}

/* ── Registration Days & Progressive Prestige Tier Helpers ────────────────── */
const MS_PER_DAY = 86_400_000;

export type LevelPrestigeTier = 'lv-0' | 'lv-2' | 'lv-4' | 'lv-6' | 'lv-7' | 'lv-10';
export type DaysPrestigeTier = 'd-0' | 'd-1' | 'd-2' | 'd-3' | 'd-4' | 'd-5' | 'd-6';

export function computeJoinDays(
  createdAt: string | number | Date | undefined | null,
  nowMs: number = Date.now()
): number | null {
  if (createdAt === undefined || createdAt === null || createdAt === '') return null;
  let ts: number;
  if (createdAt instanceof Date) {
    ts = createdAt.getTime();
  } else if (typeof createdAt === 'number') {
    ts = createdAt < 1e12 ? createdAt * 1000 : createdAt;
  } else {
    const trimmed = createdAt.trim();
    if (!trimmed) return null;
    ts = Date.parse(trimmed);
    if (!Number.isFinite(ts) && /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(trimmed)) {
      ts = Date.parse(trimmed.replace(/\s+/, 'T'));
    }
  }
  if (!Number.isFinite(ts) || ts <= 0) return null;
  const diff = nowMs - ts;
  if (diff < 0) return 1;
  return Math.max(1, Math.floor(diff / MS_PER_DAY) + 1);
}

export function formatJoinDate(createdAt: string | number | Date | undefined | null): string | null {
  if (createdAt === undefined || createdAt === null || createdAt === '') return null;
  let ts: number;
  if (createdAt instanceof Date) {
    ts = createdAt.getTime();
  } else if (typeof createdAt === 'number') {
    ts = createdAt < 1e12 ? createdAt * 1000 : createdAt;
  } else {
    const trimmed = String(createdAt).trim();
    ts = Date.parse(trimmed);
    if (!Number.isFinite(ts) && /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(trimmed)) {
      ts = Date.parse(trimmed.replace(/\s+/, 'T'));
    }
  }
  if (!Number.isFinite(ts) || ts <= 0) return null;
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function resolveLevelTier(level: number | undefined | null): LevelPrestigeTier {
  const lv = typeof level === 'number' && Number.isFinite(level) ? Math.floor(level) : 0;
  if (lv >= 10) return 'lv-10';
  if (lv >= 7) return 'lv-7';
  if (lv >= 6) return 'lv-6';
  if (lv >= 4) return 'lv-4';
  if (lv >= 2) return 'lv-2';
  return 'lv-0';
}

export function resolveDaysTier(days: number | undefined | null): DaysPrestigeTier {
  const d = typeof days === 'number' && Number.isFinite(days) && days > 0 ? Math.floor(days) : 0;
  const bucket = Math.min(6, Math.floor(d / 200));
  return `d-${bucket}` as DaysPrestigeTier;
}

export function formatJoinDaysTooltip(days: number, dateStr?: string | null): string {
  return dateStr
    ? `注册于 ${dateStr} · 已加入 NodeSeek ${days} 天`
    : `已加入 NodeSeek ${days} 天`;
}
