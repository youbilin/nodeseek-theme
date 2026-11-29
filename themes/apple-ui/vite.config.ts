import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import monkey from 'vite-plugin-monkey';

const THEME_ROOT = __dirname;
const SCRIPT_FILENAME = 'nodeseek-apple-ui.user.js';
const RAW_BASE = 'https://raw.githubusercontent.com/youbilin/nodeseek-theme/main';

export default defineConfig({
  root: THEME_ROOT,
  resolve: {
    alias: {
      '@ns-shared': resolve(THEME_ROOT, '../../shared'),
    },
  },
  plugins: [
    preact(),
    monkey({
      entry: resolve(THEME_ROOT, 'src/main.tsx'),
      userscript: {
        name: 'nodeseek-apple-ui',
        namespace: 'https://github.com/youbilin/nodeseek-theme',
        version: '1.6.0',
        description:
          'Apple-inspired minimalist UI theme for NodeSeek: document-start zero-FOUC, Ceramic Light & Obsidian Dark, customizable liquid-glass topbar, wide iPadOS floating reading sheet, multi-window hot trends, lottery hub, real-time Lv7+ badges, Spotlight fuzzy search, Markdown export, ANSI/tabs rendering & real-time inbox sync.',
        author: 'youbilin',
        license: 'MIT',
        homepageURL: 'https://github.com/youbilin/nodeseek-theme/tree/main/themes/apple-ui',
        supportURL: 'https://github.com/youbilin/nodeseek-theme/issues',
        updateURL: `${RAW_BASE}/themes/apple-ui/dist/${SCRIPT_FILENAME}`,
        downloadURL: `${RAW_BASE}/themes/apple-ui/dist/${SCRIPT_FILENAME}`,
        match: ['https://www.nodeseek.com/*', 'https://nodeseek.com/*'],
        exclude: [
          'https://www.nodeseek.com/signIn.html*',
          'https://www.nodeseek.com/register.html*',
          'https://www.nodeseek.com/emailSignIn.html*',
          'https://www.nodeseek.com/smsSignIn.html*',
          'https://www.nodeseek.com/forgetPassword.html*',
          'https://nodeseek.com/signIn.html*',
          'https://nodeseek.com/register.html*',
          'https://nodeseek.com/emailSignIn.html*',
          'https://nodeseek.com/smsSignIn.html*',
          'https://nodeseek.com/forgetPassword.html*',
        ],
        icon: 'https://www.nodeseek.com/static/image/favicon/android-chrome-192x192.png',
        'run-at': 'document-start',
        grant: [
          'unsafeWindow',
          'GM_getValue',
          'GM_setValue',
          'GM_deleteValue',
          'GM_xmlhttpRequest',
          'GM_registerMenuCommand',
          'GM_addStyle',
        ],
        connect: ['api.nodeimage.com', 'www.nodeimage.com', 'nodeimage.com'],
      },
      build: {
        fileName: SCRIPT_FILENAME,
        cssSideEffects: () => {
          return (e: string) => {
            if (typeof GM_addStyle == 'function') {
              GM_addStyle(e);
              return;
            }
            const mountCss = () => {
              const target = document.head || document.documentElement;
              if (!target) return false;
              const o = document.createElement('style');
              o.textContent = e;
              target.append(o);
              return true;
            };
            if (!mountCss()) {
              const mo = new MutationObserver(() => {
                if (mountCss()) mo.disconnect();
              });
              mo.observe(document, { childList: true, subtree: true });
            }
          };
        },
      },
    }),
  ],
  build: {
    outDir: resolve(THEME_ROOT, 'dist'),
    emptyOutDir: true,
    target: 'es2022',
    minify: 'esbuild',
  },
});
