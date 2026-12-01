# NodeSeek Claude Code

受 **Claude Code Desktop** 启发的 NodeSeek 暖调编辑与多会话工作台主题。

## 核心设计特点

- **Warm Parchment & Stone Charcoal 双主题**：浅色暖羊皮纸 `#FAF9F5`、深色暖炭石 `#262624` 与陶土橙 `#D97757`，`document-start` 零闪现（Zero-FOUC）护盾。
- **2+1 弹性工作区**：默认「左并行 Sessions 侧栏 + 居中宽画布」安静专注，右侧 **Artifact / 大纲 / Side Peek** 面板按需滑出且支持 rAF 零重排拖拽调宽。
- **并行 Sessions 多帖工作流**：点开帖子自动驻留左栏，支持钉选常驻、归档关闭、0ms 缓存直出并自动记忆每个会话的滚动位置与未发草稿。
- **NodeQuality / ANSI Artifact 副屏**：自动提取帖内的 NodeQuality / IPQuality / HardwareQuality 多标签终端报告与长代码块，点击即可在右侧面板全高展开，边看跑分边刷楼层评论。
- **悬浮胶囊 Composer**：圆角 `20px` 底部悬浮回复框，支持 `@楼层` 上下文芯片、`field-sizing: content` 自适应增高、剪贴板粘贴直传 NodeImage 与官方表情。
- **可自定义 Logo 工坊**：默认内置 **Claude Code** 陶土星芒图标，可在设置 →「Logo 与品牌」自由切换预设、上传本地图片、填图片 URL 或自定义文字/Emoji 与品牌名称。

## 快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `⌘K` / `Ctrl+K` | 打开全局命令面板（会话 / 版块 / 全站搜索 / 命令） |
| `⌘\` / `Ctrl+\` | 折叠 / 展开左侧 Sessions 栏 |
| `⌘;` / `Ctrl+;` | 展开 / 收起右侧 Artifact & 侧窥面板 |
| `J` / `K` / `Enter` | 广场列表上下移动并打开讨论 |
| `N` | 发布新讨论 |
| `R` | 刷新当前视图 |
| `Esc` | 关闭弹层 / 收起右侧面板 / 返回广场 |

## 开发与构建

```bash
npm run dev -- --theme=claude-code
npm run typecheck -- --theme=claude-code
npm run build -- --theme=claude-code
npm run verify
```
