<div align="center">

# nodeseek-modern-board

**面向 [NodeSeek](https://www.nodeseek.com/) 的全屏左右分屏工作台油猴主题（Linear / Studio 桌面应用架构）**

[![Version](https://img.shields.io/badge/Version-v2.0.4-2F5BEA?style=flat-square)](../../CHANGELOG.md)
[![Zero FOUC](https://img.shields.io/badge/Paint-Zero--FOUC-189852?style=flat-square)](#核心特性)
[![Dual Theme](https://img.shields.io/badge/Theme-Studio_Paper_%7C_Linear_Graphite-111318?style=flat-square)](#效果预览)
[![License](https://img.shields.io/badge/License-MIT-646B7D?style=flat-square)](../../LICENSE)

[**一键安装 `nodeseek-modern-board.user.js`**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/modern-board/dist/nodeseek-modern-board.user.js) · [返回仓库主页](../../README.md) · [主题开发文档](../../docs/THEME_DEVELOPMENT.md) · [问题反馈](https://github.com/youbilin/nodeseek-theme/issues)

</div>

---

## 效果预览

### 左右分屏直读工作台（浅色 Studio Paper / 深色 Linear Graphite）
点击左侧讨论流中的任意帖子，右侧主工作区直接展开正文、评论与底部快速回复栏——无弹窗遮罩、不丢失上下文，并支持拖动中缝自由调整列表宽度。

<p align="center">
  <img src="assets/screenshots/workbench-split-light.png" alt="左右分屏直读浅色" width="49%" />
  <img src="assets/screenshots/workbench-split-dark.png" alt="左右分屏直读深色" width="49%" />
</p>

### 社区驾驶舱（默认主页态）、热门榜单与全屏专注阅读
未选中帖子时，右侧工作区展示「今日社区驾驶舱」：一键签到、Lv7+ 等级进度、鸡腿/星辰/今日奖励配额、实时热议 Top 10 与最近浏览时间线。

<p align="center">
  <img src="assets/screenshots/workbench-cockpit-light.png" alt="社区驾驶舱浅色" width="49%" />
  <img src="assets/screenshots/workbench-cockpit-dark.png" alt="社区驾驶舱深色" width="49%" />
</p>
<p align="center">
  <img src="assets/screenshots/workbench-hot-light.png" alt="热门榜单全分类折行视图" width="49%" />
  <img src="assets/screenshots/workbench-focus-light.png" alt="全屏专注阅读模式" width="49%" />
</p>
<p align="center">
  <img src="assets/screenshots/workbench-spotlight-light.png" alt="浅色命令面板与模糊搜索" width="49%" />
  <img src="assets/screenshots/workbench-spotlight-dark.png" alt="深色命令面板与模糊搜索" width="49%" />
</p>

---

## 与 `nodeseek-apple-ui` 的本质差异

`nodeseek-modern-board` 在保留全部 SPA 功能能力的前提下，对**布局模型与视觉语言进行了 100% 独立重构**：

| 维度 | `nodeseek-apple-ui` | `nodeseek-modern-board` (v2.0.0) |
| :--- | :--- | :--- |
| **空间架构** | 居中单栏卡片流 + 顶部液态毛玻璃栏 | **全屏无留白三区工作台**：左侧可折叠图标/版块栏 + 中间可拖拽调宽讨论流 + 右侧常驻主工作区 |
| **读帖方式** | 点击帖子弹出居中圆角悬浮抽屉（遮罩背景） | **右侧工作区直接内嵌阅读**，左列点选或键盘 `J/K` 秒切下一篇；按 `W` 一键隐藏左列专注全屏 |
| **视觉语言** | 陶瓷白 / 深曜石、柔和圆角与毛玻璃模糊 | **零阴影 1px 锋利发丝线分隔**、Studio Paper 白 / Linear Obsidian Graphite 深石墨 + 电光钴蓝强调色 |
| **辅助浮层** | 悬浮卡片式弹窗 | 收件箱 / 个人空间 / 资产账簿全部改为**贴边全高 Inspector 面板** |

---

## 快速安装

1. 浏览器需已安装 **Tampermonkey**、**Violentmonkey** 或 **ScriptCat**。
2. 点击 [**安装 `nodeseek-modern-board.user.js`**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/modern-board/dist/nodeseek-modern-board.user.js)，确认安装即可支持自动更新。
3. 打开 [nodeseek.com](https://www.nodeseek.com/) 立即生效；按 **`Alt + Shift + O`** 或在左下角头像菜单可随时临时切回原版。

> [!NOTE]
> - 建议同一时间仅启用一套 NodeSeek 主题脚本，避免双脚本同时接管页面。
> - 配置与缓存命名空间完全隔离（`ns_board_*`），不会覆盖 `nodeseek-apple-ui` 的设置。
> - 登录、注册、找回密码及 Cloudflare Turnstile 校验页均在 `@exclude` 中默认直通。

---

## 核心特性

- **左中右无边界分屏布局**：
  - **左侧工作区导轨（`204px` ↔ `56px` 可折叠）**：频道、全量版块、社区广场与底部工具/账号弹出菜单。
  - **中间高密度讨论流（`320px–560px` 拖拽调宽，双击复位）**：状态标识、一键藏推广/藏已出/只看未读、新增回复 `+N` 标记、90ms 悬停预加载。
  - **右侧主工作区**：未选帖时展示社区驾驶舱（签到、Lv7+ 进度、配额、热榜、历史）；选帖后无缝切换为内嵌阅读器与底部快速回复栏；移动端自动切换为主从视图。
- **全功能 SPA 对等**：
  - `@run-at document-start` 零 FOUC 预渲染护盾，完整覆盖 `/setting`、`/invite`、`/lucky` Tier 3 原生页。
  - **帖内多标签与 ANSI 终端渲染**、一键导出 `.md`（`S`）、投票卡片与灯箱缩放。
  - **每日自动签到**：在偏好设置或命令面板（`⌘K`）一键开启，按北京时间（UTC+8）自动执行「随机签到」或「固定 +5 鸡腿」，支持跨标签页防重复与跨零点自动补签，实时同步驾驶舱与用户菜单签到状态。
  - **命令面板（`⌘K` / `/`）**、聚合收件箱（回复 / @我 / 私信）、个人空间、资产账簿、星辰转账与统一社区广场。

---

## 键盘快捷键

| 快捷键 | 作用域 | 说明 |
| :--- | :--- | :--- |
| `J` / `K` | 讨论流 / 分屏阅读 | 上下移动并在右侧工作区直接秒切下一篇 / 上一篇帖子 |
| `W` | 分屏阅读 | 隐藏 / 恢复中间讨论流，一键切换全屏专注阅读 |
| `S` / `F` | 帖子阅读 | 一键导出 Markdown / 帖内楼层模糊搜索与 `#楼层` 直达 |
| `⌘K` / `Ctrl + K` / `/` | 全局 | 打开 / 关闭全局模糊搜索与命令面板 |
| `H` / `L` / `R` | 驾驶舱态 | 切至热门榜单 / 抽奖福利 / 强制刷新列表 |
| `Esc` | 全局 | 逐层退出弹窗 / 全屏聚焦 / 关闭当前帖子返回驾驶舱 |
| `Alt + Shift + O` | 全局 | 一键切换 `nodeseek-modern-board` / 原版 NodeSeek |

---

## 本地构建

```bash
npm run dev:modern-board        # 热重载开发
npm run typecheck:modern-board  # 严格类型检查
npm run build:modern-board      # 构建 dist/nodeseek-modern-board.user.js
```
