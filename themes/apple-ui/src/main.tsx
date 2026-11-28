import { render } from 'preact';
import './styles/tokens.css';
import './styles/shell.css';
import './styles/tier3.css';
import { App } from './App';
import { getRuntimePageConfig } from './services/nodeseek-api';
import { loadSettings, saveSettings } from './services/storage';

declare function GM_registerMenuCommand(caption: string, onClick: () => void): void;

const EXCLUDED_PATHS = [
  '/signIn.html',
  '/register.html',
  '/emailSignIn.html',
  '/smsSignIn.html',
  '/forgetPassword.html',
];

const TIER3_PREFIXES = ['/setting', '/invite', '/lucky'];

const SHELL_PATH_PREFIXES = [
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
];

const PREPAINT_STYLE_ID = 'ns-apple-prepaint-css';
let prepaintFailsafeTimer: number | null = null;
let prepaintObserver: MutationObserver | null = null;
let revealRafId: number | null = null;
let detectedTier3Kind: 'setting' | 'invite' | 'lucky' | 'other' | null = null;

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

function clearPrePaint(stripAllClasses = false): void {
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
  html.classList.remove('ns-apple-prepaint');
  if (stripAllClasses) {
    html.classList.remove(
      'ns-apple-active',
      'ns-apple-tier3',
      'ns-apple-tier3-setting',
      'ns-apple-tier3-invite',
      'ns-apple-tier3-lucky',
      'ns-apple-tier3-other'
    );
    document.getElementById(PREPAINT_STYLE_ID)?.remove();
  }
}

/**
 * Runs synchronously at @run-at document-start BEFORE first browser paint.
 * Eliminates the original NodeSeek UI flash (FOUC) on /, /lucky, /invite, /setting, /post-*, etc.
 * Automatically backs off cleanly on Cloudflare Turnstile / auth / non-NodeSeek pages.
 */
function installPrePaintGuard(): void {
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
    html.classList.add('ns-apple-prepaint');

    const route = classifyPathSync(path);
    if (route.mode === 'tier3') {
      detectedTier3Kind = route.tier3Kind || 'other';
      html.classList.add('ns-apple-tier3', `ns-apple-tier3-${detectedTier3Kind}`);
    } else if (route.mode === 'tier1') {
      html.classList.add('ns-apple-active');
    }

    if (!document.getElementById(PREPAINT_STYLE_ID)) {
      const s = document.createElement('style');
      s.id = PREPAINT_STYLE_ID;
      s.textContent = `
        html.ns-apple-prepaint,
        html.ns-apple-prepaint body {
          background: #f5f5f7 !important;
          background-image: none !important;
        }
        html.ns-apple-prepaint[data-ns-theme="dark"],
        html.ns-apple-prepaint[data-ns-theme="dark"] body {
          background: #0e0e10 !important;
          background-image: none !important;
        }
        html.ns-apple-prepaint body > *:not(#ns-apple-mount) {
          opacity: 0 !important;
          visibility: hidden !important;
        }
        html.ns-apple-active body > header,
        html.ns-apple-active body > section#nsk-frame,
        html.ns-apple-active body > footer,
        html.ns-apple-active body > #fast-nav-button-group,
        html.ns-apple-active body > .hover-user-card,
        html.ns-apple-active body > .image-box {
          display: none !important;
        }
        html.ns-apple-tier3 body > header,
        html.ns-apple-tier3 body > footer,
        html.ns-apple-tier3 #nsk-left-panel-container,
        html.ns-apple-tier3 #nsk-right-panel-container,
        html.ns-apple-tier3 #fast-nav-button-group,
        html.ns-apple-tier3 body > .hover-user-card {
          display: none !important;
        }
      `;
      (document.head || html).appendChild(s);
    }

    // Hard safety net: never leave any page hidden (e.g. slow network or Cloudflare interstitial)
    prepaintFailsafeTimer = window.setTimeout(() => {
      const isNodeSeekPage = Boolean(
        document.getElementById('ns-apple-mount') ||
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
}

function shouldSkipMount(): boolean {
  if (window.top !== window.self) return true;
  if (location.protocol !== 'https:' && location.protocol !== 'http:') return true;
  const path = location.pathname;
  if (EXCLUDED_PATHS.some((p) => path.startsWith(p))) return true;
  // Never mount on Cloudflare challenge interstitial pages or bare 404/error responses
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
}

function isTier3ContentReady(): boolean {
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
}

function revealWhenReady(): void {
  const html = document.documentElement;
  if (!html.classList.contains('ns-apple-prepaint')) return;

  if (!html.classList.contains('ns-apple-tier3')) {
    revealRafId = requestAnimationFrame(() => {
      revealRafId = null;
      clearPrePaint(false);
    });
    return;
  }

  // Sync body theme class before first visible Tier 3 frame so native widgets never flash wrong polarity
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
}

function bootstrap(): void {
  if (shouldSkipMount()) {
    clearPrePaint(true);
    return;
  }
  if (document.getElementById('ns-apple-mount')) {
    revealWhenReady();
    return;
  }

  try {
    if (typeof GM_registerMenuCommand === 'function') {
      GM_registerMenuCommand('切换 Apple UI / 原版 NodeSeek', () => {
        const current = loadSettings();
        saveSettings({ ...current, enabled: !current.enabled });
        location.reload();
      });
    }
  } catch {
    // ignore outside userscript manager
  }

  const host = document.createElement('div');
  host.id = 'ns-apple-mount';
  document.body.appendChild(host);
  render(<App />, host);
  revealWhenReady();
}

installPrePaintGuard();

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
