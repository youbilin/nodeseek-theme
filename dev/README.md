# dev/ — 本地真机调试与巡检工具（不参与构建）

用 Chrome DevTools Protocol 把 `themes/*/dist/*.user.js` 注入正在运行的 Chrome，
在未安装 Tampermonkey 的情况下做真机验证、多视口巡检与性能基线采集。

所有工具共用 [`dev/cdp.mjs`](cdp.mjs)（自动探测 `127.0.0.1` / `[::1]` 端口、统一加载 `dev/shim.js`、通过 `scripts/themes.mjs` 解析主题注册表），并优先按 SDK DOM 契约 `[data-ns-theme-root]` / `[data-ns-scroller]` 定位节点。

## 前置

```bash
# 已登录 NodeSeek 的 Chrome，开启远程调试
"C:\Program Files\Google\Chrome\Application\chrome.exe" \
  --user-data-dir="<profile-dir>" --remote-debugging-port=9222
```

## 用法

```bash
# 注入并截图（主题 id 来自注册表，无需改脚本）
npm run dev:inject -- --theme=tg --url=https://www.nodeseek.com/ --shot=dev/shot.png

# 注入后追加交互步骤（JSON 数组）
NS_STEPS='[{"click":".ns-split-caret","wait":500},{"eval":"document.title"}]' \
  npm run dev:inject -- --theme=tg

# 移动端视口
NS_VIEWPORT=390x844x2 npm run dev:inject -- --theme=tg --url=https://www.nodeseek.com/

# 多页面多视口自动巡检（溢出 / 对比度 / 触控目标 / 可访问性）
npm run dev:sweep -- --theme=apple-ui

# 性能基线（堆内存 / 强制重排 / 200 次滚动事件耗时）
npm run dev:measure -- --theme=apple-ui
node dev/measure.mjs none

# 校验魔法标签页内行内/块级 code 对比度
node dev/verify-code-contrast.mjs --theme=tg --mode=light

# 对当前页面局部放大截图（x y w h 文件名 缩放）
node dev/clip.mjs 0 60 80 460 rail.png 3
```

`run.mjs` 输出一份 JSON 报告：`mounted`（主题根节点是否挂上）、`htmlState`
（`<html>` 上的状态类与 `data-ns-theme`）、各步骤返回值、页面
`console.error` / 未捕获异常。**未挂载时脚本以 exit 1 结束**，可直接用于 CI 冒烟。

`shim.js` 提供 `GM_getValue / GM_xmlhttpRequest / GM_addStyle / unsafeWindow` 等 API 的
最小实现（存储写进 `localStorage` 的 `gm_shim:` 前缀下）。

> 主题 id、产物路径、`rootId` / `mountId` 全部由 `scripts/themes.mjs` 从 `theme.json`
> 解析，因此新建的主题不需要修改本目录任何脚本。
