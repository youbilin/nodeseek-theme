<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/banner-light.svg" />
  <img alt="NodeSeek Theme — Modern Userscript Theme Ecosystem" src="docs/assets/banner-light.svg" width="100%" />
</picture>

<br />

**简体中文** · [English](README.en.md)

<br />

[![Version](https://img.shields.io/badge/Release-v1.4.1-0071E3?style=flat-square)](CHANGELOG.md)
[![License](https://img.shields.io/badge/License-MIT-1d8a3a?style=flat-square)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Preact](https://img.shields.io/badge/Preact-10-673AB8?style=flat-square&logo=preact&logoColor=white)](https://preactjs.com/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Stars](https://img.shields.io/github/stars/youbilin/nodeseek-theme?style=flat-square&color=f59e0b)](https://github.com/youbilin/nodeseek-theme/stargazers)

**面向 [NodeSeek](https://www.nodeseek.com/) 社区的现代化油猴（Userscript）主题生态与工程基础设施**
<br />
`document-start` 零原版闪现 · 60fps SPA 交互体验 · 全站深浅视觉统一 · 标准化多主题 Monorepo SDK

<br />

[⚡ 一键安装](#-快速安装) · [🎨 主题目录](#-主题目录) · [✨ 核心亮点](#-旗舰主题apple-ui) · [🏛 系统架构](#-系统架构) · [📘 主题开发文档](docs/THEME_DEVELOPMENT.md) · [📋 更新日志](CHANGELOG.md)

</div>

---

## 为什么选择 NodeSeek Theme？

`nodeseek-theme` 不是一套简单的 CSS 覆写样式表，而是专为 **NodeSeek** 社区打造的**全栈客户端体验重构框架与多主题仓库**。我们在严格遵守零侵入安全底线的前提下，将传统多页论坛升级为桌面应用级的现代阅读与互动体验。

| 维度 | 原版 NodeSeek | NodeSeek Theme (`Apple UI`) |
| :--- | :--- | :--- |
| **首帧加载** | 常规整页白屏重绘，深浅色切换存在跳变 | `@run-at document-start` 预渲染护盾，全站零 FOUC 闪现 |
| **浏览交互** | 点击帖子整页刷新，返回丢失列表位置 | 宽幅 iPadOS 悬浮抽屉（`980px / 1280px`）、悬停预加载、0ms LRU 缓存回切 |
| **榜单与发现** | 单一时间线浏览 | 多时间窗口热榜（`6h / 24h / 3天 / 7天 / 全部`）+ 专属「抽奖」福利大类 |
| **搜索能力** | 仅支持精确关键词整页跳转搜索 | 全局 Spotlight（`⌘K`）：拼音首字母、多词模糊搜索、版块筛选、历史直达与快捷命令 |
| **通知同步** | 需手动跳页查看，未读状态同步滞后 | 聚合收件箱（回复 / @我 / iMessage 私信），智能定位未读频道并实时回写服务端 |
| **专业内容渲染** | 部分终端报告/多标签暗黑适配不佳 | 原生渲染 NodeQuality `:::: tabs`、ANSI 256/TrueColor 彩色终端、投票卡片与一键导出 `.md` |
| **等级与净化** | 官方封顶 Lv6，无本地多维过滤 | 全员实时等级续算（支持 **Lv7+**）与社区头衔、广告屏蔽、藏已出/已读与正则过滤 |
| **账号安全** | 官方页面直连 | 登录 / 注册 / 找回密码 / Turnstile 页面默认排除直通，**零凭证触碰**，`Alt+Shift+O` 一键回退 |

---

## ⚡ 快速安装

> **前置要求**：浏览器已安装 [Tampermonkey](https://www.tampermonkey.net/)（油猴）、[Violentmonkey](https://violentmonkey.github.io/)（暴力猴）或 [ScriptCat](https://docs.scriptcat.org/)（脚本猫）。

1. 点击下方对应主题的 **「一键安装」** 按钮，浏览器将自动唤起脚本管理器安装界面。
2. 点击 **「安装」** 即可完成部署；脚本内置 `@updateURL` / `@downloadURL`，支持后续自动检测更新。
3. 打开 [nodeseek.com](https://www.nodeseek.com/) 即刻生效；随时可在右上角头像菜单或按 `Alt + Shift + O` 一键切回原版。

> [!TIP]
> **GreasyFork 同步**：如需将主题导入或同步至 GreasyFork，直接填入对应主题的 GitHub Raw 安装链接即可配合 Webhook 实现推送自动更新。

---

## 🎨 主题目录

所有主题均按 `themes/<theme-id>/` 独立维护，构建为**零外部运行时依赖的单文件 `.user.js`**。

| 主题 | 视觉定位 | 版本 | 在线安装（自动更新） | 说明文档 |
| :--- | :--- | :---: | :---: | :---: |
| **[Apple UI](themes/apple-ui/)** | 极简 Apple 质感 · 陶瓷白 / 深曜石双主题、液态毛玻璃顶栏、iPadOS 悬浮抽屉、全站 SPA 增强 | `v1.4.1` | [**⚡ 一键安装**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/apple-ui/dist/nodeseek-apple-ui.user.js) | [查看完整手册](themes/apple-ui/README.md) |
| *社区共建席位* | 欢迎提交 Linear / Notion / Terminal / Material / Minimal 等全新风格主题 | — | — | [提交新主题 →](docs/THEME_DEVELOPMENT.md#7-从零创建一个新主题) |

---

## ✨ 旗舰主题：Apple UI

> 完整使用手册、设计规范与全部快捷键请查阅 **[`themes/apple-ui/README.md`](themes/apple-ui/README.md)**。

<table>
<tr>
<td width="50%" valign="top">

### 🧊 极简视觉与零闪现
- **陶瓷白 / 深曜石双主题**：遵循 Apple 设计 Token（`#F5F5F7` / `#0E0E10`），支持跟随系统或一键切换。
- **`document-start` 零 FOUC 护盾**：首帧绘制前介入，首页、帖子、`/setting`、`/invite`、`/lucky` 全站无原版闪现，遇 Cloudflare 验证自动退让。
- **自定义液态毛玻璃顶栏**：自由增删、拖拽排序固定大类，其余版块与社区工具自动收纳至防裁剪双栏「探索」菜单。

</td>
<td width="50%" valign="top">

### 📖 沉浸阅读与专业内容引擎
- **宽幅 iPadOS 悬浮抽屉**：支持 `980px` / `1280px` 加宽切换并自动记忆，支持悬停预加载、GPU 合成进度条与 `[` `]` 上下篇连读。
- **测评报告原生增强**：完整解析 NodeQuality `:::: tabs` 多标签与 ANSI 256/TrueColor 彩色终端报告、内联投票卡片与全屏灯箱。
- **一键导出 Markdown（`S`）**：支持「仅主帖 / 主帖+楼主 / 完整讨论自动采全页」，生成标准 YAML Frontmatter、剥离 ANSI 转义并转换相对链接。

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🔥 榜单、福利与效率加速
- **多时间范围热门榜单（`H`）**：提供 `6h / 24h / 3天 / 7天 / 全部` 五档时间窗口与 `综合热度 / 热议 / 浏览 / 精华` 四维排序。
- **专属「抽奖」福利大类（`L`）**：智能聚合社区抽奖贴，区分「进行中 / 已开奖」，一键直达官方 `/lucky` 抽奖工具。
- **Spotlight 全局模糊搜索（`⌘K`）**：支持拼音首字母、多词容错匹配本地/缓存帖子与阅读历史、按版块精准站内搜、用户直达、每日签到与星辰转账。

</td>
<td width="50%" valign="top">

### ⚡ 全员等级、收件箱与净化
- **全员实时等级（支持 Lv7+）与头衔**：按公式 $\text{Coin} = 100 \times \text{Lv}^2$ 突破官方 Lv6 封顶自动续算 Lv7/Lv8/Lv9…，列表/楼层/顶栏/空间全链路实时同步。
- **精准同步的统一收件箱**：聚合「回复我的」「@我」「iMessage 私信」，打开自动定位未读频道，点击即时回写服务端已读状态。
- **社区全覆盖 & 本地净化**：覆盖 `/ruling`、`/providers`、`/friends`、`/member` 与个人资产账簿；支持 NodeImage 粘贴传图、广告屏蔽、藏已出/已读与正则过滤。

</td>
</tr>
</table>

<details>
<summary><b>⌨️ 查看常用全局快捷键速查（点击展开）</b></summary>

| 快捷键 | 作用域 | 功能说明 |
| :--- | :--- | :--- |
| `⌘K` / `Ctrl+K` / `/` | 全局 | 唤起 / 关闭 Spotlight 模糊搜索与命令面板 |
| `Alt + Shift + O` | 全局 | 一键在 Apple UI 与原版 NodeSeek 之间切换 |
| `Esc` | 全局 | 逐层关闭灯箱 / 弹窗 / 抽屉 |
| `J` / `K` + `Enter` | 讨论列表 | 键盘上下选中帖子并回车打开阅读抽屉 |
| `H` / `L` / `F` / `R` | 讨论列表 | 快速切至热榜 / 抽奖大类 / 搜索 / 强制刷新 |
| `[` / `]` | 帖子抽屉 | 切换上一篇 / 下一篇帖子 |
| `W` / `S` / `F` | 帖子抽屉 | 切换 `1280px` 沉浸宽幅 / 一键导出 `.md` / 帖内楼层搜索与 `#楼层` 跳转 |
| `⌘/Ctrl + Enter` | 编辑器 / 私信 | 提交回复、发布新帖或发送私信 |

</details>

---

## 🏛 系统架构

`nodeseek-theme` 围绕 **首帧无闪烁、三级路由安全分流、请求并发治理与细粒度响应式渲染** 四大核心工程原则设计：

```mermaid
flowchart LR
  A["@run-at document-start<br/>Pre-Paint 护盾 + 1.8s 保险丝"] --> B{"安全与路由分级器<br/>routes.ts"}

  B -->|"登录 / 注册 / Turnstile"| C["Excluded 直通层<br/>零注入 · 完全交由原站"]
  B -->|"列表 / 帖子 / 空间 / 收件箱 / 社区"| D["Tier 1–2 SPA 壳层<br/>Preact Shell + 悬浮抽屉"]
  B -->|"/setting /invite /lucky /未知页"| E["Tier 3 原生增强层<br/>顶栏接入 + 深浅视觉统一"]

  D --> F["模块化服务层 services/api/*"]
  F --> G["并发限流 (max=4) · AbortController<br/>In-Flight 去重 · 真 LRU TTL 缓存"]
  F --> H["UID 细粒度等级订阅队列<br/>user-badges.ts"]
  F --> I["乐观更新 + 服务端真相未读同步<br/>useUnreadCounts.ts"]
```

### 工程特性一览
- **零重绘瀑布**：列表用户等级与社区头衔采用按 `uid` 隔离的细粒度订阅，单个用户数据就绪仅局部更新对应节点，避免整表重绘。
- **60fps 硬件合成**：阅读进度条直接操作 `transform: scaleX(...)`，长列表项应用 `content-visibility: auto`，滚动监听全链路 `requestAnimationFrame` 节流。
- **安全与隐私承诺**：全部数据交互均在浏览器本地与 `nodeseek.com` 同源完成（图床上传仅在用户主动贴图时请求 `api.nodeimage.com`）；无任何第三方遥测、统计或中转服务器。

---

## 🗂 仓库结构

```text
nodeseek-theme/
├── README.md                              # 中文主页文档
├── README.en.md                           # English README
├── CHANGELOG.md                           # 版本变更记录（Keep a Changelog）
├── CONTRIBUTING.md                        # 贡献与 PR 指南
├── LICENSE                                # MIT 开源协议
├── package.json                           # Monorepo 依赖管理与多主题构建入口
├── docs/
│   ├── THEME_DEVELOPMENT.md               # 📘 NodeSeek 油猴主题完整开发手册与 API 契约
│   └── assets/                            # 自适应深浅色矢量 Banner 资源
└── themes/
    └── apple-ui/                          # 旗舰主题：Apple UI（独立源码与构建产物）
        ├── README.md                      # Apple UI 完整功能手册与快捷键说明
        ├── theme.json                     # 主题元数据清单
        ├── tsconfig.json                  # TypeScript 严格模式配置
        ├── vite.config.ts                 # Vite 6 + vite-plugin-monkey 打包配置
        ├── dist/
        │   └── nodeseek-apple-ui.user.js  # 单文件生产脚本产物（可直接安装/同步）
        └── src/
            ├── main.tsx                   # document-start 预渲染护盾与挂载引导
            ├── App.tsx                    # 顶层状态编排、路由与全局快捷键
            ├── router/                    # URL 路由解析与 Tier 1/2/3 分级判定
            ├── hooks/                     # 领域状态 Hooks（未读通知精准同步等）
            ├── services/
            │   ├── nodeseek-api.ts        # API 门面统一导出
            │   ├── api/                   # client / feed / post / notifications / community / format
            │   ├── user-badges.ts         # 按 UID 细粒度订阅的等级/头衔缓存队列
            │   ├── filters.ts             # 广告屏蔽、藏已出/已读与正则本地过滤
            │   ├── nodeimage.ts           # NodeImage 图床自动上传
            │   └── storage.ts             # GM_* / localStorage 持久化与阅读历史
            ├── components/                # Preact UI 组件（顶栏、抽屉、Spotlight、收件箱等）
            ├── styles/                    # tokens.css / shell.css / tier3.css
            ├── types/                     # NodeSeek 全量 TypeScript 类型定义
            └── utils/                     # 拼音模糊搜索 / Lv7+ 算法 / ANSI 渲染 / MD 导出
```

---

## 🛠 本地开发与构建

环境要求：**Node.js >= 18**、**npm >= 9**。

```bash
# 1. 克隆仓库并安装依赖
git clone https://github.com/youbilin/nodeseek-theme.git
cd nodeseek-theme
npm install

# 2. 启动 Apple UI 开发模式（支持 vite-plugin-monkey 热重载）
npm run dev

# 3. 执行 TypeScript 严格类型检查
npm run typecheck

# 4. 类型检查 + 构建单文件生产产物
npm run build
```

构建产物输出路径：`themes/apple-ui/dist/nodeseek-apple-ui.user.js`。

---

## 📘 主题开发与社区贡献

我们非常欢迎社区开发者基于本仓库基础设施创建更多风格的 NodeSeek 主题（如 **Linear**、**Notion**、**Terminal**、**Material You**、**Minimal** 等），或提交 Bug 修复与体验优化！

- 📖 **主题开发手册与全量 API 契约**：[`docs/THEME_DEVELOPMENT.md`](docs/THEME_DEVELOPMENT.md)
  - 涵盖三级接管架构、零 FOUC 护盾、油猴沙箱安全读取 `__config__`、`markViewed` 通知回写精确 Schema、`signOut` CSRF 规范、60fps 性能优化准则与 Chrome CDP 真机联调流程。
- 🤝 **贡献指南**：[`CONTRIBUTING.md`](CONTRIBUTING.md)
- 🐛 **问题反馈与需求建议**：[GitHub Issues](https://github.com/youbilin/nodeseek-theme/issues)

---

## 📄 开源协议与致谢

- 本项目基于 [MIT License](LICENSE) 开源，仅供个人学习与改善社区浏览体验使用。
- 本项目与 NodeSeek 官方无隶属关系；请合理控制访问频率，共同维护良好的社区生态。

<div align="center">
  <br />
  <sub>如果这个项目改善了你的 NodeSeek 浏览体验，欢迎点亮一颗 ⭐ Star 支持持续迭代！</sub>
</div>
