# 贡献指南（Contributing to NodeSeek Theme）

感谢你对 **NodeSeek Theme** 生态的关注与支持！无论你是想提交 Bug 修复、性能优化、文档改进，还是希望贡献一套全新风格的 NodeSeek 油猴主题，我们都非常欢迎。

---

## 参与方式

1. **反馈问题与建议**：在 [GitHub Issues](https://github.com/youbilin/nodeseek-theme/issues) 提交清晰的复现步骤、浏览器/油猴管理器版本及截图。
2. **优化现有主题**：改进 `themes/apple-ui/` 的视觉细节、交互流畅度、无障碍支持或兼容性。
3. **开发全新主题**：在 `themes/<your-theme-id>/` 下创建独立风格主题（如 Linear / Notion / Terminal / Material / Minimal 等），共享仓库的工具链与 NodeSeek API 契约文档。

> 动手开发前，请务必先阅读完整的工程规范文档：**[《NodeSeek 油猴主题开发文档》](docs/THEME_DEVELOPMENT.md)**。

---

## 开发工作流

```bash
# 1. Fork 本仓库并克隆到本地
git clone https://github.com/<your-username>/nodeseek-theme.git
cd nodeseek-theme
npm install

# 2. 基于 main 创建特性分支
git checkout -b feat/your-feature-name

# 3. 本地开发与实时验证
npm run dev

# 4. 提交前必须通过严格类型检查与生产构建
npm run typecheck
npm run build
```

---

## 提交规范（Conventional Commits）

请使用清晰的 [Conventional Commits](https://www.conventionalcommits.org/) 风格提交信息：

- `feat:` 新增功能或新主题（例如 `feat(apple-ui): add keyboard shortcut hint popover`）
- `fix:` Bug 修复（例如 `fix(apple-ui): handle 429 retry on search endpoint`）
- `perf:` 性能优化
- `docs:` 文档或注释更新
- `refactor:` 代码重构（不影响外部行为）
- `chore:` 构建配置、依赖或工具链维护

---

## Pull Request 检查清单

提交 PR 前，请确认已完成以下检查：

- [ ] `npm run typecheck` 零错误通过；
- [ ] `npm run build` 正常构建，并同步提交更新后的单文件产物 `themes/<theme-id>/dist/*.user.js`（如涉及功能/构建变更）；
- [ ] 严格遵守安全边界：登录、注册、找回密码及 Cloudflare Turnstile 页面均保持 `@exclude` 零注入；
- [ ] 严禁引入未声明的外部网络请求、追踪代码或硬编码敏感信息；
- [ ] 在真实浏览器（Tampermonkey / Violentmonkey / ScriptCat）中验证了深浅双主题与主要交互流程；
- [ ] 如新增主题，已在 `themes/<theme-id>/theme.json`、`themes/<theme-id>/README.md` 与根目录 `README.md` 完成登记。

期待你的第一个 PR！
