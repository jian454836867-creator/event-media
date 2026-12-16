#!/usr/bin/env node
/**
 * tools/cue-sync/build-cues.mjs
 *
 * 将豆包配音生成的逐字对齐文件（文案/cache/alignment_S*.json）与工程旁白计划
 * （工程/src/narration.generated.json）编译为确定性的 工程/src/cueMap.ts。
 *
 * 镜头组件与时间轴可调用：
 *   cue('S03', '409')                                          // 母分镜本地帧（默认提前 3 帧预启动）
 *   cue('S03', ['16.5', '16 块 5'])                            // 多候选词匹配
 *   cueRange('S16', '第一行', '第二行')                         // 返回 { from, to } 供 <VoiceFocus> 使用
 *   splitShotByCues('S04', S04.from, S04.duration, specs)      // 按台词气口自动吸附切分子分镜窗口（无重叠无黑场）
 *   const c = scopedCue('S04', sub.localOffset, sub.duration)  // 子分镜本地 0 起算词轴映射器（含 c.range(...)）
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readdirClean, writeFileAtomic } from '../shared/fs-clean.mjs';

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

/**
 * 从单段 alignment JSON 提取显示文本 → 口语展开映射（融合 number_alignments 与 lexicon_hits）
 */
export function extractShotAliases(alignment) {
  const aliases = [];
  const seen = new Set();
  const pushPair = (src, spoken) => {
    const s = normalizeCueToken(src);
    const k = normalizeCueToken(spoken);
    if (!s || !k || s === k) return;
    const key = `${s}\u0001${k}`;
    if (seen.has(key)) return;
    seen.add(key);
    aliases.push({ src: s, spoken: k });
  };
  for (const rw of Array.isArray(alignment?.spoken_rewrites) ? alignment.spoken_rewrites : []) {
    pushPair(rw?.display_token, rw?.spoken_token);
  }
  for (const rec of Array.isArray(alignment?.number_alignments) ? alignment.number_alignments : []) {
    pushPair(rec?.source_token, rec?.spoken_token);
  }
  for (const hit of Array.isArray(alignment?.lexicon_hits) ? alignment.lexicon_hits : []) {
    pushPair(hit?.src, hit?.spoken);
  }
  // 按 src 长度降序排列，防止短词先替换截断长词
  aliases.sort((a, b) => b.src.length - a.src.length);
  return aliases;
}

/**
 * 从单段 alignment JSON 提取静音停顿窗（段内 [beat]/[breath] + 段尾 hold_after_s 纯视觉呼吸窗）
 */
export function extractShotPauses(alignment, fps = 30, voiceOffsetFrames = 0, holdAfterFrames = 0) {
  const segStartS = Number.isFinite(alignment?.start_s) ? alignment.start_s : 0;
  const segDurS = Number.isFinite(alignment?.duration_s) ? alignment.duration_s : 0;
  const out = [];
  for (const p of Array.isArray(alignment?.pauses) ? alignment.pauses : []) {
    const kind = p?.kind === 'beat' || p?.kind === 'breath' ? p.kind : 'beat';
    const relStartS = Number.isFinite(p?.start_s) ? Math.max(0, p.start_s - segStartS) : 0;
    const relEndS = Number.isFinite(p?.end_s) ? Math.max(relStartS, p.end_s - segStartS) : relStartS;
    const from = Math.max(0, Math.round(relStartS * fps + voiceOffsetFrames));
    const to = Math.max(from + 1, Math.round(relEndS * fps + voiceOffsetFrames));
    const durationMs = Number.isFinite(p?.duration_ms)
      ? Math.round(p.duration_ms)
      : Math.round(((to - from) / fps) * 1000);
    out.push({ kind, from, to, durationMs });
  }
  const hFrames = Math.max(0, Math.round(Number(holdAfterFrames) || 0));
  if (hFrames > 0) {
    const voiceEndFrame = Math.max(0, Math.round(segDurS * fps + voiceOffsetFrames));
    out.push({
      kind: 'hold',
      from: voiceEndFrame,
      to: voiceEndFrame + hFrames,
      durationMs: Math.round((hFrames / fps) * 1000),
    });
  }
  return out;
}

function expandNormalizedQueries(rawQueries, aliases = []) {
  const base = (Array.isArray(rawQueries) ? rawQueries : [rawQueries])
    .map((q) => normalizeCueToken(q))
    .filter(Boolean);
  if (!Array.isArray(aliases) || aliases.length === 0) return base;
  const out = [];
  const seen = new Set();
  const add = (q) => {
    if (q && !seen.has(q)) {
      seen.add(q);
      out.push(q);
    }
  };
  for (const q of base) {
    add(q);
    let expanded = q;
    for (const { src, spoken } of aliases) {
      if (src && spoken && expanded.includes(src)) {
        expanded = expanded.replaceAll(src, spoken);
      }
    }
    add(expanded);
  }
  return out;
}

