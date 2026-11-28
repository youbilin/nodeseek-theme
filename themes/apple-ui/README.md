# NodeSeek Apple UI

将 [NodeSeek](https://www.nodeseek.com/) 全站重构为极简 Apple 风格（陶瓷白 / 深曜石双主题）的油猴脚本主题。

- **一键直装（支持自动更新）**：[`nodeseek-apple-ui.user.js`](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/apple-ui/dist/nodeseek-apple-ui.user.js)
- **油叉（GreasyFork）同步**：导入上方 Raw 地址即可自动跟随仓库更新。
- **一键回退原版**：随时在右上角头像菜单或按 **`Alt + Shift + O`** 切换回原版 NodeSeek。

## 核心功能清单

- **全站视觉与零闪现**：陶瓷白 / 深曜石自动跟随系统或手动切换；`@run-at document-start` 护盾消除首页、帖子、`/setting`、`/invite`、`/lucky` 原版闪现。
- **自定义液态毛玻璃顶栏**：自由增删、拖拽排序固定大类，未固定版块自动归入防裁剪双栏「探索」菜单。
- **热门榜单（热榜）**：支持 `6小时 / 24小时 / 3天 / 7天 / 全部` 时间范围与 `综合热度 / 热议 / 浏览 / 精华` 四维切换，支持按版块过滤。
- **专属「抽奖」大类**：聚合抽奖/福利贴，区分「进行中 / 已开奖」，一键直达官方 `/lucky` 工具。
- **实时等级（支持 Lv7+）与社区头衔**：顶栏胶囊、列表行、帖子楼层、个人空间、用户搜索全链路按 `100 × Lv²` 实时计算与展示。
- **宽幅 iPadOS 悬浮阅读抽屉**：支持 `980px` / `1280px` 加宽切换（自动记忆）、悬停预加载、NodeQuality `:::: tabs` 多标签与 ANSI 彩色终端报告、内联投票卡片、楼层模糊搜索、`#楼层` 直达、一键导出 `.md` 文档。
- **统一收件箱与 iMessage 私信**：聚合「回复我的」「@我」「私信」，打开时智能定位到有未读的分类；点击通知或阅读私信即时回写已读并同步消除未读角标。
- **Spotlight 全局模糊搜索与命令面板**：拼音首字母、多词容错、按版块精准站内搜、用户直达、每日一键签到、星辰转账。
- **社区全覆盖 & 净化**：管理记录 `/ruling`、合作商家 `/providers`、友站 `/friends`、查找用户 `/member`、成长与资产（进度/鸡腿/星辰/关注粉丝/签到榜）、NodeImage 粘贴自动传图、广告/关键词/正则过滤。

## 常用快捷键

| 快捷键 | 作用域 | 说明 |
| :--- | :--- | :--- |
| `⌘K` / `Ctrl+K` / `/` | 全局 | 打开 / 关闭 Spotlight 模糊搜索与命令面板 |
| `Alt + Shift + O` | 全局 | 一键切换 Apple UI / 原版 NodeSeek |
| `Esc` | 全局 | 逐层关闭灯箱 / 弹窗 / 抽屉 |
| `J` / `K` + `Enter` | 讨论列表 | 上下选中帖子并回车打开阅读抽屉 |
| `H` / `L` / `F` / `R` | 讨论列表 | 切换热榜 / 抽奖大类 / 打开搜索 / 强制刷新 |
| `[` / `]` | 帖子抽屉 | 切换上一篇 / 下一篇帖子 |
| `W` | 帖子抽屉 | 切换标准宽度 / `1280px` 沉浸加宽模式 |
| `S` | 帖子抽屉 | 按默认范围一键导出 `.md` 文档 |
| `F` | 帖子抽屉 | 打开帖内楼层搜索与 `#楼层` 跳转 |
| `⌘/Ctrl + Enter` | 编辑器 / 私信 | 提交回复、发布帖子或发送私信 |

## 构建命令

在仓库根目录执行：

```bash
npm run dev:apple-ui       # 开发热重载
npm run typecheck:apple-ui # TypeScript 类型检查
npm run build:apple-ui     # 构建 dist/nodeseek-apple-ui.user.js
```
