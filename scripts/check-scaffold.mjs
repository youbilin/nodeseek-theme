#!/usr/bin/env node
/**
 * Scaffold self-test: proves `npm run theme:create` produces a working theme
 * that passes the architecture contract, typechecks, builds within budget, and
 * ships a userscript banner matching its manifest.
 *
 *   node scripts/check-scaffold.mjs
 *   node scripts/check-scaffold.mjs --keep     # keep the generated theme
 *
 * The probe theme is written to `themes/<PROBE_ID>`, exercised end to end, then
 * removed. Nothing else in the repo is touched.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, themesRoot } from './themes.mjs';
import { runChecks } from './check-architecture.mjs';

const PROBE_ID = 'scaffold-probe';
const PROBE_DIR = join(themesRoot, PROBE_ID);
const PROBE_LIGHT = '#f4f2ed';
const PROBE_DARK = '#0a0c0a';
const keep = process.argv.includes('--keep');

function run(args, label) {
  const result = spawnSync(process.execPath, args, { cwd: repoRoot, encoding: 'utf8' });
  const ok = !result.error && (result.status ?? 1) === 0;
  return {
    label,
    ok,
    output: `${result.stdout || ''}${result.stderr || ''}`.trim().split('\n').slice(-8).join('\n'),
  };
}

function cleanup() {
  if (keep) return;
  if (existsSync(PROBE_DIR)) rmSync(PROBE_DIR, { recursive: true, force: true });
}

const steps = [];
let created = false;

try {
  cleanup();

  // Dry-run must preview cleanly without touching disk
  const dryRun = run(
    [join(repoRoot, 'scripts', 'create-theme.mjs'), PROBE_ID, 'Scaffold Probe', '--dry-run', '--quiet'],
    'dry-run writes nothing'
  );
  steps.push({
    label: 'dry-run writes nothing',
    ok: dryRun.ok && !existsSync(PROBE_DIR),
    output: !dryRun.ok ? dryRun.output : existsSync(PROBE_DIR) ? 'dry-run 意外创建了目录' : '',
  });

  // Invalid color must be rejected
  const badColor = run(
    [join(repoRoot, 'scripts', 'create-theme.mjs'), PROBE_ID, 'Scaffold Probe', '--light=not-a-hex', '--quiet'],
    'invalid color rejected'
  );
  steps.push({
    label: 'invalid color rejected',
    ok: !badColor.ok && !existsSync(PROBE_DIR),
    output: badColor.ok ? '非法十六进制色值没有被拒绝' : '',
  });

  const scaffold = run(
    [
      join(repoRoot, 'scripts', 'create-theme.mjs'),
      PROBE_ID,
      'Scaffold Probe',
      `--light=${PROBE_LIGHT}`,
      `--dark=${PROBE_DARK}`,
      '--quiet',
    ],
    'theme:create'
  );
  steps.push(scaffold);
  created = scaffold.ok;

  if (!created) throw new Error('scaffold step failed');

  // Manifest substitution (including custom light/dark colors)
  const manifest = JSON.parse(readFileSync(join(PROBE_DIR, 'theme.json'), 'utf8'));
  const expectPrefix = 'ns-scaffold-probe';
  const substitutionOk =
    manifest.id === PROBE_ID &&
    manifest.name === `nodeseek-${PROBE_ID}` &&
    manifest.dist === `dist/nodeseek-${PROBE_ID}.user.js` &&
    manifest.runtime.classPrefix === expectPrefix &&
    manifest.runtime.mountId === `${expectPrefix}-mount` &&
    manifest.runtime.storagePrefix === 'ns_scaffold_probe' &&
    manifest.runtime.colors.light === PROBE_LIGHT &&
    manifest.runtime.colors.dark === PROBE_DARK;
  steps.push({
    label: 'placeholder substitution',
    ok: substitutionOk,
    output: substitutionOk ? '' : `theme.json 未正确替换: ${JSON.stringify(manifest.runtime)}`,
  });

  // Duplicate id must be rejected
  const duplicate = run(
    [join(repoRoot, 'scripts', 'create-theme.mjs'), PROBE_ID, 'again', '--quiet'],
    'duplicate id rejected'
  );
  steps.push({
    label: 'duplicate id rejected',
    ok: !duplicate.ok,
    output: duplicate.ok ? '重复创建没有被拒绝' : '',
  });

  // Invalid id must be rejected
  const invalid = run(
    [join(repoRoot, 'scripts', 'create-theme.mjs'), 'Bad_ID!', 'x', '--quiet'],
    'invalid id rejected'
  );
  steps.push({
    label: 'invalid id rejected',
    ok: !invalid.ok,
    output: invalid.ok ? '非法 id 没有被拒绝' : '',
  });

  steps.push(run([join(repoRoot, 'scripts', 'typecheck-all.mjs'), `--theme=${PROBE_ID}`], 'typecheck'));
  steps.push(
    run(
      [join(repoRoot, 'scripts', 'build-all.mjs'), `--theme=${PROBE_ID}`, '--skip-typecheck'],
      'build + budget + banner'
    )
  );

  // The generated theme must satisfy the same contract as a hand-written one.
  const report = runChecks();
  const probeFailures = report.failures.filter(
    (line) => line.includes(PROBE_ID) || line.includes('templates/theme')
  );
  steps.push({
    label: 'architecture contract',
    ok: probeFailures.length === 0,
    output: probeFailures.join('\n'),
  });

  // The banner is the only thing a userscript manager reads.
  const distPath = join(PROBE_DIR, manifest.dist);
  const banner = existsSync(distPath) ? readFileSync(distPath, 'utf8').slice(0, 6000) : '';
  const bannerChecks = [
    [`@name should be nodeseek-${PROBE_ID}`, `@name         nodeseek-${PROBE_ID}`],
    ['@match should target nodeseek', '@match        https://www.nodeseek.com/*'],
    ['@run-at document-start', '@run-at       document-start'],
    ['@version should be 0.1.0', '@version      0.1.0'],
    ['@updateURL', '@updateURL'],
    ['@exclude for auth pages', 'signIn.html'],
  ];
  const bannerMissing = bannerChecks.filter(([, token]) => !banner.includes(token)).map(([name]) => name);
  steps.push({
    label: 'userscript banner',
    ok: bannerMissing.length === 0,
    output: bannerMissing.length === 0 ? '' : `缺失: ${bannerMissing.join('; ')}`,
  });

  // Runtime wiring: unified boot, shared hooks, shared tsconfig base.
  const appText = readFileSync(join(PROBE_DIR, 'src', 'App.tsx'), 'utf8');
  const mainText = readFileSync(join(PROBE_DIR, 'src', 'main.tsx'), 'utf8');
  const viteText = readFileSync(join(PROBE_DIR, 'vite.config.ts'), 'utf8');
  const tsconfigText = readFileSync(join(PROBE_DIR, 'tsconfig.json'), 'utf8');
  const tokensText = readFileSync(join(PROBE_DIR, 'src', 'styles', 'tokens.css'), 'utf8');
  const wiring = [
    ['data-ns-theme-root', appText],
    ['data-ns-scroller', appText],
    ['useFeedController', appText],
    ['usePostReader', appText],
    ['StickerPicker', appText],
    ['StickerSettingsSection', appText],
    ['mountNodeSeekTheme', mainText],
    ['../theme.json', mainText],
    ['createThemeViteConfig', viteText],
    ['tsconfig.theme.base.json', tsconfigText],
    [PROBE_LIGHT, tokensText],
    [PROBE_DARK, tokensText],
  ];
  const missingWiring = wiring.filter(([token, source]) => !source.includes(token)).map(([token]) => token);
  steps.push({
    label: 'runtime wiring',
    ok: missingWiring.length === 0,
    output: missingWiring.length === 0 ? '' : `缺少: ${missingWiring.join(', ')}`,
  });

  // The compiled bundle must carry the configured identity, which proves the
  // manifest actually reached the build (not just the source files).
  const bundle = existsSync(distPath) ? readFileSync(distPath, 'utf8') : '';
  const bundleChecks = [expectPrefix, manifest.name, 'data-ns-theme-root'];
  const bundleMissing = bundleChecks.filter((token) => !bundle.includes(token));
  steps.push({
    label: 'bundle carries manifest identity',
    ok: bundleMissing.length === 0,
    output: bundleMissing.length === 0 ? '' : `产物缺少: ${bundleMissing.join(', ')}`,
  });
} catch (error) {
  steps.push({ label: 'scaffold run', ok: false, output: error.message });
} finally {
  if (!keep) cleanup();
}

const failed = steps.filter((step) => !step.ok);
for (const step of steps) {
  console.log(`${step.ok ? 'ok  ' : 'FAIL'}  ${step.label}`);
  if (!step.ok && step.output) console.log(`      ${step.output.replace(/\n/g, '\n      ')}`);
}
console.log(`\n[check-scaffold] ${steps.length - failed.length}/${steps.length} 通过`);
process.exitCode = failed.length === 0 ? 0 : 1;
