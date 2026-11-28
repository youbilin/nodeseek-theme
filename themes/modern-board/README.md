<div align="center">

# nodeseek-modern-board

**面向 [NodeSeek](https://www.nodeseek.com/) 的现代三栏架构社区论坛油猴主题**

[![Version](https://img.shields.io/badge/Version-v1.0.0-0D7A6F?style=flat-square)](../../CHANGELOG.md)
[![Zero FOUC](https://img.shields.io/badge/Paint-Zero--FOUC-15803D?style=flat-square)](#核心特性)
[![Dual Theme](https://img.shields.io/badge/Theme-Slate_Light_%7C_Midnight_Slate-0F172A?style=flat-square)](#设计系统)
[![License](https://img.shields.io/badge/License-MIT-64748B?style=flat-square)](../../LICENSE)

[**一键安装 `nodeseek-modern-board.user.js`**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/modern-board/dist/nodeseek-modern-board.user.js) · [返回仓库主页](../../README.md) · [主题开发文档](../../docs/THEME_DEVELOPMENT.md) · [问题反馈](https://github.com/youbilin/nodeseek-theme/issues)

</div>

---

## 设计系统

`nodeseek-modern-board` 采用与 `nodeseek-apple-ui` 截然不同的 **现代三栏架构社区（Modern Three-Column Community Board）** 视觉体系：

- **配色体系**：**石板浅灰（Slate Light `#eef2f6`）** 与 **午夜石板（Midnight Slate `#0b1118`）** 双模式，搭配高辨识度 **海松青（Ocean Teal `#0d7a6f` / `#14b8a6`）** 强调色与清晰 1px 结构边框。
- **三栏常驻工作流**：
  - **左侧版块导航栏（`220px` Sticky）**：频道快捷入口（全部讨论 / 热门榜单 / 抽奖福利 / 精品推荐）、全量彩色圆点版块树与社区广场入口；窄屏自动折叠为侧滑抽屉。
  - **中间主讨论流（自适应主列）**：顶栏排序切换（最新回复 / 最新发布）、一键本地快捷过滤胶囊（隐藏推广 / 隐藏已出 / 只看未读）、新回复增量 `+N` 标记与无限滚动。
  - **右侧常驻社区挂件栏（`296px` Sticky）**：个人仪表盘、实时等级进度条（支持 Lv7+）、今日发帖/回复/投喂配额、一键随机/固定签到、实时热议榜单、最近浏览记录与快捷工具入口。

---

## 快速安装

1. 浏览器需已安装 **Tampermonkey**、**Violentmonkey** 或 **ScriptCat**。
2. 点击 [**安装 `nodeseek-modern-board.user.js`**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/modern-board/dist/nodeseek-modern-board.user.js)，在脚本管理器中确认安装即可自动跟随 GitHub Raw 更新。
3. 打开 [nodeseek.com](https://www.nodeseek.com/) 立即生效；按 **`Alt + Shift + O`** 或点击右上角头像菜单可随时临时切回原版界面。

> [!NOTE]
> - 建议同一时间仅启用一个 NodeSeek 主题脚本（如 `nodeseek-modern-board` 与 `nodeseek-apple-ui` 二选一），避免双脚本同时接管页面。
> - 配置存储使用独立命名空间 `ns_board_*`，与 `nodeseek-apple-ui` 互不干扰。
> - 登录、注册、找回密码及 Cloudflare Turnstile 验证页均在 `@exclude` 中默认直通。

---

## 核心特性

- **`@run-at document-start` 零原版闪现（Zero-FOUC）**：共享预渲染护盾与 `1.8s` 超时保险丝，全站首帧直接落位主题底色，并支持 `/setting`、`/invite`、`/lucky` Tier 3 原生增强页。
- **完整 SPA 功能对等**：
  - 宽幅悬浮阅读抽屉（`980px / 1280px`）、悬停预加载、`[` / `]` 上下篇连读、只看楼主、楼层模糊搜索与 `#楼层` 精准定位。
  - **NodeQuality / TcpQuality 左侧分屏测评工作台（`T` / `1–9`）**：长图全宽滚动、灯箱 1:1 缩放、ANSI 彩色终端与一键导出 `.md`（`S`）。
  - **Spotlight 全局搜索与命令面板（`⌘K` / `/`）**：拼音首字母模糊匹配、按版块精准搜索、历史直达与快捷指令。
  - **聚合收件箱（回复 / @我 / 私信）**、个人空间抽屉、成长与资产账簿、星辰转账与社区广场（管理记录 / 合作商家 / 友站链接 / 查找用户）。
  - **低内存与性能模式**：支持关闭毛玻璃模糊并收紧字节预算 LRU 缓存。

---

## 键盘快捷键

| 快捷键 | 作用域 | 说明 |
| :--- | :--- | :--- |
| `⌘K` / `Ctrl + K` / `/` | 全局 | 打开 / 关闭全局搜索与命令面板 |
| `Alt + Shift + O` | 全局 | 一键切换 `nodeseek-modern-board` / 原版 NodeSeek |
| `Esc` | 全局 | 按优先级逐层关闭灯箱 / 弹窗 / 抽屉 / 移动端菜单 |
| `J` / `K` / `Enter` | 讨论列表 | 上下移动高亮帖子并打开阅读抽屉 |
| `H` / `L` / `F` / `R` | 讨论列表 | 切换热门榜单 / 抽奖福利 / 唤起搜索 / 强制刷新 |
| `[` / `]` / `W` / `T` / `S` | 帖子抽屉 | 上下篇切换 / 宽幅模式 / 左侧测评工作台 / 一键导出 Markdown |

---

## 本地构建

在仓库根目录执行：

```bash
# 热重载开发
npm run dev:modern-board

# 严格类型检查
npm run typecheck:modern-board

# 生产构建（输出至 themes/modern-board/dist/nodeseek-modern-board.user.js）
npm run build:modern-board
```
