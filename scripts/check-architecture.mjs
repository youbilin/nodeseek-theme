#!/usr/bin/env node
/* ==========================================================================
   Architecture contract checks (no browser, runs in CI)

     node scripts/check-architecture.mjs

   Rules:
     1. `shared/` never imports from `themes/`
     2. `shared/` never hardcodes a theme's classPrefix / mountId / storagePrefix
     3. every theme.json has unique identity fields, semver version, one origin
     4. a theme directory name equals its manifest id
     5. `main.tsx` configures the runtime + storage namespace before bootstrap
     6. no shared/theme/template file exceeds MAX_LINES
     7. CSS is brace-balanced; `ns-` classes stay inside their theme's prefix,
        and selectors are anchored to the theme root
     8. `vite.config.ts` stays a thin wrapper over build/theme-vite.ts
     9. templates/theme only uses known placeholders and substitutes to valid JSON

   Everything is returned as one report so a single run explains every
   violation instead of failing on the first one.
   ========================================================================== */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listThemes, repoRoot, themesRoot } from './themes.mjs';

export const MAX_LINES = 1000;

/** Placeholders `scripts/create-theme.mjs` knows how to substitute. */
export const TEMPLATE_TOKENS = [
  'THEME_ID',
  'SCRIPT_NAME',
  'DISPLAY_NAME',
  'CLASS_PREFIX',
  'MOUNT_ID',
  'STORAGE_PREFIX',
  'LIGHT_BG',
  'DARK_BG',
  'AUTHOR',
  'DESCRIPTION',
];

const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.css'];
const SKIP_DIRECTORIES = new Set(['node_modules', 'dist', '.git']);

/**
 * `ns-*` is the SDK's shared class vocabulary: `ns-btn`, `ns-modal-card` and
 * friends are rendered by the shared renderers and by every theme, so they are
 * legitimately reused across themes. What must stay per-theme is the *state*
 * layer (`ns-apple-active` on <html>), the mount id and the storage prefix,
 * because those two themes could otherwise read and style each other's state.
 */
export const SHARED_CLASS_PATTERN = /^ns-[a-z]/;

export function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (SKIP_DIRECTORIES.has(entry.name) || entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

export function sourceFiles(root, ext = SOURCE_EXTENSIONS) {
  return walk(root).filter((file) => ext.some((e) => file.endsWith(e)));
}

/** Repo-relative path with forward slashes, stable on Windows and POSIX. */
export function posixPath(file) {
  return relative(repoRoot, file).replace(/\\/g, '/');
}

export function countLines(file) {
  const text = readFileSync(file, 'utf8');
  if (text === '') return 0;
  return text.split(/\r?\n/).length - (text.endsWith('\n') ? 1 : 0);
}

export function checkBraces(text) {
  const open = (text.match(/\{/g) || []).length;
  const close = (text.match(/\}/g) || []).length;
  return { open, close, balanced: open === close };
}

/**
 * Minimal CSS selector extractor.
 *
 * Walks the stylesheet with a brace stack so declaration bodies, at-rule
 * preludes (`@media`) and keyframe steps (`50%`) are never mistaken for
 * selectors. Nested blocks inside `@media` / `@supports` are still visited,
 * because that is where the responsive overrides live.
 */
export function cssSelectors(text) {
  const source = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [];
  const stack = [];
  let buffer = '';
  let inDeclarations = false;

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '{') {
      const prelude = buffer.trim();
      buffer = '';
      const isKeyframes = /^@(?:-[a-z]+-)?keyframes\b/i.test(prelude);
      const isFontFace = /^@font-face\b/i.test(prelude);
      const isAtRule = prelude.startsWith('@');
      if (isKeyframes) {
        stack.push({ kind: 'skip' });
        inDeclarations = true;
        continue;
      }
      if (isAtRule) {
        stack.push({ kind: isFontFace ? 'decl' : 'at' });
        inDeclarations = isFontFace;
        continue;
      }
      if (inDeclarations) {
        stack.push({ kind: 'decl' });
        continue;
      }
      if (prelude) selectors.push(prelude);
      stack.push({ kind: 'rule' });
      inDeclarations = true;
      continue;
    }
    if (ch === '}') {
      const closed = stack.pop();
      buffer = '';
      if (closed && (closed.kind === 'rule' || closed.kind === 'skip')) inDeclarations = false;
      const parent = stack[stack.length - 1];
      inDeclarations = Boolean(
        parent === undefined ? false : parent.kind === 'decl' || parent.kind === 'rule' || parent.kind === 'skip'
      );
      continue;
    }
    if (ch === ';' && (stack.length === 0 || stack[stack.length - 1]?.kind === 'at')) {
      buffer = '';
      continue;
    }
    if (!inDeclarations) buffer += ch;
  }

  return selectors.map((selector) => selector.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** Splits a selector list on top-level commas only (`:where(a, b)` stays whole). */
export function splitSelectorList(selector) {
  const parts = [];
  let depth = 0;
  let buffer = '';
  for (const ch of selector) {
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      parts.push(buffer.trim());
      buffer = '';
      continue;
    }
    buffer += ch;
  }
  if (buffer.trim()) parts.push(buffer.trim());
  return parts.filter(Boolean);
}

