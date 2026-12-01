#!/usr/bin/env node
/**
 * Dev-only multi-page & multi-viewport QA sweep for any registered theme.
 *
 *   npm run dev:sweep -- --theme=apple-ui
 *   node dev/sweep.mjs --theme=tg --port=9222
 *
 * Checks across real NodeSeek pages & viewports (1440 / 1024 / 768 / 390):
 *   1. Mount state, html state classes, console errors / unhandled exceptions
 *   2. Horizontal overflow
 *   3. Tiny interactive targets (< 24px)
 *   4. Computed text contrast against effective background chain
 *   5. Accessibility basics (img alt, duplicate ids, unlabeled inputs, nameless buttons)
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

const PAGES = [
  { name: 'feed', url: 'https://www.nodeseek.com/' },
  { name: 'category', url: 'https://www.nodeseek.com/categories/tech' },
  { name: 'award', url: 'https://www.nodeseek.com/award' },
  { name: 'search', url: 'https://www.nodeseek.com/search?q=vps' },
  { name: 'space', url: 'https://www.nodeseek.com/space/1' },
  { name: 'notification', url: 'https://www.nodeseek.com/notification' },
  { name: 'setting', url: 'https://www.nodeseek.com/setting' },
  { name: 'invite', url: 'https://www.nodeseek.com/invite' },
  { name: 'lucky', url: 'https://www.nodeseek.com/lucky' },
  { name: 'post', url: null },
];

const VIEWPORTS = [
  { w: 1440, h: 900, label: '1440' },
  { w: 1024, h: 768, label: '1024' },
  { w: 768, h: 1024, label: '768' },
  { w: 390, h: 844, label: '390' },
];

function sweepScript(rootId, mountId) {
  return `(() => {
    const root =
      document.querySelector('[data-ns-theme-root]') ||
      document.getElementById(${JSON.stringify(rootId)}) ||
      document.getElementById(${JSON.stringify(mountId)});
    const out = { rootId: root ? root.id : null, issues: [] };
    const push = (kind, detail) => out.issues.push({ kind, ...detail });

    const vw = window.innerWidth;

    const spill = [];
    if (root) {
      const inScroller = (el) => {
        let cur = el.parentElement;
        while (cur && cur !== root) {
          const ox = getComputedStyle(cur).overflowX;
          if (ox === 'auto' || ox === 'scroll' || ox === 'hidden') return true;
          cur = cur.parentElement;
        }
        return false;
      };
      for (const el of root.querySelectorAll('*')) {
        if (inScroller(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.width > 1 && (r.right > vw + 1.5 || r.left < -1.5)) {
          spill.push({
            el: el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : ''),
            left: Math.round(r.left),
            right: Math.round(r.right),
          });
        }
      }
    }
    if (spill.length) push('overflow', { count: spill.length, sample: spill.slice(0, 6) });

    const tiny = [];
    if (root) {
      const targets = root.querySelectorAll('button, a[href], input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])');
      for (const el of targets) {
        if (el.closest('[aria-hidden="true"]')) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        const style = getComputedStyle(el);
        if (style.visibility === 'hidden' || style.display === 'none') continue;
        if (r.height < 24 || r.width < 24) {
          tiny.push({
            el: el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : ''),
            w: Math.round(r.width),
            h: Math.round(r.height),
            text: (el.textContent || '').trim().slice(0, 18),
          });
        }
      }
    }
    if (tiny.length) push('tiny-target', { count: tiny.length, sample: tiny.slice(0, 8) });

    const parseRgb = (s) => {
      const m = s.match(/rgba?\\(([^)]+)\\)/);
      if (!m) return null;
      const p = m[1].split(',').map((x) => parseFloat(x));
      return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const bgOf = (el) => {
      let cur = el;
      while (cur) {
        const bg = parseRgb(getComputedStyle(cur).backgroundColor);
        if (bg && bg.a > 0.85) return bg;
        cur = cur.parentElement;
      }
      return { r: 255, g: 255, b: 255, a: 1 };
    };
    const contrast = (a, b) => {
      const la = lum(a);
      const lb = lum(b);
      return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
    };
    const lowContrast = [];
    if (root) {
      for (const el of root.querySelectorAll('span, p, a, h1, h2, h3, h4, button, kbd, em, b, strong, li, div')) {
        const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
        if (!ownText) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        if (Number(cs.opacity) < 0.65) continue;
        const fg = parseRgb(cs.color);
        if (!fg) continue;
        const bg = bgOf(el);
        const ratio = contrast(fg, bg);
        const size = parseFloat(cs.fontSize);
        const bold = Number(cs.fontWeight) >= 600;
        const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
        if (ratio < need - 0.05) {
          lowContrast.push({
            el: el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : ''),
            ratio: Math.round(ratio * 100) / 100,
            need,
            size: Math.round(size * 10) / 10,
            text: (el.textContent || '').trim().slice(0, 20),
            fg: cs.color,
            bg: 'rgb(' + bg.r + ',' + bg.g + ',' + bg.b + ')',
          });
        }
      }
    }
    if (lowContrast.length) push('contrast', { count: lowContrast.length, sample: lowContrast.slice(0, 10) });

    if (root) {
      const noAlt = [...root.querySelectorAll('img')].filter((i) => !i.hasAttribute('alt')).length;
      if (noAlt) push('img-no-alt', { count: noAlt });
      const ids = {};
      const dup = [];
      for (const el of root.querySelectorAll('[id]')) {
        ids[el.id] = (ids[el.id] || 0) + 1;
        if (ids[el.id] === 2) dup.push(el.id);
      }
      if (dup.length) push('dup-id', { ids: dup.slice(0, 6) });
      const unlabeled = [...root.querySelectorAll('input, select, textarea')].filter(
        (el) => !el.getAttribute('aria-label') && !el.id && !el.closest('label')
      ).length;
      if (unlabeled) push('unlabeled-field', { count: unlabeled });
      const btnNoName = [...root.querySelectorAll('button')].filter(
        (b) =>
          !(b.textContent || '').trim() &&
          !b.getAttribute('aria-label') &&
          !b.getAttribute('title') &&
          !b.querySelector('img[alt]:not([alt=""])')
      ).length;
      if (btnNoName) push('button-no-name', { count: btnNoName });
    }

    out.docWidth = document.documentElement.scrollWidth;
    out.innerWidth = vw;
    out.docOverflow = document.documentElement.scrollWidth - vw;
    return out;
  })()`;
}

async function main() {
  const argv = process.argv.slice(2);
  const { flags } = parseDevFlags(argv);
  const theme = resolveDevTheme(argv, 'apple-ui');
  const { source } = await loadInjectSource(theme);

  const endpoint = await resolveCdpEndpoint(flags.port);
  const client = await connectCdp((await pickPageTarget(endpoint)).webSocketDebuggerUrl);
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Log.enable');
  await client.send('Page.addScriptToEvaluateOnNewDocument', { source });

  const report = { theme: theme.id, version: theme.version, pages: [] };
  let postUrl = null;
  const sweepJs = sweepScript(theme.runtime.rootId, theme.runtime.mountId);

  for (const target of PAGES) {
    const url = target.url || postUrl;
    if (!url) {
      report.pages.push({ name: target.name, skipped: 'no post url discovered' });
      continue;
    }
    client.events.length = 0;
    await client.send('Page.navigate', { url });
    await sleep(Number(flags.wait || 3500));

    if (target.name === 'feed' && !postUrl) {
      postUrl = await client
        .evalIn(
          `(() => {
            const link =
              document.querySelector('[data-ns-theme-root] a[href*="/post-"]') ||
              document.querySelector('.post-list-item a[href*="/post-"], ul.post-list a[href*="/post-"]');
            return link ? link.href : null;
          })()`
        )
        .catch(() => null);
    }

    const vpReport = [];
    for (const vp of VIEWPORTS) {
      await client.send('Emulation.setDeviceMetricsOverride', {
        width: vp.w,
        height: vp.h,
        deviceScaleFactor: 1,
        mobile: vp.w <= 480,
      });
      await sleep(450);
      const res = await client
        .evalIn(sweepJs, { awaitPromise: false })
        .catch((err) => ({ error: String(err).slice(0, 200) }));
      vpReport.push({ viewport: vp.label, ...res });
    }
    await client.send('Emulation.clearDeviceMetricsOverride');

    const errors = client.events
      .filter(
        (e) =>
          e.method === 'Runtime.exceptionThrown' ||
          (e.method === 'Log.entryAdded' && e.params?.entry?.level === 'error')
      )
      .map((e) =>
        e.method === 'Runtime.exceptionThrown'
          ? e.params.exceptionDetails?.exception?.description || e.params.exceptionDetails?.text
          : e.params.entry.text
      )
      .filter((text) => text && !/challenge-platform|turnstile|cdn-cgi/i.test(text));

    report.pages.push({
      name: target.name,
      url,
      viewports: vpReport,
      errors: [...new Set(errors)].slice(0, 8),
    });
  }

  client.close();
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error('sweep failed:', err.message);
  process.exit(1);
});
