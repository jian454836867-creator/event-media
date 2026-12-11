/**
 * workbench/scripts/gen-preview-proxies.mjs
 *
 * 内置 SSD 轻量预览代理增量生成器（严禁写入单集 工程/public/）：
 * - 证据大图（evidence/*.{png,jpg,jpeg,webp} 且宽 > 1920 或体积 > 1.5MB）-> 1920px 宽 WebP (q=82)
 * - 实拍/过桥视频（raw/ broll/ imported/ 下 mp4/mov/webm）-> 540p -g 15 -bf 0 +faststart（优先 h264_videotoolbox，回退 libx264 ultrafast）
 * - 基于 { relPath, size, mtimeMs } SHA-1 增量指纹，未变更二次运行 < 15ms
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mapWithConcurrency } from '../../tools/shared/async-pool.mjs';
import { getPreviewProxyDir, pruneStaleProxyDirs } from '../../tools/shared/cache-paths.mjs';
import { isJunkFile, readdirClean, writeFileAtomic } from '../../tools/shared/fs-clean.mjs';
import { resolveMediaBin } from '../../tools/shared/media-bin.mjs';

const VIDEO_EXT_RE = /\.(?:mp4|mov|webm)$/i;
const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp)$/i;
const IMAGE_SIZE_THRESHOLD_BYTES = 1.5 * 1024 * 1024;
const SKIP_TOP_DIRS = new Set(['audio', 'narration', 'sfx', 'bgmlib', 'textures', 'legacy-textures']);

export function computeAssetFingerprint(relPath, stat) {
  return crypto
    .createHash('sha1')
    .update(`${relPath}|${stat.size}|${Math.round(stat.mtimeMs)}`)
    .digest('hex')
    .slice(0, 16);
}

/** 根据原相对路径计算代理相对路径（图片 -> .webp，视频 -> .mp4） */
export function proxyRelPathFor(relPath) {
  const norm = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (IMAGE_EXT_RE.test(norm)) {
    return norm.replace(IMAGE_EXT_RE, '.webp');
  }
  if (VIDEO_EXT_RE.test(norm)) {
    return norm.replace(VIDEO_EXT_RE, '.mp4');
  }
  return norm;
}

function readPngWidth(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(24);
    const n = fs.readSync(fd, buf, 0, 24, 0);
    if (n < 24 || buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return 0;
    return buf.readUInt32BE(16);
  } catch {
    return 0;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch { /* ignore */ }
    }
  }
}