function checkSharedBoundary(sharedFiles, themes, fail) {
  const identities = [];
  for (const theme of themes) {
    for (const key of ['classPrefix', 'mountId', 'storagePrefix']) {
      const value = theme.runtime[key];
      if (typeof value === 'string' && value) identities.push({ theme: theme.id, key, value });
    }
  }

  for (const file of sharedFiles) {
    const rel = posixPath(file);
    const text = readFileSync(file, 'utf8');
    if (/from\s+['"][^'"]*themes\//.test(text) || /@ns-theme\//.test(text)) {
      fail(`${rel} 从 shared 引用了主题代码`);
    }
    for (const identity of identities) {
      if (text.includes(identity.value)) {
        fail(`${rel} 硬编码了 ${identity.theme} 的 ${identity.key} (${identity.value})；改由 getThemeRuntime() 解析`);
      }
    }
    // A leftover literal namespace means a service bypasses configureStorageNamespace().
    if (/['"]ns_(apple|board|tg)['"]/.test(text)) {
      fail(`${rel} 硬编码了主题存储命名空间；改用 getStorageNamespace()`);
    }
  }
}

function checkManifests(themes, fail) {
  const seen = new Map();

  for (const theme of themes) {
    for (const key of ['classPrefix', 'mountId', 'storagePrefix']) {
      const value = theme.runtime[key];
      if (seen.has(value)) {
        fail(`${theme.id}: runtime.${key} "${value}" 与 ${seen.get(value)} 冲突`);
      }
      seen.set(value, theme.id);
    }

    if (theme.manifest.id !== theme.dir) {
      fail(`${theme.id}: 目录名 "${theme.dir}" 与 theme.json 的 id "${theme.manifest.id}" 不一致`);
    }
    if (!/^\d+\.\d+\.\d+/.test(String(theme.manifest.version || ''))) {
      fail(`${theme.id}: version "${theme.manifest.version}" 不是 semver`);
    }
    if (!String(theme.manifest.name || '').startsWith('nodeseek-')) {
      fail(`${theme.id}: 油猴脚本名必须以 "nodeseek-" 开头，当前 "${theme.manifest.name}"`);
    }
    const origins = theme.manifest.userscript?.origins;
    if (origins !== undefined && (!Array.isArray(origins) || origins.length === 0)) {
      fail(`${theme.id}: userscript.origins 为空，@match 会退化成默认值`);
    }
    if (!theme.manifest.userscript?.rawBase) {
      fail(`${theme.id}: userscript.rawBase 缺失，@updateURL 无法生成`);
    }
    for (const key of ['light', 'dark']) {
      const color = theme.runtime.colors?.[key];
      if (!/^#[0-9a-f]{3,8}$/i.test(String(color || ''))) {
        fail(`${theme.id}: runtime.colors.${key} "${color}" 不是十六进制色值（零 FOUC 底色）`);
      }
    }
    if (!theme.manifest.displayName) {
      fail(`${theme.id}: displayName 缺失`);
    }
  }
}

/**
 * Orphan-class detection.
 *
 * Catches the copy-paste failure this repo actually shipped: `themes/tg` used
 * `wb-cockpit-footer` / `wb-footer-row` in JSX while its stylesheets defined
 * neither, so that footer rendered completely unstyled. A class a theme
 * renders but never styles is either dead markup or a missing rule.
 *
 * Only `ns-` and per-theme-prefixed classes are considered; framework/utility
 * classes and cross-theme shared vocabulary are excluded.
 */
function collectDeclaredClasses(theme) {
  const declared = new Set();
  for (const file of [
    ...sourceFiles(theme.root, ['.css']),
    ...sourceFiles(join(repoRoot, 'shared', 'styles'), ['.css']),
  ]) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/\.([a-z][a-z0-9]*(?:-[a-z0-9]+)*)/g)) {
      declared.add(match[1]);
    }
  }
  return declared;
}

