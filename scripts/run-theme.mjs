#!/usr/bin/env node
/**
 * Task runner for one theme.
 *
 *   node scripts/run-theme.mjs <typecheck|build|dev> <theme-id>
 *
 * Calls the locally installed TypeScript / Vite binaries through `node` instead
 * of shelling out through npm, so it behaves identically on Windows and POSIX
 * (and works in CI without a shell wrapper).
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { findTheme, listThemes, repoRoot, themeArg } from './themes.mjs';

const [, , task, positionalId] = process.argv;
const skipTypecheck = process.argv.includes('--skip-typecheck');

if (!task) {
  console.error('用法: node scripts/run-theme.mjs <typecheck|build|dev> [theme-id]');
  process.exit(1);
}

let themeId = positionalId && !positionalId.startsWith('--') ? positionalId : themeArg();
if (!themeId) {
  const first = listThemes()[0];
  if (!first) {
    console.error('[run-theme] 没有发现任何主题。');
    process.exit(1);
  }
  themeId = first.id;
  console.log(`[run-theme] 未指定主题，使用 ${themeId}`);
}

const theme = findTheme(themeId);

const tscBin = join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
const viteBin = join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const tsconfig = join(theme.root, 'tsconfig.json');
const viteConfig = join(theme.root, 'vite.config.ts');

if (!existsSync(tscBin)) {
  console.error('[run-theme] 找不到本地 typescript，请先运行 npm install');
  process.exit(1);
}
if ((task === 'build' || task === 'dev') && !existsSync(viteBin)) {
  console.error('[run-theme] 找不到本地 vite，请先运行 npm install');
  process.exit(1);
}
if (!existsSync(viteConfig)) {
  console.error(`[run-theme] ${theme.id} 缺少 vite.config.ts（应为 3 行 createThemeViteConfig wrapper）`);
  process.exit(1);
}

function run(label, args) {
  const started = Date.now();
  const result = spawnSync(process.execPath, args, { cwd: repoRoot, stdio: 'inherit' });
  const ms = Date.now() - started;
  if (result.error) {
    console.error(`[run-theme] ${theme.id} ${label} 启动失败: ${result.error.message}`);
    return 1;
  }
  const status = result.status ?? 1;
  console.log(`[run-theme] ${theme.id} ${label} ${status === 0 ? 'ok' : 'FAILED'} (${ms}ms)`);
  return status;
}

const shouldTypecheck = task === 'typecheck' || (task === 'build' && !skipTypecheck);

if (shouldTypecheck) {
  const status = run('typecheck', [tscBin, '-p', tsconfig, '--noEmit']);
  if (status !== 0) process.exit(status);
}

if (task === 'build') {
  process.exit(run('build', [viteBin, 'build', '--config', viteConfig]));
}

if (task === 'dev') {
  process.exit(run('dev', [viteBin, '--config', viteConfig]));
}

if (task === 'typecheck') process.exit(0);

console.error(`[run-theme] 未知任务: ${task}`);
process.exit(1);
