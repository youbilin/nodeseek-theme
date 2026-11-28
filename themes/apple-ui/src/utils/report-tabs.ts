/* ==========================================================================
   NodeSeek Forum Benchmark & Multi-Tabs Engine
   - Parses NodeSeek `:::: tabs` / `.nsk-magic-tabs` blocks (NodeQuality,
     TcpQuality, HardwareQuality, IPQuality, NetQuality, generic tabs)
   - Extracts high-signal summary metrics from ANSI terminal reports
   - Powers both inline enhanced tabs and the Left Split-Workbench (ReportDock)
   ========================================================================== */

import { extractRawAnsiFromCodeEl, stripAnsi } from './rich-render';

export type ReportKind = 'nodequality' | 'tcpquality' | 'hardware' | 'ipquality' | 'netquality' | 'generic';

export interface ReportMetricBadge {
  label: string;
  value: string;
  tone?: 'default' | 'accent' | 'green' | 'amber' | 'danger';
  title?: string;
}

export interface ReportTabItem {
  index: number;
  title: string;
  html: string;
  kind: 'ansi' | 'image' | 'mixed';
  plainText: string;
  maxLineCols: number;
  images: Array<{ src: string; alt: string }>;
}

export interface ReportTabGroup {
  groupIndex: number;
  kind: ReportKind;
  kindLabel: string;
  tabs: ReportTabItem[];
  metrics: ReportMetricBadge[];
  allImages: boolean;
  hasAnsi: boolean;
  externalLinks: Array<{ label: string; url: string }>;
}

/**
 * Estimates monospace column width of a line (CJK / fullwidth chars count as 2 columns).
 */
export function estimateTerminalCols(plainText: string): number {
  let maxCols = 0;
  for (const line of plainText.split('\n')) {
    let cols = 0;
    for (const ch of line) {
      const cp = ch.codePointAt(0) || 0;
      // CJK unified, fullwidth forms, common emoji ranges
      if (
        (cp >= 0x2e80 && cp <= 0x9fff) ||
        (cp >= 0xac00 && cp <= 0xd7af) ||
        (cp >= 0xf900 && cp <= 0xfaff) ||
        (cp >= 0xfe10 && cp <= 0xfe6f) ||
        (cp >= 0xff00 && cp <= 0xff60) ||
        (cp >= 0xffe0 && cp <= 0xffe6) ||
        cp >= 0x1f300
      ) {
        cols += 2;
      } else {
        cols += 1;
      }
    }
    if (cols > maxCols) maxCols = cols;
  }
  return maxCols;
}

/**
 * Extracts crisp summary chips from HardwareQuality / IPQuality / NetQuality plain text.
 */
