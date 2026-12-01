#!/usr/bin/env node
/**
 * Official Theme Sticker Pack Scaffold & Catalog Generator
 *
 * Commands:
 *   npm run sticker:list
 *   npm run sticker:sync
 *   npm run sticker:create -- <pack-id> ["显示名称"] [--from=<dir>] [--description="..."] [--rename-seq] [--upload-nodeimage] [--api-key=...]
 *   npm run sticker:upload -- <pack-id> [--api-key=...] [--force]
 *
 * Directory-as-Manifest:
 *   Each pack lives under `assets/stickers/<pack-id>/` with a `pack.json`.
 *   Running `sticker:sync` scans all packs, validates files, updates `pack.json`,
 *   and regenerates `shared/services/generated-sticker-packs.ts` consumed by
 *   both Tampermonkey userscripts and `nodeseek-extension`.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const stickersRoot = join(repoRoot, 'assets', 'stickers');
const generatedPath = join(repoRoot, 'shared', 'services', 'generated-sticker-packs.ts');

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif']);
const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
};
const WARN_FILE_BYTES = 5 * 1024 * 1024;
const NODEIMAGE_UPLOAD_URL = 'https://api.nodeimage.com/api/upload';

function parseArgs(argv) {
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
    if (
      key === 'rename-seq' ||
      key === 'upload-nodeimage' ||
      key === 'force' ||
      key === 'help' ||
      key === 'dry-run'
    ) {
      flags[key] = true;
      continue;
    }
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

function isImageFile(filename) {
  return IMAGE_EXTS.has(extname(filename).toLowerCase());
}

function naturalSort(a, b) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function listImageFilesInDir(dirPath) {
  if (!existsSync(dirPath)) return [];
  return readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && isImageFile(entry.name))
    .map((entry) => entry.name)
    .sort(naturalSort);
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function validatePackId(rawId) {
  const id = (rawId || '').trim().toLowerCase();
  if (!/^[a-z][a-z0-9_-]{1,31}$/.test(id)) {
    throw new Error(
      `非法表情包 ID "${rawId}"：仅允许 2-32 位小写字母、数字、连字符或下划线，且以字母开头。`
    );
  }
  return id;
}

function discoverPacks({ updateManifests = false } = {}) {
  mkdirSync(stickersRoot, { recursive: true });
  const entries = readdirSync(stickersRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !d.name.startsWith('__'))
    .sort((a, b) => a.name.localeCompare(b.name));

  const packs = [];
  const warnings = [];

  for (const dir of entries) {
    const packDir = join(stickersRoot, dir.name);
    const manifestFile = join(packDir, 'pack.json');
    const diskFiles = listImageFilesInDir(packDir);

    if (!existsSync(manifestFile)) {
      if (diskFiles.length > 0) {
        warnings.push(
          `目录 assets/stickers/${dir.name}/ 包含 ${diskFiles.length} 张图片但缺少 pack.json，请运行 npm run sticker:create -- ${dir.name} 初始化`
        );
      }
      continue;
    }

    const raw = JSON.parse(readFileSync(manifestFile, 'utf8'));
    const id = raw.id || dir.name;
    const diskSet = new Set(diskFiles);

    // Keep declared ordering for existing files, append any newly dropped image files
    const declared = Array.isArray(raw.files) ? raw.files.filter((f) => diskSet.has(f)) : [];
    const declaredSet = new Set(declared);
    const newlyAdded = diskFiles.filter((f) => !declaredSet.has(f));
    const files = [...declared, ...newlyAdded];

    if (files.length === 0) {
      warnings.push(`表情包 "${id}" 目录内未找到有效图片文件`);
      continue;
    }

    const coverFile =
      typeof raw.coverFile === 'string' && diskSet.has(raw.coverFile) ? raw.coverFile : files[0];

    let totalBytes = 0;
    for (const f of files) {
      const size = statSync(join(packDir, f)).size;
      totalBytes += size;
      if (size > WARN_FILE_BYTES) {
        warnings.push(
          `表情包 "${id}/${f}" 体积较大 (${formatBytes(size)})，建议压缩至 5MB 以内以保证加载速度`
        );
      }
    }

    const hostedUrls = {};
    if (raw.hostedUrls && typeof raw.hostedUrls === 'object' && !Array.isArray(raw.hostedUrls)) {
      for (const f of files) {
        const u = raw.hostedUrls[f];
        if (typeof u === 'string' && /^https?:\/\/\S+$/i.test(u.trim())) {
          hostedUrls[f] = u.trim();
        }
      }
    }

    const normalized = {
      id,
      name: (typeof raw.name === 'string' && raw.name.trim()) || id,
      description:
        (typeof raw.description === 'string' && raw.description.trim()) ||
        `内置表情包 · ${files.length} 张表情`,
      coverFile,
      files,
      ...(Object.keys(hostedUrls).length > 0 ? { hostedUrls } : {}),
      ...(typeof raw.rawBase === 'string' && raw.rawBase.trim() ? { rawBase: raw.rawBase.trim() } : {}),
      ...(typeof raw.cdnBase === 'string' && raw.cdnBase.trim() ? { cdnBase: raw.cdnBase.trim() } : {}),
    };

    if (updateManifests) {
      writeFileSync(manifestFile, JSON.stringify(normalized, null, 2) + '\n', 'utf8');
    }

    packs.push({
      ...normalized,
      basePath: `assets/stickers/${dir.name}`,
      packDir,
      manifestFile,
      totalBytes,
      hostedCount: Object.keys(hostedUrls).length,
    });
  }

  // Keep lulu18 first if present, then alphabetical
  packs.sort((a, b) => {
    if (a.id === 'lulu18') return -1;
    if (b.id === 'lulu18') return 1;
    return a.id.localeCompare(b.id);
  });

  return { packs, warnings };
}

function writeGeneratedCatalog(packs) {
  const publicPacks = packs.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    basePath: p.basePath,
    coverFile: p.coverFile,
    files: p.files,
    ...(p.hostedUrls && Object.keys(p.hostedUrls).length > 0 ? { hostedUrls: p.hostedUrls } : {}),
    ...(p.rawBase ? { rawBase: p.rawBase } : {}),
    ...(p.cdnBase ? { cdnBase: p.cdnBase } : {}),
  }));

  const content = `/* AUTO-GENERATED by scripts/stickers.mjs — DO NOT EDIT MANUALLY.
 * Run \`npm run sticker:sync\` after adding or updating packs in assets/stickers/. */

