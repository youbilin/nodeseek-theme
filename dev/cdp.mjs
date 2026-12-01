/**
 * Shared Chrome DevTools Protocol (CDP) helpers for `dev/*.mjs`.
 *
 * Centralizes endpoint probing (IPv4 + IPv6 fallback), WebSocket RPC,
 * userscript shim injection, and registry-driven theme lookup so adding a new
 * theme never requires editing any dev tool.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { DEFAULT_ORIGINS, findTheme, listThemes, repoRoot, themeArg } from '../scripts/themes.mjs';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function parseDevFlags(argv = process.argv.slice(2)) {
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

export function resolveDevTheme(argv = process.argv.slice(2), fallbackId = 'apple-ui') {
  const { positional } = parseDevFlags(argv);
  const requested =
    themeArg(argv) ||
    (positional[0] && !positional[0].includes('://') && !positional[0].endsWith('.png')
      ? positional[0]
      : null);
  if (requested) return findTheme(requested);

  const available = listThemes();
  const fallback = available.find((theme) => theme.id === fallbackId) || available[0];
  if (!fallback) throw new Error('仓库里没有任何主题');
  console.log(`[dev] 未指定 --theme，使用 ${fallback.id}`);
  return fallback;
}

/**
 * Resolves a reachable CDP HTTP endpoint.
 * Honors `CDP_ENDPOINT`, or probes IPv4 (`127.0.0.1`) and IPv6 (`[::1]`) on the requested port.
 */
export async function resolveCdpEndpoint(portOverride) {
  if (process.env.CDP_ENDPOINT && !portOverride) {
    return process.env.CDP_ENDPOINT.replace(/\/+$/, '');
  }
  const port = Number(portOverride || 9222);
  const candidates = [`http://127.0.0.1:${port}`, `http://[::1]:${port}`];
  for (const base of candidates) {
    try {
      const res = await fetch(`${base}/json/version`, { signal: AbortSignal.timeout(1200) });
      if (res.ok) return base;
    } catch {
      // try next candidate
    }
  }
  return candidates[0];
}

export async function pickPageTarget(endpoint) {
  const res = await fetch(`${endpoint}/json/list`);
  if (!res.ok) throw new Error(`CDP /json/list 失败 (${res.status}) @ ${endpoint}`);
  const list = await res.json();
  const hostPattern = DEFAULT_ORIGINS.map((origin) => new URL(origin).host.replace(/\./g, '\\.')).join('|');
  const pages = list.filter((target) => target.type === 'page' && target.webSocketDebuggerUrl);
  if (!pages.length) throw new Error(`在 ${endpoint} 上没有可用的页面标签`);
  return pages.find((target) => new RegExp(hostPattern).test(target.url)) || pages[0];
}

export function connectCdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 0;
    const pending = new Map();
    const logs = [];
    const events = [];

    const client = {
      send(method, params = {}) {
        const msgId = ++nextId;
        ws.send(JSON.stringify({ id: msgId, method, params }));
        return new Promise((res, rej) => pending.set(msgId, { res, rej }));
      },
      async evalIn(expression, { awaitPromise = true, userGesture = false } = {}) {
        const result = await client.send('Runtime.evaluate', {
          expression,
          awaitPromise,
          returnByValue: true,
          userGesture,
        });
        if (result.exceptionDetails) {
          throw new Error(
            result.exceptionDetails.exception?.description || result.exceptionDetails.text
          );
        }
        return result.result?.value;
      },
      logs,
      events,
      close: () => ws.close(),
    };

    ws.addEventListener('open', () => resolve(client));
    ws.addEventListener('error', (err) => reject(new Error(`CDP WebSocket 错误: ${err.message || err}`)));
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(JSON.stringify(msg.error)));
        else res(msg.result);
        return;
      }
      if (msg.method) events.push(msg);
      if (msg.method === 'Runtime.consoleAPICalled') {
        logs.push({
          type: msg.params.type,
          text: msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' '),
        });
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        logs.push({ type: 'exception', text: d.exception?.description || d.text });
      }
    });
  });
}

/** Loads `dev/shim.js` + stripped userscript body ready for `Page.addScriptToEvaluateOnNewDocument`. */
export async function loadInjectSource(theme) {
  const bundleFile = path.join(theme.root, theme.dist);
  const raw = await readFile(bundleFile, 'utf8').catch(() => null);
  if (!raw) {
    throw new Error(
      `找不到产物 ${path.relative(repoRoot, bundleFile)}，请先运行 npm run build -- --theme=${theme.id}`
    );
  }
  const shim = await readFile(path.join(repoRoot, 'dev', 'shim.js'), 'utf8');
  const body = raw.replace(/^\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==\s*/m, '');
  return { bundleFile, source: `${shim}\n${body}` };
}