export function extractMetricsFromPlainText(plain: string): ReportMetricBadge[] {
  if (!plain) return [];
  const metrics: ReportMetricBadge[] = [];
  const seen = new Set<string>();
  const push = (m: ReportMetricBadge) => {
    const key = `${m.label}:${m.value}`;
    if (!m.value || seen.has(key)) return;
    seen.add(key);
    metrics.push(m);
  };

  // ── HardwareQuality ──────────────────────────────────────────────────────
  if (/硬件质量体检报告|HardwareQuality|HQ硬件加权评分/i.test(plain)) {
    const virt = /容器\/虚拟化[：:]\s*([^\n]+)/.exec(plain)?.[1]?.trim();
    if (virt) {
      const shortVirt = virt.replace(/\s*虚拟机$/, '').trim();
      push({ label: '虚拟化', value: shortVirt.slice(0, 18), tone: 'default' });
    }

    const coreMatch = /(\d+)\s*核心.*?(\d+(?:\.\d+)?)\s*MHz/i.exec(plain);
    if (coreMatch) {
      const ghz = (parseFloat(coreMatch[2]) / 1000).toFixed(2);
      push({ label: 'CPU', value: `${coreMatch[1]}C · ${ghz}GHz`, tone: 'accent' });
    }

    const gb5Single = /GB5单核[：:].*?\|(\d+)/.exec(plain)?.[1];
    const gb5Multi = /GB5多核[：:].*?\|(\d+)/.exec(plain)?.[1];
    if (gb5Single && gb5Multi) {
      push({ label: 'GB5', value: `${gb5Single} / ${gb5Multi}`, tone: 'default', title: 'Geekbench 5 单核 / 多核' });
    } else if (gb5Single) {
      push({ label: 'GB5单核', value: gb5Single, tone: 'default' });
    }

    const mem = /内存[：:].*?总容量\s*([\d.]+\s*[GMK]i?B)/i.exec(plain)?.[1]?.replace(/\s+/g, '');
    if (mem) {
      push({ label: '内存', value: mem, tone: 'default' });
    }

    const disk = /硬盘[：:].*?总容量\s*([\d.]+\s*[TGMK]i?B?)/i.exec(plain)?.[1]?.replace(/\s+/g, '');
    if (disk) {
      push({ label: '硬盘', value: disk, tone: 'default' });
    }

    const hqScore = /分数[：:]\s*(\d{3,7})\s*=/.exec(plain)?.[1];
    const hqRank = /排名[：:]\s*([\d.]+%)/.exec(plain)?.[1];
    if (hqScore) {
      push({
        label: 'HQ评分',
        value: hqRank ? `${hqScore} (${hqRank})` : hqScore,
        tone: 'green',
        title: 'HardwareQuality 硬件加权评分与排名',
      });
    }
  }

  // ── IPQuality ────────────────────────────────────────────────────────────
  if (/IP质量体检报告|IPQuality|流媒体及AI服务解锁/i.test(plain)) {
    const asn = /自治系统号[：:]\s*(AS\d+)/i.exec(plain)?.[1];
    const org = /组织[：:]\s*([^\n]+)/.exec(plain)?.[1]?.trim();
    if (asn || org) {
      const val = [asn, org && org !== 'N/A' ? org.slice(0, 18) : ''].filter(Boolean).join(' · ');
      push({ label: 'ASN', value: val, tone: 'default', title: `${asn || ''} ${org || ''}`.trim() });
    }

    const loc = /使用地[：:]\s*([^\n,，]+)/.exec(plain)?.[1]?.trim();
    if (loc && loc !== 'N/A') {
      push({ label: '地区', value: loc.slice(0, 16), tone: 'default' });
    }

    const ipType = /IP类型[：:]\s*([^\n]+)/.exec(plain)?.[1]?.trim();
    if (ipType) {
      const isNative = /原生/.test(ipType);
      push({
        label: 'IP',
        value: ipType.slice(0, 14),
        tone: isNative ? 'green' : 'amber',
      });
    }

    // Risk level summary (prefer Scamalytics or IP2Location)
    const scam = /Scamalytics[：:].*?(极低风险|低风险|中风险|高风险|极高风险)/.exec(plain)?.[1];
    const ip2l = /IP2Location[：:].*?(极低风险|低风险|中风险|高风险|极高风险)/.exec(plain)?.[1];
    const risk = scam || ip2l;
    if (risk) {
      const tone = /极低|低风险/.test(risk) ? 'green' : /中风险/.test(risk) ? 'amber' : 'danger';
      push({ label: '风控', value: risk, tone });
    }

    // Streaming & AI unlock summary
    const svcLine = /服务商[：:]\s*([^\n]+)/.exec(plain)?.[1];
    const statusLine = /状态[：:]\s*([^\n]+)/.exec(plain)?.[1];
    if (svcLine && statusLine) {
      const services = svcLine.trim().split(/\s+/).filter(Boolean);
      const statuses = statusLine.trim().split(/\s+/).filter(Boolean);
      const unlocked: string[] = [];
      for (let i = 0; i < Math.min(services.length, statuses.length); i++) {
        if (/解锁|原生|可用/.test(statuses[i])) {
          unlocked.push(services[i]);
        }
      }
      if (services.length > 0) {
        const preview = unlocked.slice(0, 3).join('/');
        push({
          label: '解锁',
          value: unlocked.length > 0 ? `${unlocked.length}/${services.length} (${preview}${unlocked.length > 3 ? '…' : ''})` : `0/${services.length}`,
          tone: unlocked.length >= Math.ceil(services.length / 2) ? 'green' : unlocked.length > 0 ? 'amber' : 'danger',
          title: unlocked.length > 0 ? `已解锁：${unlocked.join('、')}` : '流媒体与 AI 服务暂未解锁',
        });
      }
    }

    const port25 = /本地25端口出站[：:]\s*([^\n]+)/.exec(plain)?.[1]?.trim();
    if (port25) {
      const ok = /可用|开放|允许/.test(port25) && !/不可用|阻断/.test(port25);
      push({ label: '25端口', value: ok ? '可用' : '受限', tone: ok ? 'green' : 'default' });
    }
  }

  return metrics.slice(0, 10);
}

