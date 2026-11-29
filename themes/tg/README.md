<div align="center">

# nodeseek-tg

**面向 [NodeSeek](https://www.nodeseek.com/) 的 Telegram Desktop / Web A 原生三栏客户端油猴主题**

[![Version](https://img.shields.io/badge/Version-v1.0.0-3390EC?style=flat-square)](../../CHANGELOG.md)
[![Zero FOUC](https://img.shields.io/badge/Paint-Zero--FOUC-4FAE4E?style=flat-square)](#核心特性)
[![Dual Theme](https://img.shields.io/badge/Theme-Day_Classic_%7C_Night_Deep-17212B?style=flat-square)](#效果预览)
[![License](https://img.shields.io/badge/License-MIT-6C7883?style=flat-square)](../../LICENSE)

[**一键安装 `nodeseek-tg.user.js`**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/tg/dist/nodeseek-tg.user.js) · [返回仓库主页](../../README.md) · [主题开发文档](../../docs/THEME_DEVELOPMENT.md) · [问题反馈](https://github.com/youbilin/nodeseek-theme/issues)

</div>

---

## 效果预览

### Telegram Desktop 三栏聊天式阅读（Day Classic / Night Deep）
左侧深蓝竖向文件夹导航轨 + 中间圆形头像聊天流列表（可拖拽调宽）+ 右侧经典 Telegram 涂鸦壁纸画布（宽幅频道主帖卡片 + 带气泡尾的讨论消息流 + 底部回复栏）。

<p align="center">
  <img src="assets/screenshots/tg-chat-light.png" alt="nodeseek-tg 日间经典聊天画布" width="49%" />
  <img src="assets/screenshots/tg-chat-dark.png" alt="nodeseek-tg 夜间深蓝聊天画布" width="49%" />
</p>

### 欢迎快捷中枢、热门榜单、原生私信与侧滑主菜单
<p align="center">
  <img src="assets/screenshots/tg-welcome-light.png" alt="Telegram 欢迎页与快捷中枢" width="49%" />
  <img src="assets/screenshots/tg-hot-light.png" alt="热门榜单与排行徽章" width="49%" />
</p>
<p align="center">
  <img src="assets/screenshots/tg-inbox-dm-light.png" alt="原生 Telegram 双栏私信与通知" width="49%" />
  <img src="assets/screenshots/tg-drawer-dark.png" alt="Telegram 左侧滑出主菜单与每日签到" width="49%" />
</p>

---

## 快速安装

1. 浏览器需已安装 **Tampermonkey**、**Violentmonkey** 或 **ScriptCat**。
2. 点击 [**安装 `nodeseek-tg.user.js`**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/tg/dist/nodeseek-tg.user.js)，确认安装即可支持自动更新。
3. 访问 [nodeseek.com](https://www.nodeseek.com/) 立即生效；按 **`Alt + Shift + O`** 或在左上角汉堡菜单中可随时临时切回原版。

> [!NOTE]
> - 建议同一时间仅启用一套 NodeSeek 主题脚本，避免双脚本同时接管页面。
> - 配置与缓存命名空间完全隔离（`ns_tg_*`），不会覆盖 `apple-ui` 或 `modern-board` 的偏好设置。
> - 登录、注册、找回密码及 Cloudflare Turnstile 校验页均在 `@exclude` 中默认直通。

---

## 核心特性

- **原汁原味 Telegram Desktop / Web A 三栏交互**：
  - **左侧文件夹导轨（`72px`）**：全部、热门、抽奖、精华、**原生消息文件夹（带实时未读角标）**、全量版块文件夹、社区广场，以及左上角 **Telegram 侧滑抽屉主菜单**（头像资料卡、每日签到、个人空间、资产账簿、星辰转账、关注粉丝）。
  - **中间圆形头像聊天列表（`300px–540px` 拖拽调宽，双击复位）**：顶部胶囊搜索栏支持当前列表即时过滤与回车全站搜索；列表行展示圆形头像（无头像自动生成 Telegram 渐变首字母徽章）、Peer 彩色用户名、已读双勾 `✓✓`、新增回复蓝色角标 `+N`、90ms 悬停预加载。
  - **右侧 Telegram 壁纸聊天画布**：支持 **经典图案壁纸 / 柔和渐变 / 纯净单色** 一键切换；主帖以宽幅 Channel Post 卡片呈现，支持完整富文本、多标签报告、ANSI 终端测评、投票卡片与反应胶囊；楼层回复采用带气泡尾的 Telegram 消息气泡（7 色 Peer 用户名配色，本人回复默认靠右显示绿色/蓝色气泡与双勾，可在设置中切换）。
- **原生无缝私信与通知文件夹**：
  - 点击左侧「消息」文件夹即可在中间列直接切换 `私信 / 回复 / @我`，右侧画布原生进行一对一私信聊天（支持粘贴/上传 NodeImage 图片、`Ctrl+Enter` 发送）或直达被回复楼层，无需额外弹窗打断。
- **贴近 Telegram 原生的细节还原**：
  - **表情托盘**：从输入区上方右侧向左展开的浮动面板（非撑高输入框），分类为**右侧竖排图标条**，5 列等比网格，`140ms` 弹入动效，`Esc`/关闭按钮收起。
  - **消息反应区**：点赞/鸡腿/反对胶囊贴齐气泡**右下角**，时间戳位于其下方最右，置顶/编辑/引用/回复操作默认隐藏、悬停或键盘聚焦时淡入（触屏设备常驻）。
  - **频道文件夹导轨**：12px/600 字重标签，浅色 `#c3d3e3`（7.62:1）/ 深色 `#a8b7c7` 高对比配色，激活态蓝色高亮与左侧指示条。
- **完整 SPA 功能对等与工程保障**：
  - `@run-at document-start` 零 FOUC 预渲染护盾，完整覆盖 `/setting`、`/invite`、`/lucky` Tier 3 原生页。
  - **每日自动签到**（北京时间 UTC+8，跨标签页防重复，支持随机 / 固定 +5）。
  - **一键导出 Markdown（`S`）**、帖内拼音模糊搜索与 `#楼层` 直达（`F`）、Spotlight 全局命令面板（`⌘K`）、关键词/正则与用户本地屏蔽、Lv7+ 超限等级自动续算、移动端响应式主从切换。

---

## 键盘快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `⌘K` / `/` | 打开 Spotlight 全局命令与模糊搜索 |
| `J` / `K` | 讨论列表上下移动（阅读中秒切上一篇/下一篇） |
| `[` / `]` | 阅读画布切换上一篇 / 下一篇 |
| `F` | 帖内搜索或输入 `#楼层` 回车直达 |
| `W` | 隐藏左侧列表，进入全屏专注阅读 |
| `S` | 一键保存当前帖子为整洁 Markdown (`.md`) |
| `H` / `L` / `R` | 热门榜单 / 抽奖福利 / 刷新列表 |
| `Esc` | 逐层关闭浮窗 / 退出专注 / 返回列表 |
| `Alt + Shift + O` | 临时切换原版 NodeSeek / TG 客户端 |
