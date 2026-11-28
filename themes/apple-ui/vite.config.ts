import { resolve } from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import monkey from 'vite-plugin-monkey';

const THEME_ROOT = __dirname;
const REPO_ROOT = resolve(THEME_ROOT, '../..');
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
        version: '1.4.0',
        description:
          '将 NodeSeek 全站重构为极简 Apple 风格：document-start 零原版闪现、多时间范围热门榜单（6h/24h/3天/7天/全部）、专属「抽奖」福利大类筛选、帖子列表与评论全员实时显示等级（支持 Lv7+）与社区头衔、顶部单一 Spotlight 拼音模糊搜索、一键保存帖子为精美 Markdown 文档、宽幅 iPadOS 悬浮阅读抽屉与悬停预加载、NodeQuality 多标签与 ANSI 彩色终端渲染、收件箱实时未读同步。',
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
    // Mirror built artifact to repo-level /dist/nodeseek-apple-ui.user.js so legacy v1.x auto-update URLs keep working seamlessly
    {
      name: 'mirror-legacy-dist',
      closeBundle() {
        const srcFile = resolve(THEME_ROOT, 'dist', SCRIPT_FILENAME);
        const legacyDir = resolve(REPO_ROOT, 'dist');
        mkdirSync(legacyDir, { recursive: true });
        copyFileSync(srcFile, resolve(legacyDir, SCRIPT_FILENAME));
      },
    },
  ],
  build: {
    outDir: resolve(THEME_ROOT, 'dist'),
    emptyOutDir: true,
    target: 'es2022',
    minify: 'esbuild',
  },
});