function detectReportKind(
  tabs: ReportTabItem[],
  postHtml: string
): { kind: ReportKind; kindLabel: string } {
  const allTitles = tabs.map((t) => t.title).join(' ');
  const allPlain = tabs.map((t) => t.plainText).join('\n');
  const allImgUrls = tabs.flatMap((t) => t.images.map((i) => i.src)).join(' ');

  if (/tcpquality\./i.test(allImgUrls) || /tcpquality\./i.test(postHtml) || (/IPv4回程/.test(allTitles) && /UDP回程|国际互联|单线程测速/.test(allTitles))) {
    return { kind: 'tcpquality', kindLabel: 'TcpQuality 评测' };
  }
  const hasHw = /硬件质量体检报告|HardwareQuality/i.test(allPlain);
  const hasIp = /IP质量体检报告|IPQuality/i.test(allPlain);
  if ((hasHw && hasIp) || /nodequality\.com/i.test(postHtml) || (/基本信息/.test(allTitles) && /IP质量/.test(allTitles) && /回程路由/.test(allTitles))) {
    return { kind: 'nodequality', kindLabel: 'NodeQuality 评测' };
  }
  if (hasHw) return { kind: 'hardware', kindLabel: 'HardwareQuality' };
  if (hasIp) return { kind: 'ipquality', kindLabel: 'IPQuality' };
  if (/网络质量体检报告|NetQuality/i.test(allPlain)) {
    return { kind: 'netquality', kindLabel: 'NetQuality 评测' };
  }
  return { kind: 'generic', kindLabel: '多标签内容' };
}

function extractExternalReportLinks(doc: Document): Array<{ label: string; url: string }> {
  const links: Array<{ label: string; url: string }> = [];
  const seen = new Set<string>();
  doc.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((a) => {
    const href = a.getAttribute('href') || '';
    if (!href || seen.has(href)) return;
    if (/nodequality\.com\/r\//i.test(href)) {
      seen.add(href);
      links.push({ label: 'NodeQuality 原报告', url: href });
    } else if (/tcpquality\.[^/]+\/r\//i.test(href)) {
      seen.add(href);
      links.push({ label: 'TcpQuality 原报告', url: href });
    } else if (/Report\.Check\.Place\//i.test(href)) {
      seen.add(href);
      links.push({ label: 'Check.Place 报告图', url: href });
    } else if (/browser\.geekbench\.com\//i.test(href)) {
      seen.add(href);
      links.push({ label: 'Geekbench 详情', url: href });
    }
  });
  return links.slice(0, 4);
}

/**
 * Extracts all structured `:::: tabs` groups from rendered post HTML.
 * Pure client-side DOMParser call — safe, deterministic, zero side effects.
 */
