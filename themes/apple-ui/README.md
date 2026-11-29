<div align="center">

# nodeseek-apple-ui

**面向 [NodeSeek](https://www.nodeseek.com/) 的极简 Apple 风格全站重构油猴主题**

[![Version](https://img.shields.io/badge/Version-v1.5.7-0071E3?style=flat-square)](../../CHANGELOG.md)
[![Zero FOUC](https://img.shields.io/badge/Paint-Zero--FOUC-1d8a3a?style=flat-square)](#核心特性)
[![Dual Theme](https://img.shields.io/badge/Theme-Ceramic_Light_%7C_Obsidian_Dark-1d1d1f?style=flat-square)](#效果预览)
[![License](https://img.shields.io/badge/License-MIT-6e6e73?style=flat-square)](../../LICENSE)

[**一键安装 `nodeseek-apple-ui.user.js`**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/apple-ui/dist/nodeseek-apple-ui.user.js) · [返回仓库主页](../../README.md) · [主题开发文档](../../docs/THEME_DEVELOPMENT.md) · [问题反馈](https://github.com/youbilin/nodeseek-theme/issues)

</div>

---

## 效果预览

### 陶瓷白（Ceramic Light）与深曜石（Obsidian Dark）
<p align="center">
  <img src="assets/screenshots/feed-light.png" alt="浅色信息流" width="49%" />
  <img src="assets/screenshots/feed-dark.png" alt="深色信息流" width="49%" />
</p>

### 宽幅 iPadOS 悬浮阅读抽屉（浅色 / 深色）
<p align="center">
  <img src="assets/screenshots/post-sheet-light.png" alt="悬浮阅读抽屉浅色" width="49%" />
  <img src="assets/screenshots/post-sheet-dark.png" alt="悬浮阅读抽屉深色" width="49%" />
</p>

### 多时间范围热门榜单与 Spotlight 全局搜索
<p align="center">
  <img src="assets/screenshots/hot-trends.png" alt="热门榜单" width="49%" />
  <img src="assets/screenshots/spotlight-dark.png" alt="Spotlight 全局搜索" width="49%" />
</p>

### 测评多标签左侧分屏工作台（NodeQuality / TcpQuality）
<p align="center">
  <img src="assets/screenshots/report-split-workbench.png" alt="测评多标签左侧分屏工作台" width="98%" />
</p>

### 聚合收件箱与 iMessage 风格私信聊天
<p align="center">
  <img src="assets/screenshots/inbox-notifications.png" alt="聚合消息通知中心" width="49%" />
  <img src="assets/screenshots/inbox-dm.png" alt="iMessage 风格双栏私信聊天" width="49%" />
</p>

---

## 快速安装

1. 浏览器需已安装 **Tampermonkey**、**Violentmonkey** 或 **ScriptCat**。
2. 点击 [**安装 `nodeseek-apple-ui.user.js`**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/apple-ui/dist/nodeseek-apple-ui.user.js)，在脚本管理器中确认安装即可自动跟随 GitHub Raw 更新。
3. 打开 [nodeseek.com](https://www.nodeseek.com/) 立即生效；需要临时切回原版界面时，可在右上角头像菜单点击切换，或直接按 **`Alt + Shift + O`**。

> [!NOTE]
> 登录、注册、找回密码及 Cloudflare Turnstile 验证页均在 `@exclude` 中默认直通。脚本仅与 `nodeseek.com` 同源通信（仅在用户主动上传图片时请求 `api.nodeimage.com`），无任何第三方追踪。

---

## 与原版对比

| 维度 | 原版 NodeSeek | `nodeseek-apple-ui` |
| :--- | :--- | :--- |
| **首帧加载** | 常规整页重绘，深浅色切换存在跳变 | `@run-at document-start` 预渲染护盾，全站零 FOUC 闪现 |
| **浏览交互** | 点击帖子整页刷新，返回丢失列表位置 | 宽幅悬浮抽屉（`980px / 1280px`）、悬停预加载、0ms LRU 缓存回切 |
| **榜单与发现** | 单一时间线浏览 | 多时间窗口热榜（`6h / 24h / 3天 / 7天 / 全部`）+ 专属「抽奖」大类 |
| **搜索能力** | 仅支持精确关键词整页跳转搜索 | 全局 Spotlight（`⌘K`）：拼音首字母、多词模糊搜索、版块筛选与历史直达 |
| **通知同步** | 需跳页查看，未读角标同步滞后 | 聚合收件箱（回复 / @我 / 私信），智能定位未读频道并实时回写服务端 |
| **专业内容渲染** | 部分终端报告 / 多标签暗黑适配不足 | 原生渲染 NodeQuality `:::: tabs`、ANSI 彩色终端、投票卡片与一键导出 `.md` |
| **等级与净化** | 官方封顶 Lv6，无本地多维过滤 | 全员实时等级续算（支持 **Lv7+**）与社区头衔、广告屏蔽、藏已出/已读与正则过滤 |

---

## 核心特性

### 1. 视觉系统与零原版闪现（Zero-FOUC）
- **陶瓷白 / 深曜石双主题**：采用统一设计 Token（`#F5F5F7` / `#0E0E10`），支持跟随操作系统或手动一键切换。
- **`@run-at document-start` 预渲染护盾**：在首帧绘制前铺设主题底色，全面消除首页、帖子页以及 `/setting`、`/invite`、`/lucky` 原生增强页的原版闪现；遇到 Cloudflare 校验页自动退让，并内置 `1.8s` 硬超时保险丝。
- **可定制液态毛玻璃顶栏**：支持在「设置 -> 导航定制」中自由增删、拖拽排序固定大类；未固定版块与社区工具自动收纳至防裁剪双栏「探索」菜单。

### 2. 宽幅悬浮阅读抽屉与专业内容渲染
- **沉浸阅读体验**：支持 `980px` 标准宽度与 `1280px` 宽幅模式一键切换并记忆；支持悬停预加载、GPU `scaleX` 阅读进度条、只看楼主、楼层模糊搜索、`#楼层` 直达与 `[` / `]` 上下篇连读。
- **NodeQuality / TcpQuality 左侧分屏测评工作台（`T`）**：针对 NodeSeek 测评区高频的 `:::: tabs` 多标签与独立长 ANSI 报告（NodeQuality、TcpQuality、HardwareQuality、IPQuality 等），在宽屏打开帖子时自动在左侧展开独立报告工作台、右侧继续浏览主帖与评论；支持 5 档内容渲染大小与 3 档面板宽度、长图（如回程路由）全宽清晰滚动、灯箱长图适宽/1:1 缩放、数字键 `1–9` 瞬切标签、多图平铺对比、ANSI 80 列自适应缩放与原报告直达。
- **一键导出 Markdown（`S`）**：支持「仅主帖 / 主帖 + 楼主回复 / 完整讨论自动采全页」三种导出范围；自动生成 YAML Frontmatter、剥离 ANSI 转义序列、将多标签转换为标准标题并补全相对链接，开箱适配 Obsidian / Typora / GitHub。
- **创作与图床增强**：内置 Markdown 编辑器、草稿自动保存、4 套官方表情包，支持粘贴/拖拽图片自动上传至 **NodeImage** 图床。
- **官方邮箱入口（[seek.li](https://seek.li/)）**：信息流工具栏常驻信封按钮、顶栏「更多版块 → 关于与外链」、账户头像浮层、页脚、Spotlight 命令面板与偏好设置「NodeSeek 账号与官方设置」区块均提供直达 NodeSeek Mail 的入口，新标签页打开且不打断当前阅读状态。

### 3. 热门榜单、抽奖大类与 Spotlight 搜索
- **多时间范围热门榜单（`H`）**：覆盖 `6小时 / 24小时 / 3天 / 7天 / 全部` 五档时间窗口，提供 `综合热度 / 热议 / 浏览 / 精华` 四维排序与版块过滤。
- **专属「抽奖」福利大类（`L`）**：聚合社区抽奖/福利贴，自动筛选「进行中 / 已开奖」，一键直达官方 `/lucky` 工具。
- **Spotlight 全局搜索与命令面板（`⌘K` / `/`）**：支持拼音首字母、多词容错模糊匹配已加载/缓存帖子与最近 80 条阅读历史，以及按版块精准站内搜、搜用户、每日签到与星辰转账。

### 4. 全员实时等级（Lv7+）、收件箱同步与本地净化
- **全员实时等级与头衔**：按公式 $\text{Coin} = 100 \times \text{Lv}^2$ 突破官方 Lv6 封顶自动续算 Lv7 / Lv8 / Lv9…，通过按 UID 隔离的细粒度订阅队列在列表行、楼层、顶栏胶囊、个人空间与用户搜索全链路同步展示且避免整表重绘。
- **统一收件箱与精准已读同步**：聚合「回复我的」「@我」「私信」，打开时自动定位当前有未读的频道；点击单条通知或阅读私信即时乐观消红点，并按官方协议回写服务端，刷新不回弹。
- **每日自动签到**：支持在「偏好设置 → 每日自动签到」或 Spotlight（`⌘K` 搜索「自动签到」）中一键开启，按北京时间（UTC+8）每日自动领取**随机鸡腿**或**固定 +5 鸡腿**，内置跨标签页租约锁防重复请求与跨零点自动补签，签到后实时更新鸡腿数并同步所有签到按钮状态。
- **社区全覆盖**：接管管理记录 `/ruling`、合作商家 `/providers`、友站 `/friends`、查找用户 `/member`、个人空间（含用户签名/Readme 与私密/等级受限帖徽章），以及成长与资产抽屉（今日进度 / 鸡腿账簿 / 星辰流水 / 关注粉丝 / 签到榜）。
- **多维本地净化**：内置原生广告屏蔽、一键隐藏推广/已出/已读帖子、自定义标题/作者关键词与正则表达式过滤规则，并同步官方屏蔽名单。

---

## 键盘快捷键

| 快捷键 | 作用域 | 说明 |
| :--- | :--- | :--- |
| `⌘K` / `Ctrl + K` / `/` | 全局 | 打开 / 关闭 Spotlight 模糊搜索与命令面板 |
| `Alt + Shift + O` | 全局 | 一键切换 `nodeseek-apple-ui` / 原版 NodeSeek |
| `Esc` | 全局 | 按优先级逐层关闭灯箱 / 转账 / 弹窗 / 抽屉 |
| `J` / `K` | 讨论列表 | 向下 / 向上移动选中高亮行 |
| `Enter` | 讨论列表 | 打开当前高亮帖子的阅读抽屉 |
| `H` / `L` / `F` / `R` | 讨论列表 | 切至热榜 / 抽奖大类 / 唤起搜索 / 强制刷新 |
| `[` / `]` | 帖子抽屉 | 切换上一篇 / 下一篇帖子 |
| `W` | 帖子抽屉 | 切换 `980px` 标准宽度 / `1280px` 沉浸宽幅模式 |
| `T` / `1–9` | 帖子抽屉 | 展开或收起左侧多标签测评对照面板 / 数字键快速切标签 |
| `S` | 帖子抽屉 | 按默认范围一键导出 `.md` 文档 |
| `F` | 帖子抽屉 | 打开帖内楼层模糊搜索与 `#楼层` 直达 |
| `⌘/Ctrl + Enter` | 编辑器 / 私信 | 提交回复、发布/编辑帖子或发送私信 |

---

## 常见问题（FAQ）

<details>
<summary><b>为什么登录页、注册页没有应用主题样式？</b></summary>

出于账号安全与 Cloudflare Turnstile 人机验证兼容性的考量，`/signIn.html`、`/register.html`、`/emailSignIn.html`、`/smsSignIn.html` 与 `/forgetPassword.html` 均在 `@exclude` 列表内完全直通原站，不执行任何 DOM 或网络注入。

</details>

<details>
<summary><b>如何临时切回原版页面？</b></summary>

随时按 **`Alt + Shift + O`**，或在右上角头像下拉菜单 / 油猴扩展图标菜单中点击「切换 Apple UI / 原版 NodeSeek」，右下角会保留悬浮按钮方便随时恢复。

</details>

<details>
<summary><b>NodeImage 粘贴传图提示未登录或缺少 API Key？</b></summary>

先在浏览器中登录一次 [nodeimage.com](https://www.nodeimage.com/)（开启自动获取后脚本会自动拉取 Key），或前往「设置 -> 图床」手动填入 API Key。

</details>

<details>
<summary><b>列表中的用户等级与头衔拉取会触发限流吗？</b></summary>

不会。脚本使用视口优先的低并发后台队列（并发上限为 3，内置请求间隔与 429 自适应退避），并将结果在本地缓存 6 小时（LRU 上限 1200 人）。

</details>

---

## 本地构建

在仓库根目录执行：

```bash
npm run dev:apple-ui       # 开发热重载
npm run typecheck:apple-ui # TypeScript 严格类型检查
npm run build:apple-ui     # 打包输出 themes/apple-ui/dist/nodeseek-apple-ui.user.js
```
