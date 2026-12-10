#!/usr/bin/env node
/**
 * tools/qa/sample-stills.mjs
 *
 * 标准化单 Chromium 高速 QA 静帧抽检工具：
 * - 清空 工程/out/qa/ 严禁新旧静帧混存
 * - 固化 3D 翻转过渡采样公式：transition = at + Math.round(dur * 0.7)（严禁取 0.5 * dur 的 rotY=90° 不可见死点），
 *   settled = at + dur + 6
 * - 自动清理 工程/out/qa/ 内的 ._* / .DS_Store 垃圾文件
 *
 * 用法：
 *   node tools/qa/sample-stills.mjs --topic "项目输出/<编号>" [--composition Main]
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { purgeJunkFiles } from '../shared/fs-clean.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');

/** 3D 翻转/动效过渡态标准采样帧（严格取 0.7 * dur，规避 0.5 * dur 侧立 90° 死点） */
export function computeTransitionSampleFrame(at, dur) {
  const safeDur = Math.max(1, Math.round(Number(dur) || 20));
  return Math.max(0, Math.round(Number(at) || 0) + Math.round(safeDur * 0.7));
}

/** 3D 翻转/动效定格态标准采样帧 */
export function computeSettledSampleFrame(at, dur) {
  const safeDur = Math.max(1, Math.round(Number(dur) || 20));
  return Math.max(0, Math.round(Number(at) || 0) + safeDur + 6);
}

function roleSampleRatio(shotRole) {
  switch (String(shotRole || '').trim()) {
    case 'evidence_video': return 0.5;
    case 'bridge_data': return 0.68;
    case 'evidence_doc': return 0.78;
    case 'mechanism_canvas': return 0.7;
    default: return 0.75;
  }
}

/** 根据 narration.generated.json 与可选 asset-coverage.json 自动生成每子镜（或母镜）高光采样帧表 */
export function buildDefaultTargets(narrationPlan, assetCoverage = null) {
  const fps = Number(narrationPlan?.fps) > 0 ? Number(narrationPlan.fps) : 30;
  const parentShots = Array.isArray(narrationPlan?.shots) ? narrationPlan.shots : [];
  const covSegments = Array.isArray(assetCoverage?.segments) ? assetCoverage.segments : [];
  const hasSubShots = covSegments.some((s) => Boolean(s?.shotRole || s?.parentShotId));

  if (hasSubShots && covSegments.length > 0) {
    const parentById = new Map(parentShots.map((p) => [String(p.id || '').toUpperCase(), p]));
    const parentCursor = new Map();
    let globalCursor = 0;
    const targets = [];

    for (const seg of covSegments) {
      const durFrames = Math.max(1, Math.round((Number(seg?.durationSec) || 1) * fps));
      const pid = String(seg?.parentShotId || '').trim().toUpperCase();
      let from = globalCursor;
      if (pid && parentById.has(pid)) {
        const p = parentById.get(pid);
        const cur = parentCursor.has(pid) ? parentCursor.get(pid) : Number(p.from) || 0;
        from = cur;
        parentCursor.set(pid, cur + durFrames);
        globalCursor = Math.max(globalCursor, cur + durFrames);
      } else {
        globalCursor += durFrames;
      }
      const ratio = roleSampleRatio(seg?.shotRole);
      const offset = durFrames <= 2 ? 0 : Math.max(1, Math.min(durFrames - 2, Math.round(durFrames * ratio)));
      targets.push({
        name: `${seg.id || 'sub'}_peak.png`,
        frame: from + offset,
        ...(seg?.shotRole ? { shotRole: seg.shotRole } : {}),
      });
    }
    return targets;
  }

  const targets = [];
  for (const shot of parentShots) {
    const from = Number(shot.from) || 0;
    const dur = Math.max(1, Number(shot.duration) || 30);
    // 默认取每个镜头 75% 处（避开入场过渡、呈现完整主画面与字幕；短镜头安全夹紧绝不为负）
    const peakOffset = dur <= 2 ? 0 : Math.max(1, Math.min(dur - 2, Math.round(dur * 0.75)));
    targets.push({
      name: `${shot.id}_peak.png`,
      frame: from + peakOffset,
    });
  }
  return targets;
}

