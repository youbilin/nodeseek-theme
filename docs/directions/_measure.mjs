// dev-only: measure box heights of a local mockup through CDP and report overflow
const CDP = process.env.CDP_ENDPOINT || 'http://127.0.0.1:9222';
const file = process.argv[2];
const selectors = (process.argv[3] || 'section,div.right-stack,main').split(',');
const width = Number(process.argv[4] || 1440);
const height = Number(process.argv[5] || 900);

import { resolve } from 'node:path';
const abs = resolve(file);
const url = 'file:///' + abs.replace(/\\/g, '/').replace(/^([A-Za-z]):/, '$1:');

const created = await (await fetch(`${CDP}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json();
const ws = new WebSocket(created.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});
await new Promise((r) => ws.addEventListener('open', r));
const send = (method, params = {}) =>
  new Promise((res) => {
    const mid = ++id;
    pending.set(mid, res);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width,
  height,
  deviceScaleFactor: 1,
  mobile: false,
});
const loaded = new Promise((res) => {
  const onMsg = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Page.loadEventFired') { ws.removeEventListener('message', onMsg); res(); }
  };
  ws.addEventListener('message', onMsg);
});
await send('Page.navigate', { url });
await Promise.race([loaded, new Promise((r) => setTimeout(r, 4000))]);
await new Promise((r) => setTimeout(r, 700));
const probe = await send('Runtime.evaluate', { expression: 'document.title + " | " + document.body.children.length + " | " + document.querySelectorAll("section,div,ul").length', returnByValue: true });
console.log('PROBE', probe.result?.result?.value);

const expr = `(() => {
  const out = [];
  for (const sel of ${JSON.stringify(selectors)}) {
    document.querySelectorAll(sel).forEach((el, i) => {
      const r = el.getBoundingClientRect();
      out.push({
        sel: sel + '#' + i,
        cls: String(el.className),
        top: Math.round(r.top), h: Math.round(r.height),
        sh: el.scrollHeight, ch: el.clientHeight,
        over: el.scrollHeight - el.clientHeight,
        w: Math.round(r.width)
      });
    });
  }
  out.push({ doc: { sh: document.documentElement.scrollHeight, ch: document.documentElement.clientHeight } });
  return JSON.stringify(out);
})()`;
const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: false });
if (process.env.DEBUG) console.log(JSON.stringify(res).slice(0, 600));
const raw = res.result?.result?.value;
if (typeof raw !== 'string') { console.error('eval failed', JSON.stringify(res).slice(0,400)); process.exit(1); }
const rows = JSON.parse(raw);
for (const row of rows) {
  if (row.doc) {
    console.log('DOC', JSON.stringify(row.doc));
    continue;
  }
  const flag = row.over > 1 ? `  <-- OVERFLOW ${row.over}` : '';
  console.log(
    `${row.sel} ${row.cls.slice(0, 26).padEnd(26)} top=${String(row.top).padStart(4)} h=${String(row.h).padStart(4)} sh=${String(row.sh).padStart(4)} w=${String(row.w).padStart(5)}${flag}`
  );
}
await fetch(`${CDP}/json/close/${created.id}`);
ws.close();
