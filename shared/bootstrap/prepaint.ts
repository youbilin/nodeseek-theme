/* ==========================================================================
   Shared Zero-FOUC Pre-Paint Guard & Theme Bootstrapper
   - Runs synchronously at @run-at document-start BEFORE first browser paint
   - Handles Excluded auth/Turnstile paths, Tier 1-2 SPA Shell, Tier 3 Native
   - Built-in 1.8s failsafe timer & Cloudflare interstitial auto-backoff
   ========================================================================== */

import type { ThemeBaseSettings } from '../types/nodeseek';
import { getRuntimePageConfig } from '../services/nodeseek-api';

declare function GM_registerMenuCommand(caption: string, onClick: () => void): void;

export const EXCLUDED_PATHS = [
  '/signIn.html',
  '/register.html',
  '/emailSignIn.html',
  '/smsSignIn.html',
  '/forgetPassword.html',
] as const;

export const TIER3_PREFIXES = ['/setting', '/invite', '/lucky'] as const;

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

export interface ThemeBootstrapOptions {
  /** Class prefix on <html>, e.g. "ns-apple" or "ns-board" */
  classPrefix: string;
  /** Mount container DOM id, e.g. "ns-apple-mount" or "ns-board-mount" */
  mountId: string;
  /** Light theme canvas background hex for zero-FOUC paint */
  lightBg: string;
  /** Dark theme canvas background hex for zero-FOUC paint */
  darkBg: string;
  /** Userscript manager menu caption */
  menuToggleLabel: string;
  loadSettings: () => ThemeBaseSettings;
  saveSettings: (next: ThemeBaseSettings) => void;
  mountApp: (host: HTMLElement) => void;
}

function resolveThemeSync(mode: 'auto' | 'light' | 'dark'): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  try {
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function classifyPathSync(path: string): {
  mode: 'tier1' | 'tier3' | 'unknown';
  tier3Kind?: 'setting' | 'invite' | 'lucky' | 'other';
} {
  if (TIER3_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) {
    const tier3Kind = path.startsWith('/setting')
      ? 'setting'
      : path.startsWith('/invite')
        ? 'invite'
        : path.startsWith('/lucky')
          ? 'lucky'
          : 'other';
    return { mode: 'tier3', tier3Kind };
  }
  if (path === '/' || SHELL_PATH_PREFIXES.some((p) => path === p || path.startsWith(p))) {
    return { mode: 'tier1' };
  }
  return { mode: 'unknown' };
}

export function bootstrapNodeSeekTheme(options: ThemeBootstrapOptions): void {
  const {
    classPrefix,
    mountId,
    lightBg,
    darkBg,
    menuToggleLabel,
    loadSettings,
    saveSettings,
    mountApp,
  } = options;

  const prepaintClass = `${classPrefix}-prepaint`;
  const activeClass = `${classPrefix}-active`;
  const tier3Class = `${classPrefix}-tier3`;
  const prepaintStyleId = `${classPrefix}-prepaint-css`;

  let prepaintFailsafeTimer: number | null = null;
  let prepaintObserver: MutationObserver | null = null;
  let revealRafId: number | null = null;
  let detectedTier3Kind: 'setting' | 'invite' | 'lucky' | 'other' | null = null;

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
    const html = document.documentElement;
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
    if (EXCLUDED_PATHS.some((p) => path.startsWith(p))) return;

    const settings = loadSettings();
    if (!settings.enabled) return;

    const applyToHtml = (): boolean => {
      const html = document.documentElement;
      if (!html) return false;

      const theme = resolveThemeSync(settings.theme);
      html.setAttribute('data-ns-theme', theme);
      html.classList.add(prepaintClass);

      const route = classifyPathSync(path);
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
        const isNodeSeekPage = Boolean(
          document.getElementById(mountId) ||
            document.getElementById('nsk-head') ||
            document.querySelector('.sample-panel')
        );
        clearPrePaint(!isNodeSeekPage);
      }, 1800);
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

  const shouldSkipMount = (): boolean => {
    if (window.top !== window.self) return true;
    if (location.protocol !== 'https:' && location.protocol !== 'http:') return true;
    const path = location.pathname;
    if (EXCLUDED_PATHS.some((p) => path.startsWith(p))) return true;
    const cfg = getRuntimePageConfig();
    const hasConfig = Boolean(cfg.pageType || cfg.user || (cfg.allCategory && cfg.allCategory.length > 0));
    if (
      !document.getElementById('nsk-head') &&
      !hasConfig &&
      !document.querySelector('.sample-panel')
    ) {
      return true;
    }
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
    if (!html.classList.contains(prepaintClass)) return;

    if (!html.classList.contains(tier3Class)) {
      revealRafId = requestAnimationFrame(() => {
        revealRafId = null;
        clearPrePaint(false);
      });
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
        return;
      }
      revealRafId = requestAnimationFrame(poll);
    };
    revealRafId = requestAnimationFrame(poll);
  };

  const bootstrap = (): void => {
    if (shouldSkipMount()) {
      clearPrePaint(true);
      return;
    }
    if (document.getElementById(mountId)) {
      revealWhenReady();
      return;
    }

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
  };

  installPrePaintGuard();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
  } else {
    bootstrap();
  }
}
