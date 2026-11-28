<div align="center">

# NodeSeek Apple UI

**将 [NodeSeek](https://www.nodeseek.com/) 全站重塑为 Apple 级极简丝滑体验的旗舰油猴主题**

[![Version](https://img.shields.io/badge/Version-v1.4.1-0071E3?style=flat-square)](../../CHANGELOG.md)
[![Zero FOUC](https://img.shields.io/badge/Paint-Zero--FOUC-1d8a3a?style=flat-square)](#核心特性详解)
[![Dual Theme](https://img.shields.io/badge/Theme-Ceramic_Light_%7C_Obsidian_Dark-1d1d1f?style=flat-square)](#核心特性详解)
[![License](https://img.shields.io/badge/License-MIT-6e6e73?style=flat-square)](../../LICENSE)

[**⚡ 一键直装（自动更新）**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/apple-ui/dist/nodeseek-apple-ui.user.js) · [**📖 返回仓库主页**](../../README.md) · [**📘 主题开发文档**](../../docs/THEME_DEVELOPMENT.md) · [**🐛 反馈问题**](https://github.com/youbilin/nodeseek-theme/issues)

</div>

---

## 快速上手

1. 确保浏览器已安装 **Tampermonkey**、**Violentmonkey** 或 **ScriptCat**。
2. 点击 [**一键安装 `nodeseek-apple-ui.user.js`**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/apple-ui/dist/nodeseek-apple-ui.user.js)，确认安装即可自动跟随 GitHub Raw 推送更新。
3. 打开 [nodeseek.com](https://www.nodeseek.com/) 即可体验；需要对比或回归原版界面时，可在右上角头像菜单点击切换，或直接按下 **`Alt + Shift + O`**。

> [!NOTE]
> **安全与隐私说明**：所有登录、注册、找回密码及 Cloudflare Turnstile 页面均在 `@exclude` 中默认直通；脚本仅与 `nodeseek.com` 同源通信（仅在用户主动上传图片时请求 `api.nodeimage.com`），无任何第三方追踪。

---

## 核心特性详解

### 1. 视觉系统与零原版闪现（Zero-FOUC）
- **陶瓷白（Ceramic Paper）与深曜石（Obsidian Dark）**：精选 Apple 设计 Token，支持跟随操作系统自动切换或顶栏手动切换。
- **`@run-at document-start` 预渲染护盾**：在首帧绘制前介入并铺设主题底色，全面消除首页、帖子页以及 `/setting`、`/invite`、`/lucky` 原生增强页的白屏跳变；遇到 Cloudflare 安全校验页自动无痕退让，并内置 `1.8s` 硬超时保险丝。
- **自定义液态毛玻璃顶栏**：在「设置 → 导航定制」中自由增删、拖拽排序固定版块；其余版块与社区工具自动收纳至防裁剪双栏「探索」面板。

### 2. 宽幅 iPadOS 悬浮阅读抽屉 & 专业内容渲染
- **沉浸阅读抽屉**：支持标准（`980px`）与沉浸加宽（`1280px`）一键切换并持久化记忆；支持列表悬停预加载、GPU `scaleX` 阅读进度条、只看楼主、楼层模糊搜索、`#楼层` 瞬移与 `[` / `]` 上下篇连读。
- **NodeQuality & 终端测评原生增强**：完整解析 `:::: tabs` / `::: tab-item` 多标签与 ANSI 256 / TrueColor 彩色终端报告，支持长代码块自动折叠、内联投票卡片与全屏灯箱（支持缩放/切换）。
- **一键导出 Markdown（`S`）**：支持「仅主帖 / 主帖 + 楼主回复 / 完整讨论自动采全页」三种范围；自动生成 YAML Frontmatter、剥离 ANSI 转义序列、将多标签转为标准标题并补全相对链接，开箱适配 Obsidian / Typora / GitHub。
- **创作与图床增强**：内置 Markdown 编辑器、草稿自动保存、4 套官方表情包，支持剪贴板粘贴/拖拽图片自动上传至 **NodeImage** 图床。

### 3. 热门榜单、抽奖大类与 Spotlight 搜索
- **多时间范围热门榜单（`H`）**：覆盖 `6小时 / 24小时 / 3天 / 7天 / 全部` 五档时间窗口，提供 `综合热度 / 热议 / 浏览 / 精华` 四维排序与版块筛选。
- **专属「抽奖」福利大类（`L`）**：聚合社区抽奖/福利贴，自动筛选「进行中 / 已开奖」，一键直达官方 `/lucky` 抽奖工具。
- **Spotlight 全局搜索与命令面板（`⌘K` / `/`）**：
  - 实时拼音首字母、多词容错模糊匹配已加载/缓存帖子与最近 80 条阅读历史；
  - 支持按指定版块发起站内精准搜索、搜索用户、每日一键签到与星辰快捷转账。

### 4. 全员实时等级（Lv7+）、收件箱同步与本地净化
- **全员实时等级与头衔**：依据公式 $\text{Coin} = 100 \times \text{Lv}^2$ 突破官方 Lv6 封顶自动续算 Lv7 / Lv8 / Lv9…，通过按 UID 隔离的细粒度订阅队列在列表行、评论楼层、顶栏胶囊、个人空间与用户搜索全链路实时更新且零整表重绘。
- **统一收件箱与精准已读同步**：聚合「回复我的」「@我」「iMessage 风格私信」，打开时智能跳转至当前有未读的频道；点击单条通知或进入私信会话即刻乐观清零红点并严格按官方协议回写服务端，刷新不回弹。
- **全站社区能力覆盖**：无缝接管管理记录 `/ruling`、合作商家 `/providers`、友站 `/friends`、查找用户 `/member`、个人空间（含用户签名/Readme 与私密/等级受限帖徽章）、以及成长与资产抽屉（今日进度 / 鸡腿账簿 / 星辰流水 / 关注粉丝 / 签到榜）。
- **多维本地净化**：内置原生广告屏蔽、一键隐藏「推广 / 已出 / 已读」帖子、自定义标题/作者关键词与正则表达式过滤规则，并自动同步官方屏蔽名单。

---

## 键盘快捷键大全

| 快捷键 | 作用域 | 说明 |
| :--- | :--- | :--- |
| `⌘K` / `Ctrl + K` / `/` | 全局 | 打开 / 关闭 Spotlight 模糊搜索与命令面板 |
| `Alt + Shift + O` | 全局 | 一键切换 Apple UI / 原版 NodeSeek |
| `Esc` | 全局 | 按优先级逐层关闭灯箱 → 转账 → 弹窗 → 抽屉 |
| `J` / `K` | 讨论列表 | 向下 / 向上移动选中高亮行 |
| `Enter` | 讨论列表 | 打开当前高亮帖子的阅读抽屉 |
| `H` | 讨论列表 | 切换至热门榜单 |
| `L` | 讨论列表 | 切换至专属「抽奖」大类 |
| `F` | 讨论列表 | 唤起 Spotlight 搜索 |
| `R` | 讨论列表 | 强制跳过缓存刷新当前列表 |
| `[` / `]` | 帖子抽屉 | 切换上一篇 / 下一篇帖子 |
| `W` | 帖子抽屉 | 切换 `980px` 标准宽度 / `1280px` 沉浸加宽模式 |
| `S` | 帖子抽屉 | 按设置的默认范围一键导出 `.md` 文档 |
| `F` | 帖子抽屉 | 打开帖内楼层模糊搜索与 `#楼层` 直达 |
| `⌘/Ctrl + Enter` | 编辑器 / 私信 | 提交回复、发布/编辑帖子或发送私信 |

---

## 常见问题（FAQ）

<details>
<summary><b>为什么登录页、注册页没有应用 Apple UI 样式？</b></summary>

出于账号安全与 Cloudflare Turnstile 人机验证兼容性的考量，`/signIn.html`、`/register.html`、`/emailSignIn.html`、`/smsSignIn.html` 与 `/forgetPassword.html` 均在脚本 `@exclude` 列表内完全直通原站，不执行任何 DOM 或网络注入。

</details>

<details>
<summary><b>遇到页面异常或想临时看原版页面怎么办？</b></summary>

随时按快捷键 **`Alt + Shift + O`**，或在右上角头像下拉菜单 / 油猴扩展图标菜单中点击「切换 Apple UI / 原版 NodeSeek」，即可一键无损切回原版，右下角会保留悬浮按钮方便随时恢复。

</details>

<details>
<summary><b>NodeImage 粘贴上传图片提示未登录或缺少 API Key？</b></summary>

请先在浏览器中登录一次 [nodeimage.com](https://www.nodeimage.com/)（开启自动获取后脚本会自动拉取 Key），或前往「设置 → 图床」手动填入你的 NodeImage API Key。

</details>

<details>
<summary><b>列表中的用户等级 / 社区头衔是如何显示的？会触发限流吗？</b></summary>

脚本采用视口优先的后台低并发队列（并发度限制为 3，带请求间隔与 429 自适应退避），并将结果持久化缓存 6 小时（LRU 最多 1200 人），既能实时显示全员 Lv7+ 等级与头衔，又不会对站点造成请求压力。

</details>

---

## 本地开发与构建

在仓库根目录执行：

```bash
npm run dev:apple-ui       # 启动 Vite + vite-plugin-monkey 开发热重载
npm run typecheck:apple-ui # TypeScript 严格类型检查
npm run build:apple-ui     # 打包输出 themes/apple-ui/dist/nodeseek-apple-ui.user.js
```
