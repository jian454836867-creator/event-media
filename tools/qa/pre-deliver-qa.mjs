#!/usr/bin/env node
/**
 * 归档前一键机器 QA（无需 MP4，秒级执行）
 * 1) 校验 narration.generated.json（无 estimated 估算段、字幕不越界、单条字数 ≤ 22 字）
 * 2) 校验 public/audio/sfx/audio-manifest.json（白名单许可 CC0 / CC-BY 与调查模式克制音效）
 * 3) 若存在 交付包/package.json，执行 8 平台文本/结构硬校验
 * 4) 调查模式与三级子分镜静态代码门禁：
 *    - 禁用 before-after-slider-scrub、禁止 preserve-3d 直挂 filter/opacity
 *    - ① evidence_video 子分镜若 import/渲染数据卡片或数字跳变组件直接 P0 阻断
 *    - ② <SourceCredit> 静态视觉像素估算超出 780px 直接阻断
 *    - ③ Shot*.tsx 实际 staticFile(...) / 媒体文件名与 asset-coverage.json / workbench.ts 双向对账防漂移
 * 5) 扫描 素材/ 与 工程/public/media/ 生成素材审片墙（文案/review/clip-sheet.jpg）并自动递归清理 ._* 残留
 *
 * 用法：node tools/qa/pre-deliver-qa.mjs "项目输出/<编号>"
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { EDITORIAL_COMPONENT_NAMES } from '../../assets/lib/catalog/catalog.ts';
import {
  EVIDENCE_MAX_SINGLE_VIEW_SPAN_Y,
  analyzeEvidenceFocusSpan,
  computeSourceCreditLayout,
} from '../../assets/lib/helpers/subshotMetrics.ts';
import { PLATFORMS, validatePublishPackage } from '../../workbench/scripts/cover-package.mjs';
import { mediaToolEnv } from '../narration/audio-assets.mjs';
import { isJunkFile, purgeJunkFiles, readdirClean, writeFileAtomic } from '../shared/fs-clean.mjs';
import {
  buildStageReceipt,
  computePublicMediaFingerprint,
  computeTopicMetaFileDigests,
  computeTopicMetaFingerprint,
  computeTreeHash,
  writeStageReceipt,
} from '../shared/provenance-kernel.mjs';
import {
  CAPTION_MAX_VISUAL_CHARS,
  PARENT_SHOT_DURATION_TOLERANCE_SEC,
  PARENT_SHOT_MAX_DURATION_SEC,
  TIER_RHYTHM_CONTRACTS,
  TTS_PACING_CONFIG,
  UPSTREAM_FIDELITY_CONTRACT,
  checkOpeningBlacklist,
  checkScriptListenability,
  checkSpokenScriptStyle,
  classifyEvidenceSourceRole,
  extractArchetypeComponentsFromTsx,
  isAllowedSfxLicense,
  isLegacyContractExempt,
  isPreShotMixGateExempt,
  measureCaptionVisualChars,
  resolveProjectProfile,
  resolveScriptDurationTier,
  resolveSegmentParentId,
  validateAssetCoverage,
  validateClaimInvariants,
  validateEpisodeDefaultContractLock,
  validateInvestigationSfx,
  validateLockedEvidenceConsumption,
  validateReadingBudgets,
  validateVernacularLedger,
  validateVisualMotifFidelity,
} from '../shared/investigation-rules.mjs';
import { computeSpokenTextHash, resolveScriptSchema } from '../doubao-tts/pronunciation-files.mjs';
import { validateFeishuScriptApproval } from '../feishu-review/feishu-approval-guard.mjs';
import { resolveMediaBin } from '../shared/media-bin.mjs';
import { computeSrcFingerprint, formatHfLayoutBlocker } from './hf-layout-gate.mjs';

const QA_HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ASSETS_LIB_DIR = path.resolve(QA_HERE, '../../assets/lib');

const [NODE_MAJOR, NODE_MINOR] = String(process.versions.node || '0.0')
  .split('.')
  .map((v) => Number(v) || 0);
if (NODE_MAJOR < 22 || (NODE_MAJOR === 22 && NODE_MINOR < 6)) {
  console.error(`[pre-deliver-qa] 需要 Node.js >= 22.6（当前 ${process.versions.node}）`);
  process.exit(2);
}

const MEDIA_EXT = /\.(png|jpe?g|webp|mp4|mov|mkv|webm)$/i;
const VIDEO_EXT = /\.(mp4|mov|mkv|webm)$/i;
const CODE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs)$/i;

/** evidence_video 子分镜严禁引入或渲染的数据卡片/数字跳变/画布叠加组件黑名单 */
const BANNED_IN_EVIDENCE_VIDEO_COMPONENTS = [
  'DigitRoll',
  'TornPaperCard',
  'VoiceNumber',
  'ShotFrame',
  'EvidenceShot',
  'CutoutHero',
  'LoopingBgVideo',
  'VerticalTicker',
  'CollageStage',
  'PaperTitleCard',
];

function listMediaFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  const walk = (current) => {
    let entries;
    try {
      entries = readdirClean(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || isJunkFile(entry.name)) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && MEDIA_EXT.test(entry.name)) {
        out.push(full);
      }
    }
  };
  walk(dir);
  return out.sort();
}

function listSourceFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  const walk = (current) => {
    let entries;
    try {
      entries = readdirClean(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules' || isJunkFile(entry.name)) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && CODE_EXT.test(entry.name)) {
        out.push(full);
      }
    }
  };
  walk(dir);
  return out.sort();
}

