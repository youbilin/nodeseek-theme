#!/usr/bin/env node
/**
 * Scaffold a new theme from templates/theme.
 *
 *   npm run theme:create -- aurora "Aurora Glass"
 *   npm run theme:create -- ledger "NodeSeek Ledger" --light=#f4f2ed --dark=#0a0c0a
 *   npm run theme:create -- aurora "Aurora Glass" --dry-run
 *   npm run theme:create -- aurora "Aurora Glass" --quiet
 *
 * Only `themes/<id>/` is written. The registry, build, typecheck, CI and the
 * dev tools discover it automatically through `themes/<id>/theme.json`.
 *
 * The script refuses to produce a theme that would fail `npm run check` on day
 * one: duplicate id, a class prefix / mount id / storage namespace another
 * theme already owns, an invalid name/colour, or a leftover `{{PLACEHOLDER}}`.
 */
import { cpSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { listThemes, repoRoot, themesRoot } from './themes.mjs';

const DEFAULT_LIGHT_BG = '#f5f5f7';
const DEFAULT_DARK_BG = '#0e0e10';
const DEFAULT_AUTHOR = 'youbilin';

function parseCli(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const eq = arg.indexOf('=');
    if (eq !== -1) {
      flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      continue;
    }
    const key = arg.slice(2);
    if (key === 'quiet' || key === 'dry-run' || key === 'help') {
      flags[key] = true;
      continue;
    }
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      flags[key] = next;
      i += 1;
    } else {
      flags[key] = true;
    }
  }
  return { flags, positional };
}

const { flags, positional } = parseCli(process.argv.slice(2));
const [rawId, ...nameParts] = positional;
const quiet = Boolean(flags.quiet);
const dryRun = Boolean(flags['dry-run']);

if (flags.help || !rawId) {
  console.error(
    '用法: npm run theme:create -- <theme-id> ["显示名称"] [--light=#hex] [--dark=#hex] [--author=name] [--description="..."] [--dry-run]'
  );
  console.error('示例: npm run theme:create -- ledger "NodeSeek Ledger" --light=#f4f2ed --dark=#0a0c0a');
  process.exit(flags.help ? 0 : 1);
}

const id = rawId.trim().toLowerCase();
if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id)) {
  console.error(`[create-theme] 非法主题 id "${rawId}"。只允许小写字母、数字和单个连字符，且以字母开头。`);
  process.exit(1);
}

const displayName = (
  nameParts.join(' ') || id.replace(/(^|-)([a-z])/g, (_, __, c) => ` ${c.toUpperCase()}`)
).trim();

