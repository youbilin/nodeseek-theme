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

function shouldSkipMount(): boolean {
  if (window.top !== window.self) return true;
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

function bootstrap(): void {
  if (shouldSkipMount()) return;
  if (document.getElementById('ns-apple-mount')) return;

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
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