import type { ThemeOfficialStickerGroup } from '../types/nodeseek';

export const THEME_OFFICIAL_STICKER_GROUPS: ThemeOfficialStickerGroup[] = ${JSON.stringify(
    publicPacks,
    null,
    2
  )};
`;
  writeFileSync(generatedPath, content, 'utf8');
}

async function uploadSingleFileToNodeImage(filePath, filename, apiKey) {
  const ext = extname(filename).toLowerCase();
  const mime = MIME_BY_EXT[ext] || 'application/octet-stream';
  const buf = readFileSync(filePath);
  const blob = new Blob([buf], { type: mime });
  const fd = new FormData();
  fd.append('image', blob, filename);

  const res = await fetch(NODEIMAGE_UPLOAD_URL, {
    method: 'POST',
    headers: {
      'X-API-Key': apiKey,
      Accept: 'application/json',
    },
    body: fd,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`HTTP ${res.status} 非 JSON 响应: ${text.slice(0, 120)}`);
  }
  const directUrl = json?.links?.direct || json?.url || json?.data?.url || '';
  if (!res.ok || json?.success === false || !directUrl) {
    throw new Error(json?.error || json?.message || `HTTP ${res.status} 上传失败`);
  }
  return directUrl;
}

async function uploadPackToNodeImage(packId, { apiKey, force = false }) {
  const key = (apiKey || process.env.NODEIMAGE_API_KEY || '').trim();
  if (!key) {
    throw new Error(
      '缺少 NodeImage API Key：请通过 --api-key=<KEY> 或环境变量 NODEIMAGE_API_KEY 提供。'
    );
  }

  const { packs } = discoverPacks();
  const pack = packs.find((p) => p.id === packId);
  if (!pack) {
    throw new Error(`未找到官方表情包 "${packId}"`);
  }

  const hostedUrls = { ...(pack.hostedUrls || {}) };
  let uploaded = 0;
  let skipped = 0;

  for (let i = 0; i < pack.files.length; i += 1) {
    const file = pack.files[i];
    if (!force && hostedUrls[file]) {
      skipped += 1;
      continue;
    }
    const filePath = join(pack.packDir, file);
    process.stdout.write(`[stickers] (${i + 1}/${pack.files.length}) 上传 ${packId}/${file} ... `);
    const url = await uploadSingleFileToNodeImage(filePath, `${packId}-${file}`, key);
    hostedUrls[file] = url;
    uploaded += 1;
    console.log(`OK -> ${url}`);

    // Persist progressively so partial runs never lose uploaded links
    const current = JSON.parse(readFileSync(pack.manifestFile, 'utf8'));
    current.hostedUrls = hostedUrls;
    writeFileSync(pack.manifestFile, JSON.stringify(current, null, 2) + '\n', 'utf8');
  }

  console.log(`[stickers] "${packId}" 上传完成：新增 ${uploaded} 张，跳过已有 ${skipped} 张。`);
  cmdSync();
}

function cmdList() {
  const { packs, warnings } = discoverPacks();
  console.log(`Official Theme Sticker Packs (${packs.length}) in ${stickersRoot}:`);
  for (const p of packs) {
    const hostedTag =
      p.hostedCount > 0 ? `NodeImage ${p.hostedCount}/${p.files.length}` : 'GitHub Raw + jsDelivr';
    console.log(
      `  - ${p.id.padEnd(14)} ${p.name.padEnd(14)} ${String(p.files.length).padStart(3)} 张  ${formatBytes(
        p.totalBytes
      ).padStart(9)}  [${hostedTag}]`
    );
  }
  for (const w of warnings) {
    console.warn(`  [warn] ${w}`);
  }
}

function cmdSync() {
  const { packs, warnings } = discoverPacks({ updateManifests: true });
  writeGeneratedCatalog(packs);
  console.log(
    `[stickers] Synced ${packs.length} official pack(s) -> shared/services/generated-sticker-packs.ts`
  );
  for (const w of warnings) {
    console.warn(`[stickers] warn: ${w}`);
  }
}

async function cmdCreate(positional, flags) {
  const [rawId, ...nameParts] = positional;
  if (!rawId || flags.help) {
    console.log(
      '用法: npm run sticker:create -- <pack-id> ["显示名称"] [--from=/path/to/images] [--description="..."] [--rename-seq] [--upload-nodeimage] [--api-key=...]'
    );
    process.exit(flags.help ? 0 : 1);
  }

  const id = validatePackId(rawId);
  const displayName = (nameParts.join(' ') || id).trim();
  const packDir = join(stickersRoot, id);
  mkdirSync(packDir, { recursive: true });

  if (flags.from) {
    const srcDir = resolve(process.cwd(), String(flags.from));
    if (!existsSync(srcDir)) {
      throw new Error(`源图片目录不存在: ${srcDir}`);
    }
    const srcImages = listImageFilesInDir(srcDir);
    if (srcImages.length === 0) {
      throw new Error(`源目录内未找到图片文件 (png/jpg/gif/webp/avif): ${srcDir}`);
    }
    const padWidth = Math.max(2, String(srcImages.length).length);
    for (let i = 0; i < srcImages.length; i += 1) {
      const srcName = srcImages[i];
      const ext = extname(srcName).toLowerCase();
      const destName = flags['rename-seq']
        ? `${String(i + 1).padStart(padWidth, '0')}${ext}`
        : srcName;
      copyFileSync(join(srcDir, srcName), join(packDir, destName));
    }
    console.log(`[stickers] 已导入 ${srcImages.length} 张图片到 assets/stickers/${id}/`);
  }

  const files = listImageFilesInDir(packDir);
  if (files.length === 0) {
    console.log(
      `[stickers] 已创建目录 assets/stickers/${id}/，请放入图片后再运行 npm run sticker:sync`
    );
  }

  const manifestFile = join(packDir, 'pack.json');
  const existing = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : {};
  const manifest = {
    ...existing,
    id,
    name: displayName,
    description:
      (typeof flags.description === 'string' && flags.description.trim()) ||
      existing.description ||
      `内置表情包 · ${files.length} 张表情`,
    coverFile: files[0] || existing.coverFile || '01.gif',
    files,
  };
  writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`[stickers] 已写入 assets/stickers/${id}/pack.json`);

  if (files.length > 0) {
    cmdSync();
    if (flags['upload-nodeimage']) {
      await uploadPackToNodeImage(id, {
        apiKey: typeof flags['api-key'] === 'string' ? flags['api-key'] : '',
        force: Boolean(flags.force),
      });
    }
  }
}

async function main() {
  const [command = 'list', ...rest] = process.argv.slice(2);
  const { flags, positional } = parseArgs(rest);

  if (command === 'list') {
    cmdList();
  } else if (command === 'sync') {
    cmdSync();
  } else if (command === 'create') {
    await cmdCreate(positional, flags);
  } else if (command === 'upload') {
    const [rawId] = positional;
    if (!rawId || flags.help) {
      console.log('用法: npm run sticker:upload -- <pack-id> [--api-key=...] [--force]');
      process.exit(flags.help ? 0 : 1);
    }
    await uploadPackToNodeImage(validatePackId(rawId), {
      apiKey: typeof flags['api-key'] === 'string' ? flags['api-key'] : '',
      force: Boolean(flags.force),
    });
  } else {
    console.error(`未知子命令 "${command}"。支持: list | sync | create | upload`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`[stickers] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
