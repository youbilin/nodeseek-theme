import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import monkey from 'vite-plugin-monkey';

const THEME_ROOT = __dirname;
const SCRIPT_FILENAME = 'nodeseek-apple-ui.user.js';
const RAW_BASE = 'https://raw.githubusercontent.com/youbilin/nodeseek-theme/main';

export default defineConfig({
  root: THEME_ROOT,
  plugins: [
    preact(),
    monkey({
      entry: resolve(THEME_ROOT, 'src/main.tsx'),
      userscript: {
        name: 'NodeSeek Apple UI — 极简丝滑重构',
        namespace: 'https://github.com/youbilin/nodeseek-theme',
        version: '1.4.1',
        description:
          '将 NodeSeek 全站重塑为 Apple 级极简丝滑体验：document-start 零原版闪现、陶瓷白/深曜石双主题、自定义液态毛玻璃顶栏、宽幅 iPadOS 悬浮阅读抽屉（980/1280px）与悬停预加载、多时间范围热门榜单（6h/24h/3天/7天/全部）、专属「抽奖」福利大类、全员实时 Lv7+ 等级与头衔、Spotlight 拼音模糊搜索、一键导出 Markdown、NodeQuality 多标签与 ANSI 彩色终端渲染、收件箱实时未读同步。',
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
