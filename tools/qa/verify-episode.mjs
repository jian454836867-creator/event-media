#!/usr/bin/env node
/**
 * tools/qa/verify-episode.mjs
 *
 * 单集零 node_modules 编译、词元对账与智能关键帧批量抽检工具（100% 复用内置盘 workbench 依赖）：
 * 1) 零依赖 TypeScript 严格检查：在内置盘热缓存生成临时 tsconfig，显式将 react / remotion / @types
 *    映射至 /Users/mr-jian/event-media-v3/workbench/node_modules，单集工程无需安装 node_modules；
 * 2) 校验单集 src/narration.workbench.ts 镜像副本与底座 tools/narration/workbench-adapter.ts 哈希一致；
 * 3) 静态扫描 Shot*.tsx 中的 cue() / scopedCue() 查询词元，核验是否在 cueMap.ts 中真实命中（防错别字回退兜底帧）；
 * 4) 单 Chromium 实例批量关键帧抽检（可选 --no-stills 跳过）：自动识别 3D 翻转镜头并在 0.7 * dur 立体斜态采样，
 *    避开 0.5 * dur 的 90° 侧立隐形死点；每次抽检前清空旧 out/qa/ 并在收尾自动清理 ._* 元数据残留。
 *
 * 用法：
 *   node tools/qa/verify-episode.mjs <选题目录或工程目录> [--no-stills] [--bundle] [--sync-adapter] [--comp Main]
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findCueMatchInTimeline } from '../cue-sync/build-cues.mjs';
import { mapWithConcurrency } from '../shared/async-pool.mjs';
import { ensureHotDir } from '../shared/cache-paths.mjs';
import { isJunkFile, purgeJunkFiles, readdirClean, writeFileAtomic } from '../shared/fs-clean.mjs';
import {
  buildStageReceipt,
  computePublicMediaFingerprint,
  computeTreeHash,
  computeVisualPublicFingerprint,
  writeStageReceipt,
} from '../shared/provenance-kernel.mjs';
import { resolveSegmentParentId } from '../shared/investigation-rules.mjs';
import { getLatestPublicMtimeMs, getLatestSrcMtimeMs } from './archive-gate.mjs';
import {
  buildHfLayoutReport,
  formatHfLayoutBlocker,
  parseHfAuditBrowserLog,
} from './hf-layout-gate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '../..');
export const WORKBENCH_ROOT = path.join(REPO_ROOT, 'workbench');
export const WORKBENCH_TSC_BIN = path.join(WORKBENCH_ROOT, 'node_modules', '.bin', 'tsc');
export const ADAPTER_SSOT_PATH = path.join(REPO_ROOT, 'tools', 'narration', 'workbench-adapter.ts');

const sha256File = (filePath) => createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
const PLACEHOLDER_TOKEN_RE = /\[(?:Insert\s+Date|TBD|XX)\]\s*%?/i;

function stripJsComments(code) {
  return String(code || '').replace(
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    (m, lit) => (lit ? lit : ''),
  );
}

function parseCueMapJsonBlock(code, varName) {
  const marker = `export const ${varName}`;
  const idx = code.indexOf(marker);
  if (idx < 0) return null;
  const eqIdx = code.indexOf('=', idx);
  if (eqIdx < 0) return null;
  const braceStart = code.indexOf('{', eqIdx);
  if (braceStart < 0) return null;
  let depth = 0;
  let inStr = false;
  let strCh = '';
  let esc = false;
  for (let i = braceStart; i < code.length; i++) {
    const ch = code[i];
    if (inStr) {
      if (esc) {
        esc = false;
      } else if (ch === '\\') {
        esc = true;
      } else if (ch === strCh) {
        inStr = false;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inStr = true;
      strCh = ch;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(code.slice(braceStart, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function findEnclosingBlockEnd(code, declStartIndex) {
  // 从声明位置向上找最近一层未闭合的 `{`，若在顶层则返回 code.length
  let depth = 0;
  let openBrace = -1;
  for (let i = declStartIndex - 1; i >= 0; i--) {
    const ch = code[i];
    if (ch === '}') depth += 1;
    else if (ch === '{') {
      if (depth === 0) {
        openBrace = i;
        break;
      }
      depth -= 1;
    }
  }
  if (openBrace < 0) return code.length;
  depth = 0;
  for (let i = openBrace; i < code.length; i++) {
    const ch = code[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return code.length;
}

/**
 * 扫描单集工程 srcDir 下的 cue() / scopedCue() 调用词元与未替换占位符
 */
/**
 * 平衡括号与引号扫描函数调用参数列表（从 `(` 索引开始，返回顶层逗号分隔的参数源码数组）。
 */
function extractCallArgs(code, openParenIdx) {
  if (code[openParenIdx] !== '(') return null;
  const args = [];
  let cur = openParenIdx + 1;
  let argStart = cur;
  let parenDepth = 1;
  let bracketDepth = 0;
  let braceDepth = 0;
  let quote = null;
  let escaped = false;

  while (cur < code.length) {
    const ch = code[cur];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      cur += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      cur += 1;
      continue;
    }
    if (ch === '(') parenDepth += 1;
    else if (ch === ')') {
      parenDepth -= 1;
      if (parenDepth === 0) {
        const last = code.slice(argStart, cur).trim();
        if (last || args.length > 0) args.push(last);
        return { args, endIdx: cur };
      }
    } else if (ch === '[') bracketDepth += 1;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === '{') braceDepth += 1;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === ',' && parenDepth === 1 && bracketDepth === 0 && braceDepth === 0) {
      args.push(code.slice(argStart, cur).trim());
      argStart = cur + 1;
    }
    cur += 1;
  }
  return null;
}

