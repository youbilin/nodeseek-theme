#!/usr/bin/env node
/**
 * Count how many comment pages a notification-style jump fetches.
 *
 * A reply/@me notification opens the post at a specific floor. That must fetch
 * the first page (post metadata) plus the page holding the floor — not the
 * whole thread, and not the last page speculatively.
 *
 *   THEME=tg PID=832584 FLOOR=780 node dev/verify-notify-jump.mjs
 */
import process from 'node:process';
import { findTheme } from '../scripts/themes.mjs';
import {
  connectCdp,
  loadInjectSource,
  parseDevFlags,
  pickPageTarget,
  resolveCdpEndpoint,
  sleep,
} from './cdp.mjs';

const { flags } = parseDevFlags(process.argv.slice(2));
const theme = findTheme(flags.theme || process.env.THEME || 'tg');
const PID = Number(flags.pid || process.env.PID || 832584);
const FLOOR = Number(flags.floor || process.env.FLOOR || 780);

const endpoint = await resolveCdpEndpoint(flags.port);
const client = await connectCdp((await pickPageTarget(endpoint)).webSocketDebuggerUrl);
await client.send('Network.enable');
await client.send('Page.enable');
await client.send('Runtime.enable');

const { source } = await loadInjectSource(theme);
await client.send('Page.addScriptToEvaluateOnNewDocument', { source });

await client.send('Page.navigate', { url: 'https://www.nodeseek.com/' });
await sleep(7000);
client.events.length = 0;

await client.send('Page.navigate', { url: `https://www.nodeseek.com/post-${PID}-1#${FLOOR}` });
await sleep(10000);

const pages = new Set();
for (const ev of client.events) {
  if (ev.method !== 'Network.requestWillBeSent') continue;
  const match = /\/post-(\d+)-(\d+)(?:[?#]|$)/.exec(ev.params.request.url);
  if (match && Number(match[1]) === PID) pages.add(Number(match[2]));
}

const sorted = [...pages].sort((a, b) => a - b);
console.log(`theme=${theme.id}  post=${PID}  floor=${FLOOR}`);
console.log(`comment pages fetched: ${sorted.length} -> [${sorted.join(', ')}]`);
console.log(
  sorted.length <= 3
    ? 'OK  (target page only, no full-thread prefetch)'
    : 'WARN (more pages than expected)'
);
client.close();
