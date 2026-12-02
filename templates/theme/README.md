# {{DISPLAY_NAME}}

> {{DESCRIPTION}}

由 `npm run theme:create` 生成，已预置全套必备主题组件与 `nodeseek-extension` 增强契约：

- **`src/components/UserBadge.tsx`**：高并发用户等级与社区头衔徽章（自动接入 6 档等级色阶 + 200 天连体注册天数）
- **`src/components/FloorList.tsx`**：完整帖子楼层组件（点赞/鸡腿/反对、引用/回复/编辑、签名档渲染、自动接入楼中屏蔽与折叠、用户备注）
- **`src/components/SpaceDrawer.tsx`**：用户主页抽屉（连体等级与加入天数、关注/私信、主题帖/回复/收藏、自动接入新号预警与备注）
- **`src/components/InboxDrawer.tsx`**：收件箱与私信双栏抽屉（回复/@我/私信、表情包、粘贴截图直传 NodeImage、自动接入私信置顶与内联搜索）
- **`src/App.tsx`**：完整串联列表过滤、只看楼主、关键词高亮契约、自动签到与扩展 0ms 深浅色/设置热同步

## 常用命令

```bash
# 本地开发构建
npm run build:{{THEME_ID}}

# 类型检查
npm run typecheck:{{THEME_ID}}
```
