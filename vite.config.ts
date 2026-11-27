import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import monkey from 'vite-plugin-monkey';

export default defineConfig({
  plugins: [
    preact(),
    monkey({
      entry: 'src/main.tsx',
      userscript: {
        name: 'NodeSeek Apple UI — 极简丝滑重构',
        namespace: 'https://github.com/youbilin/nodeseek-apple-ui',
        version: '1.1.3',
        description:
          '将 NodeSeek 全站重构为极简 Apple 风格：document-start 零原版闪现、自定义顶部大类导航、单栏分组清单、宽幅 iPadOS 悬浮阅读抽屉、NodeQuality 多标签与 ANSI 彩色终端渲染、iMessage 私信与收件箱、Spotlight 全局搜索、星辰转账、管理记录/合作商家/友站/用户查找，以及设置/邀请/幸运抽奖全站统一深浅视觉。',
        author: 'youbilin',
        license: 'MIT',
        homepageURL: 'https://github.com/youbilin/nodeseek-apple-ui',
        supportURL: 'https://github.com/youbilin/nodeseek-apple-ui/issues',
        updateURL:
          'https://raw.githubusercontent.com/youbilin/nodeseek-apple-ui/main/dist/nodeseek-apple-ui.user.js',
        downloadURL:
          'https://raw.githubusercontent.com/youbilin/nodeseek-apple-ui/main/dist/nodeseek-apple-ui.user.js',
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
        fileName: 'nodeseek-apple-ui.user.js',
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
    target: 'es2022',
    minify: 'esbuild',
  },
});
