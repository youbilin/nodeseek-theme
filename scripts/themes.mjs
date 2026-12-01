#!/usr/bin/env node
/**
 * Theme registry.
 *
 * A theme is any directory under `themes/` that holds a valid `theme.json`.
 * Nothing else in the repo keeps a hardcoded theme list: build, typecheck, CI,
 * the dev injector and `create-theme` all discover themes through here.
 *
 *   node scripts/themes.mjs list       human-readable table
 *   node scripts/themes.mjs json       machine-readable registry
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const themesRoot = join(repoRoot, 'themes');

export const DEFAULT_BUDGET = { raw: 460 * 1024, gzip: 132 * 1024 };
export const DEFAULT_ORIGINS = ['https://www.nodeseek.com', 'https://nodeseek.com'];

/** Identity fields that must be unique across themes. */
export const IDENTITY_KEYS = ['classPrefix', 'mountId', 'storagePrefix', 'rootId'];

function normaliseRuntime(dirName, manifest) {
  const classPrefix = manifest.runtime?.classPrefix || `ns-${dirName}`;
  return {
    classPrefix,
    mountId: manifest.runtime?.mountId || `${classPrefix}-mount`,
    rootId: `${classPrefix}-root`,
    storagePrefix: manifest.runtime?.storagePrefix || classPrefix.replace(/-/g, '_'),
    colors: manifest.runtime?.colors || { light: '#f5f5f7', dark: '#0e0e10' },
    menuToggleLabel: manifest.runtime?.menuToggleLabel || '切换主题 / 原版 NodeSeek',
  };
}

export function readManifest(themeRoot) {
  const manifestPath = join(themeRoot, 'theme.json');
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    throw new Error(`[themes] ${manifestPath} 不是合法 JSON: ${error.message}`);
  }
  return manifest;
}

export function listThemes() {
  if (!existsSync(themesRoot)) return [];
  const themes = [];
  for (const entry of readdirSync(themesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name.startsWith('__')) continue;
    const themeRoot = join(themesRoot, entry.name);
    if (!existsSync(join(themeRoot, 'theme.json'))) continue;

    const manifest = readManifest(themeRoot);
    const runtime = normaliseRuntime(entry.name, manifest);
    const budget = manifest.budget || {};

    themes.push({
      dir: entry.name,
      root: themeRoot,
      manifest,
      id: manifest.id || entry.name,
      name: manifest.name || `nodeseek-${entry.name}`,
      displayName: manifest.displayName || manifest.name || entry.name,
      version: manifest.version || '0.0.0',
      entry: manifest.entry || 'src/main.tsx',
      dist: manifest.dist || `dist/nodeseek-${entry.name}.user.js`,
      tags: manifest.tags || [],
      runtime,
      budget: {
        raw: Number(budget.raw) || DEFAULT_BUDGET.raw,
        gzip: Number(budget.gzip) || DEFAULT_BUDGET.gzip,
      },
    });
  }

  const seen = new Map();
  for (const theme of themes) {
    if (seen.has(theme.id)) {
      throw new Error(`[themes] 主题 id 重复: "${theme.id}" (${seen.get(theme.id)} / ${theme.dir})`);
    }
    seen.set(theme.id, theme.dir);
  }

  return themes.sort((a, b) => a.dir.localeCompare(b.dir));
}

export const THEME_ALIASES = {
  apple: 'apple-ui',
  board: 'modern-board',
};

export function findTheme(id) {
  const normalized = THEME_ALIASES[id] || id;
  const themes = listThemes();
  const theme = themes.find(
    (item) => item.id === normalized || item.dir === normalized || item.name === normalized
  );
  if (!theme) {
    const available = themes.map((item) => item.id).join(', ') || '(none)';
    throw new Error(`[themes] 找不到主题 "${id}"，可用主题: ${available}`);
  }
  return theme;
}

export function formatBytes(bytes) {
  return `${(bytes / 1024).toFixed(1)} kB`;
}

/** Reads `--theme=<id>` / `--theme <id>` from argv. */
export function themeArg(argv = process.argv.slice(2)) {
  const inline = argv.find((arg) => arg.startsWith('--theme='));
  if (inline) return inline.slice('--theme='.length);
  const index = argv.indexOf('--theme');
  if (index !== -1 && argv[index + 1]) return argv[index + 1];
  return undefined;
}

// CLI
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const command = process.argv[2] || 'list';
  const themes = listThemes();

  if (command === 'json') {
    console.log(
      JSON.stringify(
        themes.map(({ manifest, root, ...rest }) => ({ ...rest, tags: manifest.tags || [] })),
        null,
        2
      )
    );
  } else if (themes.length === 0) {
    console.log('没有发现主题。运行 npm run theme:create -- <id> "<显示名称>" 创建第一个。');
  } else {
    console.log(`发现 ${themes.length} 个主题:`);
    for (const theme of themes) {
      const { classPrefix, storagePrefix } = theme.runtime;
      console.log(
        `  - ${theme.id.padEnd(14)} v${theme.version.padEnd(8)} ${theme.displayName.padEnd(26)} ${classPrefix} · ${storagePrefix}`
      );
    }
  }
}
