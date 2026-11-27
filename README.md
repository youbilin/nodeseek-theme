# NodeSeek Apple UI — 极简 Apple 丝滑全站重构油猴脚本

将 [NodeSeek](https://www.nodeseek.com/) 全站重构为极简 Apple 风格（陶瓷白 / 深曜石双主题）：单栏分组清单、宽幅 iPadOS 悬浮滑出阅读抽屉、NodeQuality 多标签与 ANSI 彩色终端报告渲染、iMessage 风格私信、Spotlight 全局搜索与命令、星辰转账、管理记录/合作商家/友站/用户查找、设置/邀请/幸运抽奖全站深浅视觉统一、NodeImage 自动贴图上传与广告/关键词屏蔽。

## 一键安装

前提：浏览器已安装 **Tampermonkey（油猴）**、**Violentmonkey（暴力猴）** 或 **ScriptCat** 扩展。

- **GitHub Raw 直装（支持自动更新）**：
  👉 [**点击直接安装 `nodeseek-apple-ui.user.js`**](https://raw.githubusercontent.com/youbilin/nodeseek-apple-ui/main/dist/nodeseek-apple-ui.user.js)
- **油叉（GreasyFork）同步地址**：
  在 GreasyFork 发布或导入脚本时，直接填写上方 Raw 链接即可开启自动同步（可搭配 GitHub Webhook 实现 `git push` 自动更新油叉版本）。

> 随时可通过右上角头像菜单或快捷键 **`Alt + Shift + O`** 一键切回原版 NodeSeek。

## 核心特性

- **全站 Apple 极简深浅视觉统一 & 零原版闪现**：
  - 陶瓷白 / 深曜石双主题（自动跟随系统或手动切换），`@run-at document-start` 预渲染防闪现护盾，打开首页、帖子或 `/lucky`、`/invite`、`/setting` 不再闪现原版页面。
  - 液态毛玻璃顶栏支持**自定义大类导航**（自由增删、拖拽或按键排序，含「全部」「精品推荐」与全部版块，未固定版块自动归入防裁剪双栏「探索」浮层），移动端响应式自适应。
  - **社区功能全覆盖**：管理记录 `/ruling`、合作商家 `/providers`、友站链接 `/friends`、查找用户 `/member`、今日签到榜 `/board`、成长与资产（进度 / 鸡腿 / 星辰流水 / 关注粉丝）、星辰转账弹窗与帖子内联投票卡片。
  - **原生交互页深度统一**：账号设置 `/setting`（全 8 个标签 macOS 系统设置双栏布局）、邀请好友 `/invite`、幸运抽奖 `/lucky` 均支持深浅主题实时同步。
- **宽幅 iPadOS 悬浮阅读抽屉 & 专业测评渲染**：
  - 默认 `980px`（正文 `860px`）/ 一键加宽 `1280px`（正文 `1140px`），80 列测评报告无挤压。
  - 原生支持 NodeSeek `:::: tabs` / `::: tab-item` 分段多标签页与 ` ```ansi ` 彩色终端渲染（完美呈现 NodeQuality / HardwareQuality / IPQuality / Check.Place 体检报告，提供去转义码一键复制，且支持发帖实时预览）。
  - 支持 `↑/↓` 连续切帖、自动合并分页评论、`@用户 / #楼层` 平滑跳转高亮、长代码块折叠与复制、无缝图片灯箱。
- **零旧态闪现与同步缓存加速**：
  - 切换分类、排序、搜索或连续打开/切换帖子时自动取消过时请求、立刻切换骨架屏并复位滚动条；回切最近访问过的分类或帖子 0ms 缓存直出。
  - 完整适配油猴 `@grant unsafeWindow` 沙箱，彻底避免已登录却显示未登录的问题。
- **弹性吸底回复 & NodeImage 自动传图**：
  - 在回帖、发帖、私信内直接 `Ctrl+V` 粘贴截图或拖拽图片，自动上传至 NodeImage 并插入 Markdown 链接；内置 4 套官方表情包（AC娘 / 洋葱头 / 小黄鸡 / Fluent）。
- **广告屏蔽 & 关键词本地过滤**：
  - 隐藏商业推广块，支持藏已出/已满、隐藏已读、自定义关键词/正则过滤，并同步官方屏蔽用户列表。
- **Spotlight 全局搜索（`⌘K` / `Ctrl+K` / `/`）与统一收件箱**：
  - 一站搜帖子、搜用户、Google 站内搜、切版块、每日一键签到、星辰转账；收件箱聚合「回复我的」「@我」「iMessage 风格私信」。
- **安全直通**：登录、注册、找回密码页（含 Cloudflare Turnstile）默认直通原站，零干扰。

## 本地开发与构建

```bash
npm install
npm run build   # TypeScript 类型检查并打包 dist/nodeseek-apple-ui.user.js
```

## License

[MIT](LICENSE)
