#!/usr/bin/env node
/**
 * Measure real runtime cost of a theme bundle on the live site.
 *
 *   npm run dev:measure -- --theme=tg
 *   node dev/measure.mjs apple
 *   node dev/measure.mjs none      # baseline, no theme injected
 *
 * Prints: JS heap (MB), DOM nodes, layout duration, and scroll handler cost.
 * Requires Chrome with --remote-debugging-port=9222.
 */
import process from 'node:process';
import {
  connectCdp,
  loadInjectSource,
  parseDevFlags,
  pickPageTarget,
  resolveCdpEndpoint,
  resolveDevTheme,
  sleep,
} from './cdp.mjs';

const URL_ = process.env.NS_URL || 'https://www.nodeseek.com/post-1091429-1';

async function heapMB(client) {
  await client.send('HeapProfiler.enable');
  await client.send('HeapProfiler.collectGarbage');
  await sleep(350);
  await client.send('HeapProfiler.collectGarbage');
  await sleep(200);
  const m = await client.send('Runtime.getHeapUsage');
  return {
    usedMB: +(m.usedSize / 1048576).toFixed(1),
    totalMB: +(m.totalSize / 1048576).toFixed(1),
  };
}

function domProbeScript(rootId) {
  return `(() => {
    const nav = performance.getEntriesByType('navigation')[0] || {};
    const paint = performance.getEntriesByType('paint');
    const fcp = paint.find((p) => p.name === 'first-contentful-paint');
    const root =
      document.querySelector('[data-ns-theme-root]') ||
      (${JSON.stringify(rootId)} ? document.getElementById(${JSON.stringify(rootId)}) : null);
    const nodes = document.getElementsByTagName('*').length;
    const samples = [];
    for (let i = 0; i < 9; i += 1) {
      const t0 = performance.now();
      void document.body.offsetHeight;
      samples.push(performance.now() - t0);
    }
    samples.sort((a, b) => a - b);
    return {
      domNodes: nodes,
      domNodesInTheme: root ? root.getElementsByTagName('*').length : 0,
      domContentLoaded: nav.domContentLoadedEventEnd ? Math.round(nav.domContentLoadedEventEnd) : null,
      firstPaint: fcp ? Math.round(fcp.startTime) : null,
      forcedReflowMs: +samples[4].toFixed(2),
    };
  })()`;
}

async function main() {
  const argv = process.argv.slice(2);
  const { flags, positional } = parseDevFlags(argv);
  const isBaseline = positional[0] === 'none' || flags.theme === 'none';
  const theme = isBaseline ? null : resolveDevTheme(argv, 'tg');

  const endpoint = await resolveCdpEndpoint(flags.port);
  const client = await connectCdp((await pickPageTarget(endpoint)).webSocketDebuggerUrl);
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('HeapProfiler.enable');

  if (theme) {
    const { source } = await loadInjectSource(theme);
    await client.send('Page.addScriptToEvaluateOnNewDocument', { source });
  }

  await client.send('Page.navigate', { url: flags.url || URL_ });
  await sleep(Number(process.env.NS_WAIT || flags.wait || 9000));

  const dom = await client.evalIn(domProbeScript(theme?.runtime.rootId || null));
  const heap = await heapMB(client);

  const scroll = await client.evalIn(`(() => {
    const el =
      document.querySelector('[data-ns-scroller]') ||
      document.querySelector('.tg-chat-scroll, .wb-stream-scroll, .ns-main-scroll') ||
      document.scrollingElement;
    if (!el) return null;
    const t0 = performance.now();
    for (let i = 0; i < 200; i += 1) {
      el.scrollTop = (i * 37) % 1200;
      el.dispatchEvent(new Event('scroll'));
    }
    return +(performance.now() - t0).toFixed(2);
  })()`);

  console.log(
    JSON.stringify(
      { theme: theme ? theme.id : 'none', url: flags.url || URL_, ...dom, heap, scroll200Ms: scroll },
      null,
      2
    )
  );
  client.close();
}

main().catch((err) => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
