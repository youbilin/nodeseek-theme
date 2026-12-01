<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/banner-light.svg" />
  <img alt="NodeSeek Theme — Userscript Theme Ecosystem" src="docs/assets/banner-light.svg" width="100%" />
</picture>

<br />

**简体中文** · [English](README.en.md)

<br />

[![Release](https://img.shields.io/badge/Release-v1.6.1-0071E3?style=flat-square)](CHANGELOG.md)
[![License](https://img.shields.io/badge/License-MIT-1d8a3a?style=flat-square)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Preact](https://img.shields.io/badge/Preact-10-673AB8?style=flat-square&logo=preact&logoColor=white)](https://preactjs.com/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Stars](https://img.shields.io/github/stars/youbilin/nodeseek-theme?style=flat-square&color=f59e0b)](https://github.com/youbilin/nodeseek-theme/stargazers)

**面向 [NodeSeek](https://www.nodeseek.com/) 社区的现代化油猴（Userscript）主题生态与工程基础设施**
<br />
`document-start` 零原版闪现 · SPA 级客户端体验 · 全站深浅视觉统一 · 标准化多主题 Monorepo

<br />

[效果预览](#效果预览) · [主题目录](#主题目录) · [安装方式](#安装方式) · [系统架构](#系统架构) · [主题开发文档](docs/THEME_DEVELOPMENT.md) · [更新日志](CHANGELOG.md)

</div>

---

## 效果预览

点击下方各主题标题可自由展开或收起 NodeSeek 真实站点实机截图：

<details>
<summary><strong>nodeseek-apple-ui</strong>（v1.6.1 · 极简 Apple 质感 / 陶瓷白 & 深曜石 / 宽幅悬浮抽屉）— 点击展开截图</summary>
<br />

<p align="center">
  <img src="themes/apple-ui/assets/screenshots/feed-light.png" alt="nodeseek-apple-ui 浅色信息流" width="49%" />
  <img src="themes/apple-ui/assets/screenshots/feed-dark.png" alt="nodeseek-apple-ui 深色信息流" width="49%" />
</p>
<p align="center">
  <img src="themes/apple-ui/assets/screenshots/post-sheet-light.png" alt="iPadOS 悬浮阅读抽屉" width="49%" />
  <img src="themes/apple-ui/assets/screenshots/inbox-dm.png" alt="iMessage 风格双栏私信聊天" width="49%" />
</p>

> 更多视图截图（热门榜单、Spotlight 搜索、NQ/TQ 左侧分屏工作台、聚合收件箱、深色阅读抽屉等）与完整功能说明，请参阅 **[`themes/apple-ui/README.md`](themes/apple-ui/README.md)**。

</details>

<details>
<summary><strong>nodeseek-modern-board</strong>（v2.0.8 · Linear 风格全屏左右分屏工作台 / 左列右读 / 社区驾驶舱）— 点击展开截图</summary>
<br />

<p align="center">
  <img src="themes/modern-board/assets/screenshots/workbench-split-light.png" alt="nodeseek-modern-board 浅色分屏直读" width="49%" />
  <img src="themes/modern-board/assets/screenshots/workbench-split-dark.png" alt="nodeseek-modern-board 深色分屏直读" width="49%" />
</p>
<p align="center">
  <img src="themes/modern-board/assets/screenshots/workbench-cockpit-light.png" alt="社区驾驶舱浅色" width="49%" />
  <img src="themes/modern-board/assets/screenshots/workbench-cockpit-dark.png" alt="社区驾驶舱深色" width="49%" />
</p>
<p align="center">
  <img src="themes/modern-board/assets/screenshots/workbench-hot-light.png" alt="热门榜单全分类视图" width="49%" />
  <img src="themes/modern-board/assets/screenshots/workbench-focus-light.png" alt="全屏专注阅读模式" width="49%" />
</p>

> 完整主题特性与快捷键说明，请参阅 **[`themes/modern-board/README.md`](themes/modern-board/README.md)**。

</details>

<details>
<summary><strong>nodeseek-tg</strong>（v1.1.4 · Telegram Desktop / Web A 原生三栏客户端 / 涂鸦壁纸画布 / 气泡回复 / 原生私信）— 点击展开截图</summary>
<br />

<p align="center">
  <img src="themes/tg/assets/screenshots/tg-chat-light.png" alt="nodeseek-tg 日间经典聊天画布" width="49%" />
  <img src="themes/tg/assets/screenshots/tg-chat-dark.png" alt="nodeseek-tg 夜间深蓝聊天画布" width="49%" />
</p>
<p align="center">
  <img src="themes/tg/assets/screenshots/tg-welcome-light.png" alt="nodeseek-tg 欢迎快捷中枢" width="49%" />
  <img src="themes/tg/assets/screenshots/tg-inbox-dm-light.png" alt="nodeseek-tg 原生双栏私信" width="49%" />
</p>
<p align="center">
  <img src="themes/tg/assets/screenshots/tg-hot-light.png" alt="nodeseek-tg 热门榜单" width="49%" />
  <img src="themes/tg/assets/screenshots/tg-drawer-dark.png" alt="nodeseek-tg 侧滑主菜单" width="49%" />
</p>

> 完整主题特性与快捷键说明，请参阅 **[`themes/tg/README.md`](themes/tg/README.md)**。

</details>

<details>
<summary><strong>nodeseek-claude-code</strong>（v1.0.0 · Claude Code Desktop 风格 / 暖羊皮纸 & 暖炭石 / 并行 Sessions / Artifact 副屏 / 可自定义 Logo）— 点击展开截图</summary>
<br />

<p align="center">
  <img src="themes/claude-code/assets/screenshots/feed-light.png" alt="nodeseek-claude-code 暖羊皮纸浅色广场" width="49%" />
  <img src="themes/claude-code/assets/screenshots/feed-dark.png" alt="nodeseek-claude-code 暖炭石深色广场" width="49%" />
</p>
<p align="center">
  <img src="themes/claude-code/assets/screenshots/thread-session-light.png" alt="帖子会话画布、悬浮 Composer 与右侧 Artifact 面板" width="49%" />
  <img src="themes/claude-code/assets/screenshots/settings-logo-dark.png" alt="自定义 Logo 工坊与主题设置" width="49%" />
</p>

> 完整主题特性与快捷键说明，请参阅 **[`themes/claude-code/README.md`](themes/claude-code/README.md)**。

</details>

---

## 主题目录

所有主题均按 `themes/<theme-id>/` 独立维护，打包为**无外部运行时依赖的单文件 `.user.js`**，脚本名称与文件名严格一一对应。

| 主题脚本 | 风格定位 | 版本 | 在线安装（自动更新） | 主题文档 |
| :--- | :--- | :---: | :---: | :---: |
| **`nodeseek-apple-ui`** | 极简 Apple 质感 · 陶瓷白 / 深曜石双主题、液态毛玻璃顶栏、宽幅悬浮抽屉、测评左侧分屏工作台、每日自动签到与全站 SPA 增强 | `v1.6.1` | [**安装脚本**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/apple-ui/dist/nodeseek-apple-ui.user.js) | [查看完整文档](themes/apple-ui/README.md) |
| **`nodeseek-modern-board`** | 全屏左右分屏工作台（Linear / Studio 架构）· Studio Paper / Linear Graphite + 电光钴蓝、可折叠导轨、可拖拽讨论流、右侧内嵌直读、每日自动签到与社区驾驶舱 | `v2.0.8` | [**安装脚本**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/modern-board/dist/nodeseek-modern-board.user.js) | [查看完整文档](themes/modern-board/README.md) |
| **`nodeseek-tg`** | Telegram Desktop / Web A 原生三栏客户端 · 竖向文件夹导轨、圆形头像聊天流、经典涂鸦壁纸画布、宽幅频道主帖卡、带尾讨论气泡与原生双栏私信通知 | `v1.1.4` | [**安装脚本**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/tg/dist/nodeseek-tg.user.js) | [查看完整文档](themes/tg/README.md) |
| **`nodeseek-claude-code`** | Claude Code Desktop 风格暖调多会话工作台 · 暖羊皮纸 / 暖炭石 + 陶土橙、并行 Sessions 侧栏、底部悬浮胶囊 Composer、右侧按需 ANSI/Artifact & 侧窥面板、可自定义 Logo（默认 Claude Code 图标） | `v1.0.0` | [**安装脚本**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/claude-code/dist/nodeseek-claude-code.user.js) | [查看完整文档](themes/claude-code/README.md) |
| *社区共建主题* | 欢迎贡献 Linear / Notion / Terminal / Material / Minimal 等全新风格主题 | — | — | [创建新主题](docs/THEME_DEVELOPMENT.md#7-从零创建一个新主题) |

> 下一批候选风格的完整方案（空间模型、配色与字体、组件拆解、工期与风险，含 4 张视觉稿）见 **[新主题方向提案](docs/THEME_DIRECTIONS.md)**：`ledger` 终端账本、`gazette` 铅字日报、`bento` 便当盒首页、`pocket` 掌上讨论。

---

## 安装方式

> 安装前请确保浏览器已安装 [Tampermonkey](https://www.tampermonkey.net/)、[Violentmonkey](https://violentmonkey.github.io/) 或 [ScriptCat](https://docs.scriptcat.org/)。

1. 在上方 **主题目录** 中点击对应主题的 **安装脚本** 链接。
2. 在油猴管理器确认页面点击安装；脚本内置 `@updateURL` / `@downloadURL`，支持后续自动更新。
3. 访问 [nodeseek.com](https://www.nodeseek.com/) 即可生效。

> [!NOTE]
> - **安全边界**：登录、注册、找回密码及 Cloudflare Turnstile 校验页均在 `@exclude` 中默认直通，不注入任何脚本或样式。
> - **GreasyFork 同步**：如需同步至油叉，直接填写对应主题的 GitHub Raw 链接即可配合 Webhook 自动发版。

---

## 系统架构

`nodeseek-theme` 围绕 **首帧无闪烁、三级路由安全分流、请求并发治理与多主题隔离扩展** 设计：

```mermaid
flowchart LR
  A["@run-at document-start<br/>Pre-Paint 护盾 + 1.8s 保险丝"] --> B{"三级路由分流器<br/>routes.ts"}

  B -->|"登录 / 注册 / Turnstile"| C["Excluded 直通层<br/>零注入 · 完全交由原站"]
  B -->|"列表 / 帖子 / 空间 / 收件箱 / 社区"| D["Tier 1–2 SPA 壳层<br/>独立 UI 渲染 + 悬浮抽屉"]
  B -->|"/setting /invite /lucky /未知页"| E["Tier 3 原生增强层<br/>顶栏接入 + 深浅视觉统一"]

  D --> F["共享契约与服务基础设施"]
  F --> G["并发治理 (max=4) · AbortController<br/>In-Flight 去重 · 真 LRU TTL 缓存"]
  F --> H["UID 细粒度等级订阅队列"]
  F --> I["乐观更新 + 服务端真相未读同步"]
```

---

## 仓库结构

```text
nodeseek-theme/
├── README.md                              # 仓库总览（简体中文）
├── README.en.md                           # Repository Overview (English)
├── CHANGELOG.md                           # 版本变更记录
├── CONTRIBUTING.md                        # 贡献与 PR 指南
├── LICENSE                                # MIT 开源协议
├── package.json                           # Monorepo 依赖管理与多主题构建脚本
├── build/
│   ├── theme-vite.ts                      # 主题构建配置工厂（元数据全部来自 theme.json）
│   └── tsconfig.json                      # 构建层自身类型检查
├── scripts/                               # 脚手架：主题注册表、批量构建、契约检查、新建主题
├── templates/theme/                       # `npm run theme:create` 使用的主题模板
├── dev/                                   # Chrome CDP 真机注入与性能探针（不参与打包）
├── docs/
│   ├── THEME_DEVELOPMENT.md               # NodeSeek 油猴主题开发手册与全量 API 契约
│   └── assets/                            # 自适应深浅色矢量 Banner
├── shared/                                # 多主题共享内核（API 契约、LRU 缓存、零 FOUC 护盾、路由、存储、等级与富文本解析）
└── themes/
    ├── apple-ui/                          # nodeseek-apple-ui 主题（极简 Apple 质感）
    │   ├── README.md                      # 主题特性、完整截图、快捷键与 FAQ
    │   ├── theme.json                     # 唯一真相源（名称/版本/前缀/匹配域名/预算）
    │   ├── tsconfig.json                  # TypeScript 配置
    │   ├── vite.config.ts                 # 3 行 wrapper → build/theme-vite.ts
    │   ├── assets/screenshots/            # 主题实机预览截图
    │   ├── dist/
    │   │   └── nodeseek-apple-ui.user.js  # 单文件生产构建产物
    │   └── src/                           # 主题源码
    ├── modern-board/                      # nodeseek-modern-board 主题（现代三栏社区架构）
    │   ├── README.md                      # 主题特性与快捷键说明
    │   ├── theme.json                     # 唯一真相源（名称/版本/前缀/匹配域名/预算）
    │   ├── tsconfig.json                  # TypeScript 配置
    │   ├── vite.config.ts                 # 3 行 wrapper → build/theme-vite.ts
    │   ├── assets/screenshots/            # 主题实机预览截图
    │   ├── dist/
    │   │   └── nodeseek-modern-board.user.js # 单文件生产构建产物
    │   └── src/                           # 主题源码
    └── tg/                                # nodeseek-tg 主题（Telegram Desktop / Web A 原生三栏客户端）
        ├── README.md                      # 主题特性、实机截图与快捷键说明
        ├── theme.json                     # 唯一真相源（名称/版本/前缀/匹配域名/预算）
        ├── tsconfig.json                  # TypeScript 配置
        ├── vite.config.ts                 # 3 行 wrapper → build/theme-vite.ts
        ├── assets/screenshots/            # 主题实机预览截图
        ├── dist/
        │   └── nodeseek-tg.user.js        # 单文件生产构建产物
        └── src/                           # 主题源码
```

---

## 本地开发与构建

环境要求：**Node.js >= 18**、**npm >= 9**。

```bash
# 克隆仓库并安装依赖
git clone https://github.com/youbilin/nodeseek-theme.git
cd nodeseek-theme
npm install

# 启动热重载开发模式（任意已注册主题）
npm run dev -- --theme=apple-ui

# 执行全量 TypeScript 严格类型检查（含构建层）
npm run typecheck
npm run typecheck:build

# 构建全部主题的单文件生产产物（含体积预算与油猴 banner 校验）
npm run build

# 架构契约 + 脚手架自测 + 类型检查 + 构建，CI 同款
npm run verify

# 新建一个主题（自动登记进注册表）
npm run theme:create -- aurora "Aurora Glass"
```

如需开发并贡献新的主题风格，请参阅：

- **[NodeSeek 油猴主题开发文档](docs/THEME_DEVELOPMENT.md)** — 目录与 `theme.json` 规范、三级接管模型、零 FOUC 护盾、NodeSeek 全量 API 契约与避坑指南、60fps 性能准则与 Chrome CDP 真机联调。
- **[贡献指南](CONTRIBUTING.md)** — 分支策略、Conventional Commits 与 PR 检查清单。

---

## 协议与免责声明

- 本项目基于 [MIT License](LICENSE) 开源。
- 本项目为社区第三方开源项目，与 NodeSeek 官方无隶属关系；请合理使用并遵守社区规范。
