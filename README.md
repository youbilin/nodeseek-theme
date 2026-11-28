<div align="center">

# NodeSeek Theme

**面向 [NodeSeek](https://www.nodeseek.com/) 社区的现代化油猴（Userscript）主题生态仓库**

零原版闪现 · SPA 级丝滑交互 · 全站深浅视觉统一 · 完整主题开发规范

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Preact](https://img.shields.io/badge/Preact-10-673AB8?logo=preact&logoColor=white)](https://preactjs.com/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)

[**一键安装主题**](#-主题目录) · [**核心亮点**](#-apple-ui-核心亮点) · [**主题开发文档**](docs/THEME_DEVELOPMENT.md) · [**本地开发与贡献**](#-本地开发与构建)

</div>

---

## 仓库定位

`nodeseek-theme` 是一个专注于 **NodeSeek 社区 UI 重构与体验升级** 的多主题（Monorepo）仓库：

- **即装即用**：每个主题均独立构建为单文件 `.user.js` 油猴脚本，兼容 **Tampermonkey / Violentmonkey / ScriptCat**，支持 GitHub Raw 自动更新与 GreasyFork 同步。
- **架构开放**：采用 `themes/<theme-id>/` 隔离目录结构，内置统一的 NodeSeek 运行时数据契约、防闪现护盾机制、API 协议说明与主题脚手架规范，欢迎开发者基于本仓库创建和提交新主题。
- **零侵入安全**：所有主题默认直通登录、注册、找回密码及 Cloudflare Turnstile 验证页，不拦截认证逻辑，随时可一键还原原版 NodeSeek。

---

## 🎨 主题目录

| 主题 | 目录 | 版本 | 视觉风格与定位 | 一键安装（支持自动更新） | 文档 |
| :--- | :--- | :---: | :--- | :---: | :---: |
| **Apple UI** | [`themes/apple-ui`](themes/apple-ui/) | `v1.4.0` | 极简 Apple 风格（陶瓷白 / 深曜石双主题）：单栏分组清单、宽幅 iPadOS 悬浮抽屉、热门榜单、抽奖大类、Spotlight 拼音搜索、实时等级 Lv7+、一键导出 Markdown、NodeQuality 终端渲染 | [**点击直装**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/apple-ui/dist/nodeseek-apple-ui.user.js) | [主题说明](themes/apple-ui/README.md) |

> **老版本用户平滑升级说明**：本仓库由原 `nodeseek-apple-ui` 升级迁移而来，根目录保留了兼容镜像 [`dist/nodeseek-apple-ui.user.js`](dist/nodeseek-apple-ui.user.js)，此前安装的脚本会自动无缝升级至 `v1.4.0+` 并自动切换至新更新源。

---

## ✨ Apple UI 核心亮点

### 1. 极致性能与零闪现体验
- **`@run-at document-start` 零 FOUC 护盾**：在浏览器首帧绘制前介入，首页、帖子、`/setting`、`/invite`、`/lucky` 均不闪现原版页面；遇到 Cloudflare 校验自动安全退让。
- **细粒度状态订阅与 60fps 渲染**：用户等级/头衔采用按 UID 隔离的细粒度订阅，彻底消除列表整表重绘；阅读进度条采用 GPU `scaleX` 合成，零 React 重排；请求去重 + 真 LRU 缓存 + 悬停预加载，常见切换 0ms 直出。
- **收件箱实时未读同步**：严格对齐 NodeSeek 通知后端协议（`reply-to-me` / `at-me` / `message` 精确已读回写），点开通知或私信后未读红点即时消除并双向同步。

### 2. 全站功能覆盖与效率增强
- **多维度热门榜单（`H`）**：支持 `6小时 / 24小时 / 3天 / 7天 / 全部` 五档时间窗口、`综合热度 / 热议 / 浏览 / 精华` 四维排序与版块筛选。
- **专属「抽奖」福利大类（`L`）**：智能聚合社区抽奖/福利贴，自动区分「进行中 / 已开奖」，一键直达官方 `/lucky` 开奖工具。
- **全员实时等级（支持 Lv7+）与社区头衔**：按公式 $100 \times \text{Lv}^2$ 突破官方 Lv6 封顶自动续算 Lv7/Lv8/Lv9…，列表页与帖子楼层视口优先加载等级与官方头衔。
- **Spotlight 全局搜索与命令面板（`⌘K` / `/` / `F`）**：支持拼音首字母、多词容错模糊匹配已读/缓存帖子、按版块精准站内搜索、搜用户、每日签到、星辰转账与快捷命令。
- **一键导出精美 Markdown（`S`）**：支持「仅主帖 / 主帖+楼主回复 / 完整讨论自动采全页」，自动生成 YAML Frontmatter、清理 ANSI 终端码并转换 `:::: tabs` 多标签。
- **专业测评与编辑器体验**：原生渲染 NodeQuality / HardwareQuality / IPQuality `:::: tabs` 多标签与 ANSI 256/TrueColor 彩色终端报告；发帖/回帖/私信内置 `Ctrl+V` 粘贴上传 **NodeImage** 图床与 4 套官方表情包。

---

## 🗂 仓库结构

```text
nodeseek-theme/
├── README.md                          # 仓库总览与主题索引
├── LICENSE                            # MIT 开源协议
├── package.json                       # 统一依赖与多主题构建脚本
├── docs/
│   └── THEME_DEVELOPMENT.md           # 📘 NodeSeek 油猴主题完整开发文档
├── dist/                              # 兼容旧版 updateURL 的镜像产物
│   └── nodeseek-apple-ui.user.js
└── themes/
    └── apple-ui/                      # Apple UI 主题（完整源码与独立产物）
        ├── README.md                  # 主题特性与快捷键说明
        ├── theme.json                 # 主题元信息清单
        ├── tsconfig.json              # TypeScript 配置
        ├── vite.config.ts             # Vite + vite-plugin-monkey 打包配置
        ├── dist/
        │   └── nodeseek-apple-ui.user.js
        └── src/
            ├── main.tsx               # document-start 护盾与挂载入口
            ├── App.tsx                # 顶层应用编排与快捷键系统
            ├── router/                # 路由解析与 Tier 1/2/3 分级判定
            ├── hooks/                 # 领域 Hooks（如 useUnreadCounts）
            ├── services/
            │   ├── nodeseek-api.ts    # API 门面统一导出
            │   ├── api/               # 模块化 API（client / feed / post / notifications / community / format）
            │   ├── user-badges.ts     # 视口优先的等级/头衔缓存队列
            │   ├── filters.ts         # 广告屏蔽、已出/关键词/正则过滤
            │   ├── nodeimage.ts       # NodeImage 自动传图服务
            │   └── storage.ts         # GM_* / localStorage 持久化封装
            ├── components/            # Preact UI 组件
            ├── styles/                # tokens.css / shell.css / tier3.css
            ├── types/                 # NodeSeek 全量 TypeScript 类型定义
            └── utils/                 # 模糊拼音搜索 / 等级续算 / ANSI 渲染 / MD 导出
```

---

## 🛠 本地开发与构建

环境要求：**Node.js >= 18**、**npm >= 9**。

```bash
# 1. 克隆仓库并安装依赖
git clone https://github.com/youbilin/nodeseek-theme.git
cd nodeseek-theme
npm install

# 2. 启动 Apple UI 热重载开发模式（vite-plugin-monkey 会自动提供本地安装链接）
npm run dev

# 3. 执行 TypeScript 严格类型检查并打包全部产物
npm run build

# 4. 仅运行类型检查
npm run typecheck
```

构建完成后，脚本将输出至：
- 主产物：`themes/apple-ui/dist/nodeseek-apple-ui.user.js`
- 兼容镜像：`dist/nodeseek-apple-ui.user.js`

---

## 📘 主题开发文档与贡献指南

想要为 NodeSeek 开发一套全新的风格主题（例如 **Linear / Notion / Terminal / Material / Minimalist**），或为现有主题贡献 PR？

👉 请阅读完整指南：**[《NodeSeek 油猴主题开发文档》](docs/THEME_DEVELOPMENT.md)**

文档涵盖：
1. **三层页面架构（Tier 1 / 2 / 3）与零闪现原理**：如何优雅接管全站并在认证页与 Cloudflare 校验页安全退让。
2. **NodeSeek 数据源与隐藏机制**：`unsafeWindow.__config__`、`#temp-script` Base64 解码、HTML 列表解析与完整 JSON API 契约（含通知 `markViewed` 精确 Schema、CSRF Token 生成、限流重试策略）。
3. **主题目录规范与 `theme.json` 标准**：如何快速创建 `themes/<your-theme>/` 并接入构建脚本。
4. **高性能渲染最佳实践**：`content-visibility`、按 UID 细粒度订阅、GPU 合成动画、LRU 缓存与请求并发控制。
5. **本地真机调试（Chrome CDP）与发布流程**：如何直连已登录 NodeSeek 的浏览器实时验证与提交 PR。

---

## 📄 License

本项目基于 [MIT License](LICENSE) 开源。