function unquoteStaticLiteral(expr) {
  const s = String(expr || '').trim();
  if (s.length < 2) return null;
  const q = s[0];
  if ((q !== "'" && q !== '"' && q !== '`') || s[s.length - 1] !== q) return null;
  if (q === '`' && s.includes('${')) return null;
  return s.slice(1, -1).replace(/\\(['"`\\])/g, '$1');
}

function parseQueryLiteralOrArray(expr) {
  const s = String(expr || '').trim();
  const single = unquoteStaticLiteral(s);
  if (single !== null) {
    return single ? { queries: [single], label: `'${single}'` } : null;
  }
  if (!s.startsWith('[') || !s.endsWith(']')) return null;
  const inner = s.slice(1, -1);
  const items = [];
  let cur = 0;
  let itemStart = 0;
  let quote = null;
  let escaped = false;
  let depth = 0;
  while (cur <= inner.length) {
    const ch = cur < inner.length ? inner[cur] : ',';
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      cur += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      cur += 1;
      continue;
    }
    if (ch === '[' || ch === '(' || ch === '{') depth += 1;
    else if (ch === ']' || ch === ')' || ch === '}') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      const lit = unquoteStaticLiteral(inner.slice(itemStart, cur));
      if (lit) items.push(lit);
      itemStart = cur + 1;
    }
    cur += 1;
  }
  if (items.length === 0) return null;
  return { queries: items, label: `[${items.map((x) => `'${x}'`).join(', ')}]` };
}

function extractExprAt(code, startIdx) {
  let cur = startIdx;
  while (cur < code.length && /\s/.test(code[cur])) cur += 1;
  if (cur >= code.length) return null;
  const first = code[cur];
  if (first === "'" || first === '"' || first === '`') {
    let i = cur + 1;
    let escaped = false;
    while (i < code.length) {
      const ch = code[i];
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === first) return code.slice(cur, i + 1);
      i += 1;
    }
    return null;
  }
  if (first === '[') {
    let i = cur + 1;
    let depth = 1;
    let quote = null;
    let escaped = false;
    while (i < code.length) {
      const ch = code[i];
      if (quote) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === quote) quote = null;
        i += 1;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') quote = ch;
      else if (ch === '[') depth += 1;
      else if (ch === ']') {
        depth -= 1;
        if (depth === 0) return code.slice(cur, i + 1);
      }
      i += 1;
    }
  }
  return null;
}

function extractNthOption(expr) {
  if (!expr) return null;
  const m = String(expr).match(/\bnth\s*:\s*(\d+)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isInteger(n) && n >= 1 ? n : null;
}

function splitTopLevelArrayElements(arrayExpr) {
  const s = String(arrayExpr || '').trim();
  if (!s.startsWith('[') || !s.endsWith(']')) return [];
  const inner = s.slice(1, -1);
  const out = [];
  let cur = 0;
  let itemStart = 0;
  let depth = 0;
  let quote = null;
  let escaped = false;
  while (cur <= inner.length) {
    const ch = cur < inner.length ? inner[cur] : ',';
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      cur += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      cur += 1;
      continue;
    }
    if (ch === '[' || ch === '(' || ch === '{') depth += 1;
    else if (ch === ']' || ch === ')' || ch === '}') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      const piece = inner.slice(itemStart, cur).trim();
      if (piece) out.push(piece);
      itemStart = cur + 1;
    }
    cur += 1;
  }
  return out;
}

/**
 * 若单集工程目录下存在仅由 webpack 自动生成的纯缓存 node_modules/.cache，自动清理以保持零依赖轻量结构；
 * 若内部包含真实依赖包则绝不误删。
 */
export function cleanupProjectWebpackCacheOnly(projectDir) {
  if (!projectDir || projectDir === WORKBENCH_ROOT || projectDir === REPO_ROOT) return false;
  const nm = path.join(projectDir, 'node_modules');
  if (!fs.existsSync(nm)) return false;
  try {
    const entries = fs.readdirSync(nm).filter((name) => !isJunkFile(name));
    if (entries.length === 0 || (entries.length === 1 && entries[0] === '.cache')) {
      fs.rmSync(nm, { recursive: true, force: true });
      return true;
    }
  } catch {
    // ignore cleanup error
  }
  return false;
}

function buildSubShotWindowMap(srcDir) {
  const byId = new Map();
  const byBaseNorm = new Map();
  const narPath = path.join(srcDir, 'narration.generated.json');
  const projectDir = path.dirname(srcDir);
  const topicDir = path.dirname(projectDir);
  const covPath = path.join(topicDir, '素材', 'asset-coverage.json');
  if (!fs.existsSync(narPath) || !fs.existsSync(covPath)) {
    return { byId, byBaseNorm, fps: 30 };
  }
  try {
    const nar = JSON.parse(fs.readFileSync(narPath, 'utf8'));
    const cov = JSON.parse(fs.readFileSync(covPath, 'utf8'));
    const fps = Number(nar?.fps) > 0 ? Number(nar.fps) : 30;
    const parentShots = Array.isArray(nar?.shots) ? nar.shots : [];
    const covSegments = Array.isArray(cov?.segments) ? cov.segments : [];
    const parentById = new Map(parentShots.map((p) => [String(p.id || '').toUpperCase(), p]));
    const parentCursor = new Map();

    covSegments.forEach((seg, idx) => {
      const subId = String(seg?.id || '').trim().toUpperCase();
      const pid = resolveSegmentParentId(seg).toUpperCase();
      if (!subId || !pid || !parentById.has(pid)) return;
      const p = parentById.get(pid);
      const pFrom = Number(p.from) || 0;
      const dur = Number.isFinite(Number(seg.durationInFrames))
        ? Math.max(1, Math.round(Number(seg.durationInFrames)))
        : Math.max(1, Math.round((Number(seg.durationSec) || 1) * fps));
      const cur = parentCursor.has(pid) ? parentCursor.get(pid) : pFrom;
      const subFrom = Number.isFinite(Number(seg.fromFrame)) ? Math.round(Number(seg.fromFrame)) : cur;
      parentCursor.set(pid, subFrom + dur);

      const entry = {
        id: subId,
        parentId: pid,
        localOffset: Math.max(0, subFrom - pFrom),
        duration: dur,
        shotRole: String(seg.shotRole || ''),
        isLast: idx === covSegments.length - 1,
      };
      byId.set(subId, entry);
      const compact = subId.replace(/[-_]/g, '');
      const stripped = compact.replace(/^S0*/, '');
      for (const k of [compact, `SHOT${stripped}`, `SHOT0${stripped}`, `S${stripped}`, `S0${stripped}`]) {
        byBaseNorm.set(k, entry);
      }
    });
    return { byId, byBaseNorm, fps };
  } catch {
    return { byId, byBaseNorm, fps: 30 };
  }
}

