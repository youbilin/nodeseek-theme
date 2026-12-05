# Changelog

本文件记录 [`nodeseek-theme`](README.md) 仓库及旗舰主题 **Apple UI** 的重要版本变更，格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与 [语义化版本（SemVer）](https://semver.org/lang/zh-CN/)。

---

## [apple-ui v1.7.4] / [modern-board v2.1.4] / [tg v1.2.4] / [claude-code v1.1.4] - 2026-12-05

### Added
- **编辑帖子与回复时恢复 Markdown 工具栏（脚手架 + 全 4 套主题）**：
  - 发帖、编辑主帖、编辑楼层和写回复时都提供原来的「加粗 / 代码块 / 引用 / 链接」工具栏，插入到光标处。
  - 同步 `templates/theme/` 脚手架，新建主题默认带上同一套工具栏。
- **Apple UI 可选择帖子抽屉从左侧或右侧展开**：
  - 设置里新增「帖子抽屉展开方向」。默认仍从右侧滑出；选左侧时抽屉从左侧进入，测评分屏面板改停在另一侧，避免两块面板重叠。

## [apple-ui v1.7.3] / [modern-board v2.1.3] / [tg v1.2.3] / [claude-code v1.1.3] - 2026-12-05

### Fixed
- **管理记录「移动至」版块名改为中文**：
  - `formatRulingAction` 在没有传入版块列表时（天数旁「管理记录」浮层、本地检索）回退到内置中文版块表，`trade` 等英文 key 显示为「交易」，不再出现 `移动至「trade」版块`。
- **用户主页注册天数只保留一枚连体徽章**：
  - 主题主页本身只渲染一次 `Lv + N天`。扩展侧不再把徽章容器误认成等级标签后叠第二枚天数和 Lv10 黑底边框；油猴脚本保持单枚铭牌。

## [apple-ui v1.7.2] / [modern-board v2.1.2] / [tg v1.2.2] / [claude-code v1.1.2] - 2026-12-05

### Fixed
- **管理记录一键查询与 `/ruling` 检索全面切换至内置全量只读索引后端**：
  - 解决 NodeSeek 官方 `/api/admin/ruling/page-<n>?search=...` 仅限管理员、普通用户返回 `not allowed to search` 的问题。
  - 点击任意用户天数旁的「管理记录」按钮或在 `/ruling` 页检索，直接走内置只读索引接口（通过 `GM_xmlhttpRequest` / 扩展后台代理发无 Cookie 请求），单次请求毫秒返回全量历史精确匹配与相关记录，实时展示索引同步覆盖进度并支持直达关联帖子与官方 `#ID`。

---

## [apple-ui v1.7.1] / [modern-board v2.1.1] / [tg v1.2.1] / [claude-code v1.1.1] - 2026-12-05

### Added
- **全主题与脚手架新增注册天数旁「管理记录」快捷查询按钮**：
  - 在全部 4 套主题及 `templates/theme/` 脚手架的帖子主帖/评论楼层（`UserInlineBadges` / `UserBadge`）和用户主页（`SpaceSheet` / `InspectorPane` / `SpaceDrawer`）的注册天数徽章旁新增「管理记录」按钮。
  - 点击即在当前页弹出轻量管理记录浮层（`shared/services/user-ruling-modal.ts` + `shared/utils/ruling.ts`），零后台预请求（点击时才按需查询 `/api/admin/ruling` 并缓存 60s），自动区分「该用户精准匹配记录」与「全部检索结果」，支持高亮处罚标签、分页浏览、直达关联帖子/楼层与浅深色自适应，不打断当前看帖阅读进度。

---

## [apple-ui v1.7.0] / [modern-board v2.1.0] / [tg v1.2.0] / [claude-code v1.1.0] - 2026-12-05

### Fixed
- **全主题与脚手架修复：编辑已发评论时点击「引用」或「回复」误发为新楼层**：
  - 根因：点击楼层「引用」或「回复」时直接覆盖了编辑器的 `replyTarget`，将 `mode: 'edit'` 清除为 `'quote' | 'reply'`，导致点击发送时走 `apiNewComment` 发成了一条新评论而非修改原楼层。
  - 新增共享纯状态机 `shared/utils/reply-composer.ts`（`applyComposerTarget`），独立维护 `editSession`（保留 `commentId` 与 `floorIndex`）：编辑评论期间点击任意楼层（含主帖）的「引用」或「回复」，将直接插入标准引用块/`@`提及并继续保持编辑状态，保存仍调用 `apiEditComment` 原地更新该楼层（不清空未发新回复草稿、不丢已加载分页与滚动位置）。
  - 同步升级 `templates/theme/` 脚手架（同时修复脚手架 `FloorList` 对 0 楼误显评论编辑按钮的问题）。
- **全 4 套主题修复：点开帖子时的快速上划/下滑浮动胶囊遮挡回帖/发送按钮**：
  - 根因：`apple-ui`、`modern-board`、`tg` 与 `claude-code` 此前将浮动快捷定位按钮用硬编码 `bottom: 84px / 104px` 绝对定位在外层容器中，回复框展开/多行输入/打开表情包时会直接盖住右侧发送按钮，常规浏览时亦会遮挡楼层右侧「回复」按钮。
  - 改为结构性隔离布局：在全部 4 套主题中新增滚动视口舞台容器（`.ns-sheet-stage` / `.tg-chat-stage` / `.ns-claude-code-thread-stage`）严格位于底部回复区之上（回复区 `z-index: 25` > 胶囊 `z-index: 12`），无论输入框展开多高或打开表情包都绝不遮挡发送按钮；同时为桌面/平板滚动区预留右侧安全槽与底部留白，确保任何楼层右侧「引用/回复」按钮永不被遮挡，并在移动端输入聚焦时自动隐退浮动胶囊。
- **稀疏分页跳末页后倒拉前页与向上翻页失效修复**：
  - 新增共享稀疏分页工具 `shared/utils/post-pagination.ts`（`getNextUnloadedPage`、`getPrevUnloadedPage`、`getCommentPageGap`、`isFloorAfterGap`）。
  - 修复跳转末页（如 `[1, 50]`）后底部哨兵错误返回第 2 页并在后台狂拉 2–49 页的 Bug，以及 `prevUnloadedPage` 因 `minLoaded` 恒为 1 导致向上加载按钮从不显示的 Bug。

### Added
- **全主题与脚手架新增一键「直达评论末页」快捷跳转**：
  - 在全部 4 套主题的粘性顶栏、评论区头部及快捷定位胶囊（`↑ / 评 / 末`）均提供一键直达最后一页评论，仅发 1 次请求直接加载末页并平滑滚动到最新楼层，不再需要一路下滑加载中间所有页面。
  - 在跳过中间页的楼层断层处内联渲染页间省略提示条（如 `已跳过第 2 – 49 页（共 48 页） · 加载第 49 页 ↑`），支持按需逐页回看更早评论。
  - `shared/hooks/usePostReader.ts` 新增 `goLastPage()`、`refreshCommentPage()`、`reloadLatestPage()`，切页时保留主帖 0 楼内容，`claude-code` 与 `templates/theme` 同步升级分页体验。

---

## [nodeseek-tg v1.1.4] / [1.6.1] / [2.0.8] - 2026-12-01

### Fixed
- **全主题支持显示帖子与评论的二次编辑时间**：
  - 此前三套主题在主帖仅显示「已编辑」（未展示具体编辑时间），且楼层回复完全不展示编辑信息。
  - 在 `shared/services/api/post.ts` 补齐原生 `.date-updated` DOM 解析回退（含编辑时间与编辑者提取），并在 `shared/services/api/format.ts` 提供 `formatEditedText` / `formatEditedTooltip`。
  - `nodeseek-apple-ui`、`nodeseek-modern-board`、`nodeseek-tg` 的**主帖与每条楼层回复**现均直接展示二次编辑时间（如 `编辑于 12 分钟前` / `编辑于 07-22 11:52`），悬停可查看完整精确时间与编辑者。
- **修复平板与移动端无需开启电脑模式即可稳定渲染主题**：
  - **样式注入容错（`build/theme-vite.ts`）**：修复部分移动端油猴管理器（Safari Userscripts / Stay / Via / Edge 移动版等）在 `@run-at document-start` 阶段 `document.head` 为空时直接调用 `GM_addStyle` 导致抛错或丢失样式表的问题；改为优先安全挂载 `<style data-ns-theme-css>` 并在 `<head>` 就绪后自动置底，同时将编译目标下调为 `es2020` 提升旧版平板/移动 WebView 兼容性。
  - **移动端挂载时机与沙箱兼容（`shared/bootstrap/prepaint.ts` & `shared/services/api/client.ts`）**：修复移动端脚本提前在 `interactive` 阶段触发、但 `document.body` / `#nsk-head` / `#temp-script` 尚未解析完成时 `shouldSkipMount` 误判跳过挂载的问题；新增 `document-start` 阶段提前捕获 `#temp-script`（即使在无 `unsafeWindow` 的移动端沙箱内也能 0ms 读取配置与登录态），监听 `MutationObserver` / `load` / `pageshow`（bfcache），补充 `120ms` 揭幕兜底与 `100dvh` 视口高度，并统一中和原站 `[id$="mount"]` 样式。
  - **请求头与存储兼容**：`fetchDoc()` 使用标准浏览器导航 `Accept` 请求头，放宽 Cloudflare 挑战误判条件；`gmGet()` 兼容将对象序列化为 JSON 字符串返回的移动端管理器。

### Changed
- **主题开发共同脚手架全面优化**：
  - 新增 `tsconfig.theme.base.json`、`shared/theme/boot.ts`（`mountNodeSeekTheme` 声明式入口）、`shared/hooks/` 通用 Hooks、`dev/cdp.mjs` 统一真机调试底层。
  - 升级 `templates/theme/`、`scripts/create-theme.mjs`、`scripts/check-architecture.mjs` 与 `scripts/check-scaffold.mjs`（12/12 自动化脚手架自检）。

---

## [nodeseek-tg v1.1.3] / [1.6.0] / [2.0.7] - 2026-11-29

### Fixed
- **三主题统一修复：通知跳转不再预取整帖评论页**：
  - 从「回复我的 / @我」通知点开帖子时会带上目标楼层，为定位该楼层，三套主题都会在估算页落空后**额外探测相邻页 + 最后一页**；`nodeseek-apple-ui` 与 `nodeseek-modern-board` 更激进——候选页按 `页±1 / 末页 / ±2 / ±3 / 末页-1` 依次展开，且**当总页数 ≤ 6 时直接把所有页全部拉取**，另外还会先把第 2…N 页顺序补齐。结果就是点一条通知等于把整帖评论翻了个遍。
  - 现在只加载**首页（帖子元信息）+ 目标楼层所在那唯一一页**；估算落空时仅探测前后各一页（删除评论会导致楼层跨页偏移），一旦命中立即停止。其余页改为用户上翻 / 下翻时按需加载。
  - 实测（`post-832584-1`，806 条评论 / 81 页，目标 #780 楼）：三套主题均只产生 **2 次**评论页请求 `[1, 78]`，不再顺手拉取最后一页。

- **`nodeseek-apple-ui`：NQ / TQ 测评页左侧工作台自动展开失效**：
  - 自动展开的守卫 ref 记录的是 `activePost.postId`，而 `reportTabGroups`（由 `extractTabGroupsFromHtml` 从帖子 HTML 解析）在首屏评论到达前恒为空数组。守卫在分组还没解析出来时就把该帖标记为「已初始化」，之后分组出现也不再复判，于是只能靠手动点「左侧展开」。
  - 改为以 `${postId}:${groupCount}` 作为复合键，并显式等待首页评论 / 主帖 HTML 就位后再判定；分组数量变化会重新评估。恢复「宽屏（`≥1220px`）+ 开启自动分屏」时的自动展开。

### Added
- **三主题统一：评论向上翻页**。此前只有「加载下一页」哨兵，没有回看更早页面的入口——裁掉通知预取后必须补上，否则上方评论无从访问。新增 `loadPrevPage()` 与「加载更早的第 N 页回复 ↑」按钮（apple / modern-board 显示 `已加载 X/Y 页`），按需拉取并合并去重。

### Verified
- `post-832584-1`（81 页）通知式跳转：#780 楼 → 仅 `[1, 78]` 两页。
- `post-1092092-1`（含 NQ `:::: tabs`）：apple-ui 左侧 NodeQuality 工作台自动展开，宽度 `847px`、可见。
- `npm run typecheck:all` 与 `npm run build:all` 全通过。

---

## [nodeseek-tg v1.1.2] / [1.5.9] / [2.0.6] - 2026-11-29

### Fixed
- **三主题统一修复：`:::: tabs` 内行内代码白底白字不可读**：
  - 根因是 `.ns-prose code` 与 `.ns-prose pre` 只用 `--ns-bg-elevated` 画了底衬，**从未声明 `color`**。`code` 于是继承祖先的文字色——一旦父级带着深色模式的浅色字（被增强后的 tabs 容器、深色主题外层、或原站深色模式），就会变成浅灰底上的近白文字。
  - 浅色模式下实测对比度低至 **1.07:1**（WCAG AA 要求 ≥ 4.5），肉眼看就是「白块里什么都看不见」。
  - 修复：三套主题的 `.ns-prose code` 显式绑定 `color: var(--ns-text-primary)` 并补 `-webkit-text-fill-color`；`.ns-prose pre` 同样绑定前景色，`pre code` 用 `color: inherit` 跟随所属代码块。同时给这三条规则补上主题根节点前缀（`#ns-tg-root` / `#ns-board-root` / `#ns-apple-root`），避免多主题共存时互相覆盖。
  - ANSI 终端块（NodeQuality / TcpQuality / HardwareQuality / IPQuality）不受影响：其 `#… pre.ns-ansi-pre code { color: inherit !important }` 特异性与 `!important` 均更高，深底浅字的终端配色原样保留。

### Verified
- 修复后对比度（行内代码 / 代码块，最坏情况取「tab body 继承浅色字」）：

  | 主题 | 浅色模式 | 深色模式 |
  | :--- | ---: | ---: |
  | `nodeseek-tg` | `19.11` | `13.19` |
  | `nodeseek-modern-board` | `17.04` | `14.46` |
  | `nodeseek-apple-ui` | `15.60` | `14.04` |

- 真实站点（`post-1092092-1` 含 ANSI 报告、`post-1089094-1` 含大量行内代码）复测无回归。
- `npm run typecheck:all` 与 `npm run build:all` 全通过。

---

## [nodeseek-tg v1.1.1] - 2026-11-29

### Fixed
- **右侧阅读区两侧大量空白修复（贴近 Telegram 真实布局）**：
  - 消息流原先被 `max-width: 860px; margin: 0 auto` 锁死并在 1255px 画布中居中，两侧各留下约 **197px** 空壁纸。改为铺满画布，仅在 `≥1400px` 超宽屏用对称 `padding` 把行宽收到 1180px 以保持可读行长；实测内容区由 860px 提升到 1173px，两侧留白降至 20px。
  - 底部输入区（`892px`）与私信输入区（`760px`）同步取消固定宽度，与消息列左对齐；私信画布同样解除 `760px` 限制。
- **回帖气泡 UI 重做**：
  - 移除 `min-width: min(260px, 78%)` —— 短回复不再被强行撑成 260px 的宽卡片；改为 `width: fit-content` + `max-width: min(720px, 72%)`，长文本才扩展到 72% 后换行，并加 `overflow-wrap: anywhere`。
  - 底部区域从「纵向三段（胶囊一行 / 操作一行 / 时间一行）」改为 Telegram 的单行内联：`时间戳 → 反应胶囊 → 悬停操作`，`order` 排序 + `margin-left:auto` 让时钟贴住内容右边缘。气泡高度由 **122px 降到 80px**，时钟不再独占一行。
  - 悬停操作按钮改为 **20px 图标圆钮**（隐藏文字标签），默认 `opacity: 0`，悬停或键盘 `:focus-within` 淡入，触屏设备常驻。
  - 气泡尾部重做为 Telegram 的 **凹弧 notch**（`clip-path: path()` 贝塞尔曲线，11×13px，紧贴底边），替代原先的悬浮直角三角形。
  - 头像与气泡间距 `6px → 4px`，气泡行间距 `10px → 6px`，气泡内边距 `10px 14px 8px → 8px 12px 7px`，标题行与正文行高同步收紧。
  - 主帖 Channel Post 卡片的底部从 `space-between`（反应区在最左、回复/转账被推到卡片最右）改为 **反应区 → 操作按钮紧邻排列**，不再被拉伸到两端。

### Verified
- 画布 1255px 下：内容区 1173px、两侧各 20px；气泡 `height: 80px`、`width: fit-content`、`min-width: 0`；头像右缘到气泡左缘 4px；气泡尾 `::before` 正常渲染于 `bottom: 0`。
- `npm run typecheck:all` 与 `npm run build:all` 全通过，控制台无报错。

---

## [nodeseek-tg v1.1.0] - 2026-11-29

### Fixed
- **帖子内 Markdown 导出下拉菜单错位修复**：
  - 根因是 `#ns-tg-root .tg-chat-canvas > *` 这条为画布子元素建立层叠上下文的通配规则，同时命中了挂在画布内的 `.ns-popover`，把弹层从 `position: fixed` 覆盖成 `relative`，于是菜单跟着滚动容器一起偏移。
  - 改为只对 `.tg-chat-header / .tg-progress-track / .tg-chat-scroll / .tg-composer-wrap / .tg-dm-composer` 五个布局子节点生效，弹层恢复 `fixed` 定位并正确锚定在 MD 按钮下方。
- **左侧文件夹导轨文字看不清修复**：
  - `--tg-rail-ink` 在浅色模式为 `#8fa3b7`，对 `#293a4c` 导轨底仅 4.49:1，12px 中文字号下明显吃力；提升为 `#c3d3e3`（7.62:1），高亮态改用 `#74b9ff`（5.61:1）。深色模式同步由 `#6c7883` 提升为 `#a8b7c7`。
  - 根因之二是全局链接重置 `#ns-tg-root a:visited { color: inherit }` 与 `.tg-folder-btn` 同为 `(1,1,1)` 特异性，Chrome 的 `:visited` 颜色不会暴露给 `getComputedStyle`，导致**已访问过的**文件夹（如 `/#hot`）被 `--tg-ink` 覆盖成纯黑，表现为“只有某几个标签看不清”。改用 `:where()` 把该重置降为 `(1,0,0)`。
  - 标签字号 11px → 12px、字重 500 → 600，激活态字重 700；移除在深色描边图标上会发糊的 `text-shadow`。
  - **同一 `:visited` 特异性缺陷在 `nodeseek-apple-ui` 与 `nodeseek-modern-board` 中同样存在，已一并修复。**

### Changed
- **表情面板改为 Telegram 原生形态**：从原先把输入框整体撑高的内联区块，改为锚定在输入区上方、从右侧向左展开的浮动托盘（344px，`transform-origin: bottom right`，140ms 弹入）。分类标签从横向 chip 改为**右侧竖排图标条**（`row-reverse`），表情网格改为固定 5 列、单元格等比、悬停不再 `scale` 抖动，并新增标题栏与关闭按钮。
- **消息气泡反应区改为右侧展开**：`.tg-bubble-foot` 从 `space-between` 横排改为纵向右对齐 —— 表情/点赞胶囊贴齐气泡右下角，时间戳在其下方最右，操作按钮（置顶/编辑/引用/回复）默认隐藏、悬停或键盘聚焦时淡入，移动端（`hover: none`）常驻显示。

### Improved
- **消息行组件化与渲染隔离**：把 1975 行的 `TgChatCanvas` 中内联的气泡 JSX（约 8.9 KB）抽出为 `TgMessageBubble.tsx` 并用 `memo()` 包裹；`handleUpvote / handleChickenLeg / handleDislike / handlePin` 改为 `useCallback` 固定引用，使滚动、帖内搜索输入、悬停等高频父级状态变化不再触发整条消息列表 reconcile。
- **滚动路径零 React 更新**：快捷跳转按钮（回到顶部/跳至讨论/直达底部）的显隐原本走 `setState`，每个滚动帧都会重渲染整个画布；改为滚动 handler 直接 `classList.toggle('is-visible')`，配合 CSS `opacity/visibility/transform` 过渡。
- **富文本增强改为增量执行**：原先每加载一页就用 `enhanceRichProse` 全量扫描整个滚动容器；现在按 `commentId` 记账（`enhancedCommentsRef`），只处理新增楼层，并在 `requestIdleCallback`（400ms 兜底）中执行；切换帖子时自动失效该账本。
- **长帖渲染开销**：`.tg-msg-row` 增加 `content-visibility: auto` + `contain-intrinsic-size: auto 132px`，屏幕外气泡跳过布局与绘制，高亮楼层强制 `visible`。
- 实测 120 次滚动事件派发总耗时 0.4 ms，长帖（81 页 / 全量表情包）滚动无掉帧。

### Added
- `dev/` 本地真机调试工具链（不参与构建）：`run.mjs` 通过 CDP 以 `document-start` 注入 `dist` 产物（附 `GM_*` shim），支持注入 + 交互步骤 + JSON 报告 + 截图；`clip.mjs` 支持区域高倍放大截图。

---

## [1.5.8] - 2026-11-29

### Added
- **官方邮箱入口 `https://seek.li/`（NodeSeek Mail）三主题同步接入**：
  - 新增共享模块 `shared/utils/official-links.ts`，集中维护官方服务外链常量（`OFFICIAL_MAIL_URL` / `OFFICIAL_MAIL_LABEL` / `OFFICIAL_MAIL_DESC` / `OFFICIAL_LINKS` / `getOfficialLink` / `openOfficialMail`），三套主题通过 `@ns-shared/utils/official-links` 复用，避免同一地址在多处硬编码漂移。
  - **`nodeseek-apple-ui` v1.5.8**：顶栏「更多版块」菜单新增「关于与外链 → 官方邮箱」、账户头像浮层新增「官方邮箱 · seek.li」、信息流工具栏新增常驻邮箱图标按钮、页脚新增「官方邮箱」链接、`Spotlight`（`⌘K`）新增「官方邮箱（NodeSeek Mail）」命令、偏好设置「NodeSeek 账号与官方设置」区块新增邮箱卡片。
  - **`nodeseek-modern-board` v2.0.5**：左侧导轨用户菜单、工作台页脚、`Spotlight` 命令面板与偏好设置官方区块同步新增官方邮箱入口。
  - **`nodeseek-tg` v1.0.1**：Telegram 侧滑抽屉菜单、页脚、`Spotlight` 命令面板与偏好设置官方区块同步新增官方邮箱入口。
  - 三套主题 `Icons.tsx` 新增统一 `IconMail` 线性信封图标（24px 视窗，与既有图标 stroke 规格一致），所有邮箱入口均为 `target="_blank" rel="noopener noreferrer"` 新标签打开。

---

## [nodeseek-tg v1.0.0] - 2026-11-29

### Added
- **全新第三套官方主题 `nodeseek-tg`（v1.0.0 · Telegram Desktop / Web A 原生三栏客户端）**：
  - 复刻 Telegram Desktop / Web A 三栏交互架构与 Day Classic（`#ffffff / #3390ec / #eeffde / #d9e5d1`）/ Night Deep（`#17212b / #0e1621 / #5eb5f7 / #2b5278 / #182533`）双主题视觉系统，打包输出至 `themes/tg/dist/nodeseek-tg.user.js`（隔离存储命名空间 `ns_tg_*`）。
  - **左侧竖向文件夹导轨（`72px`）与 Telegram 侧滑主菜单**：内置全部、热门、抽奖、精华、带实时未读角标的原生消息文件夹、全量版块文件夹及社区广场；左上角汉堡按钮滑出 Telegram 资料卡主菜单，集成每日签到、个人空间、资产账簿、星辰转账与快捷频道切换。
  - **中间圆形头像聊天流列表（`300px–540px` rAF 拖拽调宽，双击复位）**：顶部胶囊搜索栏支持当前列表即时筛选与回车全站搜索；支持圆形头像与无头像自动渐变首字母兜底（`TgAvatar`）、7 色 Peer 用户名、已读双勾 `✓✓`、新增回复 `+N` 蓝色角标、热门排行徽章与 90ms 悬停预加载。
  - **右侧 Telegram 壁纸聊天画布**：支持「经典图案壁纸 / 柔和渐变 / 纯净单色」一键切换；主帖以宽幅 Channel Post 卡片渲染（完整支持多标签、ANSI 终端报告、投票卡片与反应胶囊）；楼层回复以带气泡尾的 Telegram 消息气泡呈现，本人回复默认靠右显示绿色/蓝色气泡与双勾（可在设置中切换左对齐）；未选帖时展示欢迎快捷中枢（一键签到、今日热议与最近阅读）。
  - **原生双栏私信与通知文件夹**：点击「消息」文件夹即可在中间列无缝切换「私信 / 回复 / @我」，右侧画布直接开展 1v1 私信聊天（支持粘贴/上传 NodeImage 图片、`Ctrl+Enter` 发送）或精准跳转回复楼层。
  - **全功能 SPA 对等与零 FOUC 护盾**：复用 `shared/` 共享内核，完整支持每日自动签到、一键导出 Markdown（`S`）、帖内拼音模糊搜索与 `#楼层` 直达（`F`）、Spotlight 全局命令（`⌘K`）、全屏专注阅读（`W`）、Tier 3 原生页（`/setting` / `/invite` / `/lucky`）样式统一及移动端主从响应式布局。
  - `package.json` 新增 `dev:tg`、`build:tg`、`typecheck:tg`，并将 `tg` 纳入 `build:all` 与 `typecheck:all`。

---

## [1.5.7] - 2026-11-29

### Added
- **每日自动签到（`nodeseek-apple-ui` v1.5.7 & `nodeseek-modern-board` v2.0.4 双主题同步上线）**：
  - 在共享内核 `shared/` 新增 `useAutoCheckin` Hook 与 `autoCheckinEnabled` / `autoCheckinMode`（`random` 随机签到 / `fixed` 固定 +5）配置项，默认关闭，开启后登录状态下自动按北京时间（UTC+8）每日执行一次签到。
  - 内置跨标签页 `localStorage` 短租约锁防并发重复签到、页面切回前台（`visibilitychange`）与跨零点定时检查自动补签、以及失败 5 分钟冷却重试保护；若当日已在其他端签到过，静默同步本地已签状态不弹打扰提示。
  - 两套主题的「偏好设置」弹窗新增专属 **每日自动签到** 区块（开关 + 随机/固定 +5 切换），`Spotlight`（`⌘K`）命令面板同步新增「开启 / 关闭每日自动签到」快捷命令。

---

## [1.5.6] - 2026-11-28

### Added
- **全新第二套官方主题 `nodeseek-modern-board`（v2.0.0 · Split Workbench）与共享内核 `shared/`**：
  - 将全站 API 客户端、并发治理与字节预算 LRU 缓存、路由解析、`@run-at document-start` 零 FOUC 预渲染护盾、命名空间隔离存储、等级续算与富文本/测评标签解析抽离至 Monorepo 共享层 `shared/`（`@ns-shared/*`），供多主题零冗余复用。
  - 发布完全独立布局与视觉语言的 **Linear 风格全屏左右分屏工作台主题 `nodeseek-modern-board`**（`themes/modern-board/dist/nodeseek-modern-board.user.js`）：保留原版 NodeSeek Logo，采用 Studio Paper 浅色 / Linear Obsidian Graphite 深石墨双模式与电光钴蓝强调色，彻底取消顶栏堆叠与悬浮弹窗，改用「左侧可折叠工作区导轨 + 中间零重绘 rAF 拖拽调宽讨论流 + 右侧常驻内嵌读帖区 / 社区驾驶舱」，支持键盘 `J/K` 直接秒切右栏看帖、`W` 一键全屏专注阅读、贴边全高 Inspector 按需懒挂载与死 CSS 深度裁剪。
  - `package.json` 新增 `build:all`、`typecheck:all`、`dev:modern-board`、`build:modern-board` 与 `typecheck:modern-board` 脚本。

### Fixed
- **抽奖福利大类标题分类误判修复**：
  - 重构 `services/api/feed.ts` 中的 `isLotteryPost` 为零堆分配分层短路预编译正则，排除 `抽奖聚合 / 抽奖功能 / 抽奖模块 / 抽奖工具 / 抽奖脚本` 等功能名词以及开源主题/脚本/插件介绍帖误归入「抽奖福利」大类的问题，同时保留带明确发奖动作或 `[抽奖]` / `【福利】` 标签的真实抽奖帖。
  - 优化 `fetchLotteryFeedPage` 翻页（第 2 页及以后）单源过滤路径，跳过不必要的临时 `Map` 分配以降低瞬时内存占用。
- **回复/@我通知跳楼精准定位修复**：
  - 改用基于容器坐标（`scrollRef.current.scrollTo` + `getBoundingClientRect()`）计算目标楼层位置，彻底解决 `PostSheet` 侧滑抽屉在 `translate3d` 入场动画期间调用原生 `scrollIntoView` 被浏览器忽略或错位的问题。
  - 增加 `0ms` 即时落位 + `140ms / 420ms` 布局稳定后二次微调（若用户主动滚轮/触控则立即取消不抢滚动），并将高亮楼层设为 `content-visibility: visible` + 左侧蓝条强调，防止 `content-visibility: auto` 估算高度偏差及懒加载图片撑开导致目标楼层跑偏。
  - 扩大评论删除偏移时的邻页探测范围，并同步为个人主页「评论」跳转补充 `comment_id` 精准定位。

### Improved
- **表情包显示尺寸进一步放大**：
  - 提高 `#ns-apple-root .ns-prose img.sticker / video.sticker` 选择器优先级避免被原站样式压扁，正文与评论内表情高度提升至 `76px`（私信气泡 `64px`），表情选择器单元格提升至 `64×64`（预览 `54px`）。

---

## [1.5.5] - 2026-11-28

### Fixed
- **帖子翻页与回复通知精确定位修复**：
  - 修复 `PostSheet` 底部触底自动加载下一页观察器（`IntersectionObserver`）在首屏加载完成后未绑定到新挂载哨兵节点的问题，彻底解决 10 楼以后楼层（如 20 楼）无法自动继续加载的现象。
  - `parsePostDetailFromDoc` 新增 `.nsk-pager` 分页 DOM 交叉校验与动态 `commmentPerPage` 读取，防止页数统计遗漏导致后续页不可见。
  - 点击「回复我的 / @我」通知跳转帖子时同时传递 `floor_id` 与 `comment_id` 双重标识；若楼层因删除评论偏移至相邻页，自动探测前后页并按 `data-comment-id` / `data-floor` 精准滚动居中与高亮；支持补齐缺失的中间分页。
- **点击左上角 Logo 刷新首页修复**：点击顶栏 `NodeSeek` Logo 现会关闭所有浮层/抽屉、回到首页「全部」、清空列表缓存并强制拉取最新数据且平滑回到顶部。

### Improved
- **表情包默认显示尺寸放大**：帖子正文与评论内表情包（AC娘 / 洋葱头 / 小黄鸡 / Fluent 动图）高度由 `44px` 提升至 `60px`（私信气泡内 `52px`），表情选择器单元格由 `44×44` 提升至 `56×56`，细节更清晰易辨。

---

## [1.5.4] - 2026-11-28

### Fixed
- **已签到状态禁用与重复签到 500 提示修复**：
  - NodeSeek 后端在重复签到时会返回 `HTTP 500` + JSON 提示，现已改为解析响应体识别「已签到」状态并自动同步标记今日已签，不再弹出 `HTTP 500` 报错。
  - 今日已签到后，顶栏头像菜单与资产页的「随机签到 / 固定 +5」按钮自动置灰禁用且跨组件实时同步，Spotlight 签到命令同步提示已完成。
- **加鸡腿图标修正**：新增专属鸡腿矢量图标（`IconDrumstick`），将帖子操作栏「加鸡腿」与签到入口图标由火焰（`IconFlame`）替换为鸡腿图标。
- **回复通知跳帖缓存过期修复**：
  - 点击收件箱「回复我的 / @我」通知打开帖子时自动清理该帖缓存并按目标楼层强制拉取最新分页（修复旧缓存中缺失新楼层或 `page > postPageCount` 误命中旧第 1 页的问题）。
  - 修正初始 SSR `#temp-script` 仅用于首次冷启动水合，以及重复点击同一帖新回复通知时通过 `openSeq` 触发刷新定位。

---

## [1.5.3] - 2026-11-28

### Performance
- **字节预算 LRU 缓存与过期自动回收**：升级 `services/api/client.ts` 内存缓存策略，在条数上限（56 条）外增加总估算体积上限（默认 6 MB），写入与读取时主动清理过期条目并跳过超大单体载荷缓存，避免长时间浏览多篇长测评帖导致内存堆积。
- **关闭态抽屉主动释放内存**：`InboxSheet` 与 `AssetsSheet` 在关闭滑出动画结束后（280ms）自动释放通知列表、私信会话记录与资产流水状态，降低空闲常驻内存。
- **GPU 显存与图片解码优化**：移除打开态 `.ns-sheet-panel` 长期驻留的 `will-change: transform, opacity`，减少 2K/4K 屏合成层显存占用；为正文与楼层图片自动补全 `decoding="async"` 与 `loading="lazy"`。

### Added
- **低内存与省电性能模式**：在「Apple UI 偏好设置 → 阅读与显示」新增低内存模式开关，开启后关闭全站多层毛玻璃模糊（`backdrop-filter`）并将内存缓存预算收紧至 2 MB / 20 条（TTL 20s），大幅降低核显与高分屏资源消耗。

---

## [1.5.2] - 2026-11-28

### Improved
- **NodeQuality / TcpQuality 测评长图显示大幅优化**：
  - 彻底移除 `ReportDock` 与内联 `.ns-magic-tabs` 对报告图片的 `max-height: 46vh / 66vh / 68vh / 84vh` 视口高度硬裁切，NodeQuality「回程路由」与 TcpQuality 测评长图默认按面板全宽清晰铺满并支持顺滑竖向滚动，不再需要手动切到最大档才能看清细节；平铺网格单列最小宽度由 `260px` 提升至 `400px`，切换标签时自动回到顶部。
  - **灯箱（`Lightbox`）长图阅读模式**：打开高长宽比报告图时自动进入「适宽滚动」模式，顶部新增「整图 / 适宽滚动 / 1:1 原尺寸」三档切换（支持点击图片循环切换或快捷键 `0 / 1 / 2`）与原图分辨率提示。

---

## [1.5.1] - 2026-11-28

### Added
- **多标签与 NodeQuality 报告渲染尺度调节**：新增 5 档内容渲染大小（`紧凑 / 自适应 / 标准 / 偏大 / 超大`）与 3 档左侧展开面板宽度（`紧凑 44% / 标准 52% / 宽敞 62%`），支持在 `ReportDock` 顶栏快速切换，并在设置弹窗新增专属「多标签与 NodeQuality 报告」区块。
- **独立长 ANSI 终端报告左侧展开**：未包裹在 `:::: tabs` 中的长终端报告（≥12 行）同样支持点击「左侧展开」停靠至左栏浏览。

### Changed
- **精简 ReportDock 顶栏与展示**：移除自动提炼指标胶囊，保持报告正文更清爽；帖子评论区自动将置顶与热评优先展示在普通楼层之上；信息流置顶帖固定聚合于列表顶部。

### Fixed
- **信息流置顶误判修复**：移除按标题文本包含 `"置顶"` 判定的误伤逻辑，改为精确匹配官方置顶标记，避免普通含“置顶”字样帖子被错误归类或从热榜/抽奖中过滤。
- **核心交互与边界缺陷修复**：
  - 修复 `J/K/Enter` 快捷键与帖子上一篇/下一篇在开启过滤条件时与可见列表错位的问题；修复返回信息流、`R` 刷新与浏览器前进/后退丢失 `searchCategory` / `sort` / `fansSubTab` 的问题。
  - 修复 `PostSheet` 发表新回复跨越 10 楼分页边界时未加载新末页、帖内搜索 `Enter/Shift+Enter` 计数偏移、`jumpToFloor` 高亮定时器互相覆盖以及点赞触发整页 `DOMParser` 重解析的问题。
  - 修复 `useUnreadCounts` 随用户对象刷新重复重建轮询并覆盖乐观未读扣减的问题；修复 `apiSearchMemberCards` 在 SPA 切换查询后误命中旧 SSR DOM 的问题。
  - 修复 Markdown 预览 `<javascript:...>` 链接协议校验、URL 含 `**`/`~~` 被误格式化及代码块内 `:::: tabs` 示例被误解析的问题。
  - 修复签到榜末页排名计算错误、签到按钮防重入与异常处理、星辰转账核验竞态及宽屏 `wide` 宽度下左右面板边界重叠。

### Performance
- **并发与内存治理**：修正 `withConcurrency` 槽位交接竞态；允许携带 `AbortSignal` 的请求复用已有 `in-flight` 预取；使用 `TextDecoder` 加速大体积 `#temp-script` Base64 解码；为 `user-badges` 队列与缓存地图及正则过滤器缓存增加上限与过期清理；合并 `applyReportAnsiSizing` 读写阶段消除布局抖动，并对关闭态弹窗按需挂载与清理未释放定时器及无效 CSS。

---

## [1.5.0] - 2026-11-28

### Added
- **论坛特色优化：多标签测评左侧分屏工作台（`ReportDock`）**：针对 NodeSeek 测评区常见的 `:::: tabs`（NodeQuality、TcpQuality、HardwareQuality、IPQuality 等），在宽屏打开帖子时自动将报告独立停靠至屏幕左侧，右侧同步浏览主帖与讨论楼层（支持设置开关与快捷键 `T` 随时收起/展开）。
- **核心硬件与 IP 指标自动提炼**：自动从 ANSI 报告中提取虚拟化、CPU、GB5 单/多核、内存、硬盘、HQ 评分、ASN、地区、原生 IP、风控等级、流媒体/AI 解锁统计与 25 端口状态，在顶部一目了然呈现摘要胶囊。
- **平铺对比、图集灯箱与数字键切标签**：支持单页视图与平铺对比（纯图型如 TcpQuality 自动进入多列网格对比并支持灯箱连看），支持数字键 `1–9` 瞬切标签与一键直达 NodeQuality / TcpQuality / Check.Place 原报告链接。
- **80 列 ANSI 终端自适应宽度与暗底对比度修正**：自动按面板宽度计算最佳等宽字号消除横向滚动条，并修正深色终端底色下 ANSI 黑色前景色（`\x1b[30m`）对比度问题。

---

## [1.4.2] - 2026-11-28

### Fixed
- **弹窗框选文字滑出防误关**：修复在发帖弹窗（`NewPostModal`）、设置、星辰转账与 Spotlight 弹窗内拖选内容时鼠标滑到遮罩层松手导致弹窗自动关闭的问题，改为仅在遮罩层本身同时触发 `mousedown` 与 `click` 时关闭。
- **Markdown 实时预览引擎增强**：修复发帖/回复/私信/个人空间 Markdown 预览中 `![alt](url)` 图片在多图、带括号 URL 或嵌套行内代码场景下渲染异常的问题，并完整补齐无序列表、有序列表、GFM 表格、`---` 分隔线、`h4–h6` 标题与多行引用块渲染。

---

## [1.4.1] - 2026-11-28

### Fixed
- **安全退出登录修复**：对齐 NodeSeek 官方鉴权接口，退出登录改为 `POST /api/account/signOut` 并携带 `x-csrf-challenge: simple-token` 请求头，解决点击退出跳转异常问题。
- **开发文档补充**：在 [`docs/THEME_DEVELOPMENT.md`](docs/THEME_DEVELOPMENT.md) 中补齐 `signOut` 接口契约说明。

---

## [1.4.0] - 2026-11-28

### Changed (Breaking Repository Layout)
- **升级为多主题 Monorepo 架构**：仓库正式定名为 `nodeseek-theme`，将 Apple UI 源码与产物独立迁移至 `themes/apple-ui/`，新增主题元数据规范 `theme.json` 与完整工程开发手册 [`docs/THEME_DEVELOPMENT.md`](docs/THEME_DEVELOPMENT.md)。
- **API 服务层模块化拆分**：将单体 API 模块拆分为 `services/api/`（`client` / `feed` / `post` / `notifications` / `community` / `format`）及独立路由解析 `router/routes.ts` 与领域 Hook `hooks/useUnreadCounts.ts`。

### Fixed
- **收件箱实时未读同步**：严格对齐 `reply-to-me/markViewed`（`{ replys: number[] }`）、`at-me/markViewed`（`{ atMe: number[] }`）与 `message/markViewed`（`{ messages: number[] }`）服务端回写协议，打开收件箱自动定位有未读频道，点击即时消红点且刷新不回弹。

### Performance
- **UID 细粒度徽章订阅**：用户等级与头衔队列改用按 `uid` 隔离的订阅模型，彻底消除信息流整表重绘。
- **缓存与请求治理增强**：升级真 LRU TTL 缓存、只读请求并发去重与 GPU `scaleX` 阅读进度条合成。

---

## [1.3.3] - 2026-11-28

### Fixed
- **个人空间签名展示**：`SpaceSheet` 支持拉取并渲染用户个人简介 / Readme 签名内容。
- **头像点击交互区分**：修正帖子内点击头像直接打开用户个人空间，空间内点击头像触发灯箱放大查看。

---

## [1.3.2] - 2026-11-28

### Added
- **私密帖与等级受限帖徽章**：在信息流、个人空间与帖子详情中清晰标注私密帖（`rank >= 255`）及阅读等级门槛（`Lv1–Lv6`）。

### Performance
- **个人空间缓存与流畅度优化**：新增用户空间数据缓存与切换平滑过渡。

---

## [1.3.1] - 2026-11-28

### Added
- **多时间范围热门榜单**：支持 `6小时 / 24小时 / 3天 / 7天 / 全部` 五档时间窗口筛选。
- **专属「抽奖」福利大类（`L`）**：聚合社区抽奖/福利贴，自动筛选「进行中 / 已开奖」并直达 `/lucky`。
- **行内全员等级与头衔**：讨论列表与帖子楼层行内实时展示用户等级与社区头衔。
- **版块范围搜索**：站内搜索支持按版块精准筛选。

---

## [1.2.0] - 2026-11-28

### Added
- **Spotlight 模糊拼音搜索**：支持拼音首字母、多词容错模糊匹配已加载/缓存帖子与阅读历史。
- **热门榜单引擎**：上线综合热度 / 热议 / 浏览 / 精华四维热榜。
- **一键导出 Markdown（`S`）**：支持三种导出范围，自动生成 YAML Frontmatter、剥离 ANSI 转义码并转换 `:::: tabs`。
- **实时超限等级续算（Lv7+）**：按 `100 × Lv²` 公式突破官方 Lv6 封顶实时计算并展示等级进度。

---

## [1.1.3] - 2026-11-28

### Added
- **可定制液态毛玻璃顶栏**：支持增删、拖拽排序固定版块与防裁剪双栏「探索」菜单。
- **`document-start` 零 FOUC 护盾**：在首帧绘制前介入，彻底消除首页与原生增强页的原版闪烁。

---

## [1.1.2] - 2026-11-28

### Added
- **Apple UI 首个公开版本**：实现陶瓷白 / 深曜石双主题、全站三级接管架构、iPadOS 悬浮阅读抽屉、NodeQuality `:::: tabs` 与 ANSI 彩色终端渲染、统一收件箱、个人资产与社区工具全覆盖、NodeImage 粘贴传图与本地净化过滤器。
