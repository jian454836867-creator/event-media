#!/usr/bin/env node
/**
 * 免费可商用真实视频素材采集与标准化入库工具（Pexels + Pixabay 双源自动协调）
 *
 * 用法：
 *   单条拉取：
 *     node tools/broll-fetch/fetch.mjs --topic-dir "项目输出/<编号>" --query "office typing night" --name "S01_hook_1" --duration 4
 *   批量拉取（读取 JSON 计划表）：
 *     node tools/broll-fetch/fetch.mjs --topic-dir "项目输出/<编号>" --plan "素材/broll-plan.json"
 *
 * 凭证加载顺序：环境变量 PEXELS_API_KEY / PIXABAY_API_KEY > tools/broll-fetch/.env
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mediaToolEnv } from '../narration/audio-assets.mjs';
import { mapWithConcurrency } from '../shared/async-pool.mjs';
import { ensureHotDir } from '../shared/cache-paths.mjs';
import { writeFileAtomic } from '../shared/fs-clean.mjs';
import { resolveMediaBin } from '../shared/media-bin.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ENV_FILE = join(HERE, '.env');
export const SANDBOX_NETWORK_BLOCKED_EXIT_CODE = 78;

export function isSandboxNetworkError(err) {
  const code = String(err?.code || err?.cause?.code || '').toUpperCase();
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || code === 'ENETUNREACH' || code === 'ECONNREFUSED') return true;
  const msg = String(err?.message || err || '');
  return /\b(?:ENOTFOUND|EAI_AGAIN|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ENETUNREACH|ECONNREFUSED)\b/i.test(msg);
}

export function loadBrollKeys(envFile = DEFAULT_ENV_FILE, env = process.env) {
  const fileVals = {};
  if (existsSync(envFile)) {
    const raw = readFileSync(envFile, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.trim().match(/^([A-Z0-9_]+)\s*=\s*(.+)$/);
      if (!m) continue;
      fileVals[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '');
    }
  }
  return {
    pexelsKey: String(env.PEXELS_API_KEY || fileVals.PEXELS_API_KEY || '').trim(),
    pixabayKey: String(env.PIXABAY_API_KEY || fileVals.PIXABAY_API_KEY || '').trim(),
  };
}

export async function searchPixabayVideos(query, { apiKey, perPage = 8, orientation = 'horizontal', fetchImpl = fetch } = {}) {
  if (!apiKey) return [];
  const url = new URL('https://pixabay.com/api/videos/');
  url.searchParams.set('key', apiKey);
  url.searchParams.set('q', query);
  url.searchParams.set('per_page', String(perPage));
  url.searchParams.set('safesearch', 'true');
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Pixabay API 失败 (HTTP ${res.status})`);
  const data = await res.json();
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  return hits
    .map((h) => {
      const v = h.videos?.large?.url ? h.videos.large : h.videos?.medium?.url ? h.videos.medium : h.videos?.small;
      if (!v?.url) return null;
      const w = Number(v.width || 0);
      const ht = Number(v.height || 0);
      if (orientation === 'horizontal' && w > 0 && ht > 0 && w < ht) return null;
      return {
        provider: 'pixabay',
        videoId: String(h.id),
        downloadUrl: v.url,
        sourceUrl: h.pageURL || `https://pixabay.com/videos/id-${h.id}/`,
        license: 'Pixabay Content License (Commercial Free)',
        width: w || 1920,
        height: ht || 1080,
        duration: Number(h.duration || 0),
        tags: String(h.tags || ''),
      };
    })
    .filter(Boolean);
}

export async function searchPexelsVideos(query, { apiKey, perPage = 8, orientation = 'horizontal', fetchImpl = fetch } = {}) {
  if (!apiKey) return [];
  const url = new URL('https://api.pexels.com/videos/search');
  url.searchParams.set('query', query);
  url.searchParams.set('per_page', String(perPage));
  url.searchParams.set('orientation', orientation === 'vertical' ? 'portrait' : 'landscape');
  const res = await fetchImpl(url, {
    headers: { Authorization: apiKey },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Pexels API 失败 (HTTP ${res.status})`);
  const data = await res.json();
  const videos = Array.isArray(data?.videos) ? data.videos : [];
  return videos
    .map((v) => {
      const files = Array.isArray(v.video_files) ? v.video_files : [];
      const sorted = files
        .filter((f) => f.link && Number(f.width || 0) >= 1280)
        .sort((a, b) => Math.abs(Number(a.width) - 1920) - Math.abs(Number(b.width) - 1920));
      const picked = sorted[0] || files[0];
      if (!picked?.link) return null;
      return {
        provider: 'pexels',
        videoId: String(v.id),
        downloadUrl: picked.link,
        sourceUrl: v.url || `https://www.pexels.com/video/${v.id}/`,
        license: 'Pexels License (Commercial Free)',
        width: Number(picked.width || v.width || 1920),
        height: Number(picked.height || v.height || 1080),
        duration: Number(v.duration || 0),
        tags: '',
      };
    })
    .filter(Boolean);
}

export function probeVideoDurationSec(videoPath) {
  const ffprobe = resolveMediaBin('ffprobe');
  const env = mediaToolEnv(process.env);
  const r = spawnSync(
    ffprobe,
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', videoPath],
    { env, encoding: 'utf8', timeout: 15_000 },
  );
  if (r.error || r.status !== 0) return null;
  const val = Number(String(r.stdout || '').trim());
  return Number.isFinite(val) && val > 0 ? Number(val.toFixed(2)) : null;
}

export function normalizeBrollVideo(inputPath, outputPath, { durationSec = 5, width = 1920, height = 1080, fps = 30 } = {}) {
  const ffmpeg = resolveMediaBin('ffmpeg');
  const env = mediaToolEnv(process.env);
  mkdirSync(dirname(outputPath), { recursive: true });
  const vf = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=${fps},format=yuv420p`;
  const args = [
    '-y',
    '-v', 'error',
    '-i', inputPath,
    '-t', String(Math.max(1.5, Number(durationSec) || 5)),
    '-an',
    '-vf', vf,
    '-c:v', 'libx264',
    '-g', '15',
    '-keyint_min', '15',
    '-sc_threshold', '0',
    '-preset', 'fast',
    '-crf', '18',
    '-movflags', '+faststart',
    outputPath,
  ];
  const r = spawnSync(ffmpeg, args, { env, encoding: 'utf8', timeout: 120_000 });
  if (r.error || r.status !== 0 || !existsSync(outputPath)) {
    const detail = r.error?.code === 'ETIMEDOUT'
      ? `执行超时（>120s）：${inputPath}`
      : (r.stderr || r.error?.message || 'unknown error');
    throw new Error(`ffmpeg 标准化失败：${detail}`);
  }
  return outputPath;
}

export async function fetchBrollClip({
  topicDir,
  query,
  name,
  durationSec = 5,
  provider = 'auto',
  orientation = 'horizontal',
  pickIndex = 0,
  envFile = DEFAULT_ENV_FILE,
  fetchImpl = fetch,
  skipManifestWrite = false,
}) {
  const keys = loadBrollKeys(envFile);
  if (!keys.pexelsKey && !keys.pixabayKey) {
    throw new Error('未配置 PEXELS_API_KEY 或 PIXABAY_API_KEY（请检查 tools/broll-fetch/.env）');
  }

  let results = [];
  const providerErrors = [];
  const tryOrder =
    provider === 'pexels'
      ? ['pexels', 'pixabay']
      : provider === 'pixabay'
        ? ['pixabay', 'pexels']
        : keys.pexelsKey
          ? ['pexels', 'pixabay']
          : ['pixabay', 'pexels'];

  let lastSandboxErr = null;
  for (const p of tryOrder) {
    if (p === 'pexels' && keys.pexelsKey) {
      try {
        results = await searchPexelsVideos(query, { apiKey: keys.pexelsKey, orientation, fetchImpl });
      } catch (err) {
        if (isSandboxNetworkError(err)) lastSandboxErr = err;
        providerErrors.push(`pexels: ${err instanceof Error ? err.message : String(err)}`);
        results = [];
      }
    } else if (p === 'pixabay' && keys.pixabayKey) {
      try {
        results = await searchPixabayVideos(query, { apiKey: keys.pixabayKey, orientation, fetchImpl });
      } catch (err) {
        if (isSandboxNetworkError(err)) lastSandboxErr = err;
        providerErrors.push(`pixabay: ${err instanceof Error ? err.message : String(err)}`);
        results = [];
      }
    }
    if (results.length > 0) break;
  }

  if (results.length === 0) {
    if (lastSandboxErr) {
      throw new Error(`视频素材 API 网络被沙盒拦截：${providerErrors.join('；')}（query="${query}"）`, {
        cause: lastSandboxErr.cause || lastSandboxErr,
      });
    }
    if (providerErrors.length > 0) {
      throw new Error(`视频素材 API 调用失败：${providerErrors.join('；')}（query="${query}"）`);
    }
    throw new Error(`未检索到匹配的可商用实拍视频：query="${query}"`);
  }

  // 过滤过短素材（< 1.5s），优先保留满足目标时长的候选
  const minUsableSec = 1.5;
  const longEnough = results.filter((r) => !Number.isFinite(r.duration) || r.duration === 0 || r.duration >= minUsableSec);
  if (longEnough.length === 0) {
    throw new Error(`检索结果全部过短（< ${minUsableSec}s），已过滤：query="${query}"`);
  }
  const picked = longEnough[Math.min(Math.max(0, pickIndex), longEnough.length - 1)];
  const cacheDir = ensureHotDir('broll-raw');
  const rawCached = join(cacheDir, `${picked.provider}_${picked.videoId}.mp4`);

  if (!existsSync(rawCached)) {
    const dl = await fetchImpl(picked.downloadUrl, { signal: AbortSignal.timeout(45000) });
    if (!dl.ok) throw new Error(`下载视频失败 (HTTP ${dl.status}): ${picked.downloadUrl}`);
    const buf = Buffer.from(await dl.arrayBuffer());
    writeFileAtomic(rawCached, buf);
  }

  const safeName = String(name || `broll_${picked.videoId}`).replace(/[^a-zA-Z0-9_-]/g, '_');
  const outDir = join(topicDir, '素材', 'broll');
  mkdirSync(outDir, { recursive: true });
  const finalPath = join(outDir, `${safeName}.mp4`);
  normalizeBrollVideo(rawCached, finalPath, { durationSec });

  const actualDurationSec = probeVideoDurationSec(finalPath);
  if (actualDurationSec !== null && actualDurationSec < minUsableSec) {
    throw new Error(`标准化后素材实测时长过短（${actualDurationSec}s < ${minUsableSec}s）：${finalPath}`);
  }

  const projPublicBroll = join(topicDir, '工程', 'public', 'broll');
  if (existsSync(join(topicDir, '工程', 'public'))) {
    mkdirSync(projPublicBroll, { recursive: true });
    copyFileSync(finalPath, join(projPublicBroll, `${safeName}.mp4`));
  }

  const record = {
    name: safeName,
    file: `broll/${safeName}.mp4`,
    provider: picked.provider,
    videoId: picked.videoId,
    sourceUrl: picked.sourceUrl,
    license: picked.license,
    query,
    requestedDurationSec: Number(durationSec),
    durationSec: actualDurationSec ?? Number(durationSec),
    downloadedAt: new Date().toISOString(),
  };
  if (!skipManifestWrite) {
    const manifestPath = join(outDir, 'manifest.json');
    const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { clips: [] };
    manifest.clips = [...(manifest.clips || []).filter((c) => c.name !== safeName), record];
    writeFileAtomic(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  }

  return { ok: true, path: finalPath, record };
}

export async function fetchBrollPlan(topicDir, items, { concurrency = 3, envFile = DEFAULT_ENV_FILE, fetchImpl = fetch } = {}) {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return [];
  const results = await mapWithConcurrency(list, concurrency, async (item) => {
    const r = await fetchBrollClip({
      topicDir,
      query: item.query,
      name: item.name,
      durationSec: Number(item.durationSec || item.duration || 5),
      provider: item.provider || 'auto',
      orientation: item.orientation || 'horizontal',
      pickIndex: Number(item.pickIndex || 0),
      envFile,
      fetchImpl,
      skipManifestWrite: true,
    });
    return r.record;
  });

  const outDir = join(topicDir, '素材', 'broll');
  mkdirSync(outDir, { recursive: true });
  const manifestPath = join(outDir, 'manifest.json');
  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { clips: [] };
  const byName = new Map((manifest.clips || []).map((c) => [c.name, c]));
  for (const rec of results) byName.set(rec.name, rec);
  manifest.clips = Array.from(byName.values());
  writeFileAtomic(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return results;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) out[k] = true;
      else {
        out[k] = next;
        i += 1;
      }
    }
  }
  return out;
}

const isMain = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  (async () => {
    const args = parseArgs(process.argv.slice(2));
    const topicDir = args['topic-dir'] ? resolve(String(args['topic-dir'])) : '';
    if (!topicDir) {
      console.error('用法：node tools/broll-fetch/fetch.mjs --topic-dir "项目输出/<编号>" --query "<英文动作词>" --name "S01_hook_1" [--duration 4]');
      process.exit(2);
    }

    if (args.plan) {
      const planPath = resolve(topicDir, String(args.plan));
      const plan = JSON.parse(readFileSync(planPath, 'utf8'));
      const items = Array.isArray(plan) ? plan : Array.isArray(plan.items) ? plan.items : [];
      const concurrency = Math.max(1, Number(args.concurrency) || 3);
      const results = await fetchBrollPlan(topicDir, items, { concurrency });
      console.log(JSON.stringify({ ok: true, count: results.length, clips: results }, null, 2));
    } else {
      if (!args.query) {
        console.error('缺少 --query 参数（请提供英文动作关键词，如 "office typing night"）');
        process.exit(2);
      }
      const r = await fetchBrollClip({
        topicDir,
        query: String(args.query),
        name: String(args.name || 'S01_hook_1'),
        durationSec: Number(args.duration || 5),
        provider: String(args.provider || 'auto'),
        orientation: String(args.orientation || 'horizontal'),
        pickIndex: Number(args.pick || 0),
      });
      console.log(JSON.stringify(r, null, 2));
    }
  })().catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    if (isSandboxNetworkError(err)) {
      console.error(`[broll-fetch] [SANDBOX_NETWORK_BLOCKED] 外网/DNS 被沙盒拦截（${msg}），请显式开启联网权限后重试`);
      process.exit(SANDBOX_NETWORK_BLOCKED_EXIT_CODE);
    }
    console.error(`[broll-fetch] ${msg}`);
    process.exit(1);
  });
}
