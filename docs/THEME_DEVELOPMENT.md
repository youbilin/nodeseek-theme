# NodeSeek 油猴主题开发文档

> 本手册是 [`nodeseek-theme`](../README.md) 仓库的官方工程规范与 NodeSeek 客户端接口契约文档，覆盖多主题 Monorepo 结构、三级页面接管模型、`document-start` 零闪现方案、全量 API 避坑指南、60fps 性能准则与真机联调流程。

> [!TIP]
> 计划提交 PR 或贡献全新风格主题？建议同时查阅 [`CONTRIBUTING.md`](../CONTRIBUTING.md) 与旗舰参考实现 [`themes/apple-ui/`](../themes/apple-ui/)。

---

## 目录

1. [技术选型与目录规范](#1-技术选型与目录规范)
2. [页面分级架构（Tier 1 / 2 / 3）](#2-页面分级架构tier-1--2--3)
3. [零闪现（Zero-FOUC）护盾机制](#3-零闪现zero-fouc护盾机制)
4. [NodeSeek 数据源与运行时配置](#4-nodeseek-数据源与运行时配置)
5. [NodeSeek API 契约速查](#5-nodeseek-api-契约速查)
6. [高性能与丝滑度工程规范](#6-高性能与丝滑度工程规范)
7. [从零创建一个新主题](#7-从零创建一个新主题)
8. [Chrome CDP 真机联调与发布流程](#8-chrome-cdp-真机联调与发布流程)

---

## 1. 技术选型与目录规范

本仓库采用 **Monorepo 多主题结构**，所有主题共享根目录的构建工具链（TypeScript + Vite + `vite-plugin-monkey`），每个主题独立维护源码、构建配置、类型配置与单文件产物。

### 推荐技术栈
- **UI 框架**：[Preact](https://preactjs.com/)（仅 ~4KB gzip，API 与 React Hooks 一致，非常适合单文件油猴脚本）或原生 Vanilla TS / Lit / Solid。
- **构建工具**：Vite 6 + [`vite-plugin-monkey`](https://github.com/lisonge/vite-plugin-monkey)（自动生成标准 Userscript Header，支持开发期 HMR 实时预览）。
- **样式隔离**：所有样式必须收敛在独立根容器（如 `#ns-<theme>-root`）与独立 CSS 变量前缀下，避免与 NodeSeek 原站样式互相污染。

### 标准主题目录结构

```text
themes/<theme-id>/
├── README.md                 # 主题简介、安装链接、截图与快捷键说明
├── theme.json                # 主题元数据清单（唯一真相源，必需）
├── tsconfig.json             # 继承根目录 tsconfig.theme.base.json
├── vite.config.ts            # 3 行 wrapper，调用 build/theme-vite.ts
├── dist/
│   └── nodeseek-<theme-id>.user.js  # 构建后的单文件油猴脚本
└── src/
    ├── main.tsx              # 调用 mountNodeSeekTheme(manifest, ...) 一步引导零 FOUC 护盾
    ├── App.tsx               # 应用主框架（复用 @ns-shared/hooks 共享状态控制器）
    ├── components/           # 界面组件
    ├── services/             # 主题私有配置（使用 readNamespacedValue / writeNamespacedValue）
    └── styles/               # tokens.css / shell.css / tier3.css（锚定 .<classPrefix>-*）
```

### `theme.json` 清单规范

`theme.json` 是主题的**唯一真相源**。`@name` / `@version` / `@description` / `@match` /
`@exclude` / `@updateURL` / `@icon` 全部由 [`build/theme-vite.ts`](../build/theme-vite.ts)
从这里生成，运行时身份（class 前缀、挂载点、存储命名空间）也由 `main.tsx` 从这里读取。
因此**不要在 `vite.config.ts`、`main.tsx` 或 `package.json` 里重复写版本号与前缀**——
`npm run check` 会把这些重复判为失败。

```json
{
  "id": "my-theme",
  "name": "nodeseek-my-theme",
  "displayName": "NodeSeek My Theme",
  "version": "1.0.0",
  "author": "your-github-handle",
  "license": "MIT",
  "description": "一句话说明主题的视觉风格与核心卖点",
  "entry": "src/main.tsx",
  "dist": "dist/nodeseek-my-theme.user.js",
  "tags": ["minimal", "dark", "preact"],
  "budget": { "raw": 471040, "gzip": 135168 },
  "runtime": {
    "classPrefix": "ns-my-theme",
    "mountId": "ns-my-theme-mount",
    "storagePrefix": "ns_my_theme",
    "colors": { "light": "#f5f5f7", "dark": "#0e0e10" },
    "menuToggleLabel": "切换 My Theme / 原版 NodeSeek"
  },
  "userscript": {
    "namespace": "https://github.com/youbilin/nodeseek-theme",
    "homepage": "https://github.com/youbilin/nodeseek-theme/tree/main/themes/my-theme",
    "support": "https://github.com/youbilin/nodeseek-theme/issues",
    "rawBase": "https://raw.githubusercontent.com/youbilin/nodeseek-theme/main",
    "origins": ["https://www.nodeseek.com", "https://nodeseek.com"],
    "connect": []
  }
}
```

字段说明：

| 字段 | 必需 | 说明 |
| :--- | :--- | :--- |
| `id` | ✅ | 必须与目录名一致 |
| `name` | ✅ | 油猴脚本名，必须以 `nodeseek-` 开头，全仓库唯一 |
| `version` | ✅ | semver；`@version` 由此生成 |
| `dist` | ✅ | 产物相对路径；同时决定 `@updateURL` |
| `budget.raw` / `budget.gzip` | ⬜ | 单主题体积预算，超限让 `npm run build` 失败 |
| `runtime.classPrefix` | ✅ | 所有 html 级状态类前缀，全仓库唯一 |
| `runtime.mountId` / `storagePrefix` | ⬜ | 缺省由 `classPrefix` 推导，显式写可保持历史兼容 |
| `runtime.colors` | ✅ | 零 FOUC 预绘制底色（light / dark） |
| `userscript.origins` | ⬜ | 缺省为 NodeSeek 两个域名 |
| `userscript.connect` | ⬜ | 追加到 SDK 默认的图床上传域名之后 |

### 新建主题

```bash
npm run theme:create -- ledger "NodeSeek Ledger" --light=#f4f2ed --dark=#0a0c0a
# 仅预览不写磁盘：
npm run theme:create -- ledger "NodeSeek Ledger" --dry-run
```

生成器会拒绝：重复 id、与其他主题冲突的前缀/挂载点/存储命名空间、非法 id 或色值、残留占位符。
生成的初始主题已内置全套必备组件（`UserBadge`、`FloorList`、`SpaceDrawer`、`InboxDrawer`），接入 `mountNodeSeekTheme` 与 `@ns-shared/hooks`（列表/帖子/过滤/签到/主题模式/快捷键/提示/未读）并预埋扩展生态 DOM 契约，默认就能通过 `npm run check` / `typecheck` / `build`——`npm run check:scaffold` 会实际跑一遍全流程来证明这一点。

### 工程脚本一览

| 命令 | 作用 |
| :--- | :--- |
| `npm run dev -- --theme=<id>` | Vite 开发服务器 |
| `npm run build` | 构建全部主题，校验体积预算与油猴 banner |
| `npm run build -- --theme=<id>` | 只构建一个主题 |
| `npm run typecheck` | 全部主题 `tsc --noEmit` |
| `npm run typecheck:build` | 构建层（`build/`）自身类型检查 |
| `npm run check` | 架构契约：身份唯一性、清单完整性、tsconfig 继承、CSS 跨主题泄漏、孤儿类名、孤立组件 |
| `npm run check:scaffold` | 脚手架自测：dry-run → 生成 → 类型检查 → 构建 → banner 校验 → 清理 |
| `npm run theme:list` | 列出注册表中的主题 |
| `npm run dev:inject -- --theme=<id>` | 注入到 9222 端口已登录的 Chrome 并截图 |
| `npm run dev:sweep -- --theme=<id>` | 多页面多视口自动巡检（溢出 / 对比度 / 触控目标 / 可访问性） |
| `npm run dev:measure -- --theme=<id>` | 真机堆内存 / 重排耗时 / 滚动性能基线 |
| `npm run verify` | 上述静态与构建检查的完整串联（CI 同款） |

---

## 2. 页面分级架构（Tier 1 / 2 / 3）

NodeSeek 同时包含 SSR 渲染页面、前端 Vue 局部挂载页面以及含人机验证的安全敏感页面。强行全量接管会导致 Turnstile 校验失败或部分官方设置组件异常。推荐采用成熟的三级接管策略：

| 级别 | 涉及路径 | 渲染策略 | 说明 |
| :--- | :--- | :--- | :--- |
| **直通排除（Excluded）** | `/signIn.html`、`/register.html`、`/emailSignIn.html`、`/smsSignIn.html`、`/forgetPassword.html` | **完全不注入**（配置在 `@exclude`） | 涉及登录态与 Cloudflare Turnstile 验证，零干扰最安全 |
| **Tier 1 / 2（完全接管 Shell）** | `/`、`/page-*`、`/categories/*`、`/award`、`/search`、`/post-*`、`/space/*`、`/notification`、`/new-discussion`、`/progress`、`/credit`、`/stardust*`、`/fans`、`/board`、`/ruling`、`/providers`、`/friends`、`/member` | 隐藏原站主框架，由主题全量渲染 SPA 壳层与交互抽屉 | 支持无刷新切换版块、0ms 缓存直出、浏览器前进/后退 `popstate` 同步 |
| **Tier 3（原生增强层）** | `/setting`、`/invite`、`/lucky` 及任何未知未来新页面 | 仅挂载顶部主题导航栏，通过 CSS 统一原生 Vue 面板的深浅色与圆角质感 | 保留原生 2FA、改密、抽奖表单等复杂交互，避免新页面上线被误隐藏 |

> **安全兜底原则**：在判定是否接管时，应检查 `__config__.pageType` 与 DOM 特征（如 `ul.post-list`）；对于任何不在白名单内的未知路径，一律自动降级到 Tier 3 或安全退让。

---

## 3. 零闪现（Zero-FOUC）护盾机制

普通油猴脚本默认在 `document-end` 运行，浏览器会先绘制出原版 NodeSeek 再被脚本覆盖，产生明显的白屏/跳变闪烁。

要实现 **零原版闪现**，需组合以下 4 步（参考 [`themes/apple-ui/src/main.tsx`](../themes/apple-ui/src/main.tsx)）：

1. **Header 声明 `@run-at document-start`**，并在 `vite-plugin-monkey` 中配置自定义 `cssSideEffects`：优先调用 `GM_addStyle`，若不可用则监听 `document` 插入 `<style>`，防止在 `document.head` 尚未生成时丢样式。
2. **同步安装 Pre-Paint 护盾**：在脚本最顶层同步读取持久化配置（主题深浅色与总开关），立即给 `<html>` 打上 `data-ns-theme` 与 `ns-<theme>-prepaint` 类，将 `body > *:not(#mount)` 设为 `visibility: hidden` 并铺设对应主题底色。
3. **Cloudflare / 非 NodeSeek 页面自动退让**：在 `DOMContentLoaded` 时校验是否存在 `#nsk-head`、`__config__` 或 `.sample-panel`；若为 Cloudflare 挑战页或异常页，立即卸载护盾并移除所有注入类名。
4. **1.8 秒硬超时保险丝**：无论网络多慢，超时后自动检测并解除 `prepaint` 遮罩，确保页面永远不会卡死在空白状态。

---

## 4. NodeSeek 数据源与运行时配置

### 4.1 沙箱安全地读取 `__config__`

当油猴脚本声明了 `@grant`（如 `GM_getValue`、`GM_xmlhttpRequest`）时，Tampermonkey / Violentmonkey / ScriptCat 会把脚本运行在隔离沙箱中，此时直接读取 `window.__config__` 会得到 `undefined`，导致**已登录却误判为未登录**。

正确做法是按优先级合并三个来源（参考 [`services/api/client.ts`](../themes/apple-ui/src/services/api/client.ts)）：

```ts
// 1. 优先读取 unsafeWindow.__config__（需在 @grant 中声明 unsafeWindow）
// 2. 兼容非沙箱环境的 window.__config__
// 3. 解析页面内的 <script id="temp-script">（Base64 编码的 UTF-8 JSON）
```

> **兜底机制**：NodeSeek 自身前端脚本执行后可能会删除 `#temp-script`。如果因某些极端环境仍未拿到 `user` 且 DOM 表明已登录，可发起一次同源 `fetch(location.pathname)`，从返回的 HTML 中解析 `#temp-script` 恢复完整登录态与版块列表。

### 4.2 `__config__` 核心字段结构

```ts
interface NsPageConfig {
  pageType?: string;            // 'list' | 'post' | 'search' | 'space' | ...
  user?: {
    member_id: number;
    member_name: string;
    isAdmin?: boolean;
    rank: number;               // 官方等级（0~6）
    coin: number;               // 鸡腿数（等级公式：100 * Lv^2）
    stardust: number;           // 星辰数
    roles?: Array<{ name: string; display_text: string }>;
    unViewedCount?: {
      message: number;
      atMe: number;
      reply: number;
      all: number;
    };
  } | null;
  allCategory?: Array<{ key: string; cn_text: string; adminOnly?: boolean }>;
  rotateTopics?: Array<{ postId: number; titleText: string; comments: number }>;
  postData?: {
    postId: number;
    title: string;
    category: string;
    postPage: number;
    postPageCount: number;
    rank: number;               // 0=公开, 1..6=等级限制, >=255=私有帖
    locked: number;
    award: number;
    collected: boolean;
    comments: Array<{
      commentId: number;
      floorIndex: number;       // 0 为主帖，1..N 为回复楼层
      markdown: string;
      poster: { uid: number; name: string; roles?: Array<{ name: string; display_text: string }> };
      // ...
    }>;
  };
}
```

### 4.3 特殊内容格式说明

- **NodeQuality 多标签（Magic Tabs）**：NodeSeek 支持 `:::: tabs` / `::: tab-item 标题` 语法，服务端渲染为 `.nsk-magic-tabs > .nsk-magic-tab-title + .nsk-magic-tab-body`。建议在接管渲染时替换为主题独立类名（如 `.ns-magic-tabs`）以防原站 CSS 污染。
- **ANSI 彩色终端报告**：NodeQuality / HardwareQuality / IPQuality 报告使用 `` ```ansi `` 代码块，服务端会将 `ESC (27)` / `BS (8)` 编码为 `<span data-ansicode="27"></span>`。若直接落地帖子页，原站 `xterm.js` 可能已改写 DOM（含 `.terminal-container` / `.xterm`），此时应跳过死 DOM，直接从 `comment.markdown` 自行解析 SGR 转义序列渲染。
- **内置应用协议链接（`nsapp://`）**：
  - 投票卡片：`data-href="nsapp://vote?id=<voteId>"`
  - 星辰打赏卡片：`data-href="nsapp://stardust?member_id=<uid>&diff=<amount>&ref_id=<id>"`

---

## 5. NodeSeek API 契约速查

所有接口均使用同源 `credentials: 'same-origin'`。涉及发帖、回复、编辑的写接口需在请求头附加 16 位随机 `csrf-token`。

### 5.1 信息流与帖子（HTML + 内嵌 JSON）

| 能力 | 路径 | 说明 |
| :--- | :--- | :--- |
| 首页 / 分页 | `/`、`/page-{n}` | 可附加 `?sortBy=postTime`（默认按最新回复） |
| 版块列表 | `/categories/{key}`、`/categories/{key}/page-{n}` | 解析 `ul.post-list > li.post-list-item` 与 `.nsk-pager` |
| 精品推荐 | `/award`、`/award/page-{n}` | 同上 |
| 站内搜索 | `/search?q={kw}&category={key}&page={n}&sortBy={sort}` | 高频访问可能返回 HTTP `429`，建议自动退避 1.4s 重试一次 |
| 帖子详情 | `/post-{postId}-{page}` | 正文 HTML 来自 `.content-item article.post-content`，完整元数据来自 `#temp-script` 的 `postData` |

### 5.2 通知与私信（重要：已读回写精确 Schema）

| 能力 | Method & URL | 请求体 / 返回说明 |
| :--- | :--- | :--- |
| 查询未读数 | `GET /api/notification/unread-count` | 返回 `{ success, unreadCount: { message, atMe, reply, all } }` |
| 回复我的列表 | `GET /api/notification/reply-to-me/list` | 返回 `{ success, data: NsNotificationItem[] }` |
| @我 列表 | `GET /api/notification/at-me/list` | 返回 `{ success, data: NsNotificationItem[] }` |
| **标记单条/多条「回复」已读** | `POST /api/notification/reply-to-me/markViewed` | **Body 必须为 `{ "replys": [id1, id2] }`**（注意后端拼写为 `replys`） |
| **标记单条/多条「@我」已读** | `POST /api/notification/at-me/markViewed` | **Body 必须为 `{ "atMe": [id1, id2] }`** |
| 标记某频道全部已读 | `POST /api/notification/{channel}/markViewed?all=true` | `channel` 为 `reply-to-me` / `at-me` / `message` |
| 私信会话列表 | `GET /api/notification/message/list` | 返回 `{ success, msgArray: NsMessageSummary[] }` |
| 与某人私信记录 | `GET /api/notification/message/with/{uid}` | 返回 `{ success, talkTo, msgArray: NsDirectMessage[] }` |
| **标记私信已读** | `POST /api/notification/message/markViewed` | **Body 必须为 `{ "messages": [msgId1, msgId2] }`**（筛选 `viewed === 0 && receiver_id === myUid`） |
| 发送私信 | `POST /api/notification/message/send` | `{ receiverUid, content, markdown: true }` |

> [!WARNING]
> **避坑提示**：`/api/notification/reply-to-me/markViewed` 与 `/at-me/markViewed` **不接受** `{ id }`，且 `GET /message/with/{uid}` **不会**自动把未读私信置为已读，必须使用上述确切数组字段回写。同时注意，在本地标记已读后，后续异步拉取的 HTML 缓存中可能仍带着旧的 `user.unViewedCount`，应在状态层设置短时间防回滚窗口并调用 `/api/notification/unread-count` 对齐服务端真相。

### 5.3 内容互动、发帖、投票与账户资产

| 能力 | Method & URL | 核心 Body |
| :--- | :--- | :--- |
| 发布评论 | `POST /api/content/new-comment`（需 `csrf-token`） | `{ postId, content, mode: "new-comment" }` |
| 编辑评论 | `POST /api/content/edit-comment`（需 `csrf-token`） | `{ commentId, content, mode: "edit-comment" }` |
| 发布新帖 | `POST /api/content/new-discussion`（需 `csrf-token`） | `{ title, content, category, rank, mode: "new-discussion" }` |
| 编辑主帖 | `POST /api/content/edit-discussion`（需 `csrf-token`） | `{ postId, title, content, rank, mode: "edit-discussion" }` |
| 置顶/取消置顶评论 | `POST /api/content/pin-comment` | `{ postId, commentId, action: "add" \| "remove" }` |
| 点赞（赠星辰） | `POST /api/statistics/upvote` | `{ commentId, action: "add" }` |
| 投喂鸡腿 / 反对 | `POST /api/statistics/like` 或 `/dislike` | `{ commentId, action: "add" }` |
| 收藏 / 取消收藏 | `POST /api/statistics/collection` | `{ postId, action: "add" \| "remove" }` |
| 获取/提交投票 | `GET /api/vote/info/{id}` / `POST /api/vote/voteforitem` | `{ ids: number[] }` |
| 用户资料（含签名/Readme） | `GET /api/account/getInfo/{uid}?readme=1` | 返回 `detail`（含 `rank`、`coin`、`roles`、`readme`） |
| 用户发帖 / 评论 / 收藏 | `GET /api/content/list-discussions?uid=&page=`<br>`GET /api/content/list-comments?uid=&page=`<br>`GET /api/statistics/list-collection?page=` | 分页获取用户空间数据 |
| 关注 / 取消关注 | `POST /api/fans/add` / `POST /api/fans/del` | `{ followed_member_id: uid }` |
| 每日签到 / 今日进度 / 签到榜 | `POST /api/attendance?random=true\|false`<br>`GET /api/progress/today`<br>`GET /api/attendance/board?page={n}` | 每日签到支持随机或固定 +5 |
| 鸡腿账簿 / 星辰流水 / 转账 | `GET /api/account/credit/page-{n}`<br>`GET /api/stardust/list?member_id={uid}`<br>`POST /api/stardust/payment-prepare`<br>`POST /api/stardust/send` | 转账前先 `payment-prepare` 校验收款人 |
| 管理记录 / 查找用户 / 屏蔽列表 | `GET /api/admin/ruling/page-{n}?search=`<br>`GET /api/account/find/{keyword}`<br>`GET /api/block-list/list` | 均需注意并发与 429 退避 |
| 退出登录 | `POST /api/account/signOut` | **必须为 `POST`** 且携带请求头 `x-csrf-challenge: simple-token`，禁止用 `<a href>` 直接 GET 跳转 |

---

## 6. 高性能与丝滑度工程规范

为了在复杂帖子（数百条回复、多标签 ANSI 测评）与高频切换版块下保持稳定 60fps，所有主题应遵循以下原则：

1. **请求治理（Concurrency + Abort + Dedupe + LRU）**
   - 限制全局并发数（建议 `MAX_CONCURRENCY = 4`），避免触发站方限流（429）或 Cloudflare 风控。
   - 切换版块/帖子时必须使用 `AbortController` 取消过期请求，并用递增 `requestId` 防止乱序回写（消除「旧分类内容闪现」）。
   - 对相同只读请求实施并发去重（in-flight dedupe）和真 LRU TTL 缓存（命中时先删后插维持热度顺序）。
2. **细粒度响应式订阅**
   - 切忌在列表容器顶层订阅高频全局计数器（例如后台逐个拉取用户等级）。应按 `uid` 订阅（如 `subscribeUserBadgeByUid`），确保单个用户数据到达时只更新那一个徽章节点。
3. **滚动与动画零重排**
   - 滚动监听使用 `requestAnimationFrame` 节流，布尔状态仅在值发生变化时触发 `setState`。
   - 连续变化的进度条（如阅读进度条）通过 `ref` 直接更新 `transform: scaleX(...)`，避免每帧驱动 VDOM diff。
   - 不要对常驻全屏父容器或关闭态隐藏抽屉长期挂载 `will-change: transform`，仅在激活/过渡态启用，减少显存占用。
   - 长列表行项建议配置 `content-visibility: auto; contain-intrinsic-size: auto <rowHeight>px;`。
4. **节制的后台轮询**
   - 未读轮询间隔不低于 45s（默认 90s），且在 `document.hidden` 时跳过；标签页切回前台（`visibilitychange`）时再触发一次轻量同步。

---

## 7. 从零创建一个新主题

假设你要创建一个名为 `ledger` 的新主题，全程无需修改 `shared/`、`build/`、`scripts/` 或根目录 `package.json`：

### 第 1 步：通过脚手架生成可运行起步主题

```bash
npm run theme:create -- ledger "NodeSeek Ledger" --light=#f4f2ed --dark=#0a0c0a
```

生成目录自动包含：
- `theme.json`：唯一元数据与运行时身份源（`classPrefix`、`mountId`、`storagePrefix`、零 FOUC 底色、体积预算）。
- `tsconfig.json`：继承根目录 [`tsconfig.theme.base.json`](../tsconfig.theme.base.json)。
- `vite.config.ts`：3 行 wrapper，联动 [`build/theme-vite.ts`](../build/theme-vite.ts)。
- `src/main.tsx`：调用 [`mountNodeSeekTheme`](../shared/theme/boot.ts) 一步完成运行时注册、存储隔离与零 FOUC 护盾安装（支持 `prepare` 自定义首帧底色与 `shellRoutes` 按需限制接管路由）。
- `src/App.tsx`：串联完整社区壳层（列表过滤 `filterFeedItems`、只看楼主、回复框引用/编辑/表情/粘贴传图、每日自动签到、扩展 0ms 深浅色与设置热同步 `ns-ext:settings-sync`、Tier 3 原生降级条）。
- `src/components/UserBadge.tsx`：高并发按 UID 订阅用户等级与社区头衔。
- `src/components/FloorList.tsx`：完整帖子楼层组件（点赞/鸡腿/反对、引用/回复/编辑、富文本签名档渲染、只看楼主）。
- `src/components/SpaceDrawer.tsx`：用户主页抽屉（头像、等级/鸡腿/星辰/加入天数、简介与 Readme、关注/私信、主题帖/回复/收藏列表）。
- `src/components/InboxDrawer.tsx`：收件箱与私信双栏抽屉（回复/@我/私信、全标已读、发送私信、内置 `StickerPicker` 表情包与粘贴截图直传 NodeImage）。

### 第 2 步：复用共享 SDK 与扩展生态 DOM 契约

开发新主题时优先复用 `shared/` 已有基础设施，专注打磨视觉与交互差异：
- **入口引导**：`@ns-shared/theme/boot`（`mountNodeSeekTheme`）与 `@ns-shared/bootstrap/prepaint`（`syncHtmlRouteClasses`）。
- **状态控制器**：`@ns-shared/hooks`（`useFeedController`、`usePostReader`、`useThemeMode`、`useToasts`、`useHotkeys`、`useScrollTick`、`useUnreadCounts`、`useAutoCheckin`）。
- **私有配置持久化**：`@ns-shared/services/storage` 的 `readNamespacedValue(suffix, fallback)` 与 `writeNamespacedValue(suffix, value)`，自动挂载当前主题命名空间并兼容 GM / `localStorage`。

> [!TIP]
> **保留以下语义类名/属性（脚手架已默认预埋）**，即可让新主题零配置无缝兼容配套浏览器扩展 [`nodeseek-extension`](../../nodeseek-extension) 的全部增强能力（且样式选择器仍锚定在 `.{{CLASS_PREFIX}}-*`，不影响样式隔离）：
>
> | 扩展增强能力 | 推荐保留的 DOM 契约 |
> | :--- | :--- |
> | **标题关键词高亮 + 左色条 + 仅看高亮** | 列表行 `.ns-post-row`、标题 `.ns-post-title` |
> | **正文高亮 + 亮暗对比度修复 + 魔法标签页** | 正文容器 `.ns-prose` |
> | **6 档等级底色 + 200 天连体注册天数** | 等级徽章 `.ns-user-lv-tag`（同容器带 `/avatar/<uid>.png` 或 `data-author-uid`） |
> | **楼中一键屏蔽用户 + 回复折叠** | 楼层 `.ns-comment-item[data-floor]`、作者名 `.ns-author-name`、操作栏 `.ns-reaction-bar > .ns-reaction-group` |
> | **用户备注标签 & 末尾编辑按钮** | 作者信息行 `.ns-author-line`（内含 `.ns-author-name`） |
> | **用户主页连体天数 + 低龄新号预警** | 主页抽屉 `<section aria-label="用户主页">` + `a[href="/space/<uid>"]` |
> | **私信联系人置顶 + 内联搜索筛选** | 会话列表 `.ns-dm-list`，每项为 `button.ns-menu-item`（内含 `img.ns-avatar`） |

### 第 3 步：开发、检查与构建

```bash
# 本地热更新开发
npm run dev -- --theme=ledger

# 单主题类型检查与构建（自动校验体积预算与 Userscript Banner）
npm run typecheck -- --theme=ledger
npm run build -- --theme=ledger

# 全仓库契约与脚手架回归
npm run verify
```

### 第 4 步：真机验证与提交 PR

1. 用 `npm run dev:inject -- --theme=ledger`、`npm run dev:sweep -- --theme=ledger` 与 `npm run dev:measure -- --theme=ledger` 完成真机视觉、对比度与性能基线验收。
2. 在 `themes/ledger/README.md` 补齐主题定位、截图与快捷键说明，并在根目录 [`README.md`](../README.md) 登记主题。
3. 确保 `npm run verify` 全绿。

---

## 8. 更新与新增内置表情包

所有内置表情包存放在 `assets/stickers/<pack-id>/`，采用 **目录即清单（`pack.json`）** 模式，由 [`scripts/stickers.mjs`](../scripts/stickers.mjs) 自动生成 [`shared/services/generated-sticker-packs.ts`](../shared/services/generated-sticker-packs.ts)，全部油猴主题与 Chrome 扩展会自动发现，无需手改硬编码数组。

### 常用脚手架命令

```bash
# 查看当前内置表情包列表（张数、总体积、链接托管方式）
npm run sticker:list

# 从本地目录一键新建内置表情包（支持 --rename-seq 顺序重命名、--description 描述）
npm run sticker:create -- capoo "猫猫虫咖波" --from="D:/Downloads/capoo" --rename-seq

# 增删或替换已有包内的图片后，一键重扫并刷新 pack.json 与 generated-sticker-packs.ts
npm run sticker:sync

# （可选）为某个内置包批量上传 NodeImage 加速直链写入 pack.json#hostedUrls
# 原图依然保留在仓库中作为永久备份；未配置 hostedUrls 时自动回退 GitHub Raw + jsDelivr
npm run sticker:upload -- capoo --api-key="你的NodeImageKey"
# 也可使用环境变量 NODEIMAGE_API_KEY，或在 sticker:create 时直接追加 --upload-nodeimage
```

### `pack.json` 结构示例

```json
{
  "id": "lulu18",
  "name": "噜噜18",
  "description": "内置动态表情包 · 24 张 GIF 动态表情",
  "coverFile": "01.gif",
  "files": ["01.gif", "02.gif"],
  "hostedUrls": {
    "01.gif": "https://cdn.nodeimage.com/..."
  }
}
```

- **图片格式与体积**：支持 `png` / `jpg` / `jpeg` / `gif` / `webp` / `avif`，单张超过 5MB 时脚手架会给出告警。
- **同步到全仓库与扩展**：执行 `npm run sticker:sync && npm run typecheck` 验证无误后提交；扩展侧运行 `npm run verify`（或 `npm run pack`）即可自动打包新增表情包资源。

---

## 9. Chrome CDP 真机联调与发布流程

在真实登录态的 NodeSeek 页面上验证脚本是最可靠的验收方式，推荐使用带远程调试端口的独立 Chrome Profile：

```powershell
# Windows 启动带独立 profile 的调试浏览器（保留 NodeSeek 登录态）
& "C:\Program Files\Google\Chrome\Application\chrome.exe" `
  --user-data-dir="<你的本地项目目录>\.playwright-cli\profile" `
  --remote-debugging-port=9222 `
  "https://www.nodeseek.com/"
```

联调要点：
- **开发期热更新**：运行 `npm run dev:<theme-id>`，在调试浏览器的 Tampermonkey 中安装 Vite 提供的本地开发代理脚本，修改代码即刻生效。
- **生产脚本回归验收**：执行 `npm run build:<theme-id>`，通过 Playwright CDP 或直接粘贴 `themes/<theme-id>/dist/*.user.js` 到油猴脚本编辑器，逐项验证：
  - 首页 / 版块 / 热榜 / 抽奖 / 搜索切换无闪烁、无报错；
  - 帖子抽屉打开、NodeQuality 多标签与 ANSI 终端渲染正常；
  - 收件箱点开未读通知（回复 / @我 / 私信）后，顶栏未读角标实时归零且刷新页面后保持已读；
  - `/setting`、`/invite`、`/lucky` 深浅色切换一致；
  - `/signIn.html` 完全直通原站；
  - 浏览器控制台无新增 Runtime Error。

---

欢迎在 [Issues](https://github.com/youbilin/nodeseek-theme/issues) 提出建议，或提交 Pull Request 一起丰富 NodeSeek 主题生态！
