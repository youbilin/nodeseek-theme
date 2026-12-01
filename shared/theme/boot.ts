/* ==========================================================================
   Unified Theme Entrypoint Helper

   Turns every theme's `src/main.tsx` into a declarative ~10-line entry:

     import manifest from '../theme.json';
     import { mountNodeSeekTheme } from '@ns-shared/theme/boot';
     import { App } from './App';

     mountNodeSeekTheme(manifest, {
       render: (host, runtime) => render(<App runtime={runtime} />, host),
     });

   Guarantees the strict initialization order enforced by architecture checks:
     1. configureThemeRuntime(resolveRuntimeFromManifest(manifest))
     2. configureStorageNamespace(runtime.storagePrefix)
     3. optional synchronous `prepare(runtime)` hook (e.g. custom palettes)
     4. bootstrapNodeSeekTheme(...) with optional route-scope guard
   ========================================================================== */

import { bootstrapNodeSeekTheme, type ThemeBootstrapOptions } from '../bootstrap/prepaint';
import {
  configureStorageNamespace,
  loadSettings as defaultLoadSettings,
  saveSettings as defaultSaveSettings,
} from '../services/storage';
import type { ThemeBaseSettings } from '../types/nodeseek';
import {
  configureThemeRuntime,
  resolveRuntimeFromManifest,
  type NsThemeRuntime,
  type ThemeManifestLike,
} from './runtime';

export interface ThemePrepaintOverride {
  lightBg?: string;
  darkBg?: string;
  scheme?: 'light' | 'dark';
}

export interface MountNodeSeekThemeOptions {
  /** Mounts the theme root UI into the created `#<mountId>` container. */
  mountApp: (host: HTMLElement, runtime: NsThemeRuntime) => void;
  /**
   * Optional synchronous hook executed right after storage is configured and
   * right before the pre-paint guard installs. Useful for themes with custom
   * palette stores (such as `soft`) that override the zero-FOUC canvas color.
   */
  prepare?: (runtime: NsThemeRuntime) => ThemePrepaintOverride | void;
  /**
   * Optional route-scope filter. Pass either:
   * - a predicate `(pathname) => boolean`, or
   * - a list of exact paths / prefixes (`'/'`, `'/post-'`, `'/categories/'`, ...)
   *
   * Any non-matching path automatically falls back to Tier 3 before first paint.
   */
  shellRoutes?: readonly string[] | ((pathname: string) => boolean);
  loadSettings?: () => ThemeBaseSettings;
  saveSettings?: (next: ThemeBaseSettings) => void;
}

function compileShellRouteMatcher(
  shellRoutes: MountNodeSeekThemeOptions['shellRoutes']
): ThemeBootstrapOptions['isShellRoute'] {
  if (!shellRoutes) return undefined;
  if (typeof shellRoutes === 'function') return shellRoutes;
  const exact = new Set<string>();
  const prefixes: string[] = [];
  for (const entry of shellRoutes) {
    if (entry === '/' || (!entry.endsWith('/') && !entry.endsWith('-'))) {
      exact.add(entry);
    }
    if (entry !== '/') prefixes.push(entry);
  }
  return (pathname: string) => {
    if (exact.has(pathname)) return true;
    return prefixes.some((prefix) =>
      prefix.endsWith('/') || prefix.endsWith('-')
        ? pathname.startsWith(prefix)
        : pathname === prefix || pathname.startsWith(`${prefix}/`)
    );
  };
}

/**
 * Configures theme runtime + storage namespace from `theme.json`, runs any
 * synchronous `prepare` step, and boots the zero-FOUC pre-paint guard.
 */
export function mountNodeSeekTheme(
  manifest: ThemeManifestLike,
  options: MountNodeSeekThemeOptions
): NsThemeRuntime {
  const runtime = configureThemeRuntime(resolveRuntimeFromManifest(manifest));
  configureStorageNamespace(runtime.storagePrefix);

  const override = options.prepare?.(runtime) || undefined;
  const lightBg = override?.lightBg || runtime.colors.light;
  const darkBg = override?.darkBg || runtime.colors.dark;

  bootstrapNodeSeekTheme({
    lightBg,
    darkBg,
    loadSettings: options.loadSettings || defaultLoadSettings,
    saveSettings: options.saveSettings || defaultSaveSettings,
    isShellRoute: compileShellRouteMatcher(options.shellRoutes),
    resolveInitialTheme: override?.scheme ? () => override.scheme! : undefined,
    mountApp: (host) => options.mountApp(host, runtime),
  });

  return runtime;
}