export function extractTabGroupsFromHtml(html: string): ReportTabGroup[] {
  if (!html || (!html.includes('nsk-magic-tabs') && !html.includes('ns-magic-tabs'))) {
    return [];
  }
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const wraps = Array.from(doc.querySelectorAll<HTMLElement>('.nsk-magic-tabs, .ns-magic-tabs'));
    if (wraps.length === 0) return [];

    const externalLinks = extractExternalReportLinks(doc);
    const groups: ReportTabGroup[] = [];

    wraps.forEach((wrap, groupIndex) => {
      const children = Array.from(wrap.children) as HTMLElement[];
      const tabs: ReportTabItem[] = [];

      for (let i = 0; i < children.length; i++) {
        const el = children[i];
        if (!el.classList.contains('nsk-magic-tab-title')) continue;
        const next = children[i + 1];
        if (!next || !next.classList.contains('nsk-magic-tab-body')) continue;
        i++;

        const title = (el.textContent || `标签 ${tabs.length + 1}`).trim();
        const bodyHtml = next.innerHTML;

        // Detect ANSI blocks & extract plain text
        const preEls = Array.from(next.querySelectorAll<HTMLPreElement>('pre'));
        let ansiPlain = '';
        let hasAnsiBlock = false;
        for (const pre of preEls) {
          const codeEl = pre.querySelector<HTMLElement>('code');
          const isAnsi = Boolean(
            pre.classList.contains('ns-ansi-pre') ||
              codeEl?.classList.contains('language-ansi') ||
              pre.querySelector('[data-ansicode="27"]') ||
              // eslint-disable-next-line no-control-regex
              /\x1b\[[0-9;]*m/.test(pre.textContent || '')
          );
          if (isAnsi) {
            hasAnsiBlock = true;
            const raw = pre.classList.contains('ns-ansi-rendered')
              ? pre.textContent || ''
              : codeEl
                ? extractRawAnsiFromCodeEl(codeEl)
                : pre.textContent || '';
            ansiPlain += (ansiPlain ? '\n' : '') + stripAnsi(raw);
          }
        }

        const imgs = Array.from(next.querySelectorAll<HTMLImageElement>('img:not(.sticker)')).map((img) => ({
          src: img.getAttribute('src') || '',
          alt: img.getAttribute('alt') || title,
        })).filter((img) => Boolean(img.src));

        const textOnly = (next.textContent || '').trim();
        const kind: ReportTabItem['kind'] =
          hasAnsiBlock ? 'ansi' : imgs.length > 0 && textOnly.length < 40 ? 'image' : 'mixed';

        tabs.push({
          index: tabs.length,
          title,
          html: bodyHtml,
          kind,
          plainText: ansiPlain || textOnly,
          maxLineCols: hasAnsiBlock ? estimateTerminalCols(ansiPlain) : 0,
          images: imgs,
        });
      }

      if (tabs.length === 0) return;

      const combinedPlain = tabs
        .filter((t) => t.kind === 'ansi')
        .map((t) => t.plainText)
        .join('\n\n');
      const metrics = extractMetricsFromPlainText(combinedPlain);
      const { kind, kindLabel } = detectReportKind(tabs, html);

      groups.push({
        groupIndex,
        kind,
        kindLabel,
        tabs,
        metrics,
        allImages: tabs.every((t) => t.kind === 'image'),
        hasAnsi: tabs.some((t) => t.kind === 'ansi'),
        externalLinks,
      });
    });

    return groups;
  } catch {
    return [];
  }
}

/**
 * Computes optimal monospace font-size (px) so a terminal block of `cols` columns
 * fits cleanly inside `containerWidthPx` without awkward horizontal scrolling.
 */
export function computeAutoFitFontSize(cols: number, containerWidthPx: number): number {
  if (!cols || cols <= 0 || !containerWidthPx || containerWidthPx <= 0) return 13;
  // Horizontal padding inside .ns-ansi-pre is 18px * 2 = 36px; monospace char advance ~ 0.605 * fontSize
  const usable = Math.max(240, containerWidthPx - 40);
  const ideal = usable / (cols * 0.61);
  return Math.max(10, Math.min(13.5, Math.round(ideal * 10) / 10));
}
