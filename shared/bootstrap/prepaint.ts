/* ==========================================================================
   Shared Zero-FOUC Pre-Paint Guard & Theme Bootstrapper
   - Runs synchronously at @run-at document-start BEFORE first browser paint
   - Handles Excluded auth/Turnstile paths, Tier 1-2 SPA Shell, Tier 3 Native
   - Built-in 1.8s failsafe timer & Cloudflare interstitial auto-backoff
   ========================================================================== */

import type { ThemeBaseSettings } from '../types/nodeseek';
import { getRuntimePageConfig, installEarlyConfigCapture } from '../services/nodeseek-api';
import { getThemeRuntime } from '../theme/runtime';
import { isExcludedPath, isShellPath, tier3KindFor, type Tier3Kind } from '../router/paths';

declare function GM_registerMenuCommand(caption: string, onClick: () => void): void;

/** Re-exported so existing theme code keeps importing them from the bootstrap. */
export { EXCLUDED_PATHS, SHELL_PATH_PREFIXES, TIER3_PREFIXES } from '../router/paths';

/**
 * Identity (`classPrefix` / `mountId` / `menuToggleLabel`) comes from
 * `configureThemeRuntime()`, so a theme never restates it here.
 * Only the parts that belong to the boot sequence are passed in.
 */
export interface ThemeBootstrapOptions {
  /** Light theme canvas background hex for zero-FOUC paint */
  lightBg: string;
  /** Dark theme canvas background hex for zero-FOUC paint */
  darkBg: string;
  loadSettings: () => ThemeBaseSettings;
  saveSettings: (next: ThemeBaseSettings) => void;
  mountApp: (host: HTMLElement) => void;
  /**
   * Optional route-scope predicate for focused themes that only take over a
   * subset of NodeSeek paths. Returning `false` downgrades the path to Tier 3
   * (`${classPrefix}-tier3-other`) *before first paint*, avoiding any hide/flash
   * on unimplemented pages.
   */
  isShellRoute?: (pathname: string) => boolean;
  /**
   * Optional initial scheme override for themes whose light/dark state comes
   * from a custom preset store rather than `ThemeBaseSettings.theme`.
   */
  resolveInitialTheme?: (settings: ThemeBaseSettings) => 'light' | 'dark';
}

