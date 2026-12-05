/* ==========================================================================
   Theme build config factory

   A theme's `vite.config.ts` is three lines:

     import { defineConfig } from 'vite';
     import { createThemeViteConfig } from '../../build/theme-vite';

     export default defineConfig(createThemeViteConfig(__dirname));

   Everything theme-specific — script name, version, description, match
   patterns, download/update URL, icon, @connect hosts — is read from
   `theme.json`. Metadata can therefore no longer drift between
   package.json / theme.json / vite.config.ts, which is exactly how all three
   themes ended up shipping hand-copied banners.
   ========================================================================== */

import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import type { UserConfig } from 'vite';
import preact from '@preact/preset-vite';
import monkey from 'vite-plugin-monkey';
import { buildUserscriptExclude, DEFAULT_ORIGINS } from '../shared/router/paths';

export { DEFAULT_ORIGINS };

/** Injected by the userscript manager when the bundle runs under @grant. */
declare function GM_addStyle(css: string): void;

export interface ThemeColors {
  light: string;
  dark: string;
}

export interface ThemeRuntimeManifest {
  /** Every generated CSS class starts with this. */
  classPrefix: string;
  /** DOM id of the mount host. Defaults to `${classPrefix}-mount`. */
  mountId?: string;
  /** GM_* / localStorage namespace. Defaults to classPrefix with `-` → `_`. */
  storagePrefix?: string;
  /** Userscript manager menu caption. */
  menuToggleLabel?: string;
  /** Canvas colours used by the zero-FOUC pre-paint guard. */
  colors: ThemeColors;
}

export interface ThemeUserscriptManifest {
  namespace: string;
  homepage: string;
  support: string;
  /** Raw base, e.g. https://raw.githubusercontent.com/<owner>/<repo>/main */
  rawBase: string;
  /** Site origins to match. Defaults to the two NodeSeek origins. */
  origins?: string[];
  /** Extra `@connect` hosts beyond the theme's own origin. */
  connect?: string[];
  /** Extra `@grant` entries on top of the SDK's default set. */
  grant?: string[];
  /** Userscript icon. Defaults to the NodeSeek favicon. */
  icon?: string;
}

export interface ThemeManifest {
  id: string;
  /** Userscript script name, e.g. "nodeseek-apple-ui". */
  name: string;
  displayName: string;
  version: string;
  author: string;
  license: string;
  description: string;
  entry: string;
  dist: string;
  tags?: string[];
  /** Build budgets enforced by `npm run build`. */
  budget?: { raw?: number; gzip?: number };
  runtime: ThemeRuntimeManifest;
  userscript: ThemeUserscriptManifest;
}

export const DEFAULT_ICON =
  'https://www.nodeseek.com/static/image/favicon/android-chrome-192x192.png';

/** The SDK's baseline @grant set; a theme only adds to it. */
export const DEFAULT_GRANTS = [
  'unsafeWindow',
  'GM_getValue',
  'GM_setValue',
  'GM_deleteValue',
  'GM_xmlhttpRequest',
  'GM_registerMenuCommand',
  'GM_addStyle',
] as const;

/**
 * `@grant` is a closed union in vite-plugin-monkey's types; a manifest may name
 * any GrantType string, so the merge is asserted once here instead of at every
 * call site.
 */
type UserscriptGrants = NonNullable<
  NonNullable<Parameters<typeof monkey>[0]>['userscript']
>['grant'];

/** External hosts the theme's image upload & ruling index pipelines talk to. */
export const DEFAULT_CONNECT = [
  'api.nodeimage.com',
  'www.nodeimage.com',
  'nodeimage.com',
  'nsrule.bulo.top',
];

const REQUIRED_FIELDS: Array<keyof ThemeManifest> = [
  'id',
  'name',
  'displayName',
  'version',
  'description',
  'entry',
  'dist',
  'runtime',
  'userscript',
];

export function readThemeManifest(themeRoot: string): ThemeManifest {
  const manifestPath = resolve(themeRoot, 'theme.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`[theme-vite] 缺少 theme.json: ${manifestPath}`);
  }

  let manifest: ThemeManifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as ThemeManifest;
  } catch (error) {
    throw new Error(`[theme-vite] ${manifestPath} 不是合法 JSON: ${(error as Error).message}`);
  }

  for (const key of REQUIRED_FIELDS) {
    if (!manifest[key]) {
      throw new Error(`[theme-vite] ${manifestPath} 缺少字段 "${String(key)}"`);
    }
  }
  const dirName = basename(themeRoot);
  if (manifest.id !== dirName) {
    throw new Error(`[theme-vite] ${manifestPath} 的 id "${manifest.id}" 与目录名 "${dirName}" 不一致`);
  }
  if (!manifest.runtime.classPrefix) {
    throw new Error(`[theme-vite] ${manifestPath} 缺少 runtime.classPrefix`);
  }
  if (!manifest.runtime.colors?.light || !manifest.runtime.colors?.dark) {
    throw new Error(`[theme-vite] ${manifestPath} 缺少 runtime.colors.light / dark`);
  }
  if (!/^\d+\.\d+\.\d+/.test(String(manifest.version))) {
    throw new Error(`[theme-vite] ${manifestPath} 的 version "${manifest.version}" 不是 semver`);
  }
  if (!existsSync(resolve(themeRoot, manifest.entry))) {
    throw new Error(`[theme-vite] entry 不存在: ${resolve(themeRoot, manifest.entry)}`);
  }

  return manifest;
}