function buildTimelineCharIndex(timeline) {
  let joined = '';
  const charToWordIdx = [];
  const wordStartCharPos = [];
  for (let i = 0; i < timeline.length; i++) {
    wordStartCharPos.push(joined.length);
    const norm = normalizeCueToken(timeline[i].w);
    for (let k = 0; k < norm.length; k++) {
      joined += norm[k];
      charToWordIdx.push(i);
    }
  }
  return { joined, charToWordIdx, wordStartCharPos };
}

export function findCueMatchInTimeline(timeline, query, opts = {}) {
  const { nth = 1, lead = 3, aliases = [], minCharPos = 0 } = opts;
  if (!Array.isArray(timeline) || timeline.length === 0) return null;
  const queries = expandNormalizedQueries(query, aliases);
  if (queries.length === 0) return null;

  const { joined, charToWordIdx } = buildTimelineCharIndex(timeline);

  for (const q of queries) {
    let searchFrom = Math.max(0, minCharPos);
    let hits = 0;
    while (searchFrom <= joined.length - q.length) {
      const pos = joined.indexOf(q, searchFrom);
      if (pos < 0) break;
      hits += 1;
      if (hits === nth) {
        const wordIdx = charToWordIdx[pos] ?? 0;
        return {
          frame: Math.max(0, timeline[wordIdx].f - lead),
          charPos: pos,
          charEnd: pos + q.length,
          wordIdx,
        };
      }
      searchFrom = pos + Math.max(1, q.length);
    }
  }
  return null;
}

/** 在词轴中查找词/短语第 nth 次出现的本地帧（供单测与生成代码共享同一算法） */
export function findCueFrameInTimeline(timeline, query, opts = {}) {
  const { fallback = 18 } = opts;
  const hit = findCueMatchInTimeline(timeline, query, opts);
  return hit ? hit.frame : fallback;
}

/** 在词轴中查找从 startQuery 到 endQuery 的区间帧（endQuery 从 startQuery 命中词元之后起搜） */
export function findCueRangeInTimeline(timeline, startQuery, endQuery, opts = {}) {
  const { fallback = 18, lead = 3, endFallback, aliases = [] } = opts;
  const startHit = findCueMatchInTimeline(timeline, startQuery, { ...opts, aliases });
  const from = startHit ? startHit.frame : fallback;
  if (!endQuery) {
    return { from, to: Math.max(from + 12, endFallback ?? from + 180) };
  }
  const endHit = findCueMatchInTimeline(timeline, endQuery, {
    lead,
    aliases,
    minCharPos: startHit ? startHit.charEnd : 0,
  });
  const to = endHit ? endHit.frame : (endFallback ?? from + 120);
  return { from, to: Math.max(from + 12, to) };
}

function normalizeSubShotId(parentId, rawId, index) {
  const pid = String(parentId || '').trim();
  const rid = String(rawId || '').trim();
  if (!rid) {
    const suffix = String.fromCharCode(65 + index);
    return `${pid}-${suffix}`;
  }
  if (rid === pid || rid.startsWith(`${pid}-`) || rid.startsWith(`${pid}_`)) return rid;
  return `${pid}-${rid}`;
}

/**
 * 在 [minAllowed, maxAllowed] 范围内寻找靠近 targetOffset（±1.5s 窗口）的最长静音停顿气口帧；
 * 优先选 gap >= 2 帧的真实句间停顿，其次选最贴近 targetOffset 的词边界，绝不劈开半个词。
 */
export function findNearestPauseOffset(timeline, targetOffset, minAllowed, maxAllowed, pauseLeadFrames = 1, fps = 30) {
  if (!Array.isArray(timeline) || timeline.length < 2) return null;
  const lo = Math.max(minAllowed, Math.round(targetOffset - fps * 1.5));
  const hi = Math.min(maxAllowed, Math.round(targetOffset + fps * 1.5));
  if (lo > hi) return null;

  let bestPause = null; // { offset, gap, dist }
  let bestBoundary = null; // { offset, dist }
  for (let w = 1; w < timeline.length; w++) {
    const prevEnd = Number(timeline[w - 1]?.e ?? 0);
    const nextStart = Number(timeline[w]?.f ?? 0);
    const gap = Math.max(0, nextStart - prevEnd);
    const snapped = nextStart >= prevEnd ? Math.max(prevEnd, nextStart - pauseLeadFrames) : nextStart;
    if (snapped < lo || snapped > hi) continue;
    const dist = Math.abs(snapped - targetOffset);
    if (gap >= 2) {
      if (!bestPause || gap > bestPause.gap || (gap === bestPause.gap && dist < bestPause.dist)) {
        bestPause = { offset: snapped, gap, dist };
      }
    }
    if (!bestBoundary || dist < bestBoundary.dist) {
      bestBoundary = { offset: snapped, dist };
    }
  }
  return bestPause ? bestPause.offset : bestBoundary ? bestBoundary.offset : null;
}

/**
 * 纯函数：根据锚点词将母分镜 [parentFrom, parentFrom + parentDuration) 切分为有序无重叠无黑场的子分镜窗口。
 * 切点自动吸附到前一句尾音结束 e 与下一句起音 f 之间的停顿气口帧（与 subtitle-splitter.mjs:665 断句公式一致，绝不劈开半个词）。
 */