if (displayName.length > 48) {
  console.error(`[create-theme] 显示名称过长（${displayName.length} > 48），油猴脚本名会被截断。`);
  process.exit(1);
}
if (/[\n\r"]/.test(displayName)) {
  console.error('[create-theme] 显示名称不能包含换行或双引号，会被写进 theme.json。');
  process.exit(1);
}

const lightBg = typeof flags.light === 'string' ? flags.light.trim() : DEFAULT_LIGHT_BG;
const darkBg = typeof flags.dark === 'string' ? flags.dark.trim() : DEFAULT_DARK_BG;
const author = typeof flags.author === 'string' && flags.author.trim() ? flags.author.trim() : DEFAULT_AUTHOR;
const description =
  typeof flags.description === 'string' && flags.description.trim()
    ? flags.description.trim()
    : `${displayName} — a NodeSeek userscript theme built on the shared theme SDK.`;

for (const [label, value] of [
  ['--light', lightBg],
  ['--dark', darkBg],
]) {
  if (!/^#[0-9a-f]{3,8}$/i.test(value)) {
    console.error(`[create-theme] ${label} "${value}" 不是合法的十六进制色值（如 #f5f5f7）。`);
    process.exit(1);
  }
}

for (const [label, value] of [
  ['--author', author],
  ['--description', description],
]) {
  if (/[\n\r"]/.test(value)) {
    console.error(`[create-theme] ${label} 不能包含换行或双引号。`);
    process.exit(1);
  }
}

const target = join(themesRoot, id);
const template = join(repoRoot, 'templates', 'theme');

if (existsSync(target)) {
  console.error(`[create-theme] 目录已存在: ${relative(repoRoot, target)}`);
  process.exit(1);
}
if (!existsSync(template)) {
  console.error('[create-theme] 缺少模板目录 templates/theme。');
  process.exit(1);
}

const classPrefix = `ns-${id}`;
const mountId = `${classPrefix}-mount`;
const storagePrefix = `ns_${id.replace(/-/g, '_')}`;
const scriptName = `nodeseek-${id}`;

const existing = listThemes();
const takeovers = [];
for (const theme of existing) {
  for (const [field, value] of [
    ['classPrefix', classPrefix],
    ['mountId', mountId],
    ['storagePrefix', storagePrefix],
  ]) {
    if (theme.runtime[field] === value) takeovers.push(`${field} 已被 ${theme.id} 使用`);
  }
  if (theme.name === scriptName) takeovers.push(`脚本名 ${scriptName} 已被 ${theme.id} 使用`);
}
if (takeovers.length > 0) {
  console.error(`[create-theme] 主题 id "${id}" 与现有主题冲突：${takeovers.join('；')}`);
  process.exit(1);
}

const replacements = {
  '{{THEME_ID}}': id,
  '{{SCRIPT_NAME}}': scriptName,
  '{{DISPLAY_NAME}}': displayName,
  '{{CLASS_PREFIX}}': classPrefix,
  '{{MOUNT_ID}}': mountId,
  '{{STORAGE_PREFIX}}': storagePrefix,
  '{{LIGHT_BG}}': lightBg,
  '{{DARK_BG}}': darkBg,
  '{{AUTHOR}}': author,
  '{{DESCRIPTION}}': description,
};

function transform(source) {
  let output = source;
  for (const [token, value] of Object.entries(replacements)) {
    output = output.split(token).join(value);
  }
  return output;
}

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

if (dryRun) {
  const previewFiles = walk(template).map((file) => `themes/${id}/${relative(template, file).replace(/\\/g, '/')}`);
  if (!quiet) {
    console.log(`[create-theme] dry-run: 将创建 themes/${id} (${displayName})`);
    console.log(`  scriptName     ${scriptName}`);
    console.log(`  classPrefix    ${classPrefix}`);
    console.log(`  mountId        ${mountId}`);
    console.log(`  storagePrefix  ${storagePrefix}`);
    console.log(`  colors         light ${lightBg} / dark ${darkBg}`);
    console.log(`  files (${previewFiles.length}):`);
    for (const file of previewFiles) console.log(`    - ${file}`);
  }
  process.exit(0);
}

cpSync(template, target, { recursive: true });

const leftovers = [];
for (const file of walk(target)) {
  if (statSync(file).size === 0) continue;
  const output = transform(readFileSync(file, 'utf8'));
  const remaining = output.match(/\{\{[A-Z0-9_]+\}\}/g);
  if (remaining) leftovers.push(`${relative(target, file)}: ${[...new Set(remaining)].join(', ')}`);
  writeFileSync(file, output, 'utf8');
}

if (leftovers.length > 0) {
  console.error('[create-theme] 模板里有未替换的占位符，生成结果不可用：');
  for (const line of leftovers) console.error(`  - ${line}`);
  process.exit(1);
}

// Validate the generated manifest before declaring success.
try {
  const manifest = JSON.parse(readFileSync(join(target, 'theme.json'), 'utf8'));
  if (manifest.id !== id) throw new Error(`theme.json id 仍是 "${manifest.id}"`);
  if (manifest.name !== scriptName) throw new Error(`theme.json name 仍是 "${manifest.name}"`);
  if (manifest.runtime.classPrefix !== classPrefix) {
    throw new Error(`theme.json runtime.classPrefix 仍是 "${manifest.runtime.classPrefix}"`);
  }
  if (manifest.runtime.colors.light !== lightBg || manifest.runtime.colors.dark !== darkBg) {
    throw new Error('theme.json runtime.colors 未正确写入');
  }
  if (!existsSync(join(target, manifest.entry))) throw new Error(`entry 不存在: ${manifest.entry}`);
} catch (error) {
  console.error(`[create-theme] 生成的 theme.json 无效: ${error.message}`);
  process.exit(1);
}

if (!quiet) {
  console.log(`\n[create-theme] 已创建 themes/${id}  (${displayName})`);
  console.log(`  scriptName     ${scriptName}`);
  console.log(`  classPrefix    ${classPrefix}`);
  console.log(`  mountId        ${mountId}`);
  console.log(`  storagePrefix  ${storagePrefix}`);
  console.log(`  colors         light ${lightBg} / dark ${darkBg}`);
  console.log('\n下一步:');
  console.log(`  1. 实现界面: themes/${id}/src/App.tsx`);
  console.log(`  2. 本地调试: npm run dev -- --theme=${id}`);
  console.log(`  3. 契约检查: npm run check`);
  console.log(`  4. 类型检查: npm run typecheck -- --theme=${id}`);
  console.log(`  5. 构建产物: npm run build -- --theme=${id}`);
  console.log(`  6. 真机巡检: npm run dev:sweep -- --theme=${id}`);
  console.log('\n提示: 身份全部来自 theme.json，无需修改 shared 或 vite.config.ts。');
}
