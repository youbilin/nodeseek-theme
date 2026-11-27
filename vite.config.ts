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
        version: '1.2.0',
        description:
          '将 NodeSeek 全站重构为极简 Apple 风格：document-start 零原版闪现、多维度热门榜单、全站中文拼音/多词模糊搜索与高亮、一键保存帖子为精美 Markdown 文档、顶栏实时等级胶囊与鸡腿超 Lv6 续算（Lv7+）、自定义顶部大类导航、宽幅 iPadOS 悬浮阅读抽屉（阅读进度条/帖内搜/快捷跳楼）、NodeQuality 多标签与 ANSI 彩色终端渲染、iMessage 私信与 Spotlight 全局命令。',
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
