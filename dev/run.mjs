#!/usr/bin/env node
/**
 * Dev-only single-connection CDP driver for the NodeSeek themes.
 *
 * Everything runs in one process so `Page.addScriptToEvaluateOnNewDocument`
 * survives until the script finishes.
 *
 *   npm run dev:inject -- --theme=tg --url=https://www.nodeseek.com/post-1091429-1 --shot=shot.png
 *   node dev/run.mjs tg https://www.nodeseek.com/ out.png      (legacy positional form)
 *
 * Env:
 *   CDP_ENDPOINT   default auto-probed http://127.0.0.1:9222 / http://[::1]:9222
 *   NS_STEPS       JSON array of extra steps, e.g. '[{"eval":"..."},{"click":"..."}]'
 *   NS_WAIT        settle time after navigation, default 7000
 *   NS_VIEWPORT    e.g. 390x844x2 to emulate a touch device
 *   NS_UA          user agent override
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { DEFAULT_ORIGINS, repoRoot } from '../scripts/themes.mjs';
import {
  connectCdp,
  loadInjectSource,
  parseDevFlags,
  pickPageTarget,
  resolveCdpEndpoint,
  resolveDevTheme,
  sleep,
} from './cdp.mjs';

async function main() {
  const argv = process.argv.slice(2);
  const { flags, positional } = parseDevFlags(argv);
  const theme = resolveDevTheme(argv);
  const { bundleFile, source } = await loadInjectSource(theme);

  const url = (typeof flags.url === 'string' && flags.url) || positional[1] || DEFAULT_ORIGINS[0];
  const shotName = (typeof flags.shot === 'string' && flags.shot) || positional[2] || null;

  const endpoint = await resolveCdpEndpoint(flags.port);
  const client = await connectCdp((await pickPageTarget(endpoint)).webSocketDebuggerUrl);
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Page.addScriptToEvaluateOnNewDocument', { source });

  if (process.env.NS_UA) {
    await client.send('Emulation.setUserAgentOverride', { userAgent: process.env.NS_UA });
  }
  if (process.env.NS_VIEWPORT) {
    const [w, h, dpr = 2] = process.env.NS_VIEWPORT.split('x').map(Number);
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: w,
      height: h,
      deviceScaleFactor: dpr,
      mobile: true,
    });
    await client.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  }

  await client.send('Page.navigate', { url });
  await sleep(Number(process.env.NS_WAIT || flags.wait || 7000));

  const { mountId, rootId } = theme.runtime;
  const report = {
    theme: theme.id,
    version: theme.version,
    bundle: path.relative(repoRoot, bundleFile).replace(/\\/g, '/'),
    url,
    mounted: await client.evalIn(
      `!!(document.querySelector('[data-ns-theme-root]') || document.getElementById(${JSON.stringify(rootId)}) || document.getElementById(${JSON.stringify(mountId)}))`
    ),
    htmlState: await client.evalIn(
      `({ cls: document.documentElement.className, theme: document.documentElement.getAttribute('data-ns-theme') })`
    ),
  };

  const steps = flags.steps
    ? JSON.parse(flags.steps)
    : process.env.NS_STEPS
      ? JSON.parse(process.env.NS_STEPS)
      : [];
  for (const step of steps) {
    if (step.eval) {
      report[step.eval.slice(0, 48)] = await client.evalIn(step.eval, { userGesture: true });
    }
    if (step.click) {
      report[`click:${step.click}`] = await client.evalIn(
        `(() => { const el = document.querySelector(${JSON.stringify(step.click)}); if (!el) return 'NOT_FOUND'; el.click(); return 'ok'; })()`,
        { userGesture: true }
      );
      await sleep(Number(step.wait || 400));
    }
    if (step.wait) await sleep(step.wait);
  }

  if (shotName) {
    const { data } = await client.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(path.join(repoRoot, shotName), Buffer.from(data, 'base64'));
    report.screenshot = shotName;
  }

  report.console = client.logs.filter((l) => l.type === 'error' || l.type === 'exception').slice(0, 10);
  console.log(JSON.stringify(report, null, 2));

  if (process.env.NS_UA) await client.send('Emulation.setUserAgentOverride', { userAgent: '' });
  if (process.env.NS_VIEWPORT) {
    await client.send('Emulation.clearDeviceMetricsOverride');
    await client.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  }
  client.close();

  if (!report.mounted) process.exitCode = 1;
}

main().catch((err) => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