function resolveThemeSync(mode: 'auto' | 'light' | 'dark'): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  try {
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function classifyPathSync(
  path: string,
  customShellCheck?: (pathname: string) => boolean
): {
  mode: 'tier1' | 'tier3' | 'unknown';
  tier3Kind?: Tier3Kind;
} {
  const tier3Kind = tier3KindFor(path);
  if (tier3Kind) return { mode: 'tier3', tier3Kind };
  if (customShellCheck) {
    return customShellCheck(path) ? { mode: 'tier1' } : { mode: 'tier3', tier3Kind: 'other' };
  }
  if (isShellPath(path)) return { mode: 'tier1' };
  return { mode: 'unknown' };
}

/**
 * Synchronizes `<html>` active / tier3 state classes and Tier 3 body layout
 * classes using the configured theme `classPrefix`, so themes never hardcode
 * prefix strings in `App.tsx`.
 */
export function syncHtmlRouteClasses(
  mode: 'shell' | 'tier3',
  options?: { tier3Kind?: Tier3Kind; isDark?: boolean }
): void {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  if (!html) return;
  const { classPrefix } = getThemeRuntime();
  const activeClass = `${classPrefix}-active`;
  const tier3Class = `${classPrefix}-tier3`;

  html.classList.remove(
    activeClass,
    tier3Class,
    `${tier3Class}-setting`,
    `${tier3Class}-invite`,
    `${tier3Class}-lucky`,
    `${tier3Class}-other`
  );

  if (mode === 'tier3') {
    const kind = options?.tier3Kind || 'other';
    html.classList.add(tier3Class, `${tier3Class}-${kind}`);
    const isDark =
      options?.isDark ?? html.getAttribute('data-ns-theme') === 'dark';
    if (document.body) {
      document.body.classList.toggle('dark-layout', isDark);
      document.body.classList.toggle('light-layout', !isDark);
    }
  } else {
    html.classList.add(activeClass);
  }
}

export function bootstrapNodeSeekTheme(options: ThemeBootstrapOptions): void {
  const {
    lightBg,
    darkBg,
    loadSettings,
    saveSettings,
    mountApp,
    isShellRoute,
    resolveInitialTheme,
  } = options;
  const { classPrefix, mountId, menuToggleLabel } = getThemeRuntime();

  const prepaintClass = `${classPrefix}-prepaint`;
  const activeClass = `${classPrefix}-active`;
  const tier3Class = `${classPrefix}-tier3`;
  const prepaintStyleId = `${classPrefix}-prepaint-css`;

  let prepaintFailsafeTimer: number | null = null;
  let prepaintObserver: MutationObserver | null = null;
  let mountWaitObserver: MutationObserver | null = null;
  let mountWaitTimer: number | null = null;
  let revealRafId: number | null = null;
  let revealFallbackTimer: number | null = null;
  let detectedTier3Kind: 'setting' | 'invite' | 'lucky' | 'other' | null = null;

  const isCloudflareChallengePage = (): boolean => {
    if (
      document.getElementById('challenge-running') ||
      document.getElementById('challenge-stage') ||
      document.getElementById('cf-wrapper') ||
      document.querySelector('.cf-browser-verification, input[name="cf-turnstile-response"]')
    ) {
      return true;
    }
    const title = (document.title || '').trim().toLowerCase();
    return title === 'just a moment...' || title.includes('attention required');
  };

  const hasNodeSeekMarkers = (): boolean => {
    const cfg = getRuntimePageConfig();
    if (cfg.pageType || cfg.user || (cfg.allCategory && cfg.allCategory.length > 0)) {
      return true;
    }
    return Boolean(
      document.getElementById('nsk-head') ||
        document.getElementById('nsk-frame') ||
        document.getElementById('nsk-body') ||
        document.getElementById('nsk-body-left') ||
        document.getElementById('temp-script') ||
        document.querySelector('.sample-panel, ul.post-list, .content-item')
    );
  };

  const stopMountWaiters = (): void => {
    if (mountWaitObserver !== null) {
      mountWaitObserver.disconnect();
      mountWaitObserver = null;
    }
    if (mountWaitTimer !== null) {
      window.clearTimeout(mountWaitTimer);
      mountWaitTimer = null;
    }
  };

  const clearPrePaint = (stripAllClasses = false): void => {
    if (prepaintFailsafeTimer !== null) {
      window.clearTimeout(prepaintFailsafeTimer);
      prepaintFailsafeTimer = null;
    }
    if (prepaintObserver !== null) {
      prepaintObserver.disconnect();
      prepaintObserver = null;
    }
    if (revealRafId !== null) {
      cancelAnimationFrame(revealRafId);
      revealRafId = null;
    }
    if (revealFallbackTimer !== null) {
      window.clearTimeout(revealFallbackTimer);
      revealFallbackTimer = null;
    }
    const html = document.documentElement;
    if (!html) return;
    html.classList.remove(prepaintClass);
    if (stripAllClasses) {
      html.classList.remove(
        activeClass,
        tier3Class,
        `${tier3Class}-setting`,
        `${tier3Class}-invite`,
        `${tier3Class}-lucky`,
        `${tier3Class}-other`
      );
      document.getElementById(prepaintStyleId)?.remove();
    }
  };

  const installPrePaintGuard = (): void => {
    if (window.top !== window.self) return;
    if (location.protocol !== 'https:' && location.protocol !== 'http:') return;
    const path = location.pathname;
    if (isExcludedPath(path)) return;

    const settings = loadSettings();
    if (!settings.enabled) return;

    const applyToHtml = (): boolean => {
      const html = document.documentElement;
      if (!html) return false;

      const theme = resolveInitialTheme
        ? resolveInitialTheme(settings)
        : resolveThemeSync(settings.theme);
      html.setAttribute('data-ns-theme', theme);
      html.classList.add(prepaintClass);

      const route = classifyPathSync(path, isShellRoute);
      if (route.mode === 'tier3') {
        detectedTier3Kind = route.tier3Kind || 'other';
        html.classList.add(tier3Class, `${tier3Class}-${detectedTier3Kind}`);
      } else if (route.mode === 'tier1') {
        html.classList.add(activeClass);
      }

      if (!document.getElementById(prepaintStyleId)) {
        const s = document.createElement('style');
        s.id = prepaintStyleId;
        s.textContent = `
          #${mountId} {
            text-align: left !important;
            line-height: normal !important;
          }
          html.${prepaintClass},
          html.${prepaintClass} body {
            background: ${lightBg} !important;
            background-image: none !important;
          }
          html.${prepaintClass}[data-ns-theme="dark"],
          html.${prepaintClass}[data-ns-theme="dark"] body {
            background: ${darkBg} !important;
            background-image: none !important;
          }
          html.${prepaintClass} body > *:not(#${mountId}) {
            opacity: 0 !important;
            visibility: hidden !important;
          }
          html.${activeClass},
          html.${activeClass} body {
            height: 100%;
            height: 100dvh;
          }
          html.${activeClass} body > header,
          html.${activeClass} body > section#nsk-frame,
          html.${activeClass} body > footer,
          html.${activeClass} body > #fast-nav-button-group,
          html.${activeClass} body > .hover-user-card,
          html.${activeClass} body > .image-box {
            display: none !important;
          }
          html.${tier3Class} body > header,
          html.${tier3Class} body > footer,
          html.${tier3Class} #nsk-left-panel-container,
          html.${tier3Class} #nsk-right-panel-container,
          html.${tier3Class} #fast-nav-button-group,
          html.${tier3Class} body > .hover-user-card {
            display: none !important;
          }
        `;
        (document.head || html).appendChild(s);
      }

      prepaintFailsafeTimer = window.setTimeout(() => {
        const isNodeSeekPage = Boolean(document.getElementById(mountId) || hasNodeSeekMarkers());
        clearPrePaint(!isNodeSeekPage);
      }, 2400);
      return true;
    };

    if (!applyToHtml()) {
      const mo = new MutationObserver(() => {
        if (applyToHtml()) {
          mo.disconnect();
          if (prepaintObserver === mo) prepaintObserver = null;
        }
      });
      prepaintObserver = mo;
      mo.observe(document, { childList: true });
    }
  };

  const shouldHardSkipMount = (): boolean => {
    if (window.top !== window.self) return true;
    if (location.protocol !== 'https:' && location.protocol !== 'http:') return true;
    const path = location.pathname;
    if (isExcludedPath(path)) return true;
    if (isCloudflareChallengePage()) return true;
    return false;
  };

  const isTier3ContentReady = (): boolean => {
    if (detectedTier3Kind === 'lucky') {
      return Boolean(document.querySelector('.sample-panel > form, .sample-panel .hero-div'));
    }
    if (detectedTier3Kind === 'setting') {
      return Boolean(document.querySelector('#user-setting-panel .selector'));
    }
    if (detectedTier3Kind === 'invite') {
      return Boolean(document.querySelector('.invite-panel, #nsk-body-left'));
    }
    return Boolean(document.querySelector('#nsk-frame, .sample-panel'));
  };

  const revealWhenReady = (): void => {
    const html = document.documentElement;
    if (!html || !html.classList.contains(prepaintClass)) return;

    if (!html.classList.contains(tier3Class)) {
      revealRafId = requestAnimationFrame(() => {
        revealRafId = null;
        clearPrePaint(false);
      });
      // Mobile browsers may throttle rAF during initial navigation / bfcache restore
      revealFallbackTimer = window.setTimeout(() => {
        revealFallbackTimer = null;
        clearPrePaint(false);
      }, 120);
      return;
    }

    const isDark = html.getAttribute('data-ns-theme') === 'dark';
    if (document.body) {
      document.body.classList.toggle('dark-layout', isDark);
      document.body.classList.toggle('light-layout', !isDark);
    }

    const start = performance.now();
    const poll = () => {
      if (isTier3ContentReady() || performance.now() - start >= 240) {
        revealRafId = requestAnimationFrame(() => {
          revealRafId = null;
          clearPrePaint(false);
        });
        revealFallbackTimer = window.setTimeout(() => {
          revealFallbackTimer = null;
          clearPrePaint(false);
        }, 120);
        return;
      }
      revealRafId = requestAnimationFrame(poll);
    };
    revealRafId = requestAnimationFrame(poll);
  };

  const tryBootstrapNow = (): boolean => {
    if (shouldHardSkipMount()) {
      stopMountWaiters();
      clearPrePaint(true);
      return true;
    }
    if (document.getElementById(mountId)) {
      stopMountWaiters();
      revealWhenReady();
      return true;
    }
    // Wait until both `document.body` and NodeSeek DOM/config markers exist.
    // Mobile/tablet script managers often execute at `interactive` before body/header finishes parsing.
    if (!document.body || !hasNodeSeekMarkers()) {
      return false;
    }

    stopMountWaiters();

    try {
      if (typeof GM_registerMenuCommand === 'function') {
        GM_registerMenuCommand(menuToggleLabel, () => {
          const current = loadSettings();
          saveSettings({ ...current, enabled: !current.enabled });
          location.reload();
        });
      }
    } catch {
      // ignore outside userscript manager
    }

    const host = document.createElement('div');
    host.id = mountId;
    document.body.appendChild(host);
    mountApp(host);
    revealWhenReady();
    return true;
  };

  const scheduleBootstrap = (): void => {
    if (tryBootstrapNow()) return;

    if (!mountWaitObserver) {
      const mo = new MutationObserver(() => {
        if (tryBootstrapNow()) {
          mo.disconnect();
          if (mountWaitObserver === mo) mountWaitObserver = null;
        }
      });
      mountWaitObserver = mo;
      mo.observe(document.documentElement || document, { childList: true, subtree: true });
    }

    if (mountWaitTimer === null) {
      mountWaitTimer = window.setTimeout(() => {
        mountWaitTimer = null;
        if (!tryBootstrapNow()) {
          stopMountWaiters();
          clearPrePaint(true);
        }
      }, 6000);
    }
  };

  installEarlyConfigCapture();
  installPrePaintGuard();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleBootstrap, { once: true });
  } else {
    scheduleBootstrap();
  }
  window.addEventListener('load', () => {
    if (!document.getElementById(mountId)) scheduleBootstrap();
  }, { once: true });
  window.addEventListener('pageshow', (e) => {
    if ((e as PageTransitionEvent).persisted && !document.getElementById(mountId)) {
      scheduleBootstrap();
    }
  });
}
