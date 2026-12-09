#!/usr/bin/env node
/**
 * tools/cue-sync/build-cues.mjs
 *
 * 将豆包配音生成的逐字对齐文件（文案/cache/alignment_S*.json）与工程旁白计划
 * （工程/src/narration.generated.json）编译为确定性的 工程/src/cueMap.ts。
 *
 * 镜头组件只需调用：
 *   cue('S03', '409')                  // 念到 "409" 的精确本地帧（默认提前 3 帧预启动）
 *   cue('S03', ['16.5', '16 块 5'])    // 多候选词匹配
 *   cue('S16', '第一行', { nth: 1 })   // 短语匹配与第 N 次出现
 *   cueRange('S16', '第一行', '第二行') // 返回 { from, to } 供 <VoiceFocus> 使用
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function normalizeCueToken(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[\s,，、。！？!?:：;；"'“”‘’（）()《》【】\[\]—\-·]/g, '');
}

/**
 * 从单段 alignment JSON 提取按目标 fps 换算的本地逐字词轴 [{ w, f, e }]
 * @param {object} alignment alignment_Sxx.json 解析对象
 * @param {number} fps 目标帧率（默认 30）
 * @param {number} voiceOffsetFrames 旁白相对镜头起点的偏移帧（如段前停顿 gap_before_s 对应帧）
 */
export function extractShotWordTimeline(alignment, fps = 30, voiceOffsetFrames = 0) {
  const words = Array.isArray(alignment?.words) ? alignment.words : [];
  const segStartS = Number.isFinite(alignment?.start_s) ? alignment.start_s : 0;
  const out = [];
  for (const item of words) {
    const w = String(item?.word ?? '').trim();
    if (!w) continue;
    const norm = normalizeCueToken(w);
    if (!norm) continue;
    const relStartS = Number.isFinite(item.start_s) ? Math.max(0, item.start_s - segStartS) : 0;
    const relEndS = Number.isFinite(item.end_s) ? Math.max(relStartS, item.end_s - segStartS) : relStartS;
    const f = Math.max(0, Math.round(relStartS * fps + voiceOffsetFrames));
    const e = Math.max(f + 1, Math.round(relEndS * fps + voiceOffsetFrames));
    out.push({ w, f, e });
  }
  return out;
}

/** 在词轴中查找词/短语第 nth 次出现的本地帧（供单测与生成代码共享同一算法） */
export function findCueFrameInTimeline(timeline, query, opts = {}) {
  const { nth = 1, lead = 3, fallback = 18 } = opts;
  if (!Array.isArray(timeline) || timeline.length === 0) return fallback;
  const queries = (Array.isArray(query) ? query : [query])
    .map((q) => normalizeCueToken(q))
    .filter(Boolean);
  if (queries.length === 0) return fallback;

  // 预拼整段归一化字符流，并记录每个字符对应的词元索引
  let joined = '';
  const charToWordIdx = [];
  for (let i = 0; i < timeline.length; i++) {
    const norm = normalizeCueToken(timeline[i].w);
    for (let k = 0; k < norm.length; k++) {
      joined += norm[k];
      charToWordIdx.push(i);
    }
  }

  for (const q of queries) {
    let searchFrom = 0;
    let hits = 0;
    while (searchFrom <= joined.length - q.length) {
      const pos = joined.indexOf(q, searchFrom);
      if (pos < 0) break;
      hits += 1;
      if (hits === nth) {
        const wordIdx = charToWordIdx[pos] ?? 0;
        return Math.max(0, timeline[wordIdx].f - lead);
      }
      searchFrom = pos + Math.max(1, q.length);
    }
  }
  return fallback;
}

