#!/usr/bin/env node
/**
 * Verify inline/block `code` contrast inside enhanced `:::: tabs`.
 *
 *   THEME=tg     MODE=light node dev/verify-code-contrast.mjs
 *   THEME=board  MODE=dark  node dev/verify-code-contrast.mjs
 *   node dev/verify-code-contrast.mjs --theme=apple-ui --mode=dark
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { findTheme } from '../scripts/themes.mjs';
import { connectCdp, parseDevFlags, pickPageTarget, resolveCdpEndpoint, sleep } from './cdp.mjs';

const { flags } = parseDevFlags(process.argv.slice(2));
const theme = findTheme(flags.theme || process.env.THEME || 'tg');
const MODE = flags.mode || process.env.MODE || 'light';

const stylesDir = path.join(theme.root, 'src', 'styles');
const cssFiles = (await readdir(stylesDir))
  .filter((name) => name.endsWith('.css') && name !== 'tier3.css')
  .sort((a, b) => (a === 'tokens.css' ? -1 : b === 'tokens.css' ? 1 : a.localeCompare(b)));

const cssText = (
  await Promise.all(cssFiles.map((file) => readFile(path.join(stylesDir, file), 'utf8')))
).join('\n');

const endpoint = await resolveCdpEndpoint(flags.port);
const client = await connectCdp((await pickPageTarget(endpoint)).webSocketDebuggerUrl);
await client.send('Page.enable');
await client.send('Runtime.enable');

const rootId = theme.runtime.rootId;
const bgHex = MODE === 'dark' ? theme.runtime.colors.dark : theme.runtime.colors.light;

await client.evalIn(`(async () => {
  document.documentElement.setAttribute('data-ns-theme', ${JSON.stringify(MODE)});
  document.body.innerHTML = '';
  document.head.innerHTML = '';
  const st = document.createElement('style');
  st.textContent = ${JSON.stringify(cssText)};
  document.head.appendChild(st);
  await new Promise((r) => setTimeout(r, 250));
  const root = document.createElement('div');
  root.id = ${JSON.stringify(rootId)};
  root.setAttribute('data-ns-theme-root', '');
  root.setAttribute('data-theme', ${JSON.stringify(MODE)});
  root.style.cssText = 'padding:24px;font:14px/1.6 system-ui;background:' + ${JSON.stringify(bgHex)};
  root.innerHTML = [
    '<div class="ns-prose">',
    '  <div class="nsk-magic-tabs ns-magic-tabs" data-ns-tabs-enhanced="1">',
    '    <div class="nsk-magic-tab-title">报告</div>',
    '    <div class="nsk-magic-tab-body is-active" style="color:#e6edf3">',
    '      <p>行内代码 <code>${theme.name}.user.js</code> 与 <code>v${theme.version}</code></p>',
    '      <pre><code>plain block code</code></pre>',
    '    </div>',
    '  </div>',
    '</div>',
  ].join('');
  document.body.appendChild(root);
  return 'built';
})()`);

await sleep(250);

const probe = await client.evalIn(`(() => {
  const root = document.getElementById(${JSON.stringify(rootId)});
  return Array.from(root.querySelectorAll('.ns-prose code')).map((c) => {
    const cs = getComputedStyle(c);
    const pre = c.closest('pre');
    return {
      text: c.textContent.slice(0, 20),
      inPre: !!pre,
      color: cs.color,
      bg: cs.backgroundColor,
      preBg: pre ? getComputedStyle(pre).backgroundColor : null,
      rootBg: getComputedStyle(root).backgroundColor,
    };
  });
})()`);

const nums = (s) => (s.match(/[\d.]+/g) || []).map(Number);
const transparent = (x) => !x || x === 'transparent' || /rgba\(0, 0, 0, 0\)/.test(x);
const lum = (rgb) => {
  const c = rgb.slice(0, 3).map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
  const l1 = lum(nums(a));
  const l2 = lum(nums(b));
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return +((hi + 0.05) / (lo + 0.05)).toFixed(2);
};

let worst = Infinity;
for (const c of probe) {
  const bg = !transparent(c.bg) ? c.bg : !transparent(c.preBg) ? c.preBg : c.rootBg;
  const r = ratio(c.color, bg);
  worst = Math.min(worst, r);
  const verdict = r >= 4.5 ? 'PASS' : 'FAIL';
  console.log(
    `${verdict}  ${c.inPre ? 'pre   ' : 'inline'}  contrast=${String(r).padStart(5)}  color=${c.color}  bg=${bg}  "${c.text}"`
  );
}
console.log(`\n${theme.id}/${MODE}: worst=${worst}  (WCAG AA needs >= 4.5)`);
client.close();
process.exit(worst >= 4.5 ? 0 : 1);
