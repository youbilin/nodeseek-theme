import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import monkey from 'vite-plugin-monkey';

const THEME_ROOT = __dirname;
const SCRIPT_FILENAME = 'nodeseek-modern-board.user.js';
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
        name: 'nodeseek-modern-board',
        namespace: 'https://github.com/youbilin/nodeseek-theme',
        version: '1.0.0',
        description:
          'Modern three-column community board theme for NodeSeek: document-start zero-FOUC, Slate Light & Midnight Slate Dark, left category navigation tree, unified discussion feed with quick filters, persistent right rail (one-click check-in, Lv7+ progress, today quota, live hot trends, recent reads), wide reading drawer, NodeQuality/TcpQuality split workbench & real-time inbox sync.',
        author: 'youbilin',
        license: 'MIT',
        homepageURL: 'https://github.com/youbilin/nodeseek-theme/tree/main/themes/modern-board',
        supportURL: 'https://github.com/youbilin/nodeseek-theme/issues',
        updateURL: `${RAW_BASE}/themes/modern-board/dist/${SCRIPT_FILENAME}`,
        downloadURL: `${RAW_BASE}/themes/modern-board/dist/${SCRIPT_FILENAME}`,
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
