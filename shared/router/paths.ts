/* ==========================================================================
   Route tables shared by the runtime router and the build scripts.

   This module must stay dependency-free and browser-API-free: `build/theme-vite.ts`
   imports it from Node to derive each theme's `@match` / `@exclude` patterns, so a
   `window` reference here would break the build.
   ========================================================================== */

/** Auth / verification pages: never injected, Cloudflare Turnstile lives here. */
export const EXCLUDED_PATHS = [
  '/signIn.html',
  '/register.html',
  '/emailSignIn.html',
  '/smsSignIn.html',
  '/forgetPassword.html',
] as const;

/** Handed back to native NodeSeek panels; only the chrome is touched. */
export const TIER3_PREFIXES = ['/setting', '/invite', '/lucky'] as const;

/** Paths the theme fully takes over (Tier 1 / 2 SPA shell). */
export const SHELL_PATH_PREFIXES = [
  '/categories/',
  '/post-',
  '/page-',
  '/award',
  '/search',
  '/space/',
  '/notification',
  '/new-discussion',
  '/progress',
  '/credit',
  '/stardust',
  '/fans',
  '/board',
  '/ruling',
  '/providers',
  '/friends',
  '/member',
] as const;

export const DEFAULT_ORIGINS = ['https://www.nodeseek.com', 'https://nodeseek.com'] as const;

/**
 * Userscript `@exclude` patterns for the given origins.
 *
 * Derived from the tables above instead of being hand-copied into every
 * `vite.config.ts`, so a new auth page only has to be added once.
 */
export function buildUserscriptExclude(origins: readonly string[] = DEFAULT_ORIGINS): string[] {
  const patterns: string[] = [];
  for (const origin of origins) {
    const base = origin.replace(/\/+$/, '');
    for (const prefix of EXCLUDED_PATHS) {
      patterns.push(`${base}${prefix}*`);
    }
  }
  return patterns;
}

/** True when the theme must not inject at all. */
export function isExcludedPath(path: string): boolean {
  return EXCLUDED_PATHS.some((prefix) => path.startsWith(prefix));
}

export type Tier3Kind = 'setting' | 'invite' | 'lucky' | 'other';

/** Tier 3 classification for a path, or null when the path is not Tier 3. */
export function tier3KindFor(path: string): Tier3Kind | null {
  const hit = TIER3_PREFIXES.find((prefix) => path === prefix || path.startsWith(`${prefix}/`));
  if (!hit) return null;
  if (hit === '/setting') return 'setting';
  if (hit === '/invite') return 'invite';
  if (hit === '/lucky') return 'lucky';
  return 'other';
}

/** True when the path belongs to the fully themed SPA shell. */
export function isShellPath(path: string): boolean {
  return path === '/' || SHELL_PATH_PREFIXES.some((prefix) => path.startsWith(prefix));
}