/** 生成 工程/src/cueMap.ts 的完整 TypeScript 源码 */
export function renderCueMapTs({ fps, shotsMap }) {
  return `// 自动生成，勿手改：node tools/cue-sync/build-cues.mjs
export interface CueWord {
  readonly w: string;
  readonly f: number;
  readonly e: number;
}

export interface CueOptions {
  /** 第几次出现（从 1 开始，默认 1） */
  nth?: number;
  /** 视觉预启动提前量（帧，默认 3 帧 ≈ 0.1s） */
  lead?: number;
  /** 未命中时的安全兜底帧（默认 18） */
  fallback?: number;
}

export const CUE_FPS = ${fps};

export const CUE_WORDS: Readonly<Record<string, readonly CueWord[]>> = ${JSON.stringify(shotsMap, null, 2)};

function normToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\\s,，、。！？!?:：;；"'“”‘’（）()《》【】\\[\\]—\\-·]/g, '');
}

// 模块初始化期预建各镜头归一化字符流与词元索引 + 结果记忆化表，将渲染期每帧 O(W) 正则扫描降为 O(1) 查表
interface CompiledShotIndex {
  readonly timeline: readonly CueWord[];
  readonly joined: string;
  readonly charToWordIdx: readonly number[];
}

const COMPILED_SHOTS: Record<string, CompiledShotIndex> = {};
for (const [shotId, timeline] of Object.entries(CUE_WORDS)) {
  let joined = '';
  const charToWordIdx: number[] = [];
  for (let i = 0; i < timeline.length; i++) {
    const n = normToken(timeline[i].w);
    for (let k = 0; k < n.length; k++) {
      joined += n[k];
      charToWordIdx.push(i);
    }
  }
  COMPILED_SHOTS[shotId] = { timeline, joined, charToWordIdx };
}

const CUE_MEMO = new Map<string, number>();

/** 查询指定镜头中口播念到某关键词/数字时的镜头本地触发帧（O(1) 记忆化查表） */
export function cue(
  shotId: string,
  query: string | readonly string[],
  opts: CueOptions = {},
): number {
  const { nth = 1, lead = 3, fallback = 18 } = opts;
  const compiled = COMPILED_SHOTS[shotId];
  if (!compiled || compiled.timeline.length === 0) return fallback;
  const qKey = Array.isArray(query) ? query.join('\\u0001') : String(query);
  const memoKey = \`\${shotId}|\${qKey}|\${nth}|\${lead}|\${fallback}\`;
  const hit = CUE_MEMO.get(memoKey);
  if (hit !== undefined) return hit;

  const queries = (Array.isArray(query) ? query : [query]).map(normToken).filter(Boolean);
  if (queries.length === 0) {
    CUE_MEMO.set(memoKey, fallback);
    return fallback;
  }

  const { timeline, joined, charToWordIdx } = compiled;
  for (const q of queries) {
    let searchFrom = 0;
    let hits = 0;
    while (searchFrom <= joined.length - q.length) {
      const pos = joined.indexOf(q, searchFrom);
      if (pos < 0) break;
      hits += 1;
      if (hits === nth) {
        const wordIdx = charToWordIdx[pos] ?? 0;
        const result = Math.max(0, timeline[wordIdx].f - lead);
        CUE_MEMO.set(memoKey, result);
        return result;
      }
      searchFrom = pos + Math.max(1, q.length);
    }
  }
  CUE_MEMO.set(memoKey, fallback);
  return fallback;
}

/** 查询从 startQuery 念到 endQuery 的区间帧，供 <VoiceFocus> 直接使用 */
export function cueRange(
  shotId: string,
  startQuery: string | readonly string[],
  endQuery?: string | readonly string[],
  opts: CueOptions & { endFallback?: number } = {},
): { from: number; to: number } {
  const from = cue(shotId, startQuery, opts);
  const to = endQuery
    ? cue(shotId, endQuery, { lead: opts.lead ?? 3, fallback: opts.endFallback ?? from + 120 })
    : (opts.endFallback ?? from + 180);
  return { from, to: Math.max(from + 12, to) };
}
`;
}

export function buildTopicCueMap(topicDir, options = {}) {
  const absTopic = resolve(topicDir);
  const cacheDir = join(absTopic, '文案', 'cache');
  if (!existsSync(cacheDir)) {
    throw new Error(`找不到配音对齐缓存目录：${cacheDir}`);
  }

  // 若存在工程/src/narration.generated.json，读取精确 fps 与每段旁白偏移帧
  const planPath = join(absTopic, '工程', 'src', 'narration.generated.json');
  let fps = Number(options.fps) || 30;
  const offsetByShot = new Map();
  if (existsSync(planPath)) {
    const plan = JSON.parse(readFileSync(planPath, 'utf8'));
    if (!options.fps && Number.isFinite(plan.fps) && plan.fps > 0) fps = plan.fps;
    const shots = Array.isArray(plan.shots) ? plan.shots : [];
    const voiceovers = Array.isArray(plan.voiceover) ? plan.voiceover : [];
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i];
      const vo = voiceovers[i];
      if (s?.id && vo && Number.isFinite(vo.from) && Number.isFinite(s.from)) {
        offsetByShot.set(s.id, Math.max(0, vo.from - s.from));
      }
    }
  }

  const alignFiles = readdirSync(cacheDir)
    .filter((n) => /^alignment_[^.]+\.json$/i.test(n) && !n.startsWith('._'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (alignFiles.length === 0) {
    throw new Error(`未在 ${cacheDir} 中找到 alignment_*.json`);
  }

  const shotsMap = {};
  let totalWords = 0;
  for (const file of alignFiles) {
    const raw = JSON.parse(readFileSync(join(cacheDir, file), 'utf8'));
    const shotId = String(raw.shot_id || file.replace(/^alignment_|\.json$/gi, ''));
    const voiceOffset = offsetByShot.has(shotId)
      ? offsetByShot.get(shotId)
      : Math.round((Number(raw.gap_before_s) || 0) * fps);
    const timeline = extractShotWordTimeline(raw, fps, voiceOffset);
    shotsMap[shotId] = timeline;
    totalWords += timeline.length;
  }

  const outPath = resolve(options.out || join(absTopic, '工程', 'src', 'cueMap.ts'));
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, renderCueMapTs({ fps, shotsMap }), 'utf8');

  return {
    outPath,
    fps,
    shotCount: Object.keys(shotsMap).length,
    totalWords,
    shotsMap,
  };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const topicDir = args.find((a) => !a.startsWith('--'));
  if (!topicDir) {
    console.error('用法：node tools/cue-sync/build-cues.mjs "项目输出/<编号>" [--out <path>] [--fps 30]');
    process.exit(1);
  }
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : null;
  };
  const out = getArg('--out');
  const fpsRaw = getArg('--fps');
  const res = buildTopicCueMap(topicDir, {
    out: out || undefined,
    fps: fpsRaw ? Number(fpsRaw) : undefined,
  });
  console.log(`[cue-sync] 已生成 ${res.outPath}（${res.shotCount} 个镜头，${res.totalWords} 个逐字词元 @ ${res.fps}fps）`);
}