function checkOrphanClasses(theme, themes, warnings) {
  const declared = collectDeclaredClasses(theme);
  const prefixes = theme.runtime.classPrefix;
  const foreignPrefixes = themes.filter((o) => o.id !== theme.id).map((o) => o.runtime.classPrefix);

  const used = new Map();
  for (const file of sourceFiles(theme.root, ['.ts', '.tsx'])) {
    const rel = relative(theme.root, file).replace(/\\/g, '/');
    if (rel === 'src/main.tsx') continue;
    const text = readFileSync(file, 'utf8');
    // Only class positions: `class`/`className` values, template literals that
    // build a class list, and `classList` arguments. A bare `ns-*` string is
    // usually an element id (`<label for="ns-transfer-uid">`), which must not be
    // reported as an unstyled class.
    const classZones = [
      ...text.matchAll(/(?:class|className)\s*=\s*(?:["'`]([^"'`]*)["'`]|\{([^}]*)\})/g),
      ...text.matchAll(/classList\.(?:add|remove|toggle)\(([^)]*)\)/g),
      ...text.matchAll(/className\s*=\s*\{([^}]*)\}/g),
    ];
    for (const zone of classZones) {
      const chunk = zone.slice(1).filter(Boolean).join(' ');
      for (const match of chunk.matchAll(/(?<![-\w.@/])ns-[a-z][a-z0-9]*(?:-[a-z0-9]+)*/g)) {
        const cls = match[0];
        if (!used.has(cls)) used.set(cls, new Set());
        used.get(cls).add(rel);
      }
    }
  }

  const orphans = [...used.entries()].filter(([cls]) => {
    if (declared.has(cls)) return false;
    // Another theme's identity prefix here is a copy-paste bug, not an orphan.
    if (foreignPrefixes.some((p) => cls.startsWith(`${p}-`))) return false;
    if (cls === prefixes) return false;
    // Shared vocabulary is styleable by any theme but not required to be.
    return /^ns-/.test(cls) && !cls.startsWith(`${prefixes}-`);
  });

  for (const [cls, files] of orphans) {
    warnings.push(
      `${theme.id}: 类名 .${cls} 在 ${[...files].slice(0, 2).join(', ')} 使用，但该主题样式表中没有定义（可能是复制残留或缺少样式）`
    );
  }
}

/**
 * Dead-component detection.
 *
 * A component file no other file imports and no route renders is copy-paste
 * residue: it still compiles, still ships, and silently rots. `themes/tg` had
 * exactly that with a `SiteFooter` copied from modern-board — it referenced
 * `wb-*` classes tg never defined, so had it ever been mounted it would have
 * rendered unstyled.
 */
function checkDeadComponents(theme, warnings) {
  const componentDir = join(theme.root, 'src');
  const files = sourceFiles(componentDir, ['.tsx']);
  const allSources = sourceFiles(theme.root, ['.ts', '.tsx']).map((file) => ({
    file,
    text: readFileSync(file, 'utf8'),
  }));

  for (const target of files) {
    const rel = relative(theme.root, target).replace(/\\/g, '/');
    const name = rel.split('/').pop().replace(/\.tsx$/, '');
    // main.tsx / App.tsx are entry points, never imported by siblings.
    if (rel === 'src/main.tsx' || rel === 'src/App.tsx') continue;

    const referenced = allSources.some(({ file, text }) => {
      if (file === target) return false;
      const dir = relative(dirname(file), dirname(target)).replace(/\\/g, '/');
      const spec = dir === '' || dir === '.' ? `./${name}` : `${dir.startsWith('.') ? dir : `./${dir}`}/${name}`;
      return (
        text.includes(`from '${spec}'`) ||
        text.includes(`from "${spec}"`) ||
        new RegExp(`<${name}[\\s/>]`).test(text)
      );
    });

    if (!referenced) {
      warnings.push(`${theme.id}/${rel} 没有被任何文件引用（复制残留的孤立组件，建议删除）`);
    }
  }
}

function checkTsconfig(theme, fail) {
  const tsconfigPath = join(theme.root, 'tsconfig.json');
  if (!existsSync(tsconfigPath)) {
    fail(`${theme.id}: 缺少 tsconfig.json`);
    return;
  }
  try {
    const parsed = JSON.parse(readFileSync(tsconfigPath, 'utf8'));
    const extendsBase = parsed.extends === '../../tsconfig.theme.base.json';
    const hasAlias = Boolean(parsed.compilerOptions?.paths?.['@ns-shared/*']);
    if (!extendsBase && !hasAlias) {
      fail(`${theme.id}/tsconfig.json 应继承 ../../tsconfig.theme.base.json 或配置 @ns-shared/* 路径映射`);
    }
  } catch (error) {
    fail(`${theme.id}/tsconfig.json 不是合法 JSON: ${error.message}`);
  }
}

function checkViteWrapper(theme, fail) {
  const configPath = join(theme.root, 'vite.config.ts');
  if (!existsSync(configPath)) {
    fail(`${theme.id}: 缺少 vite.config.ts`);
    return;
  }
  const text = readFileSync(configPath, 'utf8');
  const wrapper =
    text.includes('createThemeViteConfig') &&
    text.includes("from '../../build/theme-vite'") &&
    text.trim().split('\n').length <= 12;
  if (!wrapper) {
    fail(
      `${theme.id}/vite.config.ts 必须是与 build/theme-vite.ts 联动的三行 wrapper；主题元数据属于 theme.json，不要在这里重复`
    );
    return;
  }
  for (const literal of ['version:', 'description:', 'updateURL', 'fileName', 'classPrefix']) {
    if (text.includes(literal)) {
      fail(`${theme.id}/vite.config.ts 内联了 "${literal}"，与 theme.json 形成第二处真相`);
    }
  }
}

function checkThemeSources(theme, themes, fail, warnings) {
  const prefix = theme.runtime.classPrefix;
  const files = sourceFiles(theme.root);
  const prefixPattern = new RegExp(`\\.${prefix}-|#${prefix}-|html\\.${prefix}-`);
  const foreignPrefixes = themes
    .filter((other) => other.id !== theme.id)
    .map((other) => other.runtime.classPrefix);

  for (const file of files) {
    const rel = relative(theme.root, file).replace(/\\/g, '/');
    const text = readFileSync(file, 'utf8');

    for (const other of themes) {
      if (other.id === theme.id) continue;
      for (const key of ['classPrefix', 'mountId', 'storagePrefix']) {
        const value = other.runtime[key];
        if (value && text.includes(value)) {
          fail(`${theme.id}/${rel} 硬编码了 ${other.id} 的 ${key} (${value})`);
        }
      }
    }

    // Class-name rule for non-CSS sources: a theme may use the shared `ns-`
    // vocabulary freely, but it must never name another theme's *state* layer
    // (`ns-apple-active` etc.) — that is checked against every other theme's
    // classPrefix above. Only off-vocabulary literals (`ld-`, `wb-`) are stale.
    if (!file.endsWith('.css')) {
      const stale = new Set();
      for (const match of text.matchAll(/(?<![-\w.])(?:ld|wb|tg|apple|board)-[a-z][a-z0-9]*(?:-[a-z0-9]+)*/g)) {
        const cls = match[0];
        if (cls.startsWith(`${prefix}-`)) continue;
        stale.add(cls);
      }
      if (stale.size > 0) {
        warnings.push(
          `${theme.id}/${rel} 有 ${stale.size} 个非 ns- 词汇的类名字面量: ${[...stale].slice(0, 4).join(', ')}`
        );
      }
    }

    if (file.endsWith('.css')) {
      const braces = checkBraces(text);
      if (!braces.balanced) {
        fail(`${theme.id}/${rel} CSS 括号不平衡 (${braces.open} / ${braces.close})`);
      }

      const foreignState = new Set();
      const unanchored = new Set();

      for (const selector of cssSelectors(text)) {
        for (const part of splitSelectorList(selector)) {
          // Anchoring: a rule either targets the theme's own mount/root, or the
          // html-level state class this theme owns. Anything else leaks into the
          // native NodeSeek page, which is the one failure a themed userscript
          // cannot afford.
          const anchored =
            prefixPattern.test(part) ||
            part.includes(`#${theme.runtime.rootId}`) ||
            part.includes(`#${theme.runtime.mountId}`) ||
            part.includes(`[data-ns-theme-root]`);
          if (!anchored) unanchored.add(part.slice(0, 70));

          // A selector may only use another theme's *identity* prefix
          // (ns-apple / ns-board / ns-tg), never its own shared vocabulary.
          for (const match of part.matchAll(/\.([a-z][a-z0-9]*(?:-[a-z0-9]+)*)/g)) {
            const cls = match[1];
            const otherTheme = foreignPrefixes.find((other) => cls.startsWith(`${other}-`));
            if (otherTheme && !cls.startsWith(`${prefix}-`)) foreignState.add(cls);
          }
        }
      }

      if (foreignState.size > 0) {
        fail(
          `${theme.id}/${rel} 命中了其他主题的命名空间: ${[...foreignState].slice(0, 4).join(', ')}`
        );
      }

      const leakedGlobal = [...unanchored].filter(
        (sel) =>
          !/^(?::root\b|html(?:\[|\.)|::view-transition|body\.(?:dark|light)-layout)/.test(sel) &&
          !rel.endsWith('/tokens.css') &&
          !rel.endsWith('/tier3.css') &&
          !rel.endsWith('/overlays.css') &&
          !rel.endsWith('/shell.css') &&
          !rel.endsWith('/workbench.css') &&
          !rel.endsWith('/tg.css')
      );
      if (leakedGlobal.length > 0) {
        warnings.push(
          `${theme.id}/${rel} 有 ${leakedGlobal.length} 条未锚定到主题前缀的选择器: ${leakedGlobal.slice(0, 3).join(', ')}`
        );
      }
    }

    if (rel === 'src/main.tsx') {
      const usesUnifiedBoot = text.includes('mountNodeSeekTheme(');
      if (!usesUnifiedBoot) {
        const configureRuntime = text.indexOf('configureThemeRuntime(');
        const configureStorage = text.indexOf('configureStorageNamespace(');
        const bootstrap = text.indexOf('bootstrapNodeSeekTheme(');
        if (configureRuntime === -1) {
          fail(`${theme.id}/src/main.tsx 必须调用 mountNodeSeekTheme() 或 configureThemeRuntime()`);
        }
        if (configureStorage === -1) {
          fail(`${theme.id}/src/main.tsx 必须调用 mountNodeSeekTheme() 或 configureStorageNamespace()`);
        }
        if (bootstrap === -1) {
          fail(`${theme.id}/src/main.tsx 必须调用 mountNodeSeekTheme() 或 bootstrapNodeSeekTheme()`);
        }
        if (
          bootstrap !== -1 &&
          (configureRuntime === -1 || configureRuntime > bootstrap || configureStorage > bootstrap)
        ) {
          fail(`${theme.id}/src/main.tsx 必须先 configureThemeRuntime + configureStorageNamespace 再 bootstrap`);
        }
      }
      if (/classPrefix:\s*['"`]/.test(text)) {
        fail(`${theme.id}/src/main.tsx 硬编码了 classPrefix；身份必须来自 theme.json`);
      }
      if (!text.includes('../theme.json')) {
        fail(`${theme.id}/src/main.tsx 必须 import manifest from '../theme.json'，否则 theme.json 不是真相源`);
      }
    }

    const lines = countLines(file);
    if (lines > MAX_LINES) {
      warnings.push(`${posixPath(file)} 共 ${lines} 行，超过 ${MAX_LINES} 行建议上限（主题组件可拆分）`);
    }
  }
}

function checkTemplate(fail, warnings) {
  const templateRoot = join(repoRoot, 'templates', 'theme');
  const files = walk(templateRoot);
  if (files.length === 0) {
    fail('templates/theme 不存在或为空，create-theme 无法工作');
    return;
  }

  const allowed = new Set(TEMPLATE_TOKENS);
  for (const file of files) {
    const rel = relative(templateRoot, file).replace(/\\/g, '/');
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/\{\{([A-Z0-9_]+)\}\}/g)) {
      if (!allowed.has(match[1])) {
        fail(`templates/theme/${rel} 使用了未知占位符 {{${match[1]}}}`);
      }
    }
    if (file.endsWith('.json')) {
      try {
        JSON.parse(text.replace(/\{\{[A-Z0-9_]+\}\}/g, 'placeholder'));
      } catch (error) {
        fail(`templates/theme/${rel} 替换占位符后不是合法 JSON: ${error.message}`);
      }
    }
    if (file.endsWith('.css')) {
      const braces = checkBraces(text);
      if (!braces.balanced) {
        fail(`templates/theme/${rel} CSS 括号不平衡 (${braces.open} / ${braces.close})`);
      }
    }
  }

  const required = ['theme.json', 'README.md', 'vite.config.ts', 'tsconfig.json', 'src/main.tsx', 'src/App.tsx'];
  const present = new Set(files.map((file) => relative(templateRoot, file).replace(/\\/g, '/')));
  for (const file of required) {
    if (!present.has(file)) fail(`templates/theme 缺少 ${file}`);
  }

  if (present.has('src/main.tsx')) {
    const mainText = readFileSync(join(templateRoot, 'src', 'main.tsx'), 'utf8');
    if (!mainText.includes('../theme.json')) {
      fail('templates/theme/src/main.tsx 缺少 ../theme.json');
    }
    const hasUnified = mainText.includes('mountNodeSeekTheme');
    const hasLegacy =
      mainText.includes('configureThemeRuntime') &&
      mainText.includes('configureStorageNamespace') &&
      mainText.includes('bootstrapNodeSeekTheme');
    if (!hasUnified && !hasLegacy) {
      fail('templates/theme/src/main.tsx 必须调用 mountNodeSeekTheme() 或标准三步引导');
    }
  }
  if (present.has('vite.config.ts')) {
    const viteText = readFileSync(join(templateRoot, 'vite.config.ts'), 'utf8');
    if (!viteText.includes('createThemeViteConfig')) {
      fail('templates/theme/vite.config.ts 未使用 createThemeViteConfig');
    }
  }

  const appEntry = join(templateRoot, 'src', 'App.tsx');
  if (present.has('src/App.tsx')) {
    const appText = readFileSync(appEntry, 'utf8');
    for (const marker of ['data-ns-theme-root', 'data-ns-scroller']) {
      if (!appText.includes(marker)) {
        warnings.push(`templates/theme/src/App.tsx 未标记 ${marker}，共享滚动/焦点 hook 会退化`);
      }
    }
  }
}

export function runChecks() {
  const failures = [];
  const warnings = [];
  const fail = (message) => failures.push(message);

  const sharedFiles = sourceFiles(join(repoRoot, 'shared'));
  const themes = listThemes();

  if (themes.length === 0) fail('themes/ 下没有任何带 theme.json 的主题');

  checkSharedBoundary(sharedFiles, themes, fail);
  checkManifests(themes, fail);
  for (const theme of themes) {
    checkTsconfig(theme, fail);
    checkViteWrapper(theme, fail);
    checkThemeSources(theme, themes, fail, warnings);
    checkOrphanClasses(theme, themes, warnings);
    checkDeadComponents(theme, warnings);
  }
  checkTemplate(fail, warnings);

  for (const file of sharedFiles) {
    const lines = countLines(file);
    if (lines > MAX_LINES) fail(`${posixPath(file)} 共 ${lines} 行，超过 ${MAX_LINES} 行上限`);
  }

  return {
    themes: themes.map((theme) => theme.id),
    filesChecked:
      themes.reduce((n, theme) => n + sourceFiles(theme.root).length, 0) +
      sharedFiles.length +
      walk(join(repoRoot, 'templates', 'theme')).length,
    failures,
    warnings,
  };
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (invokedDirectly) {
  const report = runChecks();
  console.log(JSON.stringify(report, null, 2));
  if (report.failures.length > 0) {
    console.error(`\n[check-architecture] ${report.failures.length} 项失败`);
    process.exit(1);
  }
  console.log(`\n[check-architecture] 全部通过 (${report.filesChecked} 个文件)`);
  if (report.warnings.length > 0) {
    console.log(`[check-architecture] ${report.warnings.length} 条提示（不阻塞）`);
  }
}