export function splitTimelineByCues(
  timeline,
  aliases,
  parentId,
  parentFrom,
  parentDuration,
  specs,
  opts = {},
) {
  const pid = String(parentId || '').trim();
  if (!pid) throw new Error('splitShotByCues: parentId 不能为空');
  const pFrom = Math.round(Number(parentFrom));
  const pDur = Math.round(Number(parentDuration));
  if (!Number.isFinite(pFrom) || pFrom < 0 || !Number.isFinite(pDur) || pDur < 1) {
    throw new Error(`splitShotByCues(${pid}): 非法的 parentFrom=${parentFrom} 或 parentDuration=${parentDuration}`);
  }
  if (!Array.isArray(specs) || specs.length === 0) {
    return [{ id: pid, parentId: pid, from: pFrom, duration: pDur, localOffset: 0 }];
  }
  if (specs.length === 1) {
    const singleId = specs[0]?.id ? normalizeSubShotId(pid, specs[0].id, 0) : pid;
    return [{ id: singleId, parentId: pid, from: pFrom, duration: pDur, localOffset: 0 }];
  }

  const fps = Number(opts.fps) > 0 ? Number(opts.fps) : 30;
  // 与 subtitle-splitter.mjs matchChunkBoundariesToSpokenWords 的气口前置帧一致（30fps 为 1f）
  const pauseLeadFrames = Math.max(1, Math.round((2 * fps) / 60));
  const defaultMinFrames = Math.max(1, Math.min(Math.round(fps * 1.5), Math.floor(pDur / specs.length)));

  const minFramesList = specs.map((sp) => {
    const mf = Number(sp?.minFrames);
    return Number.isFinite(mf) && mf >= 1 ? Math.round(mf) : defaultMinFrames;
  });
  const totalMinRequired = minFramesList.reduce((acc, n) => acc + n, 0);
  const scaleMin = totalMinRequired > pDur ? pDur / totalMinRequired : 1;
  const effectiveMin = minFramesList.map((n) => Math.max(1, Math.floor(n * scaleMin)));

  const cuts = [0];
  let searchCharCursor = 0;

  for (let i = 1; i < specs.length; i++) {
    const spec = specs[i] || {};
    let candidateOffset = null;

    if (spec.atQuery !== undefined && spec.atQuery !== null && Array.isArray(timeline) && timeline.length > 0) {
      const explicitNth = Number.isInteger(spec.nth) && spec.nth >= 1 ? spec.nth : null;
      const hit = explicitNth
        ? findCueMatchInTimeline(timeline, spec.atQuery, { nth: explicitNth, lead: 0, aliases, minCharPos: 0 })
        : findCueMatchInTimeline(timeline, spec.atQuery, { nth: 1, lead: 0, aliases, minCharPos: searchCharCursor });

      if (hit) {
        const wordIdx = hit.wordIdx;
        const nextStart = timeline[wordIdx].f;
        const prevEnd = wordIdx > 0 ? timeline[wordIdx - 1].e : 0;
        // 气口吸附：停在前一词尾 prevEnd 之后、下一句首音前 pauseLeadFrames 处，与字幕切点天然同帧
        candidateOffset = nextStart >= prevEnd ? Math.max(prevEnd, nextStart - pauseLeadFrames) : nextStart;
        searchCharCursor = Math.max(searchCharCursor, hit.charEnd);
      }
    }

    const prevCut = cuts[cuts.length - 1];
    const minAllowed = prevCut + effectiveMin[i - 1];
    let remainingMin = 0;
    for (let r = i; r < specs.length; r++) remainingMin += effectiveMin[r];
    const maxAllowed = pDur - remainingMin;

    if (candidateOffset === null) {
      let targetOffset;
      if (Number.isFinite(spec.fallbackFrame)) {
        const fb = Number(spec.fallbackFrame);
        targetOffset = fb > 0 && fb < 1 ? Math.round(pDur * fb) : Math.round(fb);
      } else {
        targetOffset = Math.round((pDur * i) / specs.length);
      }
      const snappedPause = findNearestPauseOffset(
        timeline,
        targetOffset,
        minAllowed,
        Math.max(minAllowed, maxAllowed),
        pauseLeadFrames,
        fps,
      );
      candidateOffset = snappedPause !== null ? snappedPause : targetOffset;
    }

    const clamped = Math.max(minAllowed, Math.min(Math.max(minAllowed, maxAllowed), Math.round(candidateOffset)));
    cuts.push(clamped);
  }
  cuts.push(pDur);

  return specs.map((spec, idx) => {
    const localOffset = cuts[idx];
    const duration = cuts[idx + 1] - localOffset;
    return {
      id: normalizeSubShotId(pid, spec?.id, idx),
      parentId: pid,
      from: pFrom + localOffset,
      duration,
      localOffset,
    };
  });
}