function runFfmpegAsync(ffmpegBin, args) {
  return new Promise((resolveRun) => {
    const child = spawn(ffmpegBin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr?.on('data', (chunk) => {
      if (stderr.length < 4096) stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => resolveRun({ ok: false, code: -1, stderr: err.message }));
    child.on('close', (code) => resolveRun({ ok: code === 0, code: code ?? -1, stderr }));
  });
}

async function transcodeImageProxy(ffmpegBin, srcPath, dstPath) {
  fs.mkdirSync(path.dirname(dstPath), { recursive: true });
  const tmpPath = `${dstPath}.tmp-${process.pid}-${Date.now()}.webp`;
  try {
    const res = await runFfmpegAsync(ffmpegBin, [
      '-y',
      '-v', 'error',
      '-i', srcPath,
      '-vf', "scale='min(1920,iw)':-2:flags=lanczos",
      '-c:v', 'libwebp',
      '-q:v', '82',
      tmpPath,
    ]);
    if (!res.ok || !fs.existsSync(tmpPath)) {
      fs.rmSync(tmpPath, { force: true });
      return { ok: false, error: res.stderr.trim() || 'webp transcode failed' };
    }
    fs.renameSync(tmpPath, dstPath);
    return { ok: true };
  } catch (err) {
    fs.rmSync(tmpPath, { force: true });
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function transcodeVideoProxy(ffmpegBin, srcPath, dstPath) {
  fs.mkdirSync(path.dirname(dstPath), { recursive: true });
  const tmpPath = `${dstPath}.tmp-${process.pid}-${Date.now()}.mp4`;
  const vf = "scale='min(960,iw)':-2";
  const attempts =
    process.platform === 'darwin'
      ? [
          [
            '-y', '-v', 'error', '-i', srcPath,
            '-vf', vf,
            '-c:v', 'h264_videotoolbox', '-b:v', '1800k',
            '-g', '15', '-bf', '0', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '96k', '-ac', '2',
            '-movflags', '+faststart',
            tmpPath,
          ],
          [
            '-y', '-v', 'error', '-i', srcPath,
            '-vf', vf,
            '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '26',
            '-g', '15', '-bf', '0', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '96k', '-ac', '2',
            '-movflags', '+faststart',
            tmpPath,
          ],
        ]
      : [
          [
            '-y', '-v', 'error', '-i', srcPath,
            '-vf', vf,
            '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '26',
            '-g', '15', '-bf', '0', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '96k', '-ac', '2',
            '-movflags', '+faststart',
            tmpPath,
          ],
        ];

  try {
    let lastErr = '';
    for (const args of attempts) {
      fs.rmSync(tmpPath, { force: true });
      const res = await runFfmpegAsync(ffmpegBin, args);
      if (res.ok && fs.existsSync(tmpPath) && fs.statSync(tmpPath).size > 0) {
        fs.renameSync(tmpPath, dstPath);
        return { ok: true };
      }
      lastErr = res.stderr.trim() || `exit ${res.code}`;
    }
    fs.rmSync(tmpPath, { force: true });
    return { ok: false, error: lastErr || 'video proxy transcode failed' };
  } catch (err) {
    fs.rmSync(tmpPath, { force: true });
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function scanProxyableAssets(publicDir) {
  if (!publicDir || !fs.existsSync(publicDir)) return [];
  const list = [];
  const walk = (dir) => {
    for (const ent of readdirClean(dir, { withFileTypes: true })) {
      if (ent.name.startsWith('.') || isJunkFile(ent.name)) continue;
      const full = path.join(dir, ent.name);
      const rel = path.relative(publicDir, full).replace(/\\/g, '/');
      const topDir = rel.split('/')[0] || '';
      if (ent.isDirectory()) {
        if (dir === publicDir && SKIP_TOP_DIRS.has(topDir)) continue;
        walk(full);
        continue;
      }
      if (!ent.isFile()) continue;
      const stat = fs.statSync(full);
      if (VIDEO_EXT_RE.test(ent.name)) {
        list.push({ kind: 'video', relPath: rel, fullPath: full, stat });
      } else if (IMAGE_EXT_RE.test(ent.name)) {
        const isLarge = stat.size > IMAGE_SIZE_THRESHOLD_BYTES || readPngWidth(full) > 1920;
        if (isLarge) {
          list.push({ kind: 'image', relPath: rel, fullPath: full, stat });
        }
      }
    }
  };
  walk(publicDir);
  list.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return list;
}

/**
 * 为指定单集 public/ 生成或增量刷新内置 SSD 预览代理
 * @param {{ publicDir?: string, projectKey?: string, concurrency?: number, ffmpegBin?: string }} [options]
 */
export async function generatePreviewProxies({
  publicDir = '',
  projectKey = '',
  concurrency = Math.min(4, Math.max(1, os.availableParallelism ? os.availableParallelism() : 4)),
  ffmpegBin = resolveMediaBin('ffmpeg'),
} = {}) {
  if (!publicDir || !fs.existsSync(publicDir)) {
    return { ok: true, skipped: true, generated: 0, cached: 0, failed: 0, proxyDir: null };
  }
  const proxyDir = getPreviewProxyDir(projectKey || path.basename(path.dirname(publicDir)));
  pruneStaleProxyDirs(14);

  const manifestPath = path.join(proxyDir, 'proxy-manifest.json');
  let manifest = { entries: {} };
  if (fs.existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (parsed && typeof parsed.entries === 'object') manifest = parsed;
    } catch {
      manifest = { entries: {} };
    }
  }

  const assets = scanProxyableAssets(publicDir);
  const nextEntries = {};
  const todo = [];
  let cached = 0;

  for (const item of assets) {
    const hash = computeAssetFingerprint(item.relPath, item.stat);
    const proxyRel = proxyRelPathFor(item.relPath);
    const dstPath = path.join(proxyDir, proxyRel);
    const prev = manifest.entries?.[item.relPath];
    if (prev && prev.hash === hash && prev.proxyRel === proxyRel && fs.existsSync(dstPath)) {
      nextEntries[item.relPath] = prev;
      cached += 1;
    } else {
      todo.push({ ...item, hash, proxyRel, dstPath });
    }
  }

  let generated = 0;
  let failed = 0;
  const errors = [];

  if (todo.length > 0) {
    await mapWithConcurrency(todo, concurrency, async (item) => {
      const res =
        item.kind === 'image'
          ? await transcodeImageProxy(ffmpegBin, item.fullPath, item.dstPath)
          : await transcodeVideoProxy(ffmpegBin, item.fullPath, item.dstPath);
      if (res.ok) {
        generated += 1;
        nextEntries[item.relPath] = {
          kind: item.kind,
          hash: item.hash,
          proxyRel: item.proxyRel,
          updatedAt: new Date().toISOString(),
        };
      } else {
        failed += 1;
        errors.push({ relPath: item.relPath, error: res.error });
      }
    });
  }

  // 刷新 proxyDir mtime 与 manifest
  writeFileAtomic(
    manifestPath,
    JSON.stringify({ updatedAt: new Date().toISOString(), publicDir, entries: nextEntries }, null, 2) + '\n',
    'utf8',
  );

  return {
    ok: failed === 0,
    skipped: false,
    proxyDir,
    total: assets.length,
    generated,
    cached,
    failed,
    errors,
  };
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const target = process.argv[2];
  if (!target) {
    console.error('用法：node workbench/scripts/gen-preview-proxies.mjs <工程目录或选题目录> [projectKey]');
    process.exit(2);
  }
  const abs = path.resolve(target);
  const publicDir = fs.existsSync(path.join(abs, '工程', 'public'))
    ? path.join(abs, '工程', 'public')
    : fs.existsSync(path.join(abs, 'public'))
      ? path.join(abs, 'public')
      : abs;
  const projectKey = process.argv[3] || path.basename(path.dirname(publicDir));
  generatePreviewProxies({ publicDir, projectKey })
    .then((res) => {
      console.log(JSON.stringify(res, null, 2));
      if (!res.ok) process.exit(1);
    })
    .catch((err) => {
      console.error('[gen-preview-proxies] 失败：', err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