/** Normalised runtime identity — the values `configureThemeRuntime()` receives. */
export function resolveRuntime(manifest: ThemeManifest) {
  const { classPrefix } = manifest.runtime;
  return {
    classPrefix,
    mountId: manifest.runtime.mountId || `${classPrefix}-mount`,
    rootId: `${classPrefix}-root`,
    storagePrefix:
      manifest.runtime.storagePrefix || classPrefix.replace(/-/g, '_'),
    colors: manifest.runtime.colors,
  };
}

/** Absolute install/update URL for the built bundle. */
export function resolveScriptUrl(manifest: ThemeManifest): string {
  const rawBase = manifest.userscript.rawBase.replace(/\/+$/, '');
  const distRel = manifest.dist.replace(/^\.?\//, '');
  return `${rawBase}/themes/${manifest.id}/${distRel}`;
}

/**
 * `cssSideEffects` that never loses the theme stylesheet across desktop and
 * mobile/tablet userscript managers (Tampermonkey, Violentmonkey, ScriptCat,
 * Safari Userscripts, Stay, Via, Edge Mobile, Firefox Android).
 *
 * At `@run-at document-start`, `document.head` is often `null`. Several mobile
 * managers implement `GM_addStyle` naively as `document.head.appendChild(...)`,
 * which throws an uncaught error and aborts the entire script before mount, or
 * silently drops the stylesheet. Injecting a `<style>` directly into
 * `document.head || document.documentElement` and promoting it into `<head>`
 * once parsed avoids the crash and guarantees theme rules override site CSS.
 */
function cssInjector() {
  return () => (css: string) => {
    let styleEl: HTMLStyleElement | null = null;
    const ensureMounted = (): boolean => {
      const head = document.head;
      const target = head || document.documentElement;
      if (!target) return false;
      try {
        if (!styleEl) {
          styleEl = document.createElement('style');
          styleEl.setAttribute('data-ns-theme-css', '1');
          styleEl.textContent = css;
        }
        if (!styleEl.isConnected || (head && styleEl.parentNode !== head)) {
          target.appendChild(styleEl);
        }
        return Boolean(head && styleEl.isConnected && styleEl.parentNode === head);
      } catch {
        try {
          if (typeof GM_addStyle === 'function') {
            GM_addStyle(css);
            return true;
          }
        } catch {
          // ignore
        }
        return false;
      }
    };
    if (ensureMounted()) return;
    const observer = new MutationObserver(() => {
      if (ensureMounted()) observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
    const onReady = () => {
      if (ensureMounted()) observer.disconnect();
    };
    document.addEventListener('DOMContentLoaded', onReady, { once: true });
    window.addEventListener('load', onReady, { once: true });
  };
}

export function createThemeViteConfig(themeRoot: string): UserConfig {
  const repoRoot = resolve(themeRoot, '..', '..');
  const manifest = readThemeManifest(themeRoot);
  const runtime = resolveRuntime(manifest);

  const origins = manifest.userscript.origins?.length
    ? manifest.userscript.origins
    : DEFAULT_ORIGINS;
  const scriptUrl = resolveScriptUrl(manifest);

  return {
    root: themeRoot,
    resolve: {
      alias: {
        '@ns-shared': resolve(repoRoot, 'shared'),
      },
    },
    plugins: [
      preact(),
      monkey({
        entry: resolve(themeRoot, manifest.entry),
        userscript: {
          name: manifest.name,
          namespace: manifest.userscript.namespace,
          version: manifest.version,
          description: manifest.description,
          author: manifest.author,
          license: manifest.license,
          homepageURL: manifest.userscript.homepage,
          supportURL: manifest.userscript.support,
          downloadURL: scriptUrl,
          updateURL: scriptUrl,
          match: origins.map((origin) => `${origin.replace(/\/+$/, '')}/*`),
          exclude: buildUserscriptExclude(origins),
          icon: manifest.userscript.icon || DEFAULT_ICON,
          'run-at': 'document-start',
          grant: [...new Set([...DEFAULT_GRANTS, ...(manifest.userscript.grant || [])])] as UserscriptGrants,
          connect: [...new Set([...DEFAULT_CONNECT, ...(manifest.userscript.connect || []), '*'])],
        },
        build: {
          fileName: basename(manifest.dist),
          cssSideEffects: cssInjector(),
        },
      }),
    ],
    build: {
      outDir: resolve(themeRoot, 'dist'),
      emptyOutDir: true,
      target: 'es2020',
      minify: 'esbuild',
      reportCompressedSize: true,
    },
    define: {
      __NS_THEME_ID__: JSON.stringify(manifest.id),
      __NS_THEME_VERSION__: JSON.stringify(manifest.version),
      __NS_THEME_CLASS_PREFIX__: JSON.stringify(runtime.classPrefix),
    },
  };
}
