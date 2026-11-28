<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/banner-light.svg" />
  <img alt="NodeSeek Theme — Modern Userscript Theme Ecosystem" src="docs/assets/banner-light.svg" width="100%" />
</picture>

<br />

[简体中文](README.md) · **English**

<br />

[![Version](https://img.shields.io/badge/Release-v1.4.1-0071E3?style=flat-square)](CHANGELOG.md)
[![License](https://img.shields.io/badge/License-MIT-1d8a3a?style=flat-square)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Preact](https://img.shields.io/badge/Preact-10-673AB8?style=flat-square&logo=preact&logoColor=white)](https://preactjs.com/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Stars](https://img.shields.io/github/stars/youbilin/nodeseek-theme?style=flat-square&color=f59e0b)](https://github.com/youbilin/nodeseek-theme/stargazers)

**A modern Userscript theme ecosystem & client-side architecture for the [NodeSeek](https://www.nodeseek.com/) community**
<br />
Zero-FOUC first paint · 60fps SPA shell · Unified Light/Dark craft · Standardized Monorepo Theme SDK

<br />

[⚡ Quick Install](#-quick-install) · [🎨 Theme Registry](#-theme-registry) · [✨ Flagship Theme](#-flagship-theme-apple-ui) · [🏛 Architecture](#-architecture) · [📘 Developer Guide](docs/THEME_DEVELOPMENT.md) · [📋 Changelog](CHANGELOG.md)

</div>

---

## Why NodeSeek Theme?

`nodeseek-theme` goes far beyond a CSS stylesheet override. It is a full-featured, zero-dependency Userscript theme monorepo engineered to transform NodeSeek into a fast, desktop-caliber reading and discussion workspace — while strictly preserving official account security and auth flows.

| Dimension | Native NodeSeek | NodeSeek Theme (`Apple UI`) |
| :--- | :--- | :--- |
| **First Paint** | Traditional multi-page flash & theme jitter | `@run-at document-start` Pre-Paint Shield — zero FOUC across the entire site |
| **Navigation** | Full-page reload per thread | Wide iPadOS Floating Sheet (`980px / 1280px`), hover prefetch & 0ms LRU cache |
| **Discovery** | Single chronological feed | Multi-window Hot Trends (`6h / 24h / 3d / 7d / All`) + dedicated Lottery feed |
| **Search** | Exact-match server redirect only | Global Spotlight (`⌘K`): Pinyin initials, fuzzy multi-term search, scoped search & commands |
| **Notifications** | Page reload required, delayed read sync | Unified Inbox (Replies / @Me / iMessage DMs) with instant optimistic + server read sync |
| **Rich Content** | Basic terminal & tab rendering | Native NodeQuality `:::: tabs`, ANSI 256/TrueColor terminals, inline votes & 1-click `.md` export |
| **Badges & Filters** | Capped at Lv6, minimal local filtering | Real-time extended levels (**Lv7+**) & roles, ad block, sold/read hiding & regex filters |
| **Security** | Standard site flow | Auth & Cloudflare Turnstile pages strictly excluded (`@exclude`); instant `Alt+Shift+O` fallback |

---

## ⚡ Quick Install

> **Prerequisite**: Install [Tampermonkey](https://www.tampermonkey.net/), [Violentmonkey](https://violentmonkey.github.io/), or [ScriptCat](https://docs.scriptcat.org/) in your browser.

1. Click **Install** on any theme in the registry below.
2. Confirm in your userscript manager — automatic updates are pre-configured via `@updateURL` / `@downloadURL`.
3. Visit [nodeseek.com](https://www.nodeseek.com/). Press **`Alt + Shift + O`** anytime to switch back to the original interface.

---

## 🎨 Theme Registry

Each theme lives in `themes/<theme-id>/` and compiles into a self-contained, zero-runtime-CDN `.user.js` bundle.

| Theme | Style & Highlights | Version | Direct Install (Auto-Update) | Documentation |
| :--- | :--- | :---: | :---: | :---: |
| **[Apple UI](themes/apple-ui/)** | Minimalist Apple aesthetic · Ceramic Light / Obsidian Dark, Liquid Glass TopBar, iPadOS Floating Sheet, Full SPA | `v1.4.1` | [**⚡ Install**](https://raw.githubusercontent.com/youbilin/nodeseek-theme/main/themes/apple-ui/dist/nodeseek-apple-ui.user.js) | [Read Guide](themes/apple-ui/README.md) |
| *Community Themes* | Build Linear, Notion, Terminal, Material, or Minimal themes on top of our shared NodeSeek SDK | — | — | [Create a Theme →](docs/THEME_DEVELOPMENT.md#7-从零创建一个新主题) |

---

## ✨ Flagship Theme: Apple UI

- **Zero-FOUC Dual Themes**: Ceramic Paper (`#F5F5F7`) & Deep Obsidian (`#0E0E10`) with system polarity sync and automatic back-off on Cloudflare Turnstile challenges.
- **Customizable Liquid Glass TopBar**: Pin, remove, and drag-reorder primary categories while secondary boards and tools stay organized in a clip-free two-column Explore popover.
- **Immersive Floating Reading Sheet**: `980px` / `1280px` remembered width toggle, hover prefetch, `[` / `]` thread stepping, NodeQuality `:::: tabs`, ANSI 256/TrueColor rendering, inline vote cards, and **1-click Markdown export (`S`)** with YAML Frontmatter.
- **Trending & Lottery Hubs**: Multi-window Hot Trends (`H`) across `6h / 24h / 3d / 7d / All` and 4 ranking modes; dedicated Lottery feed (`L`) filtering active vs. ended giveaways.
- **Real-Time Lv7+ & Community Roles**: Dynamically calculates levels beyond official Lv6 via $\text{Coin} = 100 \times \text{Lv}^2$ with per-UID fine-grained subscriptions (no full-list re-renders).
- **Spotlight Command Palette (`⌘K` / `/`)**: Pinyin initials, fuzzy search across cached feeds & reading history, category-scoped server search, member lookup, daily check-in, and Stardust transfer.
- **Unified Inbox & Full-Site Coverage**: Replies, `@Me`, and iMessage-style DMs with accurate server read-state writeback, plus full coverage for `/ruling`, `/providers`, `/friends`, `/member`, and personal asset ledgers.

---

## 🏛 Architecture

```mermaid
flowchart LR
  A["@run-at document-start<br/>Pre-Paint Shield + 1.8s Failsafe"] --> B{"3-Tier Route Classifier<br/>routes.ts"}

  B -->|"Auth / Turnstile"| C["Excluded Pass-Through<br/>Zero Injection"]
  B -->|"Feed / Post / Space / Inbox / Community"| D["Tier 1–2 SPA Shell<br/>Preact Shell + Floating Sheets"]
  B -->|"/setting /invite /lucky /Unknown"| E["Tier 3 Native Polish<br/>Unified TopBar + Theme Tokens"]

  D --> F["Modular API Layer services/api/*"]
  F --> G["Concurrency Pool (max=4) · AbortController<br/>In-Flight Dedupe · True LRU TTL Cache"]
  F --> H["Per-UID Badge Queue<br/>user-badges.ts"]
  F --> I["Optimistic + Server-Truth Unread Sync<br/>useUnreadCounts.ts"]
```

---

## 🛠 Local Development

Requires **Node.js >= 18** and **npm >= 9**.

```bash
git clone https://github.com/youbilin/nodeseek-theme.git
cd nodeseek-theme
npm install

npm run dev        # Start Apple UI dev server with HMR
npm run typecheck  # Strict TypeScript check
npm run build      # Typecheck + build themes/apple-ui/dist/nodeseek-apple-ui.user.js
```

---

## 📘 Contributing & Documentation

- **[Theme Development Guide & API Contract](docs/THEME_DEVELOPMENT.md)** (Chinese, comprehensive engineering reference)
- **[Apple UI Full Handbook](themes/apple-ui/README.md)**
- **[Contributing Guidelines](CONTRIBUTING.md)**
- **[Changelog](CHANGELOG.md)**

## 📄 License

Released under the [MIT License](LICENSE). Not affiliated with NodeSeek officially.
