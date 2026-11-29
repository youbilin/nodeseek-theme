<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/banner-light.svg" />
  <img alt="NodeSeek Theme — Userscript Theme Ecosystem" src="docs/assets/banner-light.svg" width="100%" />
</picture>

<br />

[简体中文](README.md) · **English**

<br />

[![Release](https://img.shields.io/badge/Release-v1.6.0-0071E3?style=flat-square)](CHANGELOG.md)
[![License](https://img.shields.io/badge/License-MIT-1d8a3a?style=flat-square)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Preact](https://img.shields.io/badge/Preact-10-673AB8?style=flat-square&logo=preact&logoColor=white)](https://preactjs.com/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Stars](https://img.shields.io/github/stars/youbilin/nodeseek-theme?style=flat-square&color=f59e0b)](https://github.com/youbilin/nodeseek-theme/stargazers)

**A modern Userscript theme ecosystem & engineering foundation for the [NodeSeek](https://www.nodeseek.com/) community**
<br />
Zero-FOUC first paint · SPA-grade client shell · Unified Light/Dark craft · Standardized Multi-Theme Monorepo

<br />

[Preview](#preview) · [Theme Registry](#theme-registry) · [Installation](#installation) · [Architecture](#architecture) · [Developer Guide](docs/THEME_DEVELOPMENT.md) · [Changelog](CHANGELOG.md)

</div>

---

## Preview

Click any theme below to expand or collapse live NodeSeek screenshots:

<details>
<summary><strong>nodeseek-apple-ui</strong> (v1.6.0 · Minimalist Apple Aesthetic / Ceramic Light & Obsidian Dark / Floating Sheet) — Click to expand</summary>
<br />

<p align="center">
  <img src="themes/apple-ui/assets/screenshots/feed-light.png" alt="nodeseek-apple-ui Light Feed" width="49%" />
  <img src="themes/apple-ui/assets/screenshots/feed-dark.png" alt="nodeseek-apple-ui Dark Feed" width="49%" />
</p>
<p align="center">
  <img src="themes/apple-ui/assets/screenshots/post-sheet-light.png" alt="Floating Post Reading Sheet" width="49%" />
  <img src="themes/apple-ui/assets/screenshots/inbox-dm.png" alt="iMessage-style Two-Column Direct Messages" width="49%" />
</p>

> For full theme documentation, additional views (Hot Trends, Spotlight Search, NQ/TQ Split-Workbench, Unified Inbox, Dark Sheet), shortcuts, and FAQ, see **[`themes/apple-ui/README.md`](themes/apple-ui/README.md)**.

</details>

<details>
<summary><strong>nodeseek-modern-board</strong> (v2.0.7 · Linear-style Edge-to-Edge Split-Pane Workbench / Inline Reader & Today Cockpit) — Click to expand</summary>
<br />

<p align="center">
  <img src="themes/modern-board/assets/screenshots/workbench-split-light.png" alt="nodeseek-modern-board Light Split Workbench" width="49%" />
  <img src="themes/modern-board/assets/screenshots/workbench-split-dark.png" alt="nodeseek-modern-board Dark Split Workbench" width="49%" />
</p>
<p align="center">
  <img src="themes/modern-board/assets/screenshots/workbench-cockpit-light.png" alt="Today Community Cockpit Light" width="49%" />
  <img src="themes/modern-board/assets/screenshots/workbench-cockpit-dark.png" alt="Today Community Cockpit Dark" width="49%" />
</p>
<p align="center">
  <img src="themes/modern-board/assets/screenshots/workbench-hot-light.png" alt="Hot Trends Full Category View" width="49%" />
  <img src="themes/modern-board/assets/screenshots/workbench-focus-light.png" alt="Zen Focus Reading Mode" width="49%" />
</p>

> For full documentation and keyboard shortcuts, see **[`themes/modern-board/README.md`](themes/modern-board/README.md)**.

</details>

<details>
<summary><strong>nodeseek-tg</strong> (v1.1.3 · Telegram Desktop / Web A Three-Column Client / Doodle Wallpaper / Message Bubbles & Native DMs) — Click to expand</summary>
<br />

<p align="center">
  <img src="themes/tg/assets/screenshots/tg-chat-light.png" alt="nodeseek-tg Day Classic Chat Canvas" width="49%" />
  <img src="themes/tg/assets/screenshots/tg-chat-dark.png" alt="nodeseek-tg Night Deep Chat Canvas" width="49%" />
</p>
<p align="center">
  <img src="themes/tg/assets/screenshots/tg-welcome-light.png" alt="nodeseek-tg Welcome Quick Hub" width="49%" />
  <img src="themes/tg/assets/screenshots/tg-inbox-dm-light.png" alt="nodeseek-tg Native Direct Messages" width="49%" />
</p>
<p align="center">
  <img src="themes/tg/assets/screenshots/tg-hot-light.png" alt="nodeseek-tg Hot Trends" width="49%" />
  <img src="themes/tg/assets/screenshots/tg-drawer-dark.png" alt="nodeseek-tg Slide-Over Navigation Drawer" width="49%" />
</p>

> For full documentation and keyboard shortcuts, see **[`themes/tg/README.md`](themes/tg/README.md)**.

</details>

---

## Theme Registry

Each theme lives under `themes/<theme-id>/` and compiles into a self-contained single-file `.user.js` bundle whose script name matches its filename.

| Userscript | Style & Positioning | Version | Direct Install (Auto-Update) | Documentation |
| :--- | :--- | :---: | :---: | :---: |
| **`nodeseek-apple-ui`** | Minimalist Apple aesthetic · Ceramic Light / Obsidian Dark, Liquid Glass TopBar, Floating Reading Sheet, Left Benchmark Split-Workbench, Auto Check-In & Full SPA | `v1.6.0` | [**Install**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/apple-ui/dist/nodeseek-apple-ui.user.js) | [Read Guide](themes/apple-ui/README.md) |
| **`nodeseek-modern-board`** | Edge-to-edge Linear-style Split Workbench · Studio Paper / Linear Graphite + Electric Cobalt, collapsible rail, resizable stream, inline right-pane thread reader, Auto Check-In & Today Cockpit | `v2.0.7` | [**Install**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/modern-board/dist/nodeseek-modern-board.user.js) | [Read Guide](themes/modern-board/README.md) |
| **`nodeseek-tg`** | Telegram Desktop / Web A Three-Column Client · Vertical folder rail, avatar chat-row stream, classic doodle wallpaper canvas, channel-post OP cards, tailed message bubbles & native DMs/notifications | `v1.1.3` | [**Install**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/tg/dist/nodeseek-tg.user.js) | [Read Guide](themes/tg/README.md) |
| *Community Themes* | Contributions welcome for Linear, Notion, Terminal, Material, or Minimal themes | — | — | [Create a Theme](docs/THEME_DEVELOPMENT.md#7-从零创建一个新主题) |

---

## Installation

> Install [Tampermonkey](https://www.tampermonkey.net/), [Violentmonkey](https://violentmonkey.github.io/), or [ScriptCat](https://docs.scriptcat.org/) first.

1. Click **Install** next to any theme in the registry above.
2. Confirm in your userscript manager. Automatic updates are configured via `@updateURL` and `@downloadURL`.
3. Open [nodeseek.com](https://www.nodeseek.com/).

> [!NOTE]
> Authentication pages (`/signIn.html`, `/register.html`, `/forgetPassword.html`, etc.) and Cloudflare Turnstile challenges are strictly excluded (`@exclude`) and untouched.

---

## Architecture

```mermaid
flowchart LR
  A["@run-at document-start<br/>Pre-Paint Shield + 1.8s Failsafe"] --> B{"3-Tier Route Classifier<br/>routes.ts"}

  B -->|"Auth / Turnstile"| C["Excluded Pass-Through<br/>Zero Injection"]
  B -->|"Feed / Post / Space / Inbox / Community"| D["Tier 1–2 SPA Shell<br/>Dedicated Theme UI + Floating Sheets"]
  B -->|"/setting /invite /lucky /Unknown"| E["Tier 3 Native Polish<br/>Unified TopBar + Theme Tokens"]

  D --> F["Shared Contracts & Client Services"]
  F --> G["Concurrency Pool (max=4) · AbortController<br/>In-Flight Dedupe · True LRU TTL Cache"]
  F --> H["Per-UID Badge Subscription Queue"]
  F --> I["Optimistic + Server-Truth Unread Sync"]
```

---

## Local Development

Requires **Node.js >= 18** and **npm >= 9**.

```bash
git clone https://github.com/youbilin/nodeseek-theme.git
cd nodeseek-theme
npm install

npm run dev:apple-ui      # Start apple-ui theme with HMR
npm run dev:modern-board  # Start modern-board theme with HMR
npm run dev:tg            # Start tg (Telegram client) theme with HMR
npm run typecheck:all     # Strict TypeScript check across all themes
npm run build:all         # Typecheck + production single-file builds for all themes
```

- **[Theme Development Guide & API Contract](docs/THEME_DEVELOPMENT.md)**
- **[Contributing Guidelines](CONTRIBUTING.md)**
- **[Changelog](CHANGELOG.md)**

---

## License

Released under the [MIT License](LICENSE). Independent community project, not affiliated with NodeSeek officially.