/**
 * 静态扫描 src/ 中所有 cue() / cueRange() / scopedCue() / splitShotByCues() 调用，核验查询词（含候选数组、{ nth } 与顺序游标）是否在 cueMap.ts 词轴中真实命中，
 * 并在存在 asset-coverage.json 时拦截 scopedCue 跨子分镜越界静默夹紧（0.03s 闪现）与尾卡/收尾读屏不足问题。
 */
export function scanEpisodeCueTokens(srcDir) {
  const blockers = [];
  const warnings = [];
  if (!fs.existsSync(srcDir)) {
    return { checkedQueries: 0, missedQueries: [], outOfWindowQueries: [], blockers, warnings };
  }

  const cueMapPath = path.join(srcDir, 'cueMap.ts');
  let shotsMap = null;
  let aliasesMap = {};
  if (fs.existsSync(cueMapPath)) {
    const cueMapCode = fs.readFileSync(cueMapPath, 'utf8');
    shotsMap = parseCueMapJsonBlock(cueMapCode, 'CUE_WORDS');
    aliasesMap = parseCueMapJsonBlock(cueMapCode, 'CUE_ALIASES') || {};
  }
  const subWindows = buildSubShotWindowMap(srcDir);

  const files = [];
  const walk = (dir) => {
    for (const ent of readdirClean(dir, { withFileTypes: true })) {
      if (ent.name.startsWith('.') || ent.name === 'node_modules' || isJunkFile(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/i.test(ent.name) && ent.name !== 'cueMap.ts') files.push(full);
    }
  };
  walk(srcDir);

  let checkedQueries = 0;
  const missedQueries = [];
  const outOfWindowQueries = [];

  const verifyQueryHit = (rel, callLabel, shotId, parsedQ, opts = {}) => {
    if (!parsedQ) return null;
    checkedQueries += 1;
    const timeline = shotsMap[shotId];
    if (!timeline) {
      blockers.push(`${rel}: ${callLabel} 引用的母分镜 ID "${shotId}" 不在 cueMap.ts 中`);
      missedQueries.push({ file: rel, shotId, query: parsedQ.queries.length === 1 ? parsedQ.queries[0] : parsedQ.queries });
      return null;
    }
    const hit = findCueMatchInTimeline(timeline, parsedQ.queries, {
      aliases: aliasesMap[shotId] || [],
      nth: opts.nth || 1,
      minCharPos: opts.minCharPos || 0,
    });
    if (!hit) {
      blockers.push(`${rel}: ${callLabel}（母分镜 ${shotId}）未在词轴命中（MISS），请核对 tts_text 词元`);
      missedQueries.push({ file: rel, shotId, query: parsedQ.queries.length === 1 ? parsedQ.queries[0] : parsedQ.queries });
      return null;
    }
    return hit;
  };

  for (const file of files) {
    const raw = fs.readFileSync(file, 'utf8');
    const clean = stripJsComments(raw);
    const rel = path.relative(srcDir, file);

    const ph = clean.match(PLACEHOLDER_TOKEN_RE);
    if (ph) {
      blockers.push(`代码包含未替换的占位符 "${ph[0]}"（命中：${rel}）`);
    }

    if (!shotsMap) continue;

    // 1) 直接调用：cue('S04', '821Wh' | ['A', 'B']) / cueRange('S04', startQ, endQ?)
    const directCueRe = /\b(cueRange|cue)\s*\(/g;
    let m;
    while ((m = directCueRe.exec(clean)) !== null) {
      const fnName = m[1];
      const openIdx = m.index + m[0].length - 1;
      const parsed = extractCallArgs(clean, openIdx);
      if (!parsed || parsed.args.length < 2) continue;
      const shotId = unquoteStaticLiteral(parsed.args[0]);
      if (!shotId) continue;
      const startQ = parseQueryLiteralOrArray(parsed.args[1]);
      if (!startQ) continue;
      const startNth = fnName === 'cue' ? extractNthOption(parsed.args[2]) : extractNthOption(parsed.args[3]);
      const startHit = verifyQueryHit(
        rel,
        `${fnName}('${shotId}', ${startQ.label}${startNth ? `, { nth: ${startNth} }` : ''})`,
        shotId,
        startQ,
        { nth: startNth || 1 },
      );
      if (fnName === 'cueRange' && parsed.args.length >= 3) {
        const endQ = parseQueryLiteralOrArray(parsed.args[2]);
        if (endQ) {
          verifyQueryHit(
            rel,
            `cueRange('${shotId}', ..., ${endQ.label})`,
            shotId,
            endQ,
            { minCharPos: startHit ? startHit.charEnd : 0 },
          );
        }
      }
    }

    // 2) scopedCue 绑定调用：按词法块作用域隔离同名局部变量，支持字符串、数组候选与 .range(startQ, endQ)
    const scopedBindRe = /\b(?:const|let)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*scopedCue\s*\(\s*['"`]([^'"`]+)['"`]/g;
    const bindings = [];
    let sb;
    while ((sb = scopedBindRe.exec(clean)) !== null) {
      bindings.push({
        fnVar: sb[1],
        parentId: sb[2],
        declStart: sb.index,
        bodyStart: sb.index + sb[0].length,
      });
    }
    for (let bi = 0; bi < bindings.length; bi++) {
      const { fnVar, parentId, declStart, bodyStart } = bindings[bi];
      let scopeEnd = findEnclosingBlockEnd(clean, declStart);
      for (let bj = bi + 1; bj < bindings.length; bj++) {
        if (bindings[bj].fnVar === fnVar && bindings[bj].declStart < scopeEnd) {
          scopeEnd = bindings[bj].declStart;
          break;
        }
      }
      const scopeSlice = clean.slice(bodyStart, scopeEnd);
      const preDecl = clean.slice(Math.max(0, declStart - 320), declStart);
      const subMapRef = preDecl.match(/SUBSHOT_MAP\s*\[\s*['"`]([^'"`]+)['"`]\s*\]/);
      const baseNorm = path.basename(file, path.extname(file)).toUpperCase().replace(/[-_]/g, '');
      const subInfo =
        (subMapRef ? subWindows.byId.get(subMapRef[1].toUpperCase()) : null) ||
        subWindows.byBaseNorm.get(baseNorm) ||
        null;
      const isEvidenceShotFile = /<EvidenceShot\b/.test(clean);

      const callRe = new RegExp(`\\b${fnVar}(\\.range)?\\s*\\(`, 'g');
      let cm;
      while ((cm = callRe.exec(scopeSlice)) !== null) {
        const isRange = Boolean(cm[1]);
        const openIdx = cm.index + cm[0].length - 1;
        const parsed = extractCallArgs(scopeSlice, openIdx);
        if (!parsed || parsed.args.length < 1) continue;
        const startQ = parseQueryLiteralOrArray(parsed.args[0]);
        if (!startQ) continue;
        const startNth = isRange ? extractNthOption(parsed.args[2]) : extractNthOption(parsed.args[1]);
        const callLabel = `${fnVar}${isRange ? '.range' : ''}(${startQ.label}${startNth ? `, { nth: ${startNth} }` : ''})`;
        const startHit = verifyQueryHit(
          rel,
          callLabel,
          parentId,
          startQ,
          { nth: startNth || 1 },
        );
        if (!isRange && startHit && subInfo && subInfo.parentId === parentId.toUpperCase()) {
          const lineStart = Math.max(0, scopeSlice.lastIndexOf('\n', cm.index));
          const lineEndIdx = scopeSlice.indexOf('\n', parsed.endIdx);
          const stmtLine = scopeSlice.slice(lineStart, lineEndIdx < 0 ? scopeSlice.length : lineEndIdx);
          const assignedVarM = stmtLine.match(/\b(?:const|let)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=/);
          const assignedVar = assignedVarM ? assignedVarM[1] : null;
          const downstreamCapped = assignedVar
            ? new RegExp(`\\bMath\\.min\\s*\\([^;\\n]*\\b${assignedVar}\\b`).test(scopeSlice.slice(parsed.endIdx))
            : false;
          const hasExplicitCap = /\bMath\.min\s*\(/.test(stmtLine) || downstreamCapped;
          const rawLocal = startHit.frame - subInfo.localOffset;
          const queryVal = startQ.queries.length === 1 ? startQ.queries[0] : startQ.queries;
          if (rawLocal >= subInfo.duration && !hasExplicitCap) {
            blockers.push(
              `${rel}: ${callLabel} 命中母分镜帧 ${startHit.frame} 已超出子分镜 ${subInfo.id} 有效区间 [${subInfo.localOffset}..${subInfo.localOffset + subInfo.duration})（将静默夹紧至末帧 0.03s 闪现），请改用本子镜内词元`,
            );
            outOfWindowQueries.push({
              file: rel,
              subShotId: subInfo.id,
              parentId,
              query: queryVal,
              hitFrame: startHit.frame,
              subEnd: subInfo.localOffset + subInfo.duration,
              reason: 'cross_subshot_overflow',
            });
          } else if (rawLocal >= 0 && rawLocal < subInfo.duration && !hasExplicitCap && !isEvidenceShotFile) {
            const rem = subInfo.duration - rawLocal;
            const remSec = (rem / subWindows.fps).toFixed(2);
            if (subInfo.isLast && rem < 120 && /signoff|outro|closing|金句|收尾/i.test(stmtLine)) {
              blockers.push(
                `${rel}: 收尾子镜 ${subInfo.id} 的 ${callLabel} 仅余 ${rem}f (${remSec}s < 4.0s)，不满足 short_sentence/收尾 >= 4.0s 底线，请用 Math.min(..., dur - 130) 提前落位`,
              );
              outOfWindowQueries.push({
                file: rel,
                subShotId: subInfo.id,
                parentId,
                query: queryVal,
                remFrames: rem,
                reason: 'closing_under_4s',
              });
            } else if (rem < 30) {
              blockers.push(
                `${rel}: ${callLabel} 在子分镜 ${subInfo.id} 仅余 ${rem}f (${remSec}s < 1.0s)，卡片将一闪而过，请前移锚点或用 Math.min(..., dur - 105) 夹紧`,
              );
              outOfWindowQueries.push({
                file: rel,
                subShotId: subInfo.id,
                parentId,
                query: queryVal,
                remFrames: rem,
                reason: 'tail_flash_under_1s',
              });
            } else if (rem < 75) {
              warnings.push(
                `${rel}: ${callLabel} 在子分镜 ${subInfo.id} 仅余 ${rem}f (${remSec}s < 2.5s)，建议前移锚点或用 Math.min(..., dur - 105) 保证 >=3.5s 读屏`,
              );
            }
          }
        }
        if (isRange && parsed.args.length >= 2) {
          const endQ = parseQueryLiteralOrArray(parsed.args[1]);
          if (endQ) {
            verifyQueryHit(
              rel,
              `${fnVar}.range(..., ${endQ.label})`,
              parentId,
              endQ,
              { minCharPos: startHit ? startHit.charEnd : 0 },
            );
          }
        }
      }
    }

    // 3) splitShotByCues('S04', from, dur, [ { atQuery: '词' | ['A', 'B'] } ])：与 build-cues.mjs 一致从第 1..N-1 项顺序推进 searchCharCursor
    const splitRe = /\bsplitShotByCues\s*\(/g;
    let sm;
    while ((sm = splitRe.exec(clean)) !== null) {
      const openIdx = sm.index + sm[0].length - 1;
      const parsed = extractCallArgs(clean, openIdx);
      if (!parsed || parsed.args.length < 4) continue;
      const parentId = unquoteStaticLiteral(parsed.args[0]);
      if (!parentId) continue;
      const specElems = splitTopLevelArrayElements(parsed.args[3]);
      let searchCharCursor = 0;
      for (let si = 1; si < specElems.length; si += 1) {
        const elem = specElems[si];
        const atM = elem.match(/\batQuery\s*:\s*/);
        if (!atM) continue;
        const expr = extractExprAt(elem, atM.index + atM[0].length);
        const parsedQ = parseQueryLiteralOrArray(expr);
        if (!parsedQ) continue;
        const specNth = extractNthOption(elem);
        const hit = verifyQueryHit(
          rel,
          `splitShotByCues('${parentId}', [${si}].atQuery: ${parsedQ.label}${specNth ? `, nth:${specNth}` : ''})`,
          parentId,
          parsedQ,
          {
            nth: specNth || 1,
            minCharPos: specNth ? 0 : searchCharCursor,
          },
        );
        if (hit && !specNth) {
          searchCharCursor = Math.max(searchCharCursor, hit.charEnd);
        }
      }
    }
  }

  return { checkedQueries, missedQueries, outOfWindowQueries, blockers, warnings };
}

/** 解析传入路径为 { topicDir, projectDir, srcDir } */
export function resolveEpisodePaths(inputDir) {
  const abs = path.resolve(inputDir);
  if (!fs.existsSync(abs)) {
    throw new Error(`找不到目标目录：${abs}`);
  }
  if (fs.existsSync(path.join(abs, '工程', 'src'))) {
    return {
      topicDir: abs,
      projectDir: path.join(abs, '工程'),
      srcDir: path.join(abs, '工程', 'src'),
    };
  }
  if (fs.existsSync(path.join(abs, 'src'))) {
    const parent = path.dirname(abs);
    const isTopicChild = path.basename(abs) === '工程' && fs.existsSync(path.join(parent, '文案'));
    return {
      topicDir: isTopicChild ? parent : null,
      projectDir: abs,
      srcDir: path.join(abs, 'src'),
    };
  }
  return {
    topicDir: null,
    projectDir: path.dirname(abs),
    srcDir: abs,
  };
}

/**
 * 构建指向内置盘 workbench/node_modules 的零依赖临时 tsconfig.json
 */
export function buildZeroDepTsconfig(srcDir) {
  const absSrc = path.resolve(srcDir);
  const wbNodeModules = path.join(WORKBENCH_ROOT, 'node_modules');
  return {
    compilerOptions: {
      target: 'ES2022',
      lib: ['ES2022', 'DOM', 'DOM.Iterable'],
      module: 'ESNext',
      moduleResolution: 'bundler',
      allowImportingTsExtensions: true,
      resolveJsonModule: true,
      esModuleInterop: true,
      isolatedModules: true,
      moduleDetection: 'force',
      jsx: 'react-jsx',
      strict: true,
      skipLibCheck: true,
      noEmit: true,
      preserveSymlinks: true,
      baseUrl: WORKBENCH_ROOT,
      typeRoots: [path.join(wbNodeModules, '@types')],
      paths: {
        '*': ['./node_modules/*'],
        react: ['./node_modules/@types/react/index.d.ts'],
        'react/jsx-runtime': ['./node_modules/@types/react/jsx-runtime.d.ts'],
        'react/jsx-dev-runtime': ['./node_modules/@types/react/jsx-dev-runtime.d.ts'],
        'react-dom': ['./node_modules/@types/react-dom/index.d.ts'],
        'react-dom/*': ['./node_modules/@types/react-dom/*'],
        three: ['./node_modules/@types/three/index.d.ts'],
        'three/*': ['./node_modules/@types/three/*'],
      },
    },
    include: [
      path.join(absSrc, '**/*.ts'),
      path.join(absSrc, '**/*.tsx'),
    ],
    exclude: [
      path.join(absSrc, '**/__tests__/**'),
      path.join(absSrc, '**/*.test.ts'),
      path.join(absSrc, '**/*.test.tsx'),
    ],
  };
}

/**
 * 调用内置盘 workbench/node_modules/.bin/tsc 对零 node_modules 的 srcDir 执行严格类型检查
 */
export function runZeroDepTypecheck(srcDir) {
  if (!fs.existsSync(WORKBENCH_TSC_BIN)) {
    throw new Error(`找不到内置盘 TypeScript 编译器：${WORKBENCH_TSC_BIN}`);
  }
  const verifyCacheDir = ensureHotDir('verify');
  const hash = createHash('sha1').update(path.resolve(srcDir)).digest('hex').slice(0, 12);
  const tsconfigPath = path.join(verifyCacheDir, `tsconfig.verify.${hash}.json`);
  const cfg = buildZeroDepTsconfig(srcDir);
  writeFileAtomic(tsconfigPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');

  try {
    const res = spawnSync(process.execPath, [WORKBENCH_TSC_BIN, '--noEmit', '--pretty', 'false', '-p', tsconfigPath], {
      cwd: WORKBENCH_ROOT,
      encoding: 'utf8',
      timeout: 60_000,
    });
    const output = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
    const errors = output
      ? output
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
      : [];
    if (res.error) {
      errors.push(`tsc 执行异常（${res.error.code || 'ERROR'}）：${res.error.message}`);
    }
    return {
      ok: res.status === 0 && !res.error,
      exitCode: res.status ?? 1,
      tsconfigPath,
      errors,
    };
  } finally {
    try {
      fs.rmSync(tsconfigPath, { force: true });
    } catch {
      // ignore cleanup error
    }
  }
}

/**
 * 计算某个分镜/子分镜的最佳关键帧采样偏移：
 * - 若镜头代码含 CSS 3D 翻转（rotateY / preserve-3d / backfaceVisibility），统一采 0.7 * dur 立体斜态，
 *   严禁采 0.5 * dur（90° 侧立隐形死点）；
 * - 若带有 shotRole，则按职责差异化选帧（evidence_doc 0.78 / bridge_data 0.68 / mechanism_canvas 0.70 / evidence_video 0.50）；
 * - 普通镜头采 0.62 * dur（入场动效全部落定、退场淡出尚未开始的稳定阅读帧）。
 */
export function pickSmartKeyframeOffset(durationInFrames, shotCode = '', shotRole = '') {
  const dur = Math.max(1, Math.round(Number(durationInFrames) || 1));
  if (dur <= 2) return 0;
  const is3dFlip = /\brotateY\s*\(|preserve-3d|backfaceVisibility/i.test(String(shotCode || ''));
  let ratio = 0.62;
  if (is3dFlip) {
    ratio = 0.7;
  } else if (shotRole === 'evidence_doc') {
    ratio = 0.78;
  } else if (shotRole === 'bridge_data') {
    ratio = 0.68;
  } else if (shotRole === 'mechanism_canvas') {
    ratio = 0.7;
  } else if (shotRole === 'evidence_video') {
    ratio = 0.5;
  }
  return Math.max(1, Math.min(dur - 2, Math.round(dur * ratio)));
}

/**
 * 构建子分镜优先的关键帧抽检计划：若 asset-coverage.json 含子分镜元数据，按子镜粒度全覆盖抽帧（绝不漏检子镜）；
 * 否则回退到 narration.generated.json 的母分镜列表。
 */
export function buildSubShotSamplePlan(narrationPlan, assetCoverage, allTsxCode = [], maxDurationInFrames = Infinity) {
  const fps = Number(narrationPlan?.fps) > 0 ? Number(narrationPlan.fps) : 30;
  const parentShots = Array.isArray(narrationPlan?.shots) ? narrationPlan.shots : [];
  const covSegments = Array.isArray(assetCoverage?.segments) ? assetCoverage.segments : [];
  const hasSubShots = covSegments.some((s) => Boolean(s?.shotRole || resolveSegmentParentId(s)));
  const maxFrame = Number.isFinite(maxDurationInFrames) ? Math.max(0, maxDurationInFrames - 1) : Infinity;

  const findCode = (id) => {
    const rawId = String(id || '').trim().toUpperCase().replace(/[-_]/g, '');
    const stripped = rawId.replace(/^S0*/, '');
    const candidates = new Set([rawId, `SHOT${stripped}`, `SHOT0${stripped}`, `S${stripped}`, `S0${stripped}`]);
    return allTsxCode.find((f) => candidates.has(f.baseNorm))?.code || '';
  };

  if (hasSubShots && covSegments.length > 0) {
    const parentById = new Map(parentShots.map((p) => [String(p.id || '').toUpperCase(), p]));
    const parentCursor = new Map();
    let globalCursor = 0;
    const out = [];
    for (const seg of covSegments) {
      const dur = Math.max(1, Math.round((Number(seg?.durationSec) || 1) * fps));
      const pid = resolveSegmentParentId(seg).toUpperCase();
      let from = globalCursor;
      if (pid && parentById.has(pid)) {
        const p = parentById.get(pid);
        const cur = parentCursor.has(pid) ? parentCursor.get(pid) : Number(p.from) || 0;
        from = cur;
        parentCursor.set(pid, cur + dur);
        globalCursor = Math.max(globalCursor, cur + dur);
      } else {
        globalCursor += dur;
      }
      const offset = pickSmartKeyframeOffset(dur, findCode(seg.id), seg?.shotRole || '');
      const absFrame = Math.min(maxFrame, Math.max(0, from + offset));
      out.push({ label: seg.id || 'sub', frame: absFrame, shotRole: seg?.shotRole || '' });
    }
    return out;
  }

  return parentShots.map((s) => {
    const offset = pickSmartKeyframeOffset(s.duration, findCode(s.id), s.shotRole || '');
    const absFrame = Math.min(maxFrame, Math.max(0, (Number(s.from) || 0) + offset));
    return { label: s.id, frame: absFrame, shotRole: s.shotRole || '' };
  });
}

function checkAdapterMirror(srcDir, syncAdapter = false) {
  const mirrorPath = path.join(srcDir, 'narration.workbench.ts');
  if (!fs.existsSync(mirrorPath) || !fs.existsSync(ADAPTER_SSOT_PATH)) {
    return { present: false, ok: true, synced: false };
  }
  const ssotHash = sha256File(ADAPTER_SSOT_PATH);
  const mirrorHash = sha256File(mirrorPath);
  if (ssotHash === mirrorHash) {
    return { present: true, ok: true, synced: false };
  }
  if (syncAdapter) {
    writeFileAtomic(mirrorPath, fs.readFileSync(ADAPTER_SSOT_PATH, 'utf8'), 'utf8');
    return { present: true, ok: true, synced: true };
  }
  return {
    present: true,
    ok: false,
    synced: false,
    reason: 'src/narration.workbench.ts 与内置盘底座 tools/narration/workbench-adapter.ts 哈希不一致（请重跑 prepare.mjs 或追加 --sync-adapter）',
  };
}

function findEntryPoint(srcDir) {
  for (const name of ['index.ts', 'index.tsx', 'Root.tsx']) {
    const p = path.join(srcDir, name);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

async function renderEpisodeKeyframes({ projectDir, srcDir, compositionId = 'Main', concurrency = 3 }) {
  const entryPoint = findEntryPoint(srcDir);
  if (!entryPoint) {
    return { skipped: true, reason: '未找到 src/index.ts(x) 入口文件' };
  }
  const req = createRequire(path.join(WORKBENCH_ROOT, 'package.json'));
  const { bundle } = req('@remotion/bundler');
  const { openBrowser, renderStill, selectComposition } = req('@remotion/renderer');

  const outQaDir = path.join(projectDir, 'out', 'qa');
  fs.rmSync(outQaDir, { recursive: true, force: true });
  fs.mkdirSync(outQaDir, { recursive: true });

  const publicDir = path.join(projectDir, 'public');
  const tempPublic = path.join(ensureHotDir('verify'), `pub-${process.pid}-${Date.now()}`);
  fs.mkdirSync(tempPublic, { recursive: true });
  if (fs.existsSync(publicDir)) {
    fs.cpSync(publicDir, tempPublic, {
      recursive: true,
      dereference: true,
      filter: (src) => !isJunkFile(path.basename(src)),
    });
  }

  const wbModules = path.join(WORKBENCH_ROOT, 'node_modules');
  const webpackCacheDir = path.join(ensureHotDir('verify'), 'webpack-cache');
  const prevCwd = process.cwd();
  let serveUrl = null;
  let browser = null;
  try {
    // 切换至 workbench 根目录确保 Remotion 直接复用 workbench/node_modules/.remotion 本地浏览器缓存，不重复联网下载
    process.chdir(WORKBENCH_ROOT);
    serveUrl = await bundle({
      entryPoint,
      publicDir: tempPublic,
      webpackOverride: (config) => ({
        ...config,
        cache: {
          type: 'filesystem',
          cacheDirectory: webpackCacheDir,
        },
        resolve: {
          ...config.resolve,
          symlinks: false,
          modules: [wbModules, ...(config.resolve?.modules ?? ['node_modules'])],
        },
      }),
    });

    browser = typeof openBrowser === 'function' ? await openBrowser('chrome', { chromiumOptions: { gl: 'angle' } }) : null;
    const auditInputProps = { __hfAudit: true };
    const composition = await selectComposition({
      serveUrl,
      id: compositionId,
      inputProps: auditInputProps,
      ...(browser ? { puppeteerInstance: browser } : {}),
    });

    const narPath = path.join(srcDir, 'narration.generated.json');
    const allTsxCode = [];
    const walkSrc = (dir) => {
      for (const ent of readdirClean(dir, { withFileTypes: true })) {
        if (ent.name.startsWith('.') || ent.name === 'node_modules' || isJunkFile(ent.name)) continue;
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          if (dir === srcDir && (ent.name === 'lib' || ent.name === 'helpers')) continue;
          walkSrc(full);
        } else if (/\.(tsx|ts)$/i.test(ent.name)) {
          allTsxCode.push({
            name: ent.name,
            baseNorm: path.basename(ent.name, path.extname(ent.name)).toUpperCase().replace(/[-_]/g, ''),
            code: fs.readFileSync(full, 'utf8'),
          });
        }
      }
    };
    walkSrc(srcDir);

    let sampleFrames = [];
    if (fs.existsSync(narPath)) {
      const nar = JSON.parse(fs.readFileSync(narPath, 'utf8'));
      const covPath = path.join(path.dirname(projectDir), '素材', 'asset-coverage.json');
      let coverage = null;
      if (fs.existsSync(covPath)) {
        try { coverage = JSON.parse(fs.readFileSync(covPath, 'utf8')); } catch { /* ignore */ }
      }
      sampleFrames = buildSubShotSamplePlan(nar, coverage, allTsxCode, composition.durationInFrames);
    }
    if (sampleFrames.length === 0) {
      const maxF = Math.max(0, composition.durationInFrames - 1);
      sampleFrames = [0.15, 0.4, 0.7, 0.9].map((r, idx) => ({
        label: `sample${idx + 1}`,
        frame: Math.min(maxF, Math.round(maxF * r)),
      }));
    }

    const frameAudits = [];
    const rendered = await mapWithConcurrency(sampleFrames, concurrency, async (item) => {
      const outFile = path.join(outQaDir, `${item.label}-f${item.frame}.png`);
      let latestPayload = null;
      await renderStill({
        composition,
        serveUrl,
        output: outFile,
        frame: item.frame,
        imageFormat: 'png',
        inputProps: auditInputProps,
        onBrowserLog: (log) => {
          const parsed = parseHfAuditBrowserLog(log);
          if (parsed) latestPayload = parsed;
        },
        ...(browser ? { puppeteerInstance: browser } : { chromiumOptions: { gl: 'angle' } }),
      });
      frameAudits.push({
        label: item.label,
        frame: item.frame,
        payload: latestPayload,
      });
      return { label: item.label, frame: item.frame, file: outFile, audited: Boolean(latestPayload) };
    });
    const hfLayoutReport = buildHfLayoutReport({ srcDir, frameAudits });
    return { skipped: false, count: rendered.length, outQaDir, rendered, hfLayoutReport };
  } finally {
    try {
      process.chdir(prevCwd);
    } catch {
      /* ignore */
    }
    if (browser) {
      try { await browser.close({ silent: false }); } catch { /* ignore */ }
    }
    if (serveUrl) {
      fs.rmSync(serveUrl, { recursive: true, force: true });
    }
    fs.rmSync(tempPublic, { recursive: true, force: true });
    cleanupProjectWebpackCacheOnly(projectDir);
  }
}

export async function verifyEpisode(targetDir, options = {}) {
  const { topicDir, projectDir, srcDir } = resolveEpisodePaths(targetDir);
  const blockers = [];
  const warnings = [];

  cleanupProjectWebpackCacheOnly(projectDir);
  if (fs.existsSync(path.join(projectDir, 'node_modules')) && projectDir !== WORKBENCH_ROOT && projectDir !== REPO_ROOT) {
    warnings.push(`单集工程目录存在冗余 node_modules（${path.join(projectDir, 'node_modules')}），建议删除以保持零依赖轻量结构`);
  }

  const adapterCheck = checkAdapterMirror(srcDir, Boolean(options.syncAdapter));
  if (!adapterCheck.ok && adapterCheck.reason) {
    blockers.push(adapterCheck.reason);
  }

  const tscRes = runZeroDepTypecheck(srcDir);
  if (!tscRes.ok) {
    for (const err of tscRes.errors.slice(0, 25)) {
      blockers.push(`TS 编译错误：${err}`);
    }
  }

  const cueScan = scanEpisodeCueTokens(srcDir);
  warnings.push(...cueScan.warnings);
  blockers.push(...cueScan.blockers);

  let bundleCheck = { skipped: true, reason: '未启用 --bundle' };
  let stills = { skipped: true, reason: '--no-stills 已跳过静帧渲染' };
  let hfLayout = { skipped: true, reason: '--no-stills 已跳过渲染期 DOM 几何门禁' };
  let hfLayoutFullReport = null;

  // 避免 --bundle 与静帧渲染重复执行两次 webpack bundle：
  // 1) 未传 --no-stills 时，renderEpisodeKeyframes 内部已执行完整 bundle()，直接复用其结果；
  // 2) 仅在 --no-stills 且显式传 --bundle 时单独跑一次 bundle()。
  if (!options.noStills && blockers.length === 0) {
    try {
      stills = await renderEpisodeKeyframes({
        projectDir,
        srcDir,
        compositionId: options.compositionId || 'Main',
        concurrency: options.concurrency ?? 3,
      });
      if (stills.hfLayoutReport) {
        hfLayoutFullReport = stills.hfLayoutReport;
        for (const b of hfLayoutFullReport.blockers) {
          blockers.push(`HyperFrames DOM 几何阻断：${formatHfLayoutBlocker(b)}`);
        }
        for (const w of hfLayoutFullReport.warnings) {
          warnings.push(`HyperFrames DOM 几何提示：${formatHfLayoutBlocker(w)}`);
        }
        hfLayout = {
          skipped: false,
          ok: hfLayoutFullReport.ok,
          auditedFrameCount: hfLayoutFullReport.auditedFrameCount,
          totalFrameCount: hfLayoutFullReport.totalFrameCount,
          blockerCount: hfLayoutFullReport.blockers.length,
          warningCount: hfLayoutFullReport.warnings.length,
          codeCounts: hfLayoutFullReport.codeCounts,
        };
      }
      if (options.bundleOnly) {
        bundleCheck = stills.skipped
          ? { skipped: true, reason: stills.reason }
          : { skipped: false, ok: true, reusedFromStills: true };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      blockers.push(`Remotion 打包或静帧渲染失败：${msg}`);
      stills = { skipped: false, ok: false, error: msg };
      hfLayout = { skipped: false, ok: false, error: msg };
      if (options.bundleOnly) {
        bundleCheck = { skipped: false, ok: false, error: msg };
      }
    }
  } else if (options.bundleOnly && blockers.length === 0) {
    const entryPoint = findEntryPoint(srcDir);
    if (!entryPoint) {
      bundleCheck = { skipped: true, reason: '未找到 src/index.ts(x) 入口文件' };
    } else {
      const req = createRequire(path.join(WORKBENCH_ROOT, 'package.json'));
      const { bundle } = req('@remotion/bundler');
      const wbModules = path.join(WORKBENCH_ROOT, 'node_modules');
      const webpackCacheDir = path.join(ensureHotDir('verify'), 'webpack-cache');
      const prevCwd = process.cwd();
      let serveUrl = null;
      try {
        process.chdir(WORKBENCH_ROOT);
        serveUrl = await bundle({
          entryPoint,
          webpackOverride: (config) => ({
            ...config,
            cache: {
              type: 'filesystem',
              cacheDirectory: webpackCacheDir,
            },
            resolve: {
              ...config.resolve,
              symlinks: false,
              modules: [wbModules, ...(config.resolve?.modules ?? ['node_modules'])],
            },
          }),
        });
        bundleCheck = { skipped: false, ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        blockers.push(`Remotion 打包失败：${msg}`);
        bundleCheck = { skipped: false, ok: false, error: msg };
      } finally {
        try {
          process.chdir(prevCwd);
        } catch {
          /* ignore */
        }
        if (serveUrl) fs.rmSync(serveUrl, { recursive: true, force: true });
        cleanupProjectWebpackCacheOnly(projectDir);
      }
    }
  }

  const cleanTarget = topicDir || projectDir;
  const cleaned = purgeJunkFiles(cleanTarget);

  const srcTreeHash = computeTreeHash(srcDir);
  const publicDir = path.join(projectDir, 'public');
  const publicMediaHash = computePublicMediaFingerprint(publicDir);
  const visualPublicHash = computeVisualPublicFingerprint(publicDir);
  const provenance = buildStageReceipt({
    stageId: 'verify_episode',
    topicId: topicDir ? path.basename(topicDir) : path.basename(projectDir),
    inputs: { srcTreeHash, visualPublicHash, publicMediaHash },
    metrics: { blockerCount: blockers.length, stillsCount: Number(stills?.count || 0) },
    ok: blockers.length === 0,
  });

  const result = {
    ok: blockers.length === 0,
    checkedAt: new Date().toISOString(),
    provenance,
    topicDir,
    projectDir,
    srcDir,
    blockers,
    warnings,
    checks: {
      adapterMirror: adapterCheck,
      typecheck: { ok: tscRes.ok, errorCount: tscRes.errors.length },
      cueScan,
      bundle: bundleCheck,
      stills,
      hfLayout,
      junkCleaned: cleaned.removedCount,
    },
  };

  if (topicDir && fs.existsSync(path.join(topicDir, '文案'))) {
    try {
      writeStageReceipt(topicDir, provenance);
    } catch {
      /* ignore */
    }
    const reviewDir = path.join(topicDir, '文案', 'review');
    fs.mkdirSync(reviewDir, { recursive: true });
    if (hfLayoutFullReport) {
      const hfReportPath = path.join(reviewDir, 'hf-layout-report.json');
      writeFileAtomic(hfReportPath, JSON.stringify(hfLayoutFullReport, null, 2) + '\n', 'utf8');
      result.checks.hfLayout.reportPath = hfReportPath;
    }
    const officialPath = path.join(reviewDir, 'verify-episode.json');
    let reportPath = options.reportPath ? path.resolve(options.reportPath) : officialPath;

    if (options.noStills && !options.reportPath && fs.existsSync(officialPath)) {
      let prev = null;
      try {
        prev = JSON.parse(fs.readFileSync(officialPath, 'utf8'));
      } catch {
        prev = null;
      }
      const hasValidPriorStills =
        prev?.checks?.stills?.skipped !== true && Number(prev?.checks?.stills?.count || 0) > 0;
      if (hasValidPriorStills) {
        const prevCheckedMs = Number.isFinite(Date.parse(prev.checkedAt))
          ? Date.parse(prev.checkedAt)
          : fs.statSync(officialPath).mtimeMs;
        const latestVisualMs = Math.max(
          getLatestSrcMtimeMs(srcDir),
          getLatestPublicMtimeMs(path.join(projectDir, 'public')),
        );
        if (latestVisualMs <= prevCheckedMs + 1500) {
          result.checks.stills = {
            ...prev.checks.stills,
            preservedFromPriorReport: true,
          };
        } else {
          reportPath = path.join(reviewDir, 'verify-episode.fast.json');
        }
      }
    }

    writeFileAtomic(reportPath, JSON.stringify(result, null, 2) + '\n', 'utf8');
    result.reportPath = reportPath;
  }

  return result;
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const args = process.argv.slice(2);
  let target = '';
  let compositionId = 'Main';
  let noStills = false;
  let bundleOnly = false;
  let syncAdapter = false;
  let concurrency = 3;
  let reportPath = '';
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--no-stills') noStills = true;
    else if (a === '--bundle') bundleOnly = true;
    else if (a === '--sync-adapter') syncAdapter = true;
    else if ((a === '--topic' || a === '--project') && args[i + 1]) target = args[++i];
    else if ((a === '--comp' || a === '--composition') && args[i + 1]) compositionId = args[++i];
    else if (a === '--concurrency' && args[i + 1]) concurrency = Math.max(1, Number(args[++i]) || 3);
    else if (a === '--report' && args[i + 1]) reportPath = args[++i];
    else if (!a.startsWith('--') && !target) target = a;
  }
  if (!target) {
    console.error('用法：node tools/qa/verify-episode.mjs [--topic] <选题目录或工程目录> [--no-stills] [--bundle] [--sync-adapter] [--comp Main] [--concurrency 3] [--report <path>]');
    process.exit(2);
  }

  verifyEpisode(target, { noStills, bundleOnly, syncAdapter, compositionId, concurrency, reportPath })
    .then((res) => {
      console.log(JSON.stringify(res, null, 2));
      if (!res.ok) process.exit(1);
    })
    .catch((err) => {
      console.error('[verify-episode] 失败：', err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
