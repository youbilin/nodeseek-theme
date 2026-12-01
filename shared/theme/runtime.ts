/* ==========================================================================
   Theme Runtime — the single place where a theme tells the shared SDK who it is

   - Shared services never hardcode a theme id, mount id, storage prefix or
     origin; they read it from here.
   - `configureThemeRuntime()` runs once at the very top of each theme entry,
     before storage is touched and before the pre-paint guard installs.
   - The values come from the theme's own `theme.json`, so adding a theme is a
     data change, not a code change across the SDK.
   ========================================================================== */

export interface NsThemeBrand {
  /** Site brand shown in the theme chrome, e.g. "NodeSeek". */
  name: string;
  /** Small square icon, used as the userscript icon and compact chrome. */
  logoSmall: string;
  /** Wordmark used in wide chrome. */
  logoFull: string;
}

export interface NsThemeRuntime {
  /** Stable theme id, also the `themes/<id>` directory name. */
  id: string;
  displayName: string;
  version: string;
  /** Userscript script name, e.g. "nodeseek-apple-ui". */
  scriptName: string;
  /** Prefix for every CSS class the theme generates (`${classPrefix}-active`). */
  classPrefix: string;
  /** DOM id of the mount host created by the bootstrap. */
  mountId: string;
  /** DOM id of the shell root rendered inside the mount host. */
  rootId: string;
  /** Prefix for GM_* / localStorage keys. */
  storagePrefix: string;
  /** Userscript manager menu caption. */
  menuToggleLabel: string;
  colors: { light: string; dark: string };
}

export const DEFAULT_SITE_ORIGIN = 'https://www.nodeseek.com';

/**
 * Neutral fallback runtime.
 *
 * Nothing theme-specific may live here. A placeholder identity keeps a
 * mis-ordered import from silently inheriting another theme's prefixes or
 * storage namespace — it fails loudly instead.
 */
const BASE_RUNTIME: NsThemeRuntime = {
  id: 'unconfigured',
  displayName: 'Unconfigured Theme',
  version: '0.0.0',
  scriptName: 'nodeseek-unconfigured',
  classPrefix: 'ns-theme',
  mountId: 'ns-theme-mount',
  rootId: 'ns-theme-root',
  storagePrefix: 'ns_theme',
  menuToggleLabel: '切换主题 / 原版 NodeSeek',
  colors: { light: '#f5f5f7', dark: '#0e0e10' },
};

let current: NsThemeRuntime = { ...BASE_RUNTIME };

export type ThemeRuntimeInput = Partial<Omit<NsThemeRuntime, 'id' | 'colors'>> & {
  id: string;
  colors?: Partial<NsThemeRuntime['colors']>;
};

export interface ThemeManifestLike {
  id: string;
  name: string;
  displayName: string;
  version: string;
  runtime: {
    classPrefix: string;
    mountId?: string;
    storagePrefix?: string;
    menuToggleLabel?: string;
    colors: { light: string; dark: string };
  };
}

/** Derives a complete, normalized `NsThemeRuntime` directly from `theme.json`. */
export function resolveRuntimeFromManifest(manifest: ThemeManifestLike): NsThemeRuntime {
  const classPrefix = manifest.runtime.classPrefix;
  return {
    id: manifest.id,
    displayName: manifest.displayName || manifest.name || manifest.id,
    version: manifest.version,
    scriptName: manifest.name,
    classPrefix,
    mountId: manifest.runtime.mountId || `${classPrefix}-mount`,
    rootId: `${classPrefix}-root`,
    storagePrefix: manifest.runtime.storagePrefix || classPrefix.replace(/-/g, '_'),
    menuToggleLabel:
      manifest.runtime.menuToggleLabel || `切换 ${manifest.displayName || manifest.id} / 原版 NodeSeek`,
    colors: {
      light: manifest.runtime.colors?.light || BASE_RUNTIME.colors.light,
      dark: manifest.runtime.colors?.dark || BASE_RUNTIME.colors.dark,
    },
  };
}

/** Freezes the runtime identity. Called once from the theme entry. */
export function configureThemeRuntime(input: ThemeRuntimeInput): NsThemeRuntime {
  current = {
    ...BASE_RUNTIME,
    ...input,
    id: input.id,
    colors: { ...BASE_RUNTIME.colors, ...(input.colors || {}) },
  };
  return current;
}

export function getThemeRuntime(): NsThemeRuntime {
  return current;
}

/** Resolves a NodeSeek-relative URL (`/upload/...`, `//cdn...`) absolutely. */
export function siteUrl(path: string | null | undefined): string {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) return path;
  if (path.startsWith('//')) return `https:${path}`;
  const origin = DEFAULT_SITE_ORIGIN.replace(/\/+$/, '');
  if (path.startsWith('/')) return `${origin}${path}`;
  return `${origin}/${path}`;
}

/** Absolute URL for a discussion, NodeSeek's `/post-<id>-<page>` route. */
export function postUrl(postId: number, page = 1): string {
  return `${DEFAULT_SITE_ORIGIN}/post-${postId}-${page}`;
}