/**
 * 纯函数：创建绑定到某个子分镜本地坐标系（0..subDuration-1）的词轴查询器，
 * 优先匹配该子分镜时间窗内念出的词元并自动减去 localOffset，彻底消灭子分镜 useCurrentFrame() 声画错位。
 */
export function createScopedTimelineCue(timeline, aliases, localOffset = 0, subDuration = undefined) {
  const offset = Math.max(0, Math.round(Number(localOffset) || 0));
  const maxLocal =
    subDuration !== undefined && Number.isFinite(Number(subDuration)) && Number(subDuration) > 0
      ? Math.max(0, Math.round(Number(subDuration)) - 1)
      : Infinity;
  const clampLocal = (raw) => Math.max(0, Math.min(maxLocal, raw));

  const { wordStartCharPos } = buildTimelineCharIndex(Array.isArray(timeline) ? timeline : []);
  let windowMinCharPos = 0;
  if (Array.isArray(timeline) && timeline.length > 0 && offset > 0) {
    const firstInWindow = timeline.findIndex((w) => w.e > offset);
    windowMinCharPos = firstInWindow >= 0 ? (wordStartCharPos[firstInWindow] ?? 0) : (wordStartCharPos[timeline.length - 1] ?? 0);
  }

  const resolveHit = (query, opts = {}) => {
    const hasExplicitMin = typeof opts.minCharPos === 'number';
    const startMin = hasExplicitMin ? opts.minCharPos : windowMinCharPos;
    let hit = findCueMatchInTimeline(timeline, query, { ...opts, aliases, minCharPos: startMin });
    if (!hit && !hasExplicitMin && windowMinCharPos > 0) {
      hit = findCueMatchInTimeline(timeline, query, { ...opts, aliases, minCharPos: 0 });
    }
    return hit;
  };

  const fn = (query, opts = {}) => {
    const { fallback = 12 } = opts;
    const hit = resolveHit(query, opts);
    return hit ? clampLocal(hit.frame - offset) : clampLocal(fallback);
  };

  fn.range = (startQuery, endQuery, opts = {}) => {
    const { fallback = 12, lead = 3, endFallback } = opts;
    const startHit = resolveHit(startQuery, opts);
    const from = startHit ? clampLocal(startHit.frame - offset) : clampLocal(fallback);
    if (!endQuery) {
      const defaultEnd = endFallback ?? (Number.isFinite(maxLocal) ? maxLocal : from + 180);
      return { from, to: Math.max(Math.min(maxLocal, from + 12), clampLocal(defaultEnd)) };
    }
    const endHit = findCueMatchInTimeline(timeline, endQuery, {
      lead,
      aliases,
      minCharPos: startHit ? startHit.charEnd : windowMinCharPos,
    });
    const toRaw = endHit ? clampLocal(endHit.frame - offset) : clampLocal(endFallback ?? from + 120);
    return { from, to: Math.max(Math.min(maxLocal, from + 12), toRaw) };
  };

  return fn;
}