export async function renderEpisodeQaStills(topicDir, { compositionId = 'Main', targets = null } = {}) {
  const absTopic = path.resolve(topicDir);
  const projDir = path.join(absTopic, '工程');
  const buildDir = path.join(projDir, 'build');
  const planPath = path.join(projDir, 'src', 'narration.generated.json');
  if (!fs.existsSync(buildDir)) {
    throw new Error(`找不到打包目录 ${buildDir}，请先使用底座 remotion bundle 生成 build/`);
  }
  const plan = fs.existsSync(planPath) ? JSON.parse(fs.readFileSync(planPath, 'utf8')) : { shots: [] };
  const covPath = path.join(absTopic, '素材', 'asset-coverage.json');
  const coverage = fs.existsSync(covPath) ? JSON.parse(fs.readFileSync(covPath, 'utf8')) : null;
  const finalTargets = Array.isArray(targets) && targets.length > 0 ? targets : buildDefaultTargets(plan, coverage);

  const req = createRequire(path.join(REPO_ROOT, 'workbench', 'package.json'));
  const { selectComposition, renderStill, openBrowser } = req('@remotion/renderer');

  const outDir = path.join(projDir, 'out', 'qa');
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const browser = await openBrowser('chrome', { chromiumOptions: { gl: 'angle' } });
  const rendered = [];
  try {
    const comp = await selectComposition({ serveUrl: buildDir, id: compositionId, puppeteerInstance: browser });
    for (const t of finalTargets) {
      const f = Math.min(comp.durationInFrames - 1, Math.max(0, Math.round(t.frame)));
      const output = path.join(outDir, t.name);
      await renderStill({
        composition: comp,
        serveUrl: buildDir,
        output,
        frame: f,
        puppeteerInstance: browser,
      });
      rendered.push({ name: t.name, frame: f, output });
    }
  } finally {
    await browser.close({ silent: true });
    purgeJunkFiles(outDir);
  }
  return { ok: true, count: rendered.length, outDir, rendered };
}

/** 解析 --frames 参数（支持 "120,360" 或 "S01_mid:120,S02_mid:360"） */
export function parseFramesArg(raw) {
  if (!raw) return [];
  return String(raw)
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part, idx) => {
      const colonIdx = part.lastIndexOf(':');
      if (colonIdx > 0) {
        const label = part.slice(0, colonIdx).trim();
        const frame = Number(part.slice(colonIdx + 1).trim());
        if (Number.isFinite(frame)) {
          return { name: label.endsWith('.png') ? label : `${label}.png`, frame: Math.max(0, Math.round(frame)) };
        }
      }
      const frame = Number(part);
      if (Number.isFinite(frame)) {
        return { name: `frame_${String(idx + 1).padStart(2, '0')}_f${Math.round(frame)}.png`, frame: Math.max(0, Math.round(frame)) };
      }
      return null;
    })
    .filter(Boolean);
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  let topic = '';
  let compositionId = 'Main';
  let framesRaw = '';
  let specPath = '';
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--topic' && argv[i + 1]) { topic = argv[++i]; }
    else if ((argv[i] === '--composition' || argv[i] === '--comp') && argv[i + 1]) { compositionId = argv[++i]; }
    else if (argv[i] === '--frames' && argv[i + 1]) { framesRaw = argv[++i]; }
    else if (argv[i] === '--spec' && argv[i + 1]) { specPath = argv[++i]; }
    else if (!argv[i].startsWith('--') && !topic) { topic = argv[i]; }
  }
  if (!topic) {
    console.error('用法：node tools/qa/sample-stills.mjs --topic "项目输出/<编号>" [--composition Main] [--frames "S01:120,S02:360"] [--spec frames.json]');
    process.exit(2);
  }
  let targets = null;
  if (specPath) {
    const rawSpec = JSON.parse(fs.readFileSync(path.resolve(specPath), 'utf8'));
    targets = Array.isArray(rawSpec) ? rawSpec : Array.isArray(rawSpec?.targets) ? rawSpec.targets : null;
  } else if (framesRaw) {
    targets = parseFramesArg(framesRaw);
  }
  renderEpisodeQaStills(topic, { compositionId, targets })
    .then((res) => console.log(JSON.stringify(res, null, 2)))
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
