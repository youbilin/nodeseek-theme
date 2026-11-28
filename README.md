<div align="center">

# NodeSeek Theme

**面向 [NodeSeek](https://www.nodeseek.com/) 社区的现代化油猴（Userscript）主题生态仓库**

零原版闪现 · SPA 级丝滑交互 · 全站深浅视觉统一 · 标准化主题开发规范

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Preact](https://img.shields.io/badge/Preact-10-673AB8?logo=preact&logoColor=white)](https://preactjs.com/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)

[**一键安装**](#-主题目录) · [**Apple UI 特性**](#-apple-ui-核心特性) · [**架构与目录**](#-仓库结构) · [**主题开发文档**](docs/THEME_DEVELOPMENT.md) · [**本地构建**](#-本地开发与构建)

</div>

---

## 简介

`nodeseek-theme` 是一个专为 **NodeSeek** 打造的多主题油猴脚本仓库，致力于在保留官方完整功能与账号安全的前提下，提供现代、精致、丝滑的社区浏览体验：

- **开箱即用**：每个主题均独立构建为单文件 `.user.js`，兼容 **Tampermonkey（油猴）**、**Violentmonkey（暴力猴）** 与 **ScriptCat（脚本猫）**，支持 GitHub Raw 自动更新及 GreasyFork 导入同步。
- **模块化多主题架构**：所有主题按 `themes/<theme-id>/` 隔离维护，统一共享 TypeScript + Vite + `vite-plugin-monkey` 工具链与标准化的 NodeSeek 数据接口文档，方便社区持续扩展更多风格主题。
- **安全直通与零侵入**：登录、注册、找回密码及 Cloudflare Turnstile 校验页面默认排除直通，不干涉任何鉴权流程；任意时刻可一键切回原版 NodeSeek。

---

## 🎨 主题目录

> 安装前请确保浏览器已安装 **Tampermonkey**、**Violentmonkey** 或 **ScriptCat** 扩展。

| 主题 | 版本 | 视觉风格与特性概览 | 在线直装（支持自动更新） | 详细文档 |
| :--- | :---: | :--- | :---: | :---: |
| **[Apple UI](themes/apple-ui/)** | `v1.4.1` | 极简 Apple 风格（陶瓷白 / 深曜石双主题）：`document-start` 零闪现、液态毛玻璃自定义顶栏、宽幅 iPadOS 悬浮抽屉、多时间范围热榜、抽奖福利大类、全员实时等级（Lv7+）与头衔、Spotlight 拼音搜索、一键导出 Markdown、NodeQuality 终端渲染、收件箱实时未读同步 | [**点击安装**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/apple-ui/dist/nodeseek-apple-ui.user.js) | [查看说明](themes/apple-ui/README.md) |

> **GreasyFork 同步地址**：如需发布或同步至油叉，直接填写对应主题的 Raw 安装链接即可（搭配 GitHub Webhook 实现 `git push` 自动发版）。

---

## ✨ Apple UI 核心特性

### 极速与零闪现
- **`@run-at document-start` 零 FOUC 护盾**：在浏览器首帧绘制前介入，首页、帖子、`/setting`、`/invite`、`/lucky` 均不闪现原版页面；遇到 Cloudflare 安全验证自动退让。
- **60fps 丝滑渲染与缓存体系**：用户等级/头衔采用按 UID 隔离的细粒度订阅，彻底避免列表整表重绘；阅读进度条采用 GPU `scaleX` 合成无重排；内置请求并发治理、只读请求去重、真 LRU 缓存与悬停预加载，常见回切 0ms 直出。
- **实时精准的收件箱同步**：严格对齐 NodeSeek 通知协议（`reply-to-me` / `at-me` / `message` 已读回写），打开收件箱自动定位至有未读的分类，点开查看后红点角标即时消除并与服务端一致。

### 全站功能与效率增强
- **自定义液态毛玻璃顶栏**：自由增删、拖拽排序固定版块，未固定版块与社区工具自动收纳至防裁剪双栏「探索」菜单。
- **多时间范围热门榜单（`H`）**：支持 `6小时 / 24小时 / 3天 / 7天 / 全部` 五档时间窗口、`综合热度 / 热议 / 浏览 / 精华` 四维排序与版块筛选。
- **专属「抽奖」福利大类（`L`）**：智能聚合社区抽奖/福利贴，自动筛选「进行中 / 已开奖」，快捷直达官方 `/lucky` 工具。
- **全员实时等级（支持 Lv7+）与头衔**：按公式 $100 \times \text{Lv}^2$ 突破官方 Lv6 封顶自动续算 Lv7/Lv8/Lv9…，列表行、楼层、顶栏胶囊、个人空间与用户搜索全链路同步展示。
- **Spotlight 全局搜索与命令（`⌘K` / `/` / `F`）**：支持拼音首字母、多词容错模糊匹配已加载/缓存帖子与阅读历史、按版块精准站内搜、搜用户、每日签到与星辰转账。
- **一键保存 Markdown（`S`）**：支持「仅主帖 / 主帖+楼主回复 / 完整讨论自动采全页」，自动生成 YAML Frontmatter、剥离 ANSI 转义码并将 `:::: tabs` 转换为标准标题。
- **宽幅阅读抽屉与专业测评渲染**：默认 `980px` / 一键加宽 `1280px`（自动记忆），原生渲染 NodeQuality `:::: tabs` 多标签与 ANSI 256/TrueColor 彩色终端报告、内联投票卡片、NodeImage 粘贴自动传图与 4 套官方表情包。
- **社区全覆盖 & 净化**：覆盖管理记录 `/ruling`、合作商家 `/providers`、友站 `/friends`、查找用户 `/member`、成长与资产（进度/鸡腿/星辰/关注粉丝/签到榜），支持广告屏蔽、藏已出/已读、关键词/正则本地过滤。

---

## 🗂 仓库结构

```text
nodeseek-theme/
├── README.md                              # 仓库总览与主题索引
├── LICENSE                                # MIT 开源协议
├── package.json                           # 依赖管理与多主题构建脚本
├── docs/
│   └── THEME_DEVELOPMENT.md               # 📘 NodeSeek 油猴主题完整开发文档
└── themes/
    └── apple-ui/                          # Apple UI 主题（独立源码与构建产物）
        ├── README.md                      # 主题特性与快捷键说明
        ├── theme.json                     # 主题元信息清单
        ├── tsconfig.json                  # TypeScript 编译配置
        ├── vite.config.ts                 # Vite + vite-plugin-monkey 打包配置
        ├── dist/
        │   └── nodeseek-apple-ui.user.js  # 单文件油猴脚本产物
        └── src/
            ├── main.tsx                   # document-start 预渲染护盾与挂载入口
            ├── App.tsx                    # 顶层应用编排与全局快捷键
            ├── router/                    # 路由解析与 Tier 1/2/3 分级判定
            ├── hooks/                     # 领域状态 Hooks（未读同步等）
            ├── services/
            │   ├── nodeseek-api.ts        # API 门面统一导出
            │   ├── api/                   # 模块化 API（client / feed / post / notifications / community / format）
            │   ├── user-badges.ts         # 按 UID 细粒度订阅的等级/头衔缓存队列
            │   ├── filters.ts             # 广告屏蔽、已出/关键词/正则过滤
            │   ├── nodeimage.ts           # NodeImage 图床自动上传
            │   └── storage.ts             # GM_* / localStorage 持久化封装
            ├── components/                # Preact UI 组件
            ├── styles/                    # tokens.css / shell.css / tier3.css
            ├── types/                     # NodeSeek 全量 TypeScript 类型定义
            └── utils/                     # 模糊拼音搜索 / 等级续算 / ANSI 渲染 / MD 导出
```

---

## 🛠 本地开发与构建

环境要求：**Node.js >= 18**、**npm >= 9**。

```bash
# 1. 克隆仓库并安装依赖
git clone https://github.com/youbilin/nodeseek-theme.git
cd nodeseek-theme
npm install

# 2. 启动 Apple UI 开发模式（热重载）
npm run dev

# 3. 执行严格类型检查并打包生产产物
npm run build

# 4. 仅运行 TypeScript 类型检查
npm run typecheck
```

打包完成后，最终可安装脚本输出至：

```text
themes/apple-ui/dist/nodeseek-apple-ui.user.js
```

---

## 📘 主题开发与贡献

欢迎基于本仓库提交新的 NodeSeek 风格主题（如 Linear / Notion / Terminal / Material / Minimal 等），或对现有主题进行体验优化。

请先阅读完整的开发文档：**[《NodeSeek 油猴主题开发文档》](docs/THEME_DEVELOPMENT.md)**，内容包括：

- 主题目录结构与 `theme.json` 清单规范
- 页面三级接管架构（Tier 1 / 2 / 3）与 `@run-at document-start` 零闪现实现
- 油猴沙箱读取 `__config__` 与 `#temp-script` Base64 解码方案
- NodeSeek 全量接口契约与避坑指南（含通知 `markViewed` 数组 Schema、CSRF、429 限流退避）
- 60fps 性能优化准则与 Chrome CDP 真机联调流程

---

## 📄 License

本项目采用 [MIT License](LICENSE) 开源。