/** 生成 工程/src/cueMap.ts 的完整 TypeScript 源码 */
export function renderCueMapTs({ fps, shotsMap, aliasesMap = {}, pausesMap = {} }) {
  return `// 自动生成，勿手改：node tools/cue-sync/build-cues.mjs
export interface CueWord {
  readonly w: string;
  readonly f: number;
  readonly e: number;
}

export interface CueAlias {
  readonly src: string;
  readonly spoken: string;
}

export interface CuePauseWindow {
  readonly kind: 'beat' | 'breath' | 'hold';
  readonly from: number;
  readonly to: number;
  readonly durationMs: number;
}

export interface CueOptions {
  /** 第几次出现（从 1 开始，默认 1） */
  nth?: number;
  /** 视觉预启动提前量（帧，默认 3 帧 ≈ 0.1s） */
  lead?: number;
  /** 未命中时的安全兜底帧（默认 18） */
  fallback?: number;
}

export interface SubShotSpec {
  /** 子分镜 ID（如 'S04-A' 或简写 'A'） */
  readonly id: string;
  /** 切入锚点词（首子镜固定从 localOffset=0 起算可省略；后续子镜自动吸附到前句尾音与该词起音间的停顿气口帧） */
  readonly atQuery?: string | readonly string[];
  /** 指定匹配第几次出现（默认在前一子镜切点之后顺向匹配首次出现） */
  readonly nth?: number;
  /** 未命中词元时的兜底帧（0..1 视为母分镜比例，>=1 视为母分镜本地帧） */
  readonly fallbackFrame?: number;
  /** 单子镜最短保护帧数（默认 1.5s @ CUE_FPS，防止碎片闪切） */
  readonly minFrames?: number;
}

export interface SubShotWindow {
  readonly id: string;
  readonly parentId: string;
  readonly from: number;
  readonly duration: number;
  readonly localOffset: number;
}

export interface ScopedCueFn {
  (query: string | readonly string[], opts?: CueOptions): number;
  range: (
    startQuery: string | readonly string[],
    endQuery?: string | readonly string[],
    opts?: CueOptions & { endFallback?: number },
  ) => { from: number; to: number };
}

export const CUE_FPS = ${fps};

export const CUE_WORDS: Readonly<Record<string, readonly CueWord[]>> = ${JSON.stringify(shotsMap, null, 2)};

export const CUE_ALIASES: Readonly<Record<string, readonly CueAlias[]>> = ${JSON.stringify(aliasesMap, null, 2)};

function normToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\\s,，、。！？!?:：;；"'“”‘’（）()《》【】\\[\\]—\\-·]/g, '');
}

// 模块初始化期预建各镜头归一化字符流与词元索引 + 结果记忆化表，将渲染期每帧 O(W) 正则扫描降为 O(1) 查表
interface CompiledShotIndex {
  readonly timeline: readonly CueWord[];
  readonly aliases: readonly CueAlias[];
  readonly joined: string;
  readonly charToWordIdx: readonly number[];
  readonly wordStartCharPos: readonly number[];
}

const COMPILED_SHOTS: Record<string, CompiledShotIndex> = {};
for (const [shotId, timeline] of Object.entries(CUE_WORDS)) {
  let joined = '';
  const charToWordIdx: number[] = [];
  const wordStartCharPos: number[] = [];
  for (let i = 0; i < timeline.length; i++) {
    wordStartCharPos.push(joined.length);
    const n = normToken(timeline[i].w);
    for (let k = 0; k < n.length; k++) {
      joined += n[k];
      charToWordIdx.push(i);
    }
  }
  COMPILED_SHOTS[shotId] = {
    timeline,
    aliases: CUE_ALIASES[shotId] ?? [],
    joined,
    charToWordIdx,
    wordStartCharPos,
  };
}

interface CueMatch {
  readonly frame: number;
  readonly charPos: number;
  readonly charEnd: number;
  readonly wordIdx: number;
}

const CUE_MEMO = new Map<string, CueMatch | null>();

function expandQueries(query: string | readonly string[], aliases: readonly CueAlias[]): string[] {
  const base = (Array.isArray(query) ? query : [query]).map(normToken).filter(Boolean);
  if (aliases.length === 0) return base;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const q of base) {
    if (!seen.has(q)) {
      seen.add(q);
      out.push(q);
    }
    let expanded = q;
    for (const a of aliases) {
      if (a.src && a.spoken && expanded.includes(a.src)) {
        expanded = expanded.replaceAll(a.src, a.spoken);
      }
    }
    if (expanded && !seen.has(expanded)) {
      seen.add(expanded);
      out.push(expanded);
    }
  }
  return out;
}

function findMatch(
  shotId: string,
  query: string | readonly string[],
  opts: CueOptions & { minCharPos?: number } = {},
): CueMatch | null {
  const { nth = 1, lead = 3, minCharPos = 0 } = opts;
  const compiled = COMPILED_SHOTS[shotId];
  if (!compiled || compiled.timeline.length === 0) return null;
  const qKey = Array.isArray(query) ? query.join('\\u0001') : String(query);
  const memoKey = \`\${shotId}|\${qKey}|\${nth}|\${lead}|\${minCharPos}\`;
  if (CUE_MEMO.has(memoKey)) return CUE_MEMO.get(memoKey) ?? null;

  const queries = expandQueries(query, compiled.aliases);
  if (queries.length === 0) {
    CUE_MEMO.set(memoKey, null);
    return null;
  }

  const { timeline, joined, charToWordIdx } = compiled;
  for (const q of queries) {
    let searchFrom = Math.max(0, minCharPos);
    let hits = 0;
    while (searchFrom <= joined.length - q.length) {
      const pos = joined.indexOf(q, searchFrom);
      if (pos < 0) break;
      hits += 1;
      if (hits === nth) {
        const wordIdx = charToWordIdx[pos] ?? 0;
        const result: CueMatch = {
          frame: Math.max(0, timeline[wordIdx].f - lead),
          charPos: pos,
          charEnd: pos + q.length,
          wordIdx,
        };
        CUE_MEMO.set(memoKey, result);
        return result;
      }
      searchFrom = pos + Math.max(1, q.length);
    }
  }
  CUE_MEMO.set(memoKey, null);
  return null;
}

/** 查询指定镜头中口播念到某关键词/数字时的镜头本地触发帧（O(1) 记忆化查表） */
export function cue(
  shotId: string,
  query: string | readonly string[],
  opts: CueOptions = {},
): number {
  const { fallback = 18 } = opts;
  const hit = findMatch(shotId, query, opts);
  return hit ? hit.frame : fallback;
}

/** 查询从 startQuery 念到 endQuery 的区间帧（endQuery 严格从 startQuery 命中词元之后开始搜索），供 <VoiceFocus> 直接使用 */
export function cueRange(
  shotId: string,
  startQuery: string | readonly string[],
  endQuery?: string | readonly string[],
  opts: CueOptions & { endFallback?: number } = {},
): { from: number; to: number } {
  const { fallback = 18, lead = 3, endFallback } = opts;
  const startHit = findMatch(shotId, startQuery, opts);
  const from = startHit ? startHit.frame : fallback;
  if (!endQuery) {
    return { from, to: Math.max(from + 12, endFallback ?? from + 180) };
  }
  const endHit = findMatch(shotId, endQuery, {
    lead,
    minCharPos: startHit ? startHit.charEnd : 0,
  });
  const to = endHit ? endHit.frame : (endFallback ?? from + 120);
  return { from, to: Math.max(from + 12, to) };
}

function normSubId(parentId: string, rawId: string, index: number): string {
  const pid = parentId.trim();
  const rid = (rawId ?? '').trim();
  if (!rid) return \`\${pid}-\${String.fromCharCode(65 + index)}\`;
  if (rid === pid || rid.startsWith(\`\${pid}-\`) || rid.startsWith(\`\${pid}_\`)) return rid;
  return \`\${pid}-\${rid}\`;
}

/**
 * 按台词切入锚点词将母分镜 [parentFrom, parentFrom + parentDuration) 切分为严丝合缝的子分镜窗口。
 * 切点自动吸附到前句尾音结束与后句起音之间的停顿气口帧（与字幕断句点同帧对齐，绝不劈开半个词）。
 */
export function splitShotByCues(
  parentId: string,
  parentFrom: number,
  parentDuration: number,
  specs: readonly SubShotSpec[],
): SubShotWindow[] {
  const pid = parentId.trim();
  const pFrom = Math.round(parentFrom);
  const pDur = Math.round(parentDuration);
  if (!pid || !Number.isFinite(pFrom) || pFrom < 0 || !Number.isFinite(pDur) || pDur < 1) {
    throw new Error(\`splitShotByCues(\${parentId}): 非法的起止帧参数\`);
  }
  if (!specs || specs.length === 0) {
    return [{ id: pid, parentId: pid, from: pFrom, duration: pDur, localOffset: 0 }];
  }
  if (specs.length === 1) {
    const singleId = specs[0]?.id ? normSubId(pid, specs[0].id, 0) : pid;
    return [{ id: singleId, parentId: pid, from: pFrom, duration: pDur, localOffset: 0 }];
  }

  const compiled = COMPILED_SHOTS[pid];
  const timeline = compiled?.timeline ?? [];
  const pauseLeadFrames = Math.max(1, Math.round((2 * CUE_FPS) / 60));
  const defaultMinFrames = Math.max(1, Math.min(Math.round(CUE_FPS * 1.5), Math.floor(pDur / specs.length)));

  const minFramesList = specs.map((sp) =>
    sp.minFrames !== undefined && Number.isFinite(sp.minFrames) && sp.minFrames >= 1
      ? Math.round(sp.minFrames)
      : defaultMinFrames,
  );
  const totalMin = minFramesList.reduce((a, b) => a + b, 0);
  const scaleMin = totalMin > pDur ? pDur / totalMin : 1;
  const effectiveMin = minFramesList.map((n) => Math.max(1, Math.floor(n * scaleMin)));

  const cuts: number[] = [0];
  let searchCharCursor = 0;

  for (let i = 1; i < specs.length; i++) {
    const spec = specs[i];
    let candidateOffset: number | null = null;
    if (spec.atQuery !== undefined && timeline.length > 0) {
      const hit =
        spec.nth !== undefined && spec.nth >= 1
          ? findMatch(pid, spec.atQuery, { nth: spec.nth, lead: 0, minCharPos: 0 })
          : findMatch(pid, spec.atQuery, { nth: 1, lead: 0, minCharPos: searchCharCursor });
      if (hit) {
        const nextStart = timeline[hit.wordIdx].f;
        const prevEnd = hit.wordIdx > 0 ? timeline[hit.wordIdx - 1].e : 0;
        candidateOffset = nextStart >= prevEnd ? Math.max(prevEnd, nextStart - pauseLeadFrames) : nextStart;
        searchCharCursor = Math.max(searchCharCursor, hit.charEnd);
      }
    }
    const prevCut = cuts[cuts.length - 1];
    const minAllowed = prevCut + effectiveMin[i - 1];
    let remainingMin = 0;
    for (let r = i; r < specs.length; r++) remainingMin += effectiveMin[r];
    const maxAllowed = pDur - remainingMin;

    if (candidateOffset === null) {
      let targetOffset: number;
      if (spec.fallbackFrame !== undefined && Number.isFinite(spec.fallbackFrame)) {
        targetOffset =
          spec.fallbackFrame > 0 && spec.fallbackFrame < 1
            ? Math.round(pDur * spec.fallbackFrame)
            : Math.round(spec.fallbackFrame);
      } else {
        targetOffset = Math.round((pDur * i) / specs.length);
      }
      // 无 atQuery 或未命中时，在 ±1.5s 窗口内自动吸附最长静音停顿气口/词边界，绝不劈开半个词
      const lo = Math.max(minAllowed, Math.round(targetOffset - CUE_FPS * 1.5));
      const hi = Math.min(Math.max(minAllowed, maxAllowed), Math.round(targetOffset + CUE_FPS * 1.5));
      let bestPause: { offset: number; gap: number; dist: number } | null = null;
      let bestBoundary: { offset: number; dist: number } | null = null;
      if (timeline.length >= 2 && lo <= hi) {
        for (let w = 1; w < timeline.length; w++) {
          const prevEnd = timeline[w - 1].e;
          const nextStart = timeline[w].f;
          const gap = Math.max(0, nextStart - prevEnd);
          const snapped = nextStart >= prevEnd ? Math.max(prevEnd, nextStart - pauseLeadFrames) : nextStart;
          if (snapped < lo || snapped > hi) continue;
          const dist = Math.abs(snapped - targetOffset);
          if (gap >= 2 && (!bestPause || gap > bestPause.gap || (gap === bestPause.gap && dist < bestPause.dist))) {
            bestPause = { offset: snapped, gap, dist };
          }
          if (!bestBoundary || dist < bestBoundary.dist) {
            bestBoundary = { offset: snapped, dist };
          }
        }
      }
      candidateOffset = bestPause ? bestPause.offset : bestBoundary ? bestBoundary.offset : targetOffset;
    }

    cuts.push(Math.max(minAllowed, Math.min(Math.max(minAllowed, maxAllowed), Math.round(candidateOffset))));
  }
  cuts.push(pDur);

  return specs.map((spec, idx) => {
    const localOffset = cuts[idx];
    const duration = cuts[idx + 1] - localOffset;
    return {
      id: normSubId(pid, spec.id, idx),
      parentId: pid,
      from: pFrom + localOffset,
      duration,
      localOffset,
    };
  });
}

/**
 * 生成子分镜专属本地词轴查询器：优先锁定该子分镜时间窗 [localOffset, ...) 内念到的词元，
 * 并自动减去 localOffset（可选按 subDuration 夹紧上界），杜绝子分镜内 useCurrentFrame() 从 0 起算引发的声画错位。
 */
export function scopedCue(
  parentId: string,
  localOffset: number,
  subDuration?: number,
): ScopedCueFn {
  const offset = Math.max(0, Math.round(localOffset || 0));
  const maxLocal =
    subDuration !== undefined && Number.isFinite(subDuration) && subDuration > 0
      ? Math.max(0, Math.round(subDuration) - 1)
      : Infinity;
  const clampLocal = (raw: number) => Math.max(0, Math.min(maxLocal, raw));

  const compiled = COMPILED_SHOTS[parentId];
  let windowMinCharPos = 0;
  if (compiled && compiled.timeline.length > 0 && offset > 0) {
    const idx = compiled.timeline.findIndex((w) => w.e > offset);
    windowMinCharPos =
      idx >= 0
        ? (compiled.wordStartCharPos[idx] ?? 0)
        : (compiled.wordStartCharPos[compiled.timeline.length - 1] ?? 0);
  }

  const resolveHit = (query: string | readonly string[], opts: CueOptions = {}) => {
    let hit = findMatch(parentId, query, { ...opts, minCharPos: windowMinCharPos });
    if (!hit && windowMinCharPos > 0) {
      hit = findMatch(parentId, query, { ...opts, minCharPos: 0 });
    }
    return hit;
  };

  const fn = ((query: string | readonly string[], opts: CueOptions = {}) => {
    const { fallback = 12 } = opts;
    const hit = resolveHit(query, opts);
    return hit ? clampLocal(hit.frame - offset) : clampLocal(fallback);
  }) as ScopedCueFn;

  fn.range = (
    startQuery: string | readonly string[],
    endQuery?: string | readonly string[],
    opts: CueOptions & { endFallback?: number } = {},
  ) => {
    const { fallback = 12, lead = 3, endFallback } = opts;
    const startHit = resolveHit(startQuery, opts);
    const from = startHit ? clampLocal(startHit.frame - offset) : clampLocal(fallback);
    if (!endQuery) {
      const defEnd = endFallback ?? (Number.isFinite(maxLocal) ? maxLocal : from + 180);
      return { from, to: Math.max(Math.min(maxLocal, from + 12), clampLocal(defEnd)) };
    }
    const endHit = findMatch(parentId, endQuery, {
      lead,
      minCharPos: startHit ? startHit.charEnd : windowMinCharPos,
    });
    const toRaw = endHit ? clampLocal(endHit.frame - offset) : clampLocal(endFallback ?? from + 120);
    return { from, to: Math.max(Math.min(maxLocal, from + 12), toRaw) };
  };

  return fn;
}

export const CUE_PAUSES: Record<string, readonly CuePauseWindow[]> = ${JSON.stringify(pausesMap, null, 2)};

/** 查询母分镜内第 nth 处 [beat] 悬停重锤静音窗（从 1 起算，供大字重锤卡精准卡在蓄力结束帧砸出） */
export function beatWindow(shotId: string, nth = 1): CuePauseWindow | null {
  const list = (CUE_PAUSES[shotId] || []).filter((p) => p.kind === 'beat');
  return list[Math.max(0, nth - 1)] || null;
}

/** 查询母分镜尾部的 hold_after_s 纯视觉呼吸窗（无字幕、BGM 侧链回升） */
export function holdWindow(shotId: string): CuePauseWindow | null {
  return (CUE_PAUSES[shotId] || []).find((p) => p.kind === 'hold') || null;
}
`;
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchVoiceoverForShot(shot, voiceovers) {
  if (!shot?.id || !Array.isArray(voiceovers) || voiceovers.length === 0) return null;
  const sid = String(shot.id);
  const direct = voiceovers.find((vo) => vo && (vo.shotId === sid || vo.id === sid || vo.label === sid));
  if (direct) return direct;
  const srcRe = new RegExp(`(?:^|[/\\\\_])${escapeRegExp(sid)}(?:\\.[a-z0-9]+)?$`, 'i');
  const bySrc = voiceovers.find((vo) => typeof vo?.src === 'string' && srcRe.test(vo.src));
  if (bySrc) return bySrc;
  if (Number.isFinite(shot.from) && Number.isFinite(shot.duration)) {
    const sEnd = shot.from + shot.duration;
    return voiceovers.find((vo) => Number.isFinite(vo?.from) && vo.from >= shot.from && vo.from < sEnd) || null;
  }
  return null;
}

export function buildTopicCueMap(topicDir, options = {}) {
  const absTopic = resolve(topicDir);
  const cacheDir = join(absTopic, '文案', 'cache');
  if (!existsSync(cacheDir)) {
    throw new Error(`找不到配音对齐缓存目录：${cacheDir}`);
  }

  // 若存在工程/src/narration.generated.json，按 shotId（而非数组下标）匹配每段旁白偏移帧
  const planPath = join(absTopic, '工程', 'src', 'narration.generated.json');
  let fps = Number(options.fps) || 30;
  const offsetByShot = new Map();
  const holdFramesByShot = new Map();
  if (existsSync(planPath)) {
    const plan = JSON.parse(readFileSync(planPath, 'utf8'));
    if (!options.fps && Number.isFinite(plan.fps) && plan.fps > 0) fps = plan.fps;
    const shots = Array.isArray(plan.shots) ? plan.shots : [];
    const voiceovers = Array.isArray(plan.voiceover) ? plan.voiceover : [];
    for (const s of shots) {
      if (!s?.id || !Number.isFinite(s.from)) continue;
      const vo = matchVoiceoverForShot(s, voiceovers);
      if (vo && Number.isFinite(vo.from)) {
        offsetByShot.set(s.id, Math.max(0, vo.from - s.from));
      }
      if (Number.isFinite(s.holdAfterFrames) && s.holdAfterFrames > 0) {
        holdFramesByShot.set(s.id, s.holdAfterFrames);
      }
    }
  }

  const alignFiles = readdirClean(cacheDir)
    .filter((n) => /^alignment_[^.]+\.json$/i.test(n))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (alignFiles.length === 0) {
    throw new Error(`未在 ${cacheDir} 中找到 alignment_*.json`);
  }

  const shotsMap = {};
  const aliasesMap = {};
  const pausesMap = {};
  let totalWords = 0;
  for (const file of alignFiles) {
    const raw = JSON.parse(readFileSync(join(cacheDir, file), 'utf8'));
    const shotId = String(raw.shot_id || file.replace(/^alignment_|\.json$/gi, ''));
    const voiceOffset = offsetByShot.has(shotId)
      ? offsetByShot.get(shotId)
      : Math.round((Number(raw.gap_before_s) || 0) * fps);
    const holdFrames = holdFramesByShot.has(shotId)
      ? holdFramesByShot.get(shotId)
      : Math.round((Number(raw.hold_after_s) || 0) * fps);
    const timeline = extractShotWordTimeline(raw, fps, voiceOffset);
    const aliases = extractShotAliases(raw);
    const pauses = extractShotPauses(raw, fps, voiceOffset, holdFrames);
    shotsMap[shotId] = timeline;
    if (aliases.length > 0) aliasesMap[shotId] = aliases;
    if (pauses.length > 0) pausesMap[shotId] = pauses;
    totalWords += timeline.length;
  }

  const outPath = resolve(options.out || join(absTopic, '工程', 'src', 'cueMap.ts'));
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileAtomic(outPath, renderCueMapTs({ fps, shotsMap, aliasesMap, pausesMap }), 'utf8');

  return {
    outPath,
    fps,
    shotCount: Object.keys(shotsMap).length,
    totalWords,
    shotsMap,
    aliasesMap,
    pausesMap,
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
    if (idx < 0 || idx + 1 >= args.length) return null;
    const next = args[idx + 1];
    return next && !next.startsWith('--') ? next : null;
  };
  const out = getArg('--out');
  const fpsRaw = getArg('--fps');
  const res = buildTopicCueMap(topicDir, {
    out: out || undefined,
    fps: fpsRaw ? Number(fpsRaw) : undefined,
  });
  console.log(`[cue-sync] 已生成 ${res.outPath}（${res.shotCount} 个镜头，${res.totalWords} 个逐字词元 @ ${res.fps}fps）`);
}