export function buildClipSheet(topicDir, outPath, { force = false } = {}) {
  const files = [
    ...listMediaFiles(path.join(topicDir, '素材')),
    ...listMediaFiles(path.join(topicDir, '工程', 'public', 'media')),
  ].slice(0, 24);
  if (files.length === 0) return { generated: false, count: 0, path: null };

  // 若 clip-sheet.jpg 已存在且晚于全部素材文件修改时间，跳过重复 ffmpeg 解码
  if (!force && fs.existsSync(outPath)) {
    try {
      const sheetMtime = fs.statSync(outPath).mtimeMs;
      let latestMediaMtime = 0;
      for (const f of files) {
        const mt = fs.statSync(f).mtimeMs;
        if (mt > latestMediaMtime) latestMediaMtime = mt;
      }
      if (sheetMtime >= latestMediaMtime) {
        return { generated: true, cached: true, count: files.length, path: outPath };
      }
    } catch {
      /* fall through to rebuild */
    }
  }

  const ffmpegBin = resolveMediaBin('ffmpeg');
  const env = mediaToolEnv(process.env);
  const cols = Math.min(4, files.length);
  const rows = Math.ceil(files.length / cols);

  const inputs = [];
  const scaleChains = [];
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    if (VIDEO_EXT.test(file)) {
      inputs.push('-ss', '00:00:01', '-i', file);
    } else {
      inputs.push('-i', file);
    }
    scaleChains.push(
      `[${i}:v]scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:(ow-iw)/2:(oh-ih)/2:color=#111318,setsar=1,format=yuv420p,trim=end_frame=1,setpts=PTS-STARTPTS[v${i}]`,
    );
  }
  const concat = `${files.map((_, i) => `[v${i}]`).join('')}concat=n=${files.length}:v=1:a=0,tile=${cols}x${rows}:padding=8:color=#0B0D12`;
  const single = spawnSync(ffmpegBin, ['-y', '-v', 'error', ...inputs, '-filter_complex', `${scaleChains.join(';')};${concat}`, '-frames:v', '1', outPath], {
    env,
    encoding: 'utf8',
    timeout: 60_000,
  });
  if (single.status === 0 && fs.existsSync(outPath)) {
    return { generated: true, count: files.length, path: outPath };
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-clip-thumbs-'));
  const thumbs = [];
  try {
    files.forEach((file, idx) => {
      const thumb = path.join(tmpDir, `t_${String(idx).padStart(2, '0')}.jpg`);
      const vf = 'scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:(ow-iw)/2:(oh-ih)/2:color=#111318,setsar=1,format=yuv420p';
      const args = VIDEO_EXT.test(file)
        ? ['-y', '-v', 'error', '-ss', '00:00:01', '-i', file, '-frames:v', '1', '-vf', vf, thumb]
        : ['-y', '-v', 'error', '-i', file, '-frames:v', '1', '-vf', vf, thumb];
      const r = spawnSync(ffmpegBin, args, { env, encoding: 'utf8', timeout: 60_000 });
      if (r.status === 0 && fs.existsSync(thumb)) thumbs.push(thumb);
    });
    if (thumbs.length === 0) return { generated: false, count: files.length, path: null };
    const fbCols = Math.min(4, thumbs.length);
    const fbRows = Math.ceil(thumbs.length / fbCols);
    const fbInputs = thumbs.flatMap((t) => ['-i', t]);
    const fbFilter = `${thumbs.map((_, i) => `[${i}:v]`).join('')}concat=n=${thumbs.length}:v=1:a=0,tile=${fbCols}x${fbRows}:padding=8:color=#0B0D12`;
    const r = spawnSync(ffmpegBin, ['-y', '-v', 'error', ...fbInputs, '-filter_complex', fbFilter, '-frames:v', '1', outPath], {
      env,
      encoding: 'utf8',
      timeout: 60_000,
    });
    return { generated: r.status === 0 && fs.existsSync(outPath), count: thumbs.length, path: outPath };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function readJsonChecked(filePath, blockers, label) {
  if (!fs.existsSync(filePath)) return { exists: false, data: null, error: null };
  try {
    return { exists: true, data: JSON.parse(fs.readFileSync(filePath, 'utf8')), error: null };
  } catch (err) {
    const msg = `${label || path.basename(filePath)} JSON 语法错误：${err.message}`;
    if (Array.isArray(blockers)) blockers.push(msg);
    return { exists: true, data: null, error: msg };
  }
}

function stripJsComments(code) {
  return String(code || '').replace(
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    (match, strLiteral) => (strLiteral ? strLiteral : ''),
  );
}

export function hasConfiguredBgmTrack(wbCode) {
  const clean = stripJsComments(wbCode);
  const re = /\bbgm\s*:\s*/g;
  let m;
  while ((m = re.exec(clean)) !== null) {
    const rest = clean.slice(m.index + m[0].length).trimStart();
    if (!rest) continue;
    if (/^\[\s*\]/.test(rest)) continue;
    if (/^(?:null|undefined|false)\b/.test(rest)) continue;
    if (/^(?:''|""|``)/.test(rest)) continue;
    if (/^\{\s*\}/.test(rest)) continue;
    if (/^\[[^\]]+/.test(rest) || /^\{[^}]+/.test(rest) || /^['"`][^'"`\n]+['"`]/.test(rest) || /^[A-Za-z_$][A-Za-z0-9_$.]*/.test(rest)) {
      return true;
    }
  }
  return false;
}

function extractOpeningScriptText(scriptJson) {
  if (!scriptJson || typeof scriptJson !== 'object') return '';
  const segs = Array.isArray(scriptJson.segments)
    ? scriptJson.segments
    : Array.isArray(scriptJson.shots)
      ? scriptJson.shots
      : Array.isArray(scriptJson)
        ? scriptJson
        : [];
  if (segs.length === 0) return '';
  let acc = '';
  let accSec = 0;
  let hasExplicitDuration = false;
  for (let i = 0; i < segs.length; i += 1) {
    const s = segs[i] || {};
    const txt = String(s.display_text || s.tts_text || s.text || s.narration || '').trim();
    const rawDur = Number(s.durationSec ?? s.duration_sec ?? s.duration ?? NaN);
    if (Number.isFinite(rawDur) && rawDur > 0) {
      hasExplicitDuration = true;
      accSec += rawDur;
    } else if (txt) {
      accSec += Array.from(txt).length / 5;
    }
    if (txt) acc += (acc ? ' ' : '') + txt;
    if (hasExplicitDuration ? accSec >= 30 : accSec >= 30 || Array.from(acc).length >= 165) {
      break;
    }
  }
  return acc;
}

function findPreserve3dStyleViolations(code) {
  const clean = stripJsComments(code);
  const violations = [];
  const re = /transformStyle\s*:\s*['"`]preserve-3d['"`]/g;
  let match;
  while ((match = re.exec(clean)) !== null) {
    let depth = 0;
    let start = -1;
    for (let i = match.index; i >= 0; i -= 1) {
      const ch = clean[i];
      if (ch === '}') depth += 1;
      else if (ch === '{') {
        if (depth === 0) {
          start = i;
          break;
        }
        depth -= 1;
      }
    }
    if (start < 0) continue;
    depth = 0;
    let end = -1;
    for (let i = start; i < clean.length; i += 1) {
      const ch = clean[i];
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end < 0) continue;
    const block = clean.slice(start, end + 1);
    const hasFilter = /\bfilter\s*:/.test(block);
    const hasOpacity = /\bopacity\s*:/.test(block);
    if (hasFilter || hasOpacity) {
      const line = clean.slice(0, match.index).split('\n').length;
      violations.push({
        line,
        props: [hasFilter ? 'filter' : null, hasOpacity ? 'opacity' : null].filter(Boolean),
      });
    }
  }
  return violations;
}

/**
 * 提取 JSX 标签上的静态字符串属性值（如 source="..." 或 source={'...'}）
 */
function extractStaticJsxStringAttr(tagSnippet, attrName) {
  const re = new RegExp(
    `\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|\\{\\s*(?:"([^"]*)"|'([^']*)'|\`([^$\`]*)\`)\\s*\\})`,
  );
  const m = tagSnippet.match(re);
  if (!m) return null;
  return m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5] ?? null;
}

/**
 * 感知 `{...}` 花括号嵌套深度与单/双引号/模板字符串状态的轻量 JSX 开标签扫描器。
 * 彻底避免非贪婪正则 `/<Tag\b([\s\S]*?)\/?>/g` 在属性内的箭头函数 `=>` 或比较符 `>` 处提前截断。
 */
export function scanJsxOpeningTags(cleanCode, tagNames) {
  const wanted = tagNames instanceof Set ? tagNames : new Set(tagNames);
  const results = [];
  const len = cleanCode.length;
  let i = 0;

  while (i < len) {
    const lt = cleanCode.indexOf('<', i);
    if (lt === -1) break;

    let nameEnd = lt + 1;
    while (nameEnd < len && /[A-Za-z0-9_$]/.test(cleanCode[nameEnd])) {
      nameEnd += 1;
    }
    const tagName = cleanCode.slice(lt + 1, nameEnd);
    const nextCh = cleanCode[nameEnd];
    const isBoundary =
      nameEnd > lt + 1 &&
      wanted.has(tagName) &&
      (nextCh === undefined || /[\s/>]/.test(nextCh));

    if (!isBoundary) {
      i = lt + 1;
      continue;
    }

    const attrStart = nameEnd;
    let cur = nameEnd;
    let quote = null; // "'" | '"' | null
    let escaped = false;
    // Stack of nested states: 'brace' for {...}, 'tpl' for `...`, 'tplExpr' for ${...}
    const stack = [];
    let foundEnd = -1;

    while (cur < len) {
      const ch = cleanCode[cur];
      const top = stack.length > 0 ? stack[stack.length - 1] : null;

      if (quote) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === quote) {
          quote = null;
        }
        cur += 1;
        continue;
      }

      if (top === 'tpl') {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '`') {
          stack.pop();
        } else if (ch === '$' && cleanCode[cur + 1] === '{') {
          stack.push('tplExpr');
          cur += 2;
          continue;
        }
        cur += 1;
        continue;
      }

      if (ch === "'" || ch === '"') {
        quote = ch;
        cur += 1;
        continue;
      }
      if (ch === '`') {
        stack.push('tpl');
        cur += 1;
        continue;
      }
      if (ch === '{') {
        stack.push('brace');
        cur += 1;
        continue;
      }
      if (ch === '}') {
        if (stack.length > 0 && (top === 'brace' || top === 'tplExpr')) {
          stack.pop();
        }
        cur += 1;
        continue;
      }
      if (ch === '>' && stack.length === 0) {
        foundEnd = cur;
        break;
      }
      cur += 1;
    }

    if (foundEnd === -1) {
      i = nameEnd;
      continue;
    }

    const isSelfClosing = foundEnd > attrStart && cleanCode[foundEnd - 1] === '/';
    const attrs = cleanCode.slice(attrStart, isSelfClosing ? foundEnd - 1 : foundEnd);
    const line = cleanCode.slice(0, lt).split('\n').length;
    results.push({ tagName, attrs, index: lt, line });
    i = foundEnd + 1;
  }

  return results;
}

/**
 * 门禁 ②：扫描 TSX 中的 <SourceCredit ... /> 与 <PureEvidenceVideo source="..." /> / <EvidenceShot source="..." />
 * 静态估算视觉宽度，超出 780px 硬上限直接 P0 阻断
 */
export function scanSourceCreditOverflows(code, relPath, blockers) {
  const clean = stripJsComments(code);
  const hits = [];
  const isComponentSelf = path.basename(relPath || '') === 'SourceCredit.tsx';
  for (const { tagName: compName, attrs, line } of scanJsxOpeningTags(clean, [
    'SourceCredit',
    'PureEvidenceVideo',
    'EvidenceShot',
  ])) {
    if (!isComponentSelf) {
      const placement = extractStaticJsxStringAttr(attrs, 'placement');
      if (placement === 'top-left') {
        blockers.push(
          `<${compName}> 严禁显式指定 placement="top-left"（会压住左上角 ShotHeader 标题，命中：${relPath}:${line}），请改用默认 "bottom-left" 或右下避让 "bottom-right"`,
        );
      }
    }
    const source = extractStaticJsxStringAttr(attrs, 'source');
    if (!source) continue;
    const date = extractStaticJsxStringAttr(attrs, 'date') || undefined;
    const tag =
      extractStaticJsxStringAttr(attrs, 'tag') ||
      (compName === 'EvidenceShot' ? '原件取证' : undefined);
    const layout = computeSourceCreditLayout({
      source,
      date,
      tag,
      maxWidth: 780,
      baseFontSize: 20,
      minFontSize: 17,
    });
    if (layout.overflows) {
      hits.push({ file: relPath, line, estimatedWidth: layout.estimatedWidth, text: layout.fullText });
      blockers.push(
        `<SourceCredit> 静态估算总宽 ${layout.estimatedWidth}px 超出 780px 硬上限（缩至 17px 仍截断，命中：${relPath}:${line}「${layout.fullText}」），请精简出处文字`,
      );
    }
  }
  return hits;
}

/**
 * 根据分镜 ID（如 "S04-A"）将对应的独立组件文件匹配出来（如 Shot04A.tsx / Shot04_A.tsx / S04A.tsx）
 */
function matchShotFileForSegmentId(segId, sourceFiles) {
  const normId = String(segId || '')
    .trim()
    .toUpperCase()
    .replace(/^S0*/, '')
    .replace(/[-_]/g, '');
  if (!normId) return null;
  const candidates = [
    `SHOT0${normId}`,
    `SHOT${normId}`,
    `S0${normId}`,
    `S${normId}`,
  ];
  for (const file of sourceFiles) {
    const base = path.basename(file, path.extname(file)).toUpperCase().replace(/[-_]/g, '');
    if (candidates.includes(base)) return file;
  }
  return null;
}

/**
 * 提取单个源码文件中实际引用的工程视觉媒体相对路径（staticFile('...') 及视频/原件组件 src="..."）
 */
export function extractReferencedVisualAssets(code) {
  const clean = stripJsComments(code);
  const refs = new Set();
  const addIfVisual = (raw) => {
    const p = String(raw || '').trim().replace(/^\.\/+|^\/+/, '');
    if (!p || /^(?:audio|narration|sfx|bgm|textures)\//i.test(p)) return;
    if (MEDIA_EXT.test(p)) refs.add(p);
  };

  const staticRe = /\bstaticFile\s*\(\s*['"`]([^'"`$]+)['"`]\s*\)/g;
  let m;
  while ((m = staticRe.exec(clean)) !== null) {
    addIfVisual(m[1]);
  }

  const propSrcRe = /\b(?:src|videoSrc|imageSrc|backdropSrc)\s*[:=]\s*['"`]([^'"`$]+\.(?:mp4|mov|mkv|webm|png|jpe?g|webp))['"`]/gi;
  while ((m = propSrcRe.exec(clean)) !== null) {
    addIfVisual(m[1]);
  }

  return [...refs];
}

/**
 * 将 TSX 源码按顶层组件声明切分为函数体片段，用于隔离同一文件内多个子分镜组件（如 Shot01A / Shot01B）。
 * 若文件仅含单个组件或无法切分，返回空数组由调用方回退至整文件扫描。
 */
export function extractTopLevelComponentBlocks(cleanCode) {
  const declRe = /(?:^|\n)\s*(?:export\s+(?:default\s+)?)?(?:(?:const|let)\s+([A-Z][A-Za-z0-9_$]*)\s*(?::[^=]+)?=\s*(?:\([^)]*\)|[A-Za-z_$][A-Za-z0-9_$]*)\s*=>|function\s+([A-Z][A-Za-z0-9_$]*)\s*\([^)]*\))/g;
  const starts = [];
  let m;
  while ((m = declRe.exec(cleanCode)) !== null) {
    starts.push({ name: m[1] || m[2], start: m.index });
  }
  if (starts.length < 2) return [];
  return starts.map((item, idx) => ({
    name: item.name,
    body: cleanCode.slice(item.start, idx + 1 < starts.length ? starts[idx + 1].start : cleanCode.length),
  }));
}

export function findEvidenceVideoViolationsInCode(cleanCode) {
  const blocks = extractTopLevelComponentBlocks(cleanCode);
  if (blocks.length >= 2) {
    const hits = new Set();
    for (const blk of blocks) {
      if (!/\bPureEvidenceVideo\b/.test(blk.body)) continue;
      for (const comp of BANNED_IN_EVIDENCE_VIDEO_COMPONENTS) {
        if (new RegExp(`\\b${comp}\\b`).test(blk.body)) hits.add(comp);
      }
    }
    return [...hits];
  }
  return BANNED_IN_EVIDENCE_VIDEO_COMPONENTS.filter((comp) =>
    new RegExp(`\\b${comp}\\b`).test(cleanCode),
  );
}

const CONTROLLED_ARCHETYPE_COMPONENTS = [...EDITORIAL_COMPONENT_NAMES];

const CONTROLLED_ARCHETYPE_RE = new RegExp(
  `<\\s*(?:${CONTROLLED_ARCHETYPE_COMPONENTS.join('|')})\\b`,
);

/**
 * 门禁 ⑨：编辑部母版 8:2 配比铁律
 * - 全片 bridge_data / mechanism_canvas 动效类镜头默认使用目录登记的编辑部母版
 * - 仅在母版无法满足需求时使用定制/其他动效，且非编辑部母版占比严格 <= 20%（编辑部母版 >= 80%）
 */
export function checkEditorialArchetypeRatio(motionEntries, blockers) {
  const total = motionEntries.length;
  const editorial = [];
  const custom = [];
  for (const entry of motionEntries) {
    const clean = stripJsComments(entry.code || '');
    if (CONTROLLED_ARCHETYPE_RE.test(clean)) {
      editorial.push(entry);
    } else {
      custom.push(entry);
    }
  }
  const editorialRatio = total > 0 ? editorial.length / total : 1;
  const customRatio = total > 0 ? custom.length / total : 0;
  // <5 个动效镜时最多允许 1 个定制镜；>=5 个动效镜时强制 8:2 硬阻断（与 compile-shots.mjs 对齐）
  if ((total > 0 && total < 5 && custom.length > 1) || (total >= 5 && customRatio > 0.2 + 1e-6)) {
    const customList = custom.map((c) => `${c.id}(${c.rel})`).join(', ');
    blockers.push(
      `编辑部母版配比不达标（8:2 红线）：当前动效/数据/机制镜头共 ${total} 个，编辑部母版 ${editorial.length} 个（${Math.round(editorialRatio * 100)}%）、非编辑部定制/其他动效 ${custom.length} 个（${Math.round(customRatio * 100)}% > 20% 上限，<5 镜最多允许 1 个定制镜）。请将可替代镜头改用 assets/lib/archetypes/ 编辑部母版（当前共 ${CONTROLLED_ARCHETYPE_COMPONENTS.length} 个；超标镜头：${customList}）`,
    );
  }
  return {
    total,
    editorialCount: editorial.length,
    customCount: custom.length,
    editorialRatio,
    customRatio,
    customIds: custom.map((c) => c.id),
  };
}

function naturalShotSortKey(entry) {
  const name = path.basename(String(entry?.rel || entry?.id || ''), path.extname(String(entry?.rel || entry?.id || '')));
  const m = name.match(/(?:Shot|S)(\d+)([-_]?([A-Z0-9]+))?/i);
  if (m) {
    return { isShot: 0, num: Number(m[1]), sub: (m[3] || '').toUpperCase(), raw: name };
  }
  return { isShot: 1, num: Number.MAX_SAFE_INTEGER, sub: '', raw: name };
}

/**
 * 门禁 ⑩：编辑部动效母版滑动冷却窗去重 + 分档次数上限
 * - 按时间轴顺序（优先 coverageOrder，回退按 Shot 数值自然序）排序，排除 Main/timeline/workbench 非分镜文件
 * - 相邻 5 个镜头窗口内严禁复用同一编辑部母版
 * - 全片单母版使用上限：T1/T2 限 1 次，T3 限 2 次，T4 限 3 次
 */
export function checkEditorialArchetypeUniqueness(shotEntries, blockers, { durationTier = '', coverageOrder = null } = {}) {
  const tier = String(durationTier || '').trim().toUpperCase();
  const maxUsesPerEpisode = tier === 'T4' ? 3 : tier === 'T3' ? 2 : 1;
  const cooldownWindow = 5;

  const nonShotBasenames = new Set(['main', 'timeline', 'workbench', 'root', 'index', 'cuemap', 'shotregistry']);
  const filtered = shotEntries.filter((entry) => {
    const base = path.basename(String(entry?.rel || entry?.id || ''), path.extname(String(entry?.rel || entry?.id || ''))).toLowerCase();
    return !nonShotBasenames.has(base);
  });

  const orderMap = coverageOrder instanceof Map ? coverageOrder : null;
  const ordered = [...filtered].sort((a, b) => {
    if (orderMap) {
      const ia = orderMap.get(a.rel) ?? orderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const ib = orderMap.get(b.rel) ?? orderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      if (ia !== ib) return ia - ib;
    }
    const ka = naturalShotSortKey(a);
    const kb = naturalShotSortKey(b);
    if (ka.isShot !== kb.isShot) return ka.isShot - kb.isShot;
    if (ka.num !== kb.num) return ka.num - kb.num;
    if (ka.sub !== kb.sub) return ka.sub.localeCompare(kb.sub);
    return ka.raw.localeCompare(kb.raw);
  });

  const usagesByComponent = new Map();
  for (let idx = 0; idx < ordered.length; idx += 1) {
    const entry = ordered[idx];
    const clean = stripJsComments(entry.code || '');
    const usedInShot = new Set();
    for (const { tagName } of scanJsxOpeningTags(clean, CONTROLLED_ARCHETYPE_COMPONENTS)) {
      usedInShot.add(tagName);
    }
    for (const compName of usedInShot) {
      if (!usagesByComponent.has(compName)) usagesByComponent.set(compName, []);
      usagesByComponent.get(compName).push({ idx, label: entry.rel || entry.id || `shot#${idx + 1}` });
    }
  }
  const duplicates = [];
  for (const [component, occurrences] of usagesByComponent.entries()) {
    const files = occurrences.map((o) => o.label);
    let hasCooldownViolation = false;
    for (let i = 1; i < occurrences.length; i += 1) {
      const gap = occurrences[i].idx - occurrences[i - 1].idx;
      if (gap <= cooldownWindow) {
        hasCooldownViolation = true;
        blockers.push(
          `动效母版冷却窗冲突：<${component}> 在相邻 ${gap} 个镜头内重复使用（冷却窗要求间隔 > ${cooldownWindow} 个镜头；命中：${occurrences[i - 1].label} → ${occurrences[i].label}）`,
        );
      }
    }
    if (occurrences.length > maxUsesPerEpisode) {
      duplicates.push({ component, count: occurrences.length, files });
      if (!hasCooldownViolation || maxUsesPerEpisode === 1) {
        blockers.push(
          `动效母版频次超限：<${component}> 在本选题（${tier || '默认'}）中出现 ${occurrences.length} 次（上限 ${maxUsesPerEpisode} 次，命中：${files.join(', ')}），请替换为 assets/lib/archetypes/ 中其他编辑部母版`,
        );
      }
    } else if (hasCooldownViolation) {
      duplicates.push({ component, count: occurrences.length, files, reason: 'cooldown' });
    }
  }
  return {
    uniqueArchetypeCount: usagesByComponent.size,
    duplicateCount: duplicates.length,
    duplicates,
    maxUsesPerEpisode,
  };
}

/**
 * 门禁 ④：扫描 TSX 中的 <EvidenceShot> / <SourceCredit> 及受控叙事母版是否漏传 duration（或母版漏传 shotId）
 */
export function scanMissingDurationProps(code, relPath, blockers) {
  const clean = stripJsComments(code);
  const hits = [];
  const allTargets = ['EvidenceShot', 'SourceCredit', ...CONTROLLED_ARCHETYPE_COMPONENTS];
  const archetypeSet = new Set(CONTROLLED_ARCHETYPE_COMPONENTS);
  for (const { tagName: compName, attrs, line } of scanJsxOpeningTags(clean, allTargets)) {
    if (/\{\s*\.\.\./.test(attrs)) continue;
    if (!/\bduration\s*=/.test(attrs)) {
      hits.push({ file: relPath, line, component: compName });
      blockers.push(
        `<${compName}> 缺少必填属性 duration（命中：${relPath}:${line}；必须显式传入子分镜实际帧数）`,
      );
    }
    if (archetypeSet.has(compName) && !/\bshotId\s*=/.test(attrs)) {
      hits.push({ file: relPath, line, component: compName, missing: 'shotId' });
      blockers.push(
        `<${compName}> 缺少必填属性 shotId（命中：${relPath}:${line}；用于 DOM 几何门禁精准定位镜头）`,
      );
    }
  }
  return hits;
}

/**
 * 门禁 ⑤：确定性渲染检查（严禁在分镜源码中使用 Date.now() / Math.random() / 无参 new Date()）
 */
export function scanNonDeterministicApis(code, relPath, blockers) {
  const clean = stripJsComments(code);
  const hits = [];
  const rules = [
    { label: 'Date.now()', re: /\bDate\.now\s*\(/g },
    { label: 'Math.random()', re: /\bMath\.random\s*\(/g },
    { label: 'new Date()', re: /\bnew\s+Date\s*\(\s*\)/g },
  ];
  for (const rule of rules) {
    let m;
    while ((m = rule.re.exec(clean)) !== null) {
      const line = clean.slice(0, m.index).split('\n').length;
      hits.push({ file: relPath, line, api: rule.label });
      blockers.push(`确定性渲染违例：分镜源码严禁调用 ${rule.label}（命中：${relPath}:${line}，请改用固定种子或静态常量）`);
    }
  }
  return hits;
}

/**
 * 提取 JSX 属性中平衡花括号表达式内容（如 `highlights={...}` → 返回最外层 `{` 与 `}` 之间的源码）
 */
function extractJsxBraceExpr(attrs, propName) {
  const re = new RegExp(`\\b${propName}\\s*=\\s*\\{`);
  const m = re.exec(attrs);
  if (!m) return null;
  let depth = 1;
  let cur = m.index + m[0].length;
  const start = cur;
  let quote = null;
  let escaped = false;
  while (cur < attrs.length) {
    const ch = attrs[cur];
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
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return attrs.slice(start, cur);
    }
    cur += 1;
  }
  return null;
}

function readBoxRectFromBody(body) {
  const readNum = (k) => {
    const nm = body.match(new RegExp(`\\b${k}\\s*:\\s*(-?\\d+(?:\\.\\d+)?)`));
    return nm ? Number(nm[1]) : null;
  };
  const x = readNum('x');
  const y = readNum('y');
  const w = readNum('w');
  const h = readNum('h');
  if (x === null || y === null || w === null || h === null) return null;
  return { x, y, w, h };
}

function readPngCssDimensions(filePath, explicitPageW = 0) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(24);
    const bytesRead = fs.readSync(fd, buf, 0, 24, 0);
    if (
      bytesRead < 24 ||
      buf[0] !== 0x89 ||
      buf[1] !== 0x50 ||
      buf[2] !== 0x4e ||
      buf[3] !== 0x47
    ) {
      return null;
    }
    const pxW = buf.readUInt32BE(16);
    const pxH = buf.readUInt32BE(20);
    if (pxW <= 0 || pxH <= 0) return null;
    if (explicitPageW > 0) {
      return { pageW: explicitPageW, pageH: Math.round((pxH * explicitPageW) / pxW) };
    }
    if (pxW > 1920) {
      return { pageW: Math.round(pxW / 2), pageH: Math.round(pxH / 2) };
    }
    return { pageW: pxW, pageH: pxH };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch { /* ignore */ }
    }
  }
}

function extractStaticJsxNumAttr(attrs, propName) {
  const m = attrs.match(new RegExp(`\\b${propName}\\s*=\\s*\\{\\s*(-?\\d+(?:\\.\\d+)?)\\s*\\}`));
  return m ? Number(m[1]) : 0;
}

/**
 * 门禁 ⑥：校验 <EvidenceShot> 引用的图片、focusBox 以及 highlights[].box 字面量坐标是否与 素材/evidence/manifest.json 一致且不越界
 */
export function scanEvidenceManifestCrossCheck(code, relPath, manifest, blockers, warnings = null, publicDir = null) {
  if (!manifest || typeof manifest !== 'object') return [];
  const entries = Array.isArray(manifest)
    ? manifest
    : Array.isArray(manifest.items)
      ? manifest.items
      : Array.isArray(manifest.captures)
        ? manifest.captures
        : Array.isArray(manifest.files)
          ? manifest.files
          : Array.isArray(manifest.results)
            ? manifest.results
            : Array.isArray(manifest.entries)
              ? manifest.entries
              : [];

  const byBase = new Map();
  for (const item of entries) {
    if (!item || typeof item !== 'object') continue;
    const rawFile = String(
      item.publicFile || item.fileName || item.file || item.output || item.path || item.image || '',
    ).trim();
    const fallbackId = String(item.fact_id || item.factId || item.id || '').trim();
    const base = rawFile ? path.basename(rawFile) : fallbackId ? `${fallbackId}.png` : '';
    if (base) byBase.set(base.toLowerCase(), item);
  }
  if (byBase.size === 0) {
    if (Array.isArray(warnings)) {
      const warnMsg = '素材/evidence/manifest.json 存在但解析出 0 条有效原件记录（请检查 items/publicFile/fileName/fact_id 字段）';
      if (!warnings.includes(warnMsg)) warnings.push(warnMsg);
    }
    return [];
  }

  const clean = stripJsComments(code);
  const hits = [];
  for (const { attrs, line } of scanJsxOpeningTags(clean, ['EvidenceShot'])) {
    const src = extractStaticJsxStringAttr(attrs, 'src');
    if (!src) continue;
    const base = path.basename(src).toLowerCase();
    const entry = byBase.get(base);
    if (!entry) {
      hits.push({ file: relPath, line, issue: 'missing_in_manifest', src });
      blockers.push(`<EvidenceShot> 引用的原件图 "${src}" 不在 素材/evidence/manifest.json 记录中（命中：${relPath}:${line}）`);
      continue;
    }
    const status = String(entry.status || '').trim().toLowerCase();
    if (status === 'rejected') {
      hits.push({ file: relPath, line, issue: 'rejected_in_manifest', src });
      blockers.push(`<EvidenceShot> 使用了已被质检淘汰的原件图 "${src}"（manifest status="rejected"，命中：${relPath}:${line}）`);
      continue;
    }

    const jsxPageW = extractStaticJsxNumAttr(attrs, 'pageW');
    const jsxPageH = extractStaticJsxNumAttr(attrs, 'pageH');
    let pageW = Number(entry.pageW ?? entry.width ?? 0);
    let pageH = Number(entry.pageH ?? entry.height ?? 0);
    const diskPath = publicDir ? path.join(publicDir, src.replace(/^\/+/, '')) : null;
    const diskExists = Boolean(diskPath && fs.existsSync(diskPath));

    if (pageW <= 0 || pageH <= 0) {
      const pngDims = diskExists ? readPngCssDimensions(diskPath, jsxPageW > 0 ? jsxPageW : 0) : null;
      if (pngDims) {
        if (pageW <= 0) pageW = pngDims.pageW;
        if (pageH <= 0) pageH = pngDims.pageH;
      }
    }
    if (pageW <= 0) pageW = jsxPageW || Number(manifest.pageW ?? manifest.viewport_css_width ?? 0);
    if (pageH <= 0) pageH = jsxPageH || Number(manifest.pageH ?? 0);

    if (status === 'needs_manual' && !diskExists && (pageW <= 0 || pageH <= 0)) {
      hits.push({ file: relPath, line, issue: 'manual_evidence_missing', src });
      blockers.push(
        `<EvidenceShot> 引用的原件图 "${src}" 在 manifest 中标记为 needs_manual 且未找到人工补齐的磁盘文件或有效尺寸（命中：${relPath}:${line}）`,
      );
      continue;
    }
    if (pageW <= 0 || pageH <= 0) continue;

    const checkBox = (box, kindLabel, issueCode) => {
      if (!box) return;
      const { x, y, w, h } = box;
      if (x < -2 || y < -2 || w <= 0 || h <= 0 || x + w > pageW + 2 || y + h > pageH + 2) {
        hits.push({ file: relPath, line, issue: issueCode, src, x, y, w, h, pageW, pageH });
        blockers.push(
          `<EvidenceShot> ${kindLabel}({x:${x}, y:${y}, w:${w}, h:${h}}) 超出 manifest.json 画布尺寸 ${pageW}x${pageH}（命中：${relPath}:${line}，请直接采用 anchorBoxes 坐标）`,
        );
      }
    };

    const fbMatch = attrs.match(/\bfocusBox\s*=\s*\{\s*\{([\s\S]*?)\}\s*\}/);
    const fbBox = fbMatch ? readBoxRectFromBody(fbMatch[1]) : null;
    if (fbBox) {
      checkBox(fbBox, 'focusBox', 'focusBox_out_of_bounds');
    }

    const hlExpr = extractJsxBraceExpr(attrs, 'highlights');
    const hlBoxes = [];
    if (hlExpr) {
      const boxRe = /\bbox\s*:\s*\{([^{}]*)\}/g;
      let bm;
      let idx = 0;
      while ((bm = boxRe.exec(hlExpr)) !== null) {
        const parsedBox = readBoxRectFromBody(bm[1]);
        checkBox(parsedBox, `highlights[${idx}].box`, 'highlight_box_out_of_bounds');
        if (parsedBox) hlBoxes.push({ idx, box: parsedBox });
        idx += 1;
      }
    }

    const spanAnalysis = analyzeEvidenceFocusSpan(
      fbBox,
      hlBoxes.map((item) => item.box),
      pageW,
    );
    if (fbBox && hlBoxes.length >= 2 && spanAnalysis.focusDragsOverLimit) {
      hits.push({ file: relPath, line, issue: 'disjoint_focus_box', src });
      blockers.push(
        `<EvidenceShot> focusBox(y:${fbBox.y}) 与 highlights(跨度 ${Math.round(spanAnalysis.hlSpanY)}px) 跨区脱节（垂直间距 ${Math.round(spanAnalysis.verticalGap)}px，并集 ${Math.round(spanAnalysis.unionSpanY)}px > ${EVIDENCE_MAX_SINGLE_VIEW_SPAN_Y}px，命中：${relPath}:${line}），请将 focusBox 归位至目标高亮段落`,
      );
    }
    if (Array.isArray(warnings) && fbBox && fbBox.y >= 420 && pageH > 1200) {
      for (const { idx, box } of hlBoxes) {
        if (box.y < 360) {
          warnings.push(
            `<EvidenceShot> highlights[${idx}].box(y:${box.y}) 位于长页顶部 y<360（页高 ${pageH}），而 focusBox 位于正文 y:${fbBox.y}，请确认未误绑出版日期/页眉锚点（命中：${relPath}:${line}）`,
          );
        }
      }
    }
  }
  return hits;
}

/**
 * 门禁 ⑦：论文编号（arXiv ID / DOI）与 文案/research-dossier.json 出处交叉对账，防止凭记忆默写错论文号
 */
export function scanPaperIdCrossCheck(textsWithOrigin, dossierData, blockers) {
  if (!dossierData || typeof dossierData !== 'object') return [];
  const corpus = JSON.stringify(dossierData).toLowerCase();
  const hits = [];
  const seen = new Set();

  const arxivRe = /\barXiv\s*[:：]?\s*(\d{4}\.\d{4,5})(?:v\d+)?\b/gi;
  const doiRe = /\b(10\.\d{4,9}\/[A-Za-z0-9._;()/-]+[A-Za-z0-9])\b/g;

  for (const { origin, text } of textsWithOrigin) {
    const str = String(text || '');
    let m;
    arxivRe.lastIndex = 0;
    while ((m = arxivRe.exec(str)) !== null) {
      const id = m[1].toLowerCase();
      const key = `arxiv:${id}:${origin}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!corpus.includes(id)) {
        hits.push({ origin, kind: 'arxiv', id });
        blockers.push(`出处一致性阻断：${origin} 引用了 arXiv:${m[1]}，但在 文案/research-dossier.json 中未查到该编号（严禁凭记忆默写论文号）`);
      }
    }
    doiRe.lastIndex = 0;
    while ((m = doiRe.exec(str)) !== null) {
      const doi = m[1].replace(/[.,;)]+$/, '').toLowerCase();
      const key = `doi:${doi}:${origin}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!corpus.includes(doi)) {
        hits.push({ origin, kind: 'doi', id: doi });
        blockers.push(`出处一致性阻断：${origin} 引用了 DOI "${m[1]}"，但在 文案/research-dossier.json 中未查到该编号`);
      }
    }
  }
  return hits;
}

/**
 * 门禁 ①-B：evidence_video 实拍 PureEvidenceVideo 的 source 属性与 asset-coverage.json 平台/许可交叉对账
 */
export function checkEvidenceVideoSourceLicense(seg, cleanCode, rel, blockers) {
  if (!seg || seg.shotRole !== 'evidence_video') return null;
  const code = String(cleanCode || '');
  const tagRe = /<PureEvidenceVideo\b([\s\S]*?)(?:\/>|>)/g;
  const sources = [];
  let tm;
  while ((tm = tagRe.exec(code)) !== null) {
    const attrs = tm[1] || '';
    const sm = attrs.match(/\bsource\s*=\s*(?:["']([^"']+)["']|\{\s*["']([^"']+)["']\s*\})/);
    const val = (sm?.[1] || sm?.[2] || '').trim();
    if (val) sources.push(val);
  }
  if (sources.length === 0) return null;

  const url = String(seg.sourceUrl || '').toLowerCase();
  const note = String(seg.sourceNote || '');
  const platform = url.includes('wikimedia') ? 'wikimedia' : url.includes('pixabay') ? 'pixabay' : null;
  const ccMatch = note.match(/CC BY-SA\s+[\d.]+/i);
  const expectedLicense = ccMatch ? ccMatch[0].replace(/\s+/g, ' ').toUpperCase() : null;
  if (!platform && !expectedLicense) return null;

  const combined = sources.join(' | ');
  const reasons = [];
  if (platform === 'wikimedia' && !/wikimedia/i.test(combined)) {
    reasons.push('台账 sourceUrl 为 Wikimedia，但 source 未标注 Wikimedia');
  } else if (platform === 'pixabay' && !/pixabay/i.test(combined)) {
    reasons.push('台账 sourceUrl 为 Pixabay，但 source 未标注 Pixabay');
  }
  if (expectedLicense && !combined.toUpperCase().includes(expectedLicense)) {
    reasons.push(`台账 sourceNote 含 ${expectedLicense}，但 source 缺少该许可声明`);
  }
  if (reasons.length === 0) return null;

  const hit = {
    id: seg.id || rel,
    file: rel,
    platform,
    expectedLicense,
    source: combined,
    reasons,
  };
  blockers.push(
    `实拍许可对账阻断：evidence_video ${hit.id}（${rel}）PureEvidenceVideo source="${combined}" 与 asset-coverage.json 不一致（${reasons.join('；')}）`,
  );
  return hit;
}

/**
 * 门禁 ⑦：封堵单集 工程/src/ 根目录或 shots/ 下平铺与 assets/lib/ 同名的野生底座副本
 */
export function scanRogueLibCopies(srcDir, topicDir, blockers, assetsLibDir = DEFAULT_ASSETS_LIB_DIR) {
  if (!srcDir || !fs.existsSync(srcDir) || !assetsLibDir || !fs.existsSync(assetsLibDir)) return [];
  const canonicalLibFiles = new Set();
  for (const ent of readdirClean(assetsLibDir, { withFileTypes: true })) {
    if (!ent.isFile()) continue;
    if (/\.(ts|tsx)$/i.test(ent.name) && !/\.test\.tsx?$/i.test(ent.name)) {
      canonicalLibFiles.add(ent.name);
    }
  }
  const hits = [];
  const walk = (dir) => {
    for (const ent of readdirClean(dir, { withFileTypes: true })) {
      if (ent.name.startsWith('.') || ent.name === 'node_modules' || isJunkFile(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (dir === srcDir && (ent.name === 'lib' || ent.name === 'helpers')) continue;
        walk(full);
      } else if (ent.isFile() && canonicalLibFiles.has(ent.name)) {
        const rel = path.relative(topicDir, full);
        hits.push({ file: rel, canonicalName: ent.name });
        blockers.push(
          `[HF_STATIC_ROGUE_LIB_COPY] 检测到单集目录存在野生底座副本：${rel}（与 assets/lib/${ent.name} 同名，极易绕过底座修复并引发 preserve-3d/安全区回归；请删除该副本并统一从 src/lib/ 导入，运行 node workbench/scripts/init-episode.mjs --sync-lib 刷新底座）`,
        );
      }
    }
  };
  walk(srcDir);
  return hits;
}

/**
 * 门禁 ⑧：主内容区禁止手写裸 position: 'absolute' + top/left 卡片堆叠（bridge_data / mechanism_canvas）
 */
export function scanRawAbsoluteLayoutStacking(code, relPath, blockers, { shotRole = '' } = {}) {
  const clean = stripJsComments(code);
  const hits = [];
  if (/data-hf-custom-canvas\b/.test(clean)) {
    hits.push({ file: relPath, reason: 'self_exempt_banned', count: 1 });
    blockers.push(
      `[默认契约死锁 CONTRACT_SELF_EXEMPT_BANNED] 严禁在镜头源码中使用 data-hf-custom-canvas 自授豁免属性绕过布局门禁（命中：${relPath}）`,
    );
  }

  const isTargetRole = shotRole === 'bridge_data' || shotRole === 'mechanism_canvas';
  if (!isTargetRole) return hits;

  const usesManagedLayout = /\bShotFrame\b/.test(clean) || /['"][^'"]*archetypes[^'"]*['"]/.test(clean);
  const absCoordHits = [];
  const styleBlockRe = /style\s*=\s*\{\s*\{([\s\S]*?)\}\s*\}/g;
  let m;
  while ((m = styleBlockRe.exec(clean)) !== null) {
    const body = m[1];
    if (!/\bposition\s*:\s*['"]absolute['"]/.test(body)) continue;
    // 排除全屏背景/遮罩 inset: 0
    if (/\binset\s*:\s*0\b/.test(body)) continue;
    const topMatch = body.match(/\btop\s*:\s*(\d{2,4})\b/);
    const leftMatch = body.match(/\bleft\s*:\s*(\d{2,4})\b/);
    if (topMatch || leftMatch) {
      const topVal = topMatch ? Number(topMatch[1]) : 0;
      const leftVal = leftMatch ? Number(leftMatch[1]) : 0;
      // 仅统计主内容区坐标堆叠（排除顶栏 <= 64px 的微标与 0 贴边）
      if (topVal >= 120 || (topVal >= 70 && leftVal >= 120)) {
        const line = clean.slice(0, m.index).split('\n').length;
        absCoordHits.push({ line, top: topVal, left: leftVal });
      }
    }
  }

  if (!usesManagedLayout && absCoordHits.length >= 2) {
    hits.push({ file: relPath, reason: 'missing_shotframe_and_raw_absolute', count: absCoordHits.length });
    blockers.push(
      `[HF_STATIC_RAW_ABSOLUTE_LAYOUT] ${shotRole} 镜头未接入 ShotFrame 且手写 ${absCoordHits.length} 处裸 position:'absolute' 坐标堆叠（命中：${relPath}:${absCoordHits[0].line}；请改用 ShotFrame Flex/Grid 骨架或受控母版）`,
    );
  } else if (usesManagedLayout && absCoordHits.length >= 3) {
    hits.push({ file: relPath, reason: 'excessive_raw_absolute_inside_shotframe', count: absCoordHits.length });
    blockers.push(
      `[HF_STATIC_RAW_ABSOLUTE_LAYOUT] ${shotRole} 镜头在主内容区手写 ${absCoordHits.length} 处硬编码 position:'absolute' top/left 堆叠（命中：${relPath}:${absCoordHits[0].line}；请改用 Flex/Grid 槽位与 VoiceReveal 相对归零动效）`,
    );
  }
  return hits;
}

/**
 * 核验 文案/review/hf-layout-report.json（若存在则强校验通过且源码指纹未过期）
 */
export function checkHfLayoutReport(topicDir, blockers, warnings) {
  const reportPath = path.join(topicDir, '文案', 'review', 'hf-layout-report.json');
  if (!fs.existsSync(reportPath)) {
    const verifyPath = path.join(topicDir, '文案', 'review', 'verify-episode.json');
    if (fs.existsSync(verifyPath)) {
      try {
        const vr = JSON.parse(fs.readFileSync(verifyPath, 'utf8'));
        if (vr?.checks?.stills?.skipped === false && Number(vr?.checks?.stills?.count || 0) > 0) {
          blockers.push('检测到 verify-episode.json 已完成静帧抽检但缺失 文案/review/hf-layout-report.json（禁止删报告绕过 DOM 几何门禁，请重跑 verify-episode.mjs）');
          return { present: false, ok: false };
        }
      } catch {
        /* ignore malformed verify-episode.json */
      }
    }
    return { present: false, ok: true };
  }
  let report;
  try {
    report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  } catch (err) {
    blockers.push(`文案/review/hf-layout-report.json JSON 损坏：${err.message}（请重跑 verify-episode.mjs）`);
    return { present: true, ok: false };
  }
  const srcDir = path.join(topicDir, '工程', 'src');
  const currentFp = computeSrcFingerprint(srcDir);
  const stale = Boolean(report?.srcFingerprint && currentFp && report.srcFingerprint !== currentFp);
  if (stale) {
    blockers.push(
      `文案/review/hf-layout-report.json 源码指纹已过期（报告=${report.srcFingerprint}，当前=${currentFp}），请重跑 node tools/qa/verify-episode.mjs 刷新渲染期 DOM 几何门禁`,
    );
  }
  const reportBlockers = Array.isArray(report?.blockers) ? report.blockers : [];
  if (report?.ok !== true || reportBlockers.length > 0) {
    for (const b of reportBlockers.slice(0, 10)) {
      blockers.push(`渲染期 DOM 几何阻断：${formatHfLayoutBlocker(b)}`);
    }
    if (reportBlockers.length === 0) {
      blockers.push('文案/review/hf-layout-report.json 标记未通过（ok !== true），请修复后重跑 verify-episode.mjs');
    }
  }
  if (Array.isArray(report?.warnings) && report.warnings.length > 0) {
    warnings.push(`渲染期 DOM 几何存在 ${report.warnings.length} 条字高/布局提示（详见 文案/review/hf-layout-report.json）`);
  }
  return {
    present: true,
    ok: !stale && report?.ok === true && reportBlockers.length === 0,
    stale,
    blockerCount: reportBlockers.length,
    auditedFrameCount: Number(report?.auditedFrameCount || 0),
  };
}

function runInvestigationStaticCodeChecks(
  topicDir,
  coverage,
  blockers,
  warnings,
  { evidenceManifest = null, dossierData = null, durationTier = '', topicId = '' } = {},
) {
  const srcDir = path.join(topicDir, '工程', 'src');
  const publicDir = path.join(topicDir, '工程', 'public');
  const files = listSourceFiles(srcDir);
  // 排除底座组件目录 lib/，只扫业务分镜与清单代码
  const userFiles = files.filter((f) => {
    const relFromSrc = path.relative(srcDir, f);
    return !relFromSrc.startsWith(`lib${path.sep}`) && !relFromSrc.startsWith(`helpers${path.sep}`);
  });

  const sliderHits = [];
  const preserve3dHits = [];
  const sourceCreditOverflows = [];
  const evidenceVideoViolations = [];
  const assetDriftHits = [];
  const missingDurationHits = [];
  const nonDeterministicHits = [];
  const manifestCrossCheckHits = [];
  const rogueLibCopies = scanRogueLibCopies(srcDir, topicDir, blockers);
  const rawAbsoluteLayoutHits = [];
  const paperIdCrossCheckTexts = [];

  const allReferencedAssets = new Map(); // assetRelPath -> fileRel
  const referencedBasenames = new Set();

  for (const file of userFiles) {
    const code = fs.readFileSync(file, 'utf8');
    const clean = stripJsComments(code);
    const rel = path.relative(topicDir, file);
    paperIdCrossCheckTexts.push({ origin: rel, text: clean });

    if (clean.includes('before-after-slider-scrub')) {
      sliderHits.push(rel);
      blockers.push(`调查模式禁用 before-after-slider-scrub 滑杆拉帘模板（命中：${rel}）`);
    }
    if (clean.includes('preserve-3d')) {
      const violations = findPreserve3dStyleViolations(code);
      for (const v of violations) {
        preserve3dHits.push(`${rel}:${v.line}(${v.props.join('+')})`);
        blockers.push(
          `严禁对 transformStyle: 'preserve-3d' 容器直接挂 ${v.props.join('/')}（命中：${rel}:${v.line}，Chromium 会扁平化并剔除 180° 背面）`,
        );
      }
    }

    // 门禁 ②：<SourceCredit> 静态超宽阻断
    sourceCreditOverflows.push(...scanSourceCreditOverflows(code, rel, blockers));

    // 门禁 ④：<EvidenceShot> / <SourceCredit> 漏传 duration 阻断
    missingDurationHits.push(...scanMissingDurationProps(code, rel, blockers));

    // 门禁 ⑤：确定性渲染检查（禁止 Date.now / Math.random / 无参 new Date）
    nonDeterministicHits.push(...scanNonDeterministicApis(code, rel, blockers));

    // 门禁 ⑥：<EvidenceShot> 图片、focusBox 与 highlights[].box 坐标与 manifest.json 交叉对账
    manifestCrossCheckHits.push(
      ...scanEvidenceManifestCrossCheck(
        code,
        rel,
        evidenceManifest,
        blockers,
        warnings,
        path.join(topicDir, '工程', 'public'),
      ),
    );

    // 门禁 ①（基于组件特征）：任何使用 <PureEvidenceVideo> 的子分镜组件不得引入/叠加数据卡或数字动效
    // 若同一文件包含多个顶层子分镜组件（如 Shot01A / Shot01B），仅隔离检查含 PureEvidenceVideo 的组件体，避免误杀兄弟子镜
    if (/\bPureEvidenceVideo\b/.test(clean) && path.basename(file) !== 'Main.tsx' && !/^workbench\.tsx?$/.test(path.basename(file))) {
      const illegal = findEvidenceVideoViolationsInCode(clean);
      if (illegal.length > 0) {
        evidenceVideoViolations.push({ file: rel, components: illegal });
        blockers.push(
          `evidence_video 纯净证据视频镜头严禁引入或叠加数据卡片/数字动效组件（命中：${rel} → ${illegal.join(', ')}）`,
        );
      }
    }

    // 收集实际引用的视觉媒体文件
    for (const ref of extractReferencedVisualAssets(code)) {
      if (!allReferencedAssets.has(ref)) allReferencedAssets.set(ref, rel);
      referencedBasenames.add(path.basename(ref));
    }
  }

  // 门禁 ①、门禁 ①-B、门禁 ⑧ 与门禁 ⑨（基于 asset-coverage.json shotRole 映射独立分镜文件）
  const covSegments = Array.isArray(coverage?.segments) ? coverage.segments : [];
  const checkedRawAbsFiles = new Set();
  const motionShotEntries = [];
  const evidenceVideoSourceLicenseHits = [];
  for (const seg of covSegments) {
    const explicitFile = seg?.componentFile ? path.join(srcDir, seg.componentFile) : null;
    const targetFile =
      explicitFile && fs.existsSync(explicitFile)
        ? explicitFile
        : matchShotFileForSegmentId(seg?.id, userFiles);
    if (!targetFile) continue;
    const rawCode = fs.readFileSync(targetFile, 'utf8');
    const rel = path.relative(topicDir, targetFile);
    if (seg?.shotRole === 'evidence_video') {
      const clean = stripJsComments(rawCode);
      const illegal = findEvidenceVideoViolationsInCode(clean);
      if (illegal.length > 0 && !evidenceVideoViolations.some((v) => v.file === rel)) {
        evidenceVideoViolations.push({ file: rel, components: illegal });
        blockers.push(
          `evidence_video 子分镜 ${seg.id}（${rel}）严禁引入或叠加数据卡片/数字动效组件（命中：${illegal.join(', ')}）`,
        );
      }
      const licHit = checkEvidenceVideoSourceLicense(seg, clean, rel, blockers);
      if (licHit) evidenceVideoSourceLicenseHits.push(licHit);
    } else if (
      (seg?.shotRole === 'bridge_data' || seg?.shotRole === 'mechanism_canvas') &&
      !checkedRawAbsFiles.has(targetFile)
    ) {
      checkedRawAbsFiles.add(targetFile);
      motionShotEntries.push({ id: seg.id || path.basename(targetFile), rel, code: rawCode });
      rawAbsoluteLayoutHits.push(
        ...scanRawAbsoluteLayoutStacking(rawCode, rel, blockers, { shotRole: seg.shotRole }),
      );
      if (seg?.shotRole === 'bridge_data' && !isPreShotMixGateExempt(topicId)) {
        const cleanMotion = stripJsComments(rawCode);
        if (
          CONTROLLED_ARCHETYPE_RE.test(cleanMotion) &&
          !/\blooping_video\b|\bLoopingBgVideo\b/.test(cleanMotion)
        ) {
          blockers.push(
            `bridge_data 子分镜 ${seg.id}（${rel}）未挂载过桥视频衬底 background={{ mode: 'looping_video', videoSrc: '...' }}，严禁漏传底片退化为全屏纯字墙模板`,
          );
        }
      }
    }
  }
  checkEditorialArchetypeRatio(motionShotEntries, blockers);
  const coverageOrder = new Map();
  covSegments.forEach((seg, idx) => {
    const explicitFile = seg?.componentFile ? path.join(srcDir, seg.componentFile) : null;
    const targetFile =
      explicitFile && fs.existsSync(explicitFile)
        ? explicitFile
        : matchShotFileForSegmentId(seg?.id, userFiles);
    if (targetFile) {
      const rel = path.relative(topicDir, targetFile);
      if (!coverageOrder.has(rel)) coverageOrder.set(rel, idx);
    }
  });
  const allShotSourceEntries = userFiles.map((file) => ({
    id: path.basename(file, path.extname(file)),
    rel: path.relative(topicDir, file),
    code: fs.readFileSync(file, 'utf8'),
  }));
  const archetypeUniqueness = checkEditorialArchetypeUniqueness(allShotSourceEntries, blockers, { durationTier, coverageOrder });

  // 门禁 ③：Shot*.tsx 实际媒体引用与 工程/public/、asset-coverage.json、workbench.ts 双向对账防漂移
  if (fs.existsSync(publicDir) && allReferencedAssets.size > 0) {
    for (const [refAsset, ownerRel] of allReferencedAssets.entries()) {
      const diskFile = path.join(publicDir, refAsset);
      if (!fs.existsSync(diskFile)) {
        assetDriftHits.push(`${ownerRel} -> missing public/${refAsset}`);
        blockers.push(`镜头源码引用的媒体素材在 工程/public/ 中不存在：${refAsset}（命中：${ownerRel}）`);
      }
    }
  }

  if (covSegments.length > 0 && allReferencedAssets.size > 0) {
    const covBasenames = new Set();
    for (const seg of covSegments) {
      for (const field of [seg?.publicPath, seg?.assetPath, seg?.file]) {
        const val = String(field || '').trim();
        if (val && MEDIA_EXT.test(val)) {
          covBasenames.add(path.basename(val));
        }
      }
    }

    // 反向对账：Shot*.tsx 使用的真实视频 (.mp4/.mov/.webm) 必须在 asset-coverage.json 有登记（防漏登无溯源黑户视频）
    if (covBasenames.size > 0) {
      for (const [refAsset, ownerRel] of allReferencedAssets.entries()) {
        if (!VIDEO_EXT.test(refAsset)) continue;
        const base = path.basename(refAsset);
        if (!covBasenames.has(base)) {
          assetDriftHits.push(`unregistered:${refAsset}`);
          blockers.push(
            `镜头源码（${ownerRel}）使用了未在 素材/asset-coverage.json 登记的视频素材 "${refAsset}"（严禁无留痕漂移素材入片）`,
          );
        }
      }
      // 正向对账：asset-coverage.json 显式声明了 publicPath 的素材，必须在工程源码中被实际消费
      for (const seg of covSegments) {
        const pub = String(seg?.publicPath || '').trim();
        if (!pub || !MEDIA_EXT.test(pub)) continue;
        const base = path.basename(pub);
        if (!referencedBasenames.has(base)) {
          assetDriftHits.push(`unused:${seg.id}:${pub}`);
          blockers.push(
            `素材/asset-coverage.json 中 ${seg.id} 声明的 publicPath "${pub}" 未在任何 Shot*.tsx 源码中使用（台账与画面脱节）`,
          );
        }
      }
    }
  }

  // workbench.ts 显式镜头 ID 与 asset-coverage.json 子分镜 ID 对账
  const wbPath = path.join(srcDir, 'workbench.ts');
  const hasSubShotCoverage = covSegments.some((s) => Boolean(s?.shotRole || s?.parentShotId));
  if (hasSubShotCoverage && fs.existsSync(wbPath)) {
    const wbClean = stripJsComments(fs.readFileSync(wbPath, 'utf8'));
    const explicitWbIds = [...wbClean.matchAll(/\bid\s*:\s*['"`](S\d{2}(?:[-_][A-Z0-9]+)?)['"`]/gi)].map((m) =>
      m[1].toUpperCase(),
    );
    if (explicitWbIds.length > 0) {
      const wbSet = new Set(explicitWbIds);
      for (const seg of covSegments) {
        const sid = String(seg?.id || '').toUpperCase();
        if (sid && !wbSet.has(sid)) {
          warnings.push(`asset-coverage.json 中的镜头 ID "${seg.id}" 未在 workbench.ts 显式字面量中检出（若使用 splitShotByCues 动态展开请确保前缀一致）`);
        }
      }
    }
  }

  const paperIdViolations = scanPaperIdCrossCheck(paperIdCrossCheckTexts, dossierData, blockers);

  return {
    scannedFiles: userFiles.length,
    sliderHits,
    preserve3dHits,
    sourceCreditOverflows: sourceCreditOverflows.length,
    missingDurationProps: missingDurationHits.length,
    nonDeterministicApis: nonDeterministicHits.length,
    manifestCrossCheckIssues: manifestCrossCheckHits.length,
    rogueLibCopies: rogueLibCopies.length,
    rawAbsoluteLayoutHits: rawAbsoluteLayoutHits.length,
    duplicateEditorialArchetypes: archetypeUniqueness.duplicateCount,
    paperIdViolations: paperIdViolations.length,
    evidenceVideoViolations: evidenceVideoViolations.length,
    evidenceVideoSourceLicenseMismatches: evidenceVideoSourceLicenseHits.length,
    assetDriftHits,
  };
}

const ALLOWED_TOPIC_ROOT_DIRS = new Set(['文案', '素材', '工程', '成片', '交付', '交付包', 'review']);

// 复用单一事实源 tools/shared/investigation-rules.mjs 的字幕视觉宽实现，保持对外导出兼容
export { measureCaptionVisualChars };

export function checkLockedEvidencePreserved(topicDir, blockers) {
  const lockedPath = path.join(topicDir, '文案', 'locked-evidence.json');
  if (!fs.existsSync(lockedPath)) {
    return { present: false, ok: true, lockedCount: 0, missingUrls: [] };
  }
  const lockedRes = readJsonChecked(lockedPath, blockers, '文案/locked-evidence.json');
  const dossierRes = readJsonChecked(
    path.join(topicDir, '文案', 'research-dossier.json'),
    blockers,
    '文案/research-dossier.json',
  );
  if (!lockedRes.data || !dossierRes.data) {
    if (!dossierRes.exists) {
      blockers.push('存在 文案/locked-evidence.json 但缺失 文案/research-dossier.json（立项固化证据丢失）');
    }
    return { present: true, ok: false, lockedCount: 0, missingUrls: [] };
  }
  const norm = (u) => String(u || '').trim().toLowerCase().replace(/\/+$/, '');
  const lockedFacts = Array.isArray(lockedRes.data.facts) ? lockedRes.data.facts : [];
  const dossierFacts = Array.isArray(dossierRes.data.facts) ? dossierRes.data.facts : [];
  const dossierUrlSet = new Set(dossierFacts.map((f) => norm(f?.url)).filter(Boolean));
  const dossierIdSet = new Set(
    dossierFacts.map((f) => String(f?.fact_id || f?.id || '').trim()).filter(Boolean),
  );

  // 允许 hook_lead 舆情/视频切口线索在阶段 0 溯源升级为背后的一手原件（须在 vernacular-ledger.json 显式声明 superseded_by 指向有效一手 fact_id）
  const supField = String(
    UPSTREAM_FIDELITY_CONTRACT.lockedEvidenceCitationPolicy?.supersededByField || 'superseded_by',
  );
  const ledgerPath = path.join(topicDir, '文案', 'vernacular-ledger.json');
  const ledgerData = fs.existsSync(ledgerPath) ? readJsonChecked(ledgerPath, [], '').data : null;
  const ledgerById = new Map();
  for (const lf of Array.isArray(ledgerData?.facts) ? ledgerData.facts : []) {
    const fid = String(lf?.fact_id || '').trim();
    if (fid) ledgerById.set(fid, lf);
  }

  const missingUrls = [];
  const upgradedHookLeadUrls = [];
  let lockedUrlCount = 0;
  for (const lf of lockedFacts) {
    const u = norm(lf?.url);
    if (!u) continue;
    lockedUrlCount += 1;
    if (dossierUrlSet.has(u)) continue;
    const role =
      lf?.evidenceRole === 'primary_doc' || lf?.evidenceRole === 'hook_lead'
        ? lf.evidenceRole
        : classifyEvidenceSourceRole(lf?.url).evidenceRole;
    const fid = String(lf?.fact_id || lf?.id || '').trim();
    const supId = fid ? String(ledgerById.get(fid)?.[supField] || '').trim() : '';
    if (role === 'hook_lead' && supId && dossierIdSet.has(supId)) {
      upgradedHookLeadUrls.push(u);
      continue;
    }
    missingUrls.push(u);
  }
  if (missingUrls.length > 0) {
    blockers.push(
      `文案/research-dossier.json 丢失了 ${missingUrls.length} 条立项固化的核心证据 URL（来自 文案/locked-evidence.json）：${missingUrls.slice(0, 3).join(', ')}`,
    );
  }
  return {
    present: true,
    ok: missingUrls.length === 0,
    lockedCount: lockedUrlCount,
    missingUrls,
    upgradedHookLeadUrls,
  };
}

export function checkVideoLetterbox(topicDir, blockers) {
  const pubDir = path.join(topicDir, '工程', 'public');
  const subDirs = ['raw', 'broll', 'media'];
  const ffmpeg = resolveMediaBin('ffmpeg');
  const ffprobe = resolveMediaBin('ffprobe');
  const env = mediaToolEnv();
  const checked = [];
  const hits = [];

  for (const sub of subDirs) {
    const dir = path.join(pubDir, sub);
    if (!fs.existsSync(dir)) continue;
    for (const ent of readdirClean(dir, { withFileTypes: true })) {
      if (!ent.isFile() || !VIDEO_EXT.test(ent.name)) continue;
      const abs = path.join(dir, ent.name);
      const rel = `${sub}/${ent.name}`;
      const probe = spawnSync(
        ffprobe,
        ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', abs],
        { encoding: 'utf8', env },
      );
      if (probe.status !== 0) continue;
      const [w, h] = String(probe.stdout || '').trim().split(',').map(Number);
      if (!Number.isFinite(w) || !Number.isFinite(h) || w < h) continue; // 竖屏走 VerticalEmbed，跳过
      checked.push(rel);
      const det = spawnSync(
        ffmpeg,
        ['-ss', '1', '-t', '1.5', '-i', abs, '-vf', 'cropdetect=16:2:0', '-f', 'null', '-'],
        { encoding: 'utf8', env },
      );
      const matches = [...String(det.stderr || '').matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
      const last = matches[matches.length - 1];
      if (!last) continue;
      const cw = Number(last[1]);
      const ch = Number(last[2]);
      const cx = Number(last[3]);
      const cy = Number(last[4]);
      const barTop = cy;
      const barBottom = h - (cy + ch);
      const barLeft = cx;
      const barRight = w - (cx + cw);
      const hasLetterbox = barTop >= 24 && barBottom >= 24 && Math.abs(barTop - barBottom) <= 16;
      const hasPillarbox = barLeft >= 24 && barRight >= 24 && Math.abs(barLeft - barRight) <= 16;
      if (hasLetterbox || hasPillarbox) {
        hits.push({ rel, w, h, cw, ch, cx, cy, barTop, barBottom, barLeft, barRight });
        blockers.push(
          `横屏视频 "${rel}" 存在对称黑边（${w}x${h}，top:${barTop}px / bottom:${barBottom}px / left:${barLeft}px / right:${barRight}px），严禁留黑边播片，请用 ffmpeg -vf "crop=${cw}:${ch}:${cx}:${cy},scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080" 裁切放大铺满窗口`,
        );
      }
    }
  }
  return { checkedCount: checked.length, letterboxHits: hits };
}

export function checkTopicRootStructure(topicDir, warnings) {
  if (!fs.existsSync(topicDir)) return { strayDirs: [] };
  const strayDirs = [];
  for (const ent of readdirClean(topicDir, { withFileTypes: true })) {
    if (ent.name.startsWith('.') || isJunkFile(ent.name)) continue;
    if (ent.isDirectory() && !ALLOWED_TOPIC_ROOT_DIRS.has(ent.name)) {
      strayDirs.push(ent.name);
      warnings.push(
        `选题根目录存在非标准文件夹 "${ent.name}/"（标准目录仅限：${[...ALLOWED_TOPIC_ROOT_DIRS].join(' / ')}；如为平台产物请归位至 交付包/）`,
      );
    }
  }
  return { strayDirs };
}

export function checkAudioQaReport(topicDir, blockers, warnings, options = {}) {
  const { requireReport = false } = options;
  const candidates = [
    path.join(topicDir, '文案', 'review', 'audio_qa_report.json'),
    path.join(topicDir, 'review', 'audio_qa_report.json'),
    path.join(topicDir, '工程', 'public', 'narration', 'audio_qa_report.json'),
  ];
  const foundPath = candidates.find((p) => fs.existsSync(p));
  if (!foundPath) {
    if (requireReport) {
      blockers.push('已启用口播旁白（存在 narration.generated.json），但缺少配音质检报告 文案/review/audio_qa_report.json');
      return { present: false, ok: false, required: true };
    }
    return { present: false, ok: true };
  }

  const res = readJsonChecked(foundPath, blockers, path.relative(topicDir, foundPath));
  if (!res.data) {
    return { present: true, ok: false, path: foundPath };
  }
  const report = res.data;
  const relReport = path.relative(topicDir, foundPath);
  const issueCountBefore = blockers.length;

  if (
    report.ok === false ||
    report.passed === false ||
    String(report.verdict || '').toUpperCase() === 'FAIL'
  ) {
    blockers.push(`配音质检报告 ${relReport} 标记为失败（verdict=${report.verdict ?? 'FAIL'} / passed=${report.passed ?? report.ok ?? false}）`);
  }

  if (Array.isArray(report.checks)) {
    for (const c of report.checks) {
      if (c && c.pass === false) {
        blockers.push(
          `配音质检项未通过 [${c.name || 'unknown'}]：期望 ${c.expect ?? 'pass'}，实测 ${c.actual ?? 'fail'}`,
        );
      }
    }
  }

  const segMaxTp = Number(report.segment_max_tp_dbtp ?? NaN);
  if (Number.isFinite(segMaxTp) && segMaxTp > -1.0) {
    blockers.push(`配音分镜最大真峰值 ${segMaxTp.toFixed(2)} dBTP 超过 -1.0 dBTP 上限`);
  }
  const fullTp = report.voice_full_tp_dbtp == null ? NaN : Number(report.voice_full_tp_dbtp);
  if (Number.isFinite(fullTp) && fullTp > -1.0) {
    blockers.push(`配音整轨真峰值 ${fullTp.toFixed(2)} dBTP 超过 -1.0 dBTP 上限`);
  }

  const failedShots = Array.isArray(report.failed_shots)
    ? report.failed_shots
    : Array.isArray(report.failedShots)
      ? report.failedShots
      : [];
  if (failedShots.length > 0) {
    blockers.push(`配音质检存在未通过镜头：${failedShots.join(', ')}`);
  }

  const shots = Array.isArray(report.shots)
    ? report.shots
    : report.shots && typeof report.shots === 'object'
      ? Object.entries(report.shots).map(([id, s]) => ({ id, ...(s || {}) }))
      : [];
  for (const s of shots) {
    const sid = s.id || s.shot_id || s.shotId || 'unknown';
    const lufs = Number(s.lufs ?? s.integrated_lufs ?? s.integratedLufs ?? NaN);
    const tp = Number(s.true_peak_dbtp ?? s.truePeakDbtp ?? s.true_peak ?? NaN);
    const lowerLufs = Number.isFinite(tp) && tp >= -1.25 ? -18.5 : -17.5;
    if (Number.isFinite(lufs) && (lufs < lowerLufs || lufs > -14.5)) {
      blockers.push(`配音镜头 ${sid} 响度 ${lufs.toFixed(2)} LUFS 超出 [${lowerLufs}, -14.5] LUFS 大段动态窗`);
    }
    if (Number.isFinite(tp) && tp > -1.0) {
      blockers.push(`配音镜头 ${sid} 真峰值 ${tp.toFixed(2)} dBTP 超过 -1.0 dBTP 上限`);
    }
    const sr = Number(s.sample_rate ?? s.sampleRate ?? NaN);
    if (Number.isFinite(sr) && sr !== 48000) {
      warnings.push(`配音镜头 ${sid} 采样率 ${sr}Hz 非 48000Hz 标准`);
    }
  }

  const voiceBlocks = Array.isArray(report.voice_blocks) ? report.voice_blocks : [];
  for (const blk of voiceBlocks) {
    const bid = blk?.block_id || 'unknown';
    const bLufs = Number(blk?.lufs ?? NaN);
    if (Number.isFinite(bLufs) && Math.abs(bLufs - -16) > 0.6) {
      blockers.push(`配音大段 ${bid} 响度 ${bLufs.toFixed(2)} LUFS 超出 -16.0 ± 0.6 LUFS 基准区间`);
    }
  }

  const rhythm = report.rhythm && typeof report.rhythm === 'object' ? report.rhythm : null;
  if (rhythm) {
    const tierKey = String(options.durationTier || rhythm.duration_tier || '').trim().toUpperCase();
    const tierContract = TIER_RHYTHM_CONTRACTS[tierKey] || null;
    const segCount = Number(report.segment_count || shots.length || 0);
    const silRatio = Number(rhythm.pause_ge_250ms_ratio);
    if (tierContract && segCount >= 6 && Number.isFinite(silRatio)) {
      const [silMin, silMax] = tierContract.targetSilenceRatio || [0.12, 0.22];
      if (silRatio < silMin || silRatio > silMax) {
        warnings.push(
          `[合成后节律复核] ${tierKey} 实测 ≥250ms 静音呼吸比 ${(silRatio * 100).toFixed(1)}% 偏离目标走廊 [${(silMin * 100).toFixed(0)}%, ${(silMax * 100).toFixed(0)}%]`,
        );
      }
    }
    const spkCpm = Number(rhythm.speaking_chars_per_min);
    const [cpmMin, cpmMax] = Array.isArray(TTS_PACING_CONFIG.postTtsSpeakingCpmRange)
      ? TTS_PACING_CONFIG.postTtsSpeakingCpmRange
      : [350, 465];
    if (segCount >= 4 && Number.isFinite(spkCpm) && spkCpm > 0 && (spkCpm < cpmMin || spkCpm > cpmMax)) {
      warnings.push(
        `[合成后节律复核] 实测纯开口语速 ${spkCpm.toFixed(1)} 字/分 超出舒适区间 [${cpmMin}, ${cpmMax}] 字/分`,
      );
    }
  }

  return {
    present: true,
    ok: blockers.length === issueCountBefore,
    path: relReport,
    shotsChecked: shots.length || Number(report.segment_count) || 0,
    checksCount: Array.isArray(report.checks) ? report.checks.length : 0,
    ...(rhythm ? { rhythm } : {}),
  };
}

/**
 * 核对 asset-coverage.json 按母分镜汇总的子镜时长总和 vs narration.generated.json 真实配音时长，防重录配音后账实漂移
 * - 偏差 > blockerSec（默认 1.5s）直接阻断（会导致 verify-episode/sample-stills 自动抽帧严重错位）
 * - 偏差 > toleranceSec（默认 0.6s）记入告警
 */
export function checkSubShotDurationSync(narrationPlan, coverage, warnings, toleranceSec = 0.6, blockers = null, blockerSec = 1.5) {
  const parentShots = Array.isArray(narrationPlan?.shots) ? narrationPlan.shots : [];
  const segments = Array.isArray(coverage?.segments) ? coverage.segments : [];
  if (parentShots.length === 0 || segments.length === 0) {
    return { checked: false, drifts: [] };
  }
  const fps = Number(narrationPlan?.fps) > 0 ? Number(narrationPlan.fps) : 30;
  const parentDurMap = new Map(parentShots.map((p) => [String(p.id || '').trim().toUpperCase(), Number(p.duration || 0) / fps]));
  const covSumMap = new Map();
  for (const seg of segments) {
    let pid = resolveSegmentParentId(seg).toUpperCase();
    if (!pid) {
      const normId = String(seg?.id || '').trim().toUpperCase();
      if (normId && parentDurMap.has(normId)) pid = normId;
    }
    if (!pid) continue;
    covSumMap.set(pid, (covSumMap.get(pid) || 0) + Math.max(0, Number(seg?.durationSec || 0)));
  }
  if (covSumMap.size === 0) {
    return { checked: false, drifts: [] };
  }
  const drifts = [];
  for (const [pid, covSec] of covSumMap.entries()) {
    if (!parentDurMap.has(pid)) continue;
    const actualSec = parentDurMap.get(pid);
    const diff = Math.abs(covSec - actualSec);
    if (diff > toleranceSec) {
      const severe = diff > blockerSec;
      drifts.push({
        parentShotId: pid,
        coverageSec: Number(covSec.toFixed(2)),
        actualSec: Number(actualSec.toFixed(2)),
        diffSec: Number(diff.toFixed(2)),
        severe,
      });
      const msg = `母分镜 ${pid} 账实时长漂移：asset-coverage.json 子镜合计 ${covSec.toFixed(2)}s vs 实际配音 ${actualSec.toFixed(2)}s（偏差 ${diff.toFixed(2)}s > ${severe ? blockerSec : toleranceSec}s，请同步更新台账时长）`;
      if (severe && Array.isArray(blockers)) {
        blockers.push(msg);
      } else {
        warnings.push(msg);
      }
    }
  }
  return { checked: true, parentCount: covSumMap.size, drifts };
}

export function runPreDeliverQa(topicDir, options = {}) {
  const blockers = [];
  const warnings = [];
  const checks = {};

  const topicMetaRes = readJsonChecked(path.join(topicDir, '选题.json'), blockers, '选题.json');
  const legacyMetaRes = readJsonChecked(path.join(topicDir, 'meta.json'), blockers, 'meta.json');
  const meta = { ...(legacyMetaRes.data || {}), ...(topicMetaRes.data || {}) };

  const briefPathPrimary = path.join(topicDir, '文案', 'topic-brief.json');
  const briefPathFallback = path.join(topicDir, 'topic-brief.json');
  const briefRes = fs.existsSync(briefPathPrimary)
    ? readJsonChecked(briefPathPrimary, blockers, '文案/topic-brief.json')
    : readJsonChecked(briefPathFallback, blockers, 'topic-brief.json');
  const brief = briefRes.data;

  const coveragePath = path.join(topicDir, '素材', 'asset-coverage.json');
  const coverageRes = readJsonChecked(coveragePath, blockers, '素材/asset-coverage.json');
  const coverage = coverageRes.data;

  const scriptPath = path.join(topicDir, '文案', 'script.json');
  const scriptPeek = fs.existsSync(scriptPath) ? readJsonChecked(scriptPath, [], '').data : null;
  const durationTier = resolveScriptDurationTier(
    scriptPeek,
    options.durationTier || coverage?.durationTier || coverage?.duration_tier || meta.durationTier || meta.duration_tier || brief?.durationTier || brief?.duration_tier || '',
  );
  const profile = resolveProjectProfile({
    profile: options.profile || coverage?.profile || meta.profile || brief?.profile,
    durationTier,
    hasTopicBrief: Boolean(brief),
  });
  checks.profile = { mode: profile, durationTier: durationTier || 'unspecified' };

  // 1) Narration, subtitle bounds & parent shot <= 28s check
  const narPath = path.join(topicDir, '工程', 'src', 'narration.generated.json');
  const narRes = readJsonChecked(narPath, blockers, '工程/src/narration.generated.json');
  if (narRes.data) {
    const nar = narRes.data;
    const fps = Number(nar.fps) > 0 ? Number(nar.fps) : 30;
    const estimated = Array.isArray(nar.estimated) ? nar.estimated : [];
    const captions = Array.isArray(nar.captions) ? nar.captions : [];
    const narShots = Array.isArray(nar.shots) ? nar.shots : [];
    const outOfBounds = captions.filter((c) => Number(c.from || 0) + Number(c.duration || 0) > Number(nar.total || 0));
    const longCaps = captions.filter((c) => measureCaptionVisualChars(c.text) > CAPTION_MAX_VISUAL_CHARS);
    const invalidDurCaps = captions.filter((c) => !Number.isFinite(Number(c.duration)) || Number(c.duration) <= 0);
    const flashCaps = captions.filter((c) => Number(c.duration) > 0 && Number(c.duration) < 12);
    const outroHoldSec = Number.isFinite(Number(narRes.data.outroHoldSec))
      ? Math.max(0, Number(narRes.data.outroHoldSec))
      : 0;
    const maxParentVoiceSec = PARENT_SHOT_MAX_DURATION_SEC + PARENT_SHOT_DURATION_TOLERANCE_SEC;
    const over28sShots = narShots.filter((s, idx) => {
      const holdFrames = Number(s.holdAfterFrames || 0);
      const rawSec = Math.max(0, Number(s.duration || 0) - holdFrames) / fps;
      const effectiveVoiceSec = idx === narShots.length - 1 ? Math.max(0, rawSec - outroHoldSec) : rawSec;
      return effectiveVoiceSec > maxParentVoiceSec;
    });
    if (estimated.length > 0) blockers.push(`旁白存在估算词轴镜头：${estimated.join(', ')}`);
    if (outOfBounds.length > 0) blockers.push(`存在 ${outOfBounds.length} 条字幕超出全片总帧数 ${nar.total}`);
    if (invalidDurCaps.length > 0) blockers.push(`存在 ${invalidDurCaps.length} 条零时长或负时长坏轴字幕`);
    if (flashCaps.length > 0) warnings.push(`存在 ${flashCaps.length} 条短于 12 帧的闪帧字幕，请确认是否词轴挤压`);
    if (longCaps.length > 0) {
      const maxLen = Math.max(...longCaps.map((c) => measureCaptionVisualChars(c.text)));
      blockers.push(`有 ${longCaps.length} 条字幕超过 ${CAPTION_MAX_VISUAL_CHARS} 字上限（视觉宽折合 ${maxLen} 字）`);
    }
    for (const s of over28sShots) {
      const sec = Number(s.duration || 0) / fps;
      blockers.push(`母分镜 ${s.id} 实际配音时长 ${sec.toFixed(1)}s 超过 ${PARENT_SHOT_MAX_DURATION_SEC}s 硬上限，必须在 文案/script.json 中拆分为两个母分镜`);
    }
    checks.narration = {
      total: nar.total,
      captions: captions.length,
      estimated,
      outOfBounds: outOfBounds.length,
      over22Chars: longCaps.length,
      over28sShots: over28sShots.map((s) => s.id),
    };
  } else if (!narRes.exists) {
    warnings.push('未检测到 工程/src/narration.generated.json（如为无旁白纯动效片可忽略）');
  }

  // 2) Opening 30s blacklist & spoken persona style check on 文案/script.json (Investigation Profile)
  const scriptRes = readJsonChecked(scriptPath, blockers, '文案/script.json');
  let scriptSchemaVersion = 2;
  if (scriptRes.data && profile === 'investigation') {
    const openingText = extractOpeningScriptText(scriptRes.data);
    const bl = checkOpeningBlacklist(openingText);
    if (!bl.ok) {
      for (const hit of bl.hits) {
        blockers.push(`开场 30 秒命中黑名单 [${hit.id}]：${hit.label}（命中文本：「${hit.match}」）`);
      }
    }
    checks.openingBlacklist = { checkedChars: openingText.length, ok: bl.ok, hits: bl.hits };

    const segs = Array.isArray(scriptRes.data.segments)
      ? scriptRes.data.segments
      : Array.isArray(scriptRes.data.shots)
        ? scriptRes.data.shots
        : [];
    const fullDisplayText = segs
      .map((s) => String(s.display_text || s.text || s.narration || '').trim())
      .filter(Boolean)
      .join('\n');
    const fullTtsText = segs
      .map((s) => String(s.tts_text || s.vo || s.display_text || s.text || s.narration || '').trim())
      .filter(Boolean)
      .join('\n');
    // 双轨分治扫描（SP12_PAREN_ASIDE 禁括号只扫 tts_text，其余双轨并扫）
    const styleDispRes = checkSpokenScriptStyle(fullDisplayText, { track: 'display' });
    const styleTtsRes = checkSpokenScriptStyle(fullTtsText, { track: 'tts' });
    const styleHitMap = new Map();
    for (const h of [...styleDispRes.hits, ...styleTtsRes.hits]) {
      styleHitMap.set(`${h.id}::${h.match}`, h);
    }
    const styleHits = [...styleHitMap.values()];
    if (styleHits.length > 0) {
      for (const hit of styleHits) {
        blockers.push(`口播人设语感违例 [${hit.id}]：${hit.label}（命中文本：「${hit.match}」）`);
      }
    }
    checks.spokenScriptStyle = { checkedChars: fullTtsText.length, ok: styleHits.length === 0, hits: styleHits };

    try {
      scriptSchemaVersion = resolveScriptSchema(scriptRes.data, path.basename(topicDir));
    } catch (err) {
      blockers.push(err?.message || String(err));
      scriptSchemaVersion = 2;
    }

    const listenRes = checkScriptListenability(scriptRes.data, {
      schemaVersion: scriptSchemaVersion,
      durationTier,
      topicId: path.basename(topicDir),
      topicBrief: brief,
    });
    blockers.push(...listenRes.blockers);
    warnings.push(...listenRes.warnings);
    checks.listenability = {
      ok: listenRes.ok,
      blockerCount: listenRes.blockers.length,
      warningCount: listenRes.warnings.length,
      metrics: listenRes.metrics,
    };

    const isV2Script = scriptSchemaVersion >= 2;
    const ledgerPath = path.join(topicDir, '文案', 'vernacular-ledger.json');
    const dossierRes = readJsonChecked(path.join(topicDir, '文案', 'research-dossier.json'), [], '文案/research-dossier.json');
    if (fs.existsSync(ledgerPath)) {
      const ledgerRes = readJsonChecked(ledgerPath, blockers, '文案/vernacular-ledger.json');
      if (ledgerRes.data) {
        const vRes = validateVernacularLedger(ledgerRes.data, dossierRes.data, scriptRes.data);
        const invRes = validateClaimInvariants(ledgerRes.data, scriptRes.data);
        const lockedSnapPath = path.join(topicDir, '文案', 'locked-evidence.json');
        const lockedSnapData = fs.existsSync(lockedSnapPath)
          ? readJsonChecked(lockedSnapPath, [], '').data
          : null;
        const lockConsRes = validateLockedEvidenceConsumption({
          lockedSnapshot: lockedSnapData,
          dossier: dossierRes.data,
          ledger: ledgerRes.data,
          scriptData: scriptRes.data,
        });
        const allLedgerBlockers = [...vRes.blockers, ...invRes.blockers, ...lockConsRes.blockers];
        const allLedgerWarnings = [...vRes.warnings, ...invRes.warnings, ...lockConsRes.warnings];
        if (isV2Script) blockers.push(...allLedgerBlockers);
        else warnings.push(...allLedgerBlockers.map((b) => `[v1降级] ${b}`));
        warnings.push(...allLedgerWarnings);
        checks.vernacularLedger = {
          ok: allLedgerBlockers.length === 0,
          factCount: vRes.factCount || 0,
          visualOnlyCount: vRes.visualOnlyCount || 0,
          invariantViolations: invRes.blockers.length,
        };
        checks.lockedEvidenceConsumption = {
          ok: lockConsRes.ok,
          skipped: lockConsRes.skipped,
          requiredPrimaryCount: lockConsRes.requiredPrimaryCount,
          honoredPrimaryCount: lockConsRes.honoredPrimaryCount,
          missingLedgerIds: lockConsRes.missingLedgerIds,
          uncitedScriptIds: lockConsRes.uncitedScriptIds,
        };
      }
    } else if (isV2Script) {
      blockers.push('v2 剧本必须提供阶段 0.5 口语转译台账 文案/vernacular-ledger.json');
      checks.vernacularLedger = { ok: false, missing: true };
    } else {
      warnings.push('[legacy_schema_v1] 存量 v1 选题缺少 文案/vernacular-ledger.json，跳过硬阻断');
      checks.vernacularLedger = { ok: true, legacy: true };
    }

    const earCheckPath = path.join(topicDir, '文案', 'review', 'script-ear-check.json');
    if (isV2Script) {
      if (fs.existsSync(earCheckPath)) {
        const earRes = readJsonChecked(earCheckPath, warnings, '文案/review/script-ear-check.json');
        if (earRes.data) {
          const earVerdict = String(earRes.data.verdict || '').trim().toUpperCase();
          const curSpokenHash = computeSpokenTextHash(scriptRes.data);
          const recHash = String(earRes.data.spoken_text_hash || '').trim();
          checks.earCheck = { optional: true, ok: true, verdict: earVerdict, hashMatch: recHash === curSpokenHash };
        }
      } else {
        checks.earCheck = { optional: true, ok: true, skipped: true };
      }

      // 校验阶段 1.5 飞书人工审稿签章（文案/review/feishu-script-approval.json）
      const feishuRes = validateFeishuScriptApproval({
        topicDir,
        scriptDoc: scriptRes.data,
        schemaVersion: 2,
      });
      if (!feishuRes.ok) {
        blockers.push(feishuRes.error);
      }
      checks.feishuScriptApproval = feishuRes;

      // 校验 文案/cache/tts-blocks.json（若存在）的哈希与当前 script.json 一致
      const ttsBlocksPath = path.join(topicDir, '文案', 'cache', 'tts-blocks.json');
      if (fs.existsSync(ttsBlocksPath)) {
        const blkRes = readJsonChecked(ttsBlocksPath, blockers, '文案/cache/tts-blocks.json');
        if (blkRes.data) {
          const curSpokenHash = computeSpokenTextHash(scriptRes.data);
          const blkHash = String(blkRes.data.source_spoken_text_hash || '').trim();
          if (blkHash && blkHash !== curSpokenHash) {
            blockers.push('文案/cache/tts-blocks.json 与当前 script.json 的 spoken_text_hash 不一致，请重新运行配音引擎');
          }
          checks.ttsBlocks = { ok: !blkHash || blkHash === curSpokenHash, blockCount: Array.isArray(blkRes.data.blocks) ? blkRes.data.blocks.length : 0 };
        }
      }

      // 结合真实 alignment_S*.json 复核 LS14 连续抽象段累计时长 <= 45.0s
      let runAbsSec = 0;
      let maxAbsSec = 0;
      let runAbsStart = '';
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const sid = String(s?.id || s?.shot_id || `S${String(i + 1).padStart(2, '0')}`);
        if (String(s?.altitude || '').trim() === 'abstract') {
          if (runAbsSec === 0) runAbsStart = sid;
          const alPath = path.join(topicDir, '文案', 'cache', `alignment_${sid}.json`);
          const al = fs.existsSync(alPath) ? readJsonChecked(alPath, [], '').data : null;
          runAbsSec += Number(al?.duration_s || 0);
          if (runAbsSec > maxAbsSec) maxAbsSec = runAbsSec;
          if (runAbsSec > 45.0) {
            warnings.push(`[${runAbsStart}..${sid}][听感提示 LS14_COGNITIVE_ALTITUDE_TUNNEL] 实测连续抽象段累计时长 ${runAbsSec.toFixed(1)}s > 45.0s 建议线，可穿插具象类比`);
          }
        } else {
          runAbsSec = 0;
        }
      }
    } else {
      warnings.push('[legacy_schema_v1] 存量 v1 选题跳过盲听签章硬阻断');
      checks.earCheck = { ok: true, legacy: true };
    }
  }

  const resolvedTopicId = String(
    coverage?.topicId || meta.id || meta.topicId || brief?.topicId || path.basename(topicDir) || '',
  ).trim();

  // 3) Asset coverage, sub-shot guardrails & strict real-motion / shot-mix ratio check
  if (coverage) {
    const covRes = validateAssetCoverage(coverage, { profile, durationTier, topicId: resolvedTopicId });
    blockers.push(...covRes.blockers);
    warnings.push(...covRes.warnings);
    checks.assetCoverage = {
      ok: covRes.ok,
      realMotionSec: covRes.realMotionSec,
      totalDurationSec: covRes.totalDurationSec,
      realMotionRatio: covRes.realMotionRatio,
      evidenceVideoSec: covRes.evidenceVideoSec,
      evidenceVideoRatio: covRes.evidenceVideoRatio,
      motionTemplateSec: covRes.motionTemplateSec,
      motionTemplateRatio: covRes.motionTemplateRatio,
      mechanismCanvasSec: covRes.mechanismCanvasSec,
      mechanismCanvasRatio: covRes.mechanismCanvasRatio,
      segmentCount: covRes.segmentCount,
      gapCount: covRes.gaps.length,
    };
  } else if (!coverageRes.exists && profile === 'investigation') {
    blockers.push('深度调查模式必须提供非空的 素材/asset-coverage.json（逐段素材覆盖表）');
    checks.assetCoverage = { ok: false, missing: true };
  }

  if (coverage && narRes.data) {
    checks.subShotDurationSync = checkSubShotDurationSync(narRes.data, coverage, warnings, 0.6, blockers, 1.5);
  }

  // 4) Pure reading time budget check（仅在 asset-coverage.json 内联提供 readingBudgets 时校验）
  const readingItems = Array.isArray(coverage?.readingBudgets) ? coverage.readingBudgets : [];
  if (readingItems.length > 0) {
    const rbRes = validateReadingBudgets(readingItems, { profile });
    blockers.push(...rbRes.blockers);
    warnings.push(...rbRes.warnings);
    checks.readingBudget = { ok: rbRes.ok, count: rbRes.count };
  }

  // 5) SFX license manifest & Investigation SFX restraint check
  const sfxManifestPath = path.join(topicDir, '工程', 'public', 'audio', 'sfx', 'audio-manifest.json');
  const sfxRes = readJsonChecked(sfxManifestPath, blockers, '工程/public/audio/sfx/audio-manifest.json');
  if (sfxRes.data) {
    const raw = sfxRes.data;
    const assets = Array.isArray(raw.assets) ? raw.assets : Object.values(raw.assets || {});
    const badLicCount = assets.filter((a) => !isAllowedSfxLicense(a?.license)).length;
    const sfxRestraint = validateInvestigationSfx(assets, { profile });
    blockers.push(...sfxRestraint.blockers);
    warnings.push(...sfxRestraint.warnings);
    checks.sfx = {
      count: assets.length,
      badLicenses: badLicCount,
      investigationRestraintOk: sfxRestraint.ok,
    };
  }

  // 6) workbench.ts BGM 轨同步门禁
  const bgmDir = path.join(topicDir, '工程', 'public', 'audio', 'bgm');
  const wbManifestPath = path.join(topicDir, '工程', 'src', 'workbench.ts');
  if (fs.existsSync(bgmDir) && fs.existsSync(wbManifestPath)) {
    const bgmFiles = readdirClean(bgmDir).filter((n) => !n.startsWith('.') && /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(n));
    if (bgmFiles.length > 0) {
      const wbCode = fs.readFileSync(wbManifestPath, 'utf8');
      const hasBgmTrack = hasConfiguredBgmTrack(wbCode);
      if (!hasBgmTrack) {
        blockers.push(`工程存在 BGM 文件（${bgmFiles[0]}），但 工程/src/workbench.ts 漏配有效的 bgm 轨（工作台导出将丢失 BGM）`);
      }
      checks.workbenchBgm = { bgmFiles: bgmFiles.length, hasBgmTrack };
    }
  }

  // 7) 交付包/package.json 文本结构、8 平台物理落盘与章节/SRT 时间轴硬校验
  const parseChapterTimeSec = (rawTime) => {
    const parts = String(rawTime || '').trim().split(':').map(Number);
    if (parts.length === 2 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
      return parts[0] * 60 + parts[1];
    }
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
    return null;
  };
  const pkgPath = path.join(topicDir, '交付包', 'package.json');
  const pkgRes = readJsonChecked(pkgPath, blockers, '交付包/package.json');
  if (pkgRes.data) {
    const val = validatePublishPackage(pkgRes.data);
    for (const err of val.errors) {
      blockers.push(`交付包/package.json 校验失败：${err}`);
    }
    warnings.push(...val.warnings.map((w) => `交付包/package.json：${w}`));

    const packRoot = path.join(topicDir, '交付包');
    const missingDiskFiles = [];
    const exemptCoverPromptsDisk = isLegacyContractExempt(path.basename(topicDir));
    if (!exemptCoverPromptsDisk) {
      const packPromptsMd = path.join(packRoot, '生图提示词.md');
      const copyPromptsMd = path.join(topicDir, '文案', 'cover-prompts.md');
      if (!fs.existsSync(packPromptsMd) || !fs.readFileSync(packPromptsMd, 'utf8').trim()) {
        missingDiskFiles.push('生图提示词.md');
      }
      if (fs.existsSync(path.join(topicDir, '文案')) && (!fs.existsSync(copyPromptsMd) || !fs.readFileSync(copyPromptsMd, 'utf8').trim())) {
        missingDiskFiles.push('../文案/cover-prompts.md');
      }
    }
    for (const spec of PLATFORMS) {
      const pDir = path.join(packRoot, spec.dir);
      const pInfoJsonPath = path.join(pDir, '发布信息.json');
      if (!fs.existsSync(pInfoJsonPath)) {
        missingDiskFiles.push(`${spec.dir}/发布信息.json`);
      } else if (!exemptCoverPromptsDisk) {
        try {
          const pDisk = JSON.parse(fs.readFileSync(pInfoJsonPath, 'utf8'));
          if (!pDisk?.promptsByRatio || !pDisk?.prompts || !pDisk?.coverText) {
            missingDiskFiles.push(`${spec.dir}/发布信息.json(缺生图词或封面花字)`);
          }
        } catch {
          missingDiskFiles.push(`${spec.dir}/发布信息.json(损坏)`);
        }
      }
      if (!fs.existsSync(path.join(pDir, '发布信息.md'))) missingDiskFiles.push(`${spec.dir}/发布信息.md`);
      if (spec.needArticle && !fs.existsSync(path.join(pDir, '文章.md'))) {
        missingDiskFiles.push(`${spec.dir}/文章.md`);
      }
    }
    if (missingDiskFiles.length > 0) {
      blockers.push(
        `交付包缺少 ${missingDiskFiles.length} 个平台落盘文件（${missingDiskFiles.slice(0, 4).join('、')}${missingDiskFiles.length > 4 ? '…' : ''}），请在工作台「封面制作器」保存各平台或运行 node workbench/scripts/cover-package.mjs 落盘`,
      );
    }

    let chapterSyncIssues = 0;
    if (narRes.data) {
      const narFps = Number(narRes.data.fps) > 0 ? Number(narRes.data.fps) : 30;
      const totalDurationSec = Number(narRes.data.total || 0) / narFps;
      const hasChapters = Array.isArray(narRes.data.chapters) && narRes.data.chapters.length >= 2;
      const requiredNarPackFiles = [
        ['YouTube/subtitles.srt', path.join(packRoot, 'YouTube', 'subtitles.srt')],
        ...(hasChapters
          ? [
              ['B站/chapters.txt', path.join(packRoot, 'B站', 'chapters.txt')],
              ['YouTube/chapters.txt', path.join(packRoot, 'YouTube', 'chapters.txt')],
            ]
          : []),
      ];
      for (const [label, fp] of requiredNarPackFiles) {
        if (!fs.existsSync(fp) || !fs.readFileSync(fp, 'utf8').trim()) {
          chapterSyncIssues += 1;
          blockers.push(`交付包/${label} 缺失或为空（请运行 tools/narration/prepare.mjs 同步最新字幕与章节）`);
        }
      }
      if (totalDurationSec > 0) {
        for (const pid of ['bilibili', 'youtube']) {
          const chs = pkgRes.data.platforms?.[pid]?.chapters;
          if (!Array.isArray(chs) || chs.length === 0) continue;
          let prevSec = -1;
          for (let ci = 0; ci < chs.length; ci += 1) {
            const rawT = typeof chs[ci] === 'string' ? chs[ci].split(/\s+/)[0] : chs[ci]?.time;
            const sec = parseChapterTimeSec(rawT);
            if (sec === null) {
              chapterSyncIssues += 1;
              blockers.push(`交付包 ${pid} 第 ${ci + 1} 条章节时间码格式无效（"${rawT}"）`);
              continue;
            }
            if (sec < prevSec) {
              chapterSyncIssues += 1;
              blockers.push(`交付包 ${pid} 章节时间码未单调递增（第 ${ci + 1} 条 "${rawT}" 早于上一条）`);
            }
            if (sec > 0 && sec >= totalDurationSec) {
              chapterSyncIssues += 1;
              blockers.push(
                `交付包 ${pid} 第 ${ci + 1} 条章节时间码 "${rawT}"（${sec}s）超出成片总时长 ${totalDurationSec.toFixed(1)}s（疑似未同步真实配音的立项估算章节，请重跑 prepare.mjs）`,
              );
            }
            prevSec = sec;
          }
        }
      }
    }

    checks.publishPackage = {
      present: true,
      ok: val.ok && missingDiskFiles.length === 0 && chapterSyncIssues === 0,
      errors: val.errors.length + missingDiskFiles.length + chapterSyncIssues,
      warnings: val.warnings.length,
      missingDiskFiles: missingDiskFiles.length,
      chapterSyncIssues,
    };
  } else if (!pkgRes.exists) {
    blockers.push('缺少 8 平台交付包 交付包/package.json（请先运行 node workbench/scripts/cover-package.mjs 生成并校验）');
    checks.publishPackage = { present: false, ok: false, required: true };
  }

  // 8) 静态代码门禁、证据出处交叉对账与配音 QA 报告核验（全档位单轨执行 investigation 硬门禁）
  const hasNarration = Boolean(narRes.data);
  const evidenceManifestRes = readJsonChecked(
    path.join(topicDir, '素材', 'evidence', 'manifest.json'),
    blockers,
    '素材/evidence/manifest.json',
  );
  const dossierRes = readJsonChecked(
    path.join(topicDir, '文案', 'research-dossier.json'),
    blockers,
    '文案/research-dossier.json',
  );
  checks.staticCode = runInvestigationStaticCodeChecks(topicDir, coverage, blockers, warnings, {
    evidenceManifest: evidenceManifestRes.data,
    dossierData: dossierRes.data,
    durationTier,
    topicId: resolvedTopicId,
  });
  if (scriptRes.data && dossierRes.data) {
    const scriptSegs = Array.isArray(scriptRes.data.segments)
      ? scriptRes.data.segments
      : Array.isArray(scriptRes.data.shots)
        ? scriptRes.data.shots
        : [];
    const scriptCorpus = scriptSegs
      .map((s) => `${s?.display_text || ''} ${s?.tts_text || ''} ${s?.text || ''}`)
      .join('\n');
    const scriptPaperHits = scanPaperIdCrossCheck(
      [{ origin: '文案/script.json', text: scriptCorpus }],
      dossierRes.data,
      blockers,
    );
    checks.staticCode.paperIdViolations += scriptPaperHits.length;
  }
  checks.audioQa = checkAudioQaReport(topicDir, blockers, warnings, {
    requireReport: hasNarration,
    durationTier,
  });
  checks.hfLayout = checkHfLayoutReport(topicDir, blockers, warnings);

  // 8.5) 选题根目录白名单结构检查、立项固化证据防丢失检查、核心视觉母题兑现检查 & 横屏视频对称黑边（letterbox/pillarbox）阻断检查
  checks.topicRootStructure = checkTopicRootStructure(topicDir, warnings);
  checks.lockedEvidence = checkLockedEvidencePreserved(topicDir, blockers);
  const shotsDirForMotif = path.join(topicDir, '工程', 'src', 'shots');
  const shotEntriesForContract = fs.existsSync(shotsDirForMotif)
    ? readdirClean(shotsDirForMotif)
        .filter((fn) => /\.(tsx|ts)$/i.test(fn))
        .map((fn) => ({
          id: fn,
          rel: path.posix.join('工程/src/shots', fn),
          code: fs.readFileSync(path.join(shotsDirForMotif, fn), 'utf8'),
        }))
    : [];
  const contractLockRes = validateEpisodeDefaultContractLock({
    topicId: path.basename(topicDir),
    schemaVersion: scriptSchemaVersion,
    scriptData: null,
    topicBrief: brief,
    coverage,
    narrationData: narRes.data || null,
    shotSourceEntries: shotEntriesForContract,
  });
  for (const b of contractLockRes.blockers) {
    if (!blockers.includes(b)) blockers.push(b);
  }
  checks.defaultContractLock = {
    ok: contractLockRes.ok,
    skipped: contractLockRes.skipped,
    blockerCount: contractLockRes.blockers.length,
  };
  if (
    fs.existsSync(shotsDirForMotif) &&
    Array.isArray(brief?.visualMotifs) &&
    brief.visualMotifs.length > 0
  ) {
    const usedArchetypesSet = new Set();
    for (const fn of readdirClean(shotsDirForMotif)) {
      if (!/\.(tsx|ts)$/i.test(fn)) continue;
      const srcCode = fs.readFileSync(path.join(shotsDirForMotif, fn), 'utf8');
      for (const comp of extractArchetypeComponentsFromTsx(srcCode)) {
        usedArchetypesSet.add(comp);
      }
    }
    const motifRes = validateVisualMotifFidelity({
      topicBrief: brief,
      usedArchetypeComponents: [...usedArchetypesSet],
      durationTier,
    });
    blockers.push(...motifRes.blockers);
    warnings.push(...motifRes.warnings);
    checks.visualMotifFidelity = {
      ok: motifRes.ok,
      skipped: motifRes.skipped,
      requiredFamilies: motifRes.requiredFamilies,
      matchedFamilies: motifRes.matchedFamilies,
      missingFamilies: motifRes.missingFamilies,
      usedArchetypes: [...usedArchetypesSet],
    };
  } else {
    checks.visualMotifFidelity = { ok: true, skipped: true };
  }
  checks.videoLetterbox = checkVideoLetterbox(topicDir, blockers);

  // 9) Clip contact sheet（支持 --no-sheet 跳过或按 mtime 智能复用缓存）
  const reviewDir = path.join(topicDir, '文案', 'review');
  fs.mkdirSync(reviewDir, { recursive: true });
  const sheet = options.skipClipSheet
    ? { generated: false, skipped: true, count: 0, path: null }
    : buildClipSheet(topicDir, path.join(reviewDir, 'clip-sheet.jpg'), { force: Boolean(options.forceClipSheet) });
  checks.clipSheet = sheet;

  // 10) 收尾自动递归清理元数据残留（._* / .DS_Store）后再落盘报告
  const cleaned = purgeJunkFiles(topicDir);
  checks.junkCleaned = cleaned.removedCount;

  const srcTreeHash = computeTreeHash(path.join(topicDir, '工程', 'src'));
  const publicMediaHash = computePublicMediaFingerprint(path.join(topicDir, '工程', 'public'));
  const metaHash = computeTopicMetaFingerprint(topicDir);
  const metaFiles = computeTopicMetaFileDigests(topicDir);
  const provenance = buildStageReceipt({
    stageId: 'pre_deliver_qa',
    topicId: path.basename(topicDir),
    inputs: { srcTreeHash, publicMediaHash, metaHash, metaFiles },
    metrics: { blockerCount: blockers.length, warningCount: warnings.length },
    ok: blockers.length === 0,
  });

  const report = {
    ok: blockers.length === 0,
    profile,
    topicDir,
    checkedAt: new Date().toISOString(),
    provenance,
    blockers,
    warnings,
    checks,
  };
  const reportPath = path.join(reviewDir, 'pre-deliver-qa.json');
  writeFileAtomic(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  try {
    writeStageReceipt(topicDir, provenance);
  } catch {
    /* non-topic dirs may not have 文案 */
  }

  return { ...report, reportPath };
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const argv = process.argv.slice(2);
  const skipClipSheet = argv.includes('--no-sheet');
  const forceClipSheet = argv.includes('--force-sheet');
  const arg = argv.find((a) => !a.startsWith('--'));
  if (!arg) {
    console.error('用法：node tools/qa/pre-deliver-qa.mjs "项目输出/<编号>" [--no-sheet] [--force-sheet]');
    process.exit(2);
  }
  const res = runPreDeliverQa(path.resolve(arg), { skipClipSheet, forceClipSheet });
  console.log(JSON.stringify(res, null, 2));
  if (!res.ok) process.exit(1);
}
