#!/usr/bin/env node
/**
 * Build every discovered theme (or a subset) and enforce a per-theme bundle
 * budget, so the shared SDK cannot silently bloat every userscript.
 *
 *   npm run build
 *   npm run build -- --theme=apple-ui
 *   npm run build -- --skip-typecheck
 *
 * Budgets come from `theme.json` → `budget`, falling back to DEFAULT_BUDGET.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { findTheme, formatBytes, listThemes, repoRoot, themeArg } from './themes.mjs';

const args = process.argv.slice(2);
const only = themeArg(args);
const skipTypecheck = args.includes('--skip-typecheck');
const runTheme = join(repoRoot, 'scripts', 'run-theme.mjs');

const themes = only ? [findTheme(only)] : listThemes();
if (themes.length === 0) {
  console.error('[build-all] 没有发现任何主题。');
  process.exit(1);
}

function build(theme) {
  const childArgs = [runTheme, 'build', theme.id];
  if (skipTypecheck) childArgs.push('--skip-typecheck');
  const result = spawnSync(process.execPath, childArgs, { cwd: repoRoot, stdio: 'inherit' });
  if (result.error) {
    console.error(`[build-all] ${theme.id}: ${result.error.message}`);
    return 1;
  }
  return result.status ?? 1;
}

/**
 * Validates the built userscript banner against the manifest.
 *
 * The banner is the only contract the userscript manager sees; a stale version
 * or a missing `@updateURL` means users never receive the update.
 */
function verifyBanner(theme, text) {
  const problems = [];
  const field = (key) => {
    const match = new RegExp(`^// @${key}\\s+(.+)$`, 'm').exec(text);
    return match ? match[1].trim() : null;
  };

  if (field('name') !== theme.name) {
    problems.push(`@name 应为 "${theme.name}"，实际 "${field('name')}"`);
  }
  if (field('version') !== theme.version) {
    problems.push(`@version 应为 "${theme.version}"，实际 "${field('version')}"`);
  }
  for (const key of ['namespace', 'description', 'author', 'downloadURL', 'updateURL', 'match']) {
    if (!field(key)) problems.push(`缺少 @${key}`);
  }
  if (!/^\/\/ @run-at\s+document-start$/m.test(text)) {
    problems.push('@run-at 必须是 document-start（零 FOUC 依赖它）');
  }
  const update = field('updateURL');
  if (update && theme.manifest.userscript?.rawBase && !update.startsWith(theme.manifest.userscript.rawBase)) {
    problems.push(`@updateURL "${update}" 不在 rawBase "${theme.manifest.userscript.rawBase}" 之下`);
  }
  if (update && !update.endsWith(`/themes/${theme.id}/${theme.dist.replace(/^\.?\//, '')}`)) {
    problems.push(`@updateURL "${update}" 的路径与 theme.json 的 dist 不一致`);
  }
  return problems;
}

const results = [];
let failed = false;

for (const theme of themes) {
  console.log(`\n[build-all] ▶ ${theme.id} v${theme.version}`);
  const status = build(theme);
  if (status !== 0) {
    failed = true;
    results.push({ theme: theme.id, status: 'BUILD FAILED' });
    continue;
  }

  const distPath = resolve(theme.root, theme.dist);
  if (!existsSync(distPath)) {
    failed = true;
    results.push({ theme: theme.id, status: `MISSING ${theme.dist}` });
    continue;
  }

  const buffer = readFileSync(distPath);
  const raw = statSync(distPath).size;
  const gzip = gzipSync(buffer).length;
  const overBudget = raw > theme.budget.raw || gzip > theme.budget.gzip;
  const bannerProblems = verifyBanner(theme, buffer.toString('utf8').slice(0, 6000));

  if (overBudget) failed = true;
  if (bannerProblems.length > 0) failed = true;

  results.push({
    theme: theme.id,
    status: overBudget ? 'OVER BUDGET' : bannerProblems.length ? 'BAD BANNER' : 'ok',
    file: basename(distPath),
    raw,
    gzip,
    budget: theme.budget,
    problems: bannerProblems,
  });
}

console.log('\n[build-all] 构建汇总');
console.log(
  `  ${'theme'.padEnd(14)} ${'status'.padEnd(12)} ${'raw'.padStart(10)} / budget   ${'gzip'.padStart(9)} / budget`
);
for (const item of results) {
  if (!item.raw) {
    console.log(`  ${item.theme.padEnd(14)} ${item.status}`);
    continue;
  }
  console.log(
    `  ${item.theme.padEnd(14)} ${item.status.padEnd(12)} ${formatBytes(item.raw).padStart(10)} / ${formatBytes(item.budget.raw).padEnd(9)} ${formatBytes(item.gzip).padStart(9)} / ${formatBytes(item.budget.gzip)}`
  );
  for (const problem of item.problems) {
    console.log(`      ✗ ${problem}`);
  }
}

process.exit(failed ? 1 : 0);
