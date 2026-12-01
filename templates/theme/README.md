# {{DISPLAY_NAME}}

NodeSeek 油猴主题，基于本仓库的共享主题 SDK（`shared/`）。

| 项 | 值 |
| :--- | :--- |
| 主题 id | `{{THEME_ID}}` |
| 油猴脚本名 | `{{SCRIPT_NAME}}` |
| class 前缀 | `{{CLASS_PREFIX}}` |
| 挂载点 | `#{{MOUNT_ID}}` |
| 存储命名空间 | `{{STORAGE_PREFIX}}` |

## 结构

```text
themes/{{THEME_ID}}/
├── theme.json            # 唯一元数据来源：名称、版本、前缀、底色、预算
├── vite.config.ts        # 3 行 wrapper，不要在这里写元数据
├── tsconfig.json         # 继承根目录 tsconfig.theme.base.json
└── src/
    ├── main.tsx          # mountNodeSeekTheme() 一行引导零 FOUC 护盾与路由范围
    ├── App.tsx           # 壳层（已接入 feed/reader/theme/hotkeys/toast 共享 hooks）
    └── styles/
        ├── tokens.css    # 色彩与圆角变量
        ├── shell.css     # 主题主样式（严格锚定 .{{CLASS_PREFIX}}-*）
        └── tier3.css     # Tier 3 原生页增强样式
```

## 命令

```bash
npm run dev       -- --theme={{THEME_ID}}   # Vite 开发服务器
npm run typecheck -- --theme={{THEME_ID}}   # TypeScript 类型检查
npm run build     -- --theme={{THEME_ID}}   # 产物 themes/{{THEME_ID}}/dist/{{SCRIPT_NAME}}.user.js
npm run check                               # 架构契约（前缀冲突 / CSS 作用域 / 清单）
npm run dev:inject -- --theme={{THEME_ID}}  # 注入到 9222 端口已登录的 Chrome
npm run dev:sweep  -- --theme={{THEME_ID}}  # 多视口巡检（溢出 / 对比度 / 可访问性）
```

## 改动须知

- 版本号只写在 `theme.json`；`@version`、`@updateURL` 由 `build/theme-vite.ts` 生成。
- CSS 选择器必须锚定 `.{{CLASS_PREFIX}}-*`、`#{{MOUNT_ID}}` 或 `[data-ns-theme-root]`，避免污染原站与其他主题。
- 身份（前缀 / 挂载点 / 存储命名空间）通过 `getThemeRuntime()` 读取；主题私有配置使用 `readNamespacedValue()` / `writeNamespacedValue()`。
