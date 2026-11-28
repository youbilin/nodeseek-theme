# Changelog

本文件记录 [`nodeseek-theme`](README.md) 仓库及旗舰主题 **Apple UI** 的重要版本变更，格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与 [语义化版本（SemVer）](https://semver.org/lang/zh-CN/)。

---

## [1.5.0] - 2026-11-28

### Added
- **论坛特色优化：多标签测评左侧分屏工作台（`ReportDock`）**：针对 NodeSeek 测评区常见的 `:::: tabs`（NodeQuality、TcpQuality、HardwareQuality、IPQuality 等），在宽屏打开帖子时自动将报告独立停靠至屏幕左侧，右侧同步浏览主帖与讨论楼层（支持设置开关与快捷键 `T` 随时收起/展开）。
- **核心硬件与 IP 指标自动提炼**：自动从 ANSI 报告中提取虚拟化、CPU、GB5 单/多核、内存、硬盘、HQ 评分、ASN、地区、原生 IP、风控等级、流媒体/AI 解锁统计与 25 端口状态，在顶部一目了然呈现摘要胶囊。
- **平铺对比、图集灯箱与数字键切标签**：支持单页视图与平铺对比（纯图型如 TcpQuality 自动进入多列网格对比并支持灯箱连看），支持数字键 `1–9` 瞬切标签与一键直达 NodeQuality / TcpQuality / Check.Place 原报告链接。
- **80 列 ANSI 终端自适应宽度与暗底对比度修正**：自动按面板宽度计算最佳等宽字号消除横向滚动条，并修正深色终端底色下 ANSI 黑色前景色（`\x1b[30m`）对比度问题。

---

## [1.4.2] - 2026-11-28

### Fixed
- **弹窗框选文字滑出防误关**：修复在发帖弹窗（`NewPostModal`）、设置、星辰转账与 Spotlight 弹窗内拖选内容时鼠标滑到遮罩层松手导致弹窗自动关闭的问题，改为仅在遮罩层本身同时触发 `mousedown` 与 `click` 时关闭。
- **Markdown 实时预览引擎增强**：修复发帖/回复/私信/个人空间 Markdown 预览中 `![alt](url)` 图片在多图、带括号 URL 或嵌套行内代码场景下渲染异常的问题，并完整补齐无序列表、有序列表、GFM 表格、`---` 分隔线、`h4–h6` 标题与多行引用块渲染。

---

## [1.4.1] - 2026-11-28

### Fixed
- **安全退出登录修复**：对齐 NodeSeek 官方鉴权接口，退出登录改为 `POST /api/account/signOut` 并携带 `x-csrf-challenge: simple-token` 请求头，解决点击退出跳转异常问题。
- **开发文档补充**：在 [`docs/THEME_DEVELOPMENT.md`](docs/THEME_DEVELOPMENT.md) 中补齐 `signOut` 接口契约说明。

---

## [1.4.0] - 2026-11-28

### Changed (Breaking Repository Layout)
- **升级为多主题 Monorepo 架构**：仓库正式定名为 `nodeseek-theme`，将 Apple UI 源码与产物独立迁移至 `themes/apple-ui/`，新增主题元数据规范 `theme.json` 与完整工程开发手册 [`docs/THEME_DEVELOPMENT.md`](docs/THEME_DEVELOPMENT.md)。
- **API 服务层模块化拆分**：将单体 API 模块拆分为 `services/api/`（`client` / `feed` / `post` / `notifications` / `community` / `format`）及独立路由解析 `router/routes.ts` 与领域 Hook `hooks/useUnreadCounts.ts`。

### Fixed
- **收件箱实时未读同步**：严格对齐 `reply-to-me/markViewed`（`{ replys: number[] }`）、`at-me/markViewed`（`{ atMe: number[] }`）与 `message/markViewed`（`{ messages: number[] }`）服务端回写协议，打开收件箱自动定位有未读频道，点击即时消红点且刷新不回弹。

### Performance
- **UID 细粒度徽章订阅**：用户等级与头衔队列改用按 `uid` 隔离的订阅模型，彻底消除信息流整表重绘。
- **缓存与请求治理增强**：升级真 LRU TTL 缓存、只读请求并发去重与 GPU `scaleX` 阅读进度条合成。

---

## [1.3.3] - 2026-11-28

### Fixed
- **个人空间签名展示**：`SpaceSheet` 支持拉取并渲染用户个人简介 / Readme 签名内容。
- **头像点击交互区分**：修正帖子内点击头像直接打开用户个人空间，空间内点击头像触发灯箱放大查看。

---

## [1.3.2] - 2026-11-28

### Added
- **私密帖与等级受限帖徽章**：在信息流、个人空间与帖子详情中清晰标注私密帖（`rank >= 255`）及阅读等级门槛（`Lv1–Lv6`）。

### Performance
- **个人空间缓存与流畅度优化**：新增用户空间数据缓存与切换平滑过渡。

---

## [1.3.1] - 2026-11-28

### Added
- **多时间范围热门榜单**：支持 `6小时 / 24小时 / 3天 / 7天 / 全部` 五档时间窗口筛选。
- **专属「抽奖」福利大类（`L`）**：聚合社区抽奖/福利贴，自动筛选「进行中 / 已开奖」并直达 `/lucky`。
- **行内全员等级与头衔**：讨论列表与帖子楼层行内实时展示用户等级与社区头衔。
- **版块范围搜索**：站内搜索支持按版块精准筛选。

---

## [1.2.0] - 2026-11-28

### Added
- **Spotlight 模糊拼音搜索**：支持拼音首字母、多词容错模糊匹配已加载/缓存帖子与阅读历史。
- **热门榜单引擎**：上线综合热度 / 热议 / 浏览 / 精华四维热榜。
- **一键导出 Markdown（`S`）**：支持三种导出范围，自动生成 YAML Frontmatter、剥离 ANSI 转义码并转换 `:::: tabs`。
- **实时超限等级续算（Lv7+）**：按 `100 × Lv²` 公式突破官方 Lv6 封顶实时计算并展示等级进度。

---

## [1.1.3] - 2026-11-28

### Added
- **可定制液态毛玻璃顶栏**：支持增删、拖拽排序固定版块与防裁剪双栏「探索」菜单。
- **`document-start` 零 FOUC 护盾**：在首帧绘制前介入，彻底消除首页与原生增强页的原版闪烁。

---

## [1.1.2] - 2026-11-28

### Added
- **Apple UI 首个公开版本**：实现陶瓷白 / 深曜石双主题、全站三级接管架构、iPadOS 悬浮阅读抽屉、NodeQuality `:::: tabs` 与 ANSI 彩色终端渲染、统一收件箱、个人资产与社区工具全覆盖、NodeImage 粘贴传图与本地净化过滤器。
