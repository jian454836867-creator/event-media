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
import { pathToFileURL } from 'node:url';
import { computeSourceCreditLayout } from '../../assets/lib/helpers/subshotMetrics.ts';
import { validatePublishPackage } from '../../workbench/scripts/cover-package.mjs';
import { mediaToolEnv } from '../narration/audio-assets.mjs';
import { isJunkFile, purgeJunkFiles, readdirClean, writeFileAtomic } from '../shared/fs-clean.mjs';
import {
  checkOpeningBlacklist,
  checkSpokenScriptStyle,
  isAllowedSfxLicense,
  resolveProjectProfile,
  validateAssetCoverage,
  validateInvestigationSfx,
  validateReadingBudgets,
} from '../shared/investigation-rules.mjs';
import { resolveMediaBin } from '../shared/media-bin.mjs';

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

export function buildClipSheet(topicDir, outPath) {
  const files = [
    ...listMediaFiles(path.join(topicDir, '素材')),
    ...listMediaFiles(path.join(topicDir, '工程', 'public', 'media')),
  ].slice(0, 24);
  if (files.length === 0) return { generated: false, count: 0, path: null };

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
      const r = spawnSync(ffmpegBin, args, { env, encoding: 'utf8' });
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
 * 门禁 ②：扫描 TSX 中的 <SourceCredit ... /> 与 <PureEvidenceVideo source="..." /> / <EvidenceShot source="..." />
 * 静态估算视觉宽度，超出 780px 硬上限直接 P0 阻断
 */
export function scanSourceCreditOverflows(code, relPath, blockers) {
  const clean = stripJsComments(code);
  const hits = [];
  const tagRe = /<(SourceCredit|PureEvidenceVideo|EvidenceShot)\b([\s\S]*?)\/?>/g;
  let m;
  while ((m = tagRe.exec(clean)) !== null) {
    const compName = m[1];
    const attrs = m[2] || '';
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
      const line = clean.slice(0, m.index).split('\n').length;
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

  const propSrcRe = /\bsrc\s*[:=]\s*['"`]([^'"`$]+\.(?:mp4|mov|mkv|webm|png|jpe?g|webp))['"`]/gi;
  while ((m = propSrcRe.exec(clean)) !== null) {
    addIfVisual(m[1]);
  }

  return [...refs];
}

function runInvestigationStaticCodeChecks(topicDir, coverage, blockers, warnings) {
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

  const allReferencedAssets = new Map(); // assetRelPath -> fileRel
  const referencedBasenames = new Set();

  for (const file of userFiles) {
    const code = fs.readFileSync(file, 'utf8');
    const clean = stripJsComments(code);
    const rel = path.relative(topicDir, file);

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

    // 门禁 ①（基于组件特征）：任何使用 <PureEvidenceVideo> 的独立分镜文件不得同时引入/渲染数据卡或数字动效
    if (/\bPureEvidenceVideo\b/.test(clean) && path.basename(file) !== 'Main.tsx' && !/^workbench\.tsx?$/.test(path.basename(file))) {
      const illegal = BANNED_IN_EVIDENCE_VIDEO_COMPONENTS.filter((comp) =>
        new RegExp(`\\b${comp}\\b`).test(clean),
      );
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

  // 门禁 ①（基于 asset-coverage.json shotRole === 'evidence_video' 映射独立分镜文件）
  const covSegments = Array.isArray(coverage?.segments) ? coverage.segments : [];
  for (const seg of covSegments) {
    if (seg?.shotRole !== 'evidence_video') continue;
    const explicitFile = seg.componentFile ? path.join(srcDir, seg.componentFile) : null;
    const targetFile =
      explicitFile && fs.existsSync(explicitFile)
        ? explicitFile
        : matchShotFileForSegmentId(seg.id, userFiles);
    if (!targetFile) continue;
    const clean = stripJsComments(fs.readFileSync(targetFile, 'utf8'));
    const rel = path.relative(topicDir, targetFile);
    const illegal = BANNED_IN_EVIDENCE_VIDEO_COMPONENTS.filter((comp) =>
      new RegExp(`\\b${comp}\\b`).test(clean),
    );
    if (illegal.length > 0 && !evidenceVideoViolations.some((v) => v.file === rel)) {
      evidenceVideoViolations.push({ file: rel, components: illegal });
      blockers.push(
        `evidence_video 子分镜 ${seg.id}（${rel}）严禁引入或叠加数据卡片/数字动效组件（命中：${illegal.join(', ')}）`,
      );
    }
  }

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

  return {
    scannedFiles: userFiles.length,
    sliderHits,
    preserve3dHits,
    sourceCreditOverflows: sourceCreditOverflows.length,
    evidenceVideoViolations: evidenceVideoViolations.length,
    assetDriftHits,
  };
}

export function checkAudioQaReport(topicDir, blockers, warnings) {
  const candidates = [
    path.join(topicDir, '文案', 'review', 'audio_qa_report.json'),
    path.join(topicDir, 'review', 'audio_qa_report.json'),
    path.join(topicDir, '工程', 'public', 'audio', 'narration', 'audio_qa_report.json'),
  ];
  const foundPath = candidates.find((p) => fs.existsSync(p));
  if (!foundPath) {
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
    if (Number.isFinite(lufs) && Math.abs(lufs - -16) > 1.2) {
      blockers.push(`配音镜头 ${sid} 响度 ${lufs.toFixed(2)} LUFS 超出 -16 ± 1.2 LUFS 目标区间`);
    }
    const tp = Number(s.true_peak_dbtp ?? s.truePeakDbtp ?? s.true_peak ?? NaN);
    if (Number.isFinite(tp) && tp > -1.0) {
      blockers.push(`配音镜头 ${sid} 真峰值 ${tp.toFixed(2)} dBTP 超过 -1.0 dBTP 上限`);
    }
    const sr = Number(s.sample_rate ?? s.sampleRate ?? NaN);
    if (Number.isFinite(sr) && sr !== 48000) {
      warnings.push(`配音镜头 ${sid} 采样率 ${sr}Hz 非 48000Hz 标准`);
    }
  }

  return {
    present: true,
    ok: blockers.length === issueCountBefore,
    path: relReport,
    shotsChecked: shots.length || Number(report.segment_count) || 0,
    checksCount: Array.isArray(report.checks) ? report.checks.length : 0,
  };
}

/**
 * 核对 asset-coverage.json 按母分镜汇总的子镜时长总和 vs narration.generated.json 真实配音时长，防重录配音后账实漂移
 */
export function checkSubShotDurationSync(narrationPlan, coverage, warnings, toleranceSec = 0.6) {
  const parentShots = Array.isArray(narrationPlan?.shots) ? narrationPlan.shots : [];
  const segments = Array.isArray(coverage?.segments) ? coverage.segments : [];
  if (parentShots.length === 0 || segments.length === 0) {
    return { checked: false, drifts: [] };
  }
  const fps = Number(narrationPlan?.fps) > 0 ? Number(narrationPlan.fps) : 30;
  const parentDurMap = new Map(parentShots.map((p) => [String(p.id || '').trim().toUpperCase(), Number(p.duration || 0) / fps]));
  const covSumMap = new Map();
  for (const seg of segments) {
    const pid = String(seg?.parentShotId || '').trim().toUpperCase();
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
      drifts.push({ parentShotId: pid, coverageSec: Number(covSec.toFixed(2)), actualSec: Number(actualSec.toFixed(2)), diffSec: Number(diff.toFixed(2)) });
      warnings.push(
        `母分镜 ${pid} 账实时长漂移：asset-coverage.json 子镜合计 ${covSec.toFixed(2)}s vs 实际配音 ${actualSec.toFixed(2)}s（偏差 ${diff.toFixed(2)}s > ${toleranceSec}s，建议同步更新台账时长）`,
      );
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

  const durationTier = options.durationTier || coverage?.durationTier || meta.durationTier || brief?.durationTier || '';
  const profile = resolveProjectProfile({
    profile: options.profile || coverage?.profile || meta.profile || brief?.profile,
    durationTier,
    hasTopicBrief: Boolean(brief),
  });
  checks.profile = { mode: profile, durationTier: durationTier || 'unspecified' };

  // 1) Narration & subtitle bounds check
  const narPath = path.join(topicDir, '工程', 'src', 'narration.generated.json');
  const narRes = readJsonChecked(narPath, blockers, '工程/src/narration.generated.json');
  if (narRes.data) {
    const nar = narRes.data;
    const estimated = Array.isArray(nar.estimated) ? nar.estimated : [];
    const captions = Array.isArray(nar.captions) ? nar.captions : [];
    const outOfBounds = captions.filter((c) => Number(c.from || 0) + Number(c.duration || 0) > Number(nar.total || 0));
    const longCaps = captions.filter((c) => Array.from(String(c.text || '').trim()).length > 22);
    if (estimated.length > 0) blockers.push(`旁白存在估算词轴镜头：${estimated.join(', ')}`);
    if (outOfBounds.length > 0) blockers.push(`存在 ${outOfBounds.length} 条字幕超出全片总帧数 ${nar.total}`);
    if (longCaps.length > 0) {
      const maxLen = Math.max(...longCaps.map((c) => Array.from(String(c.text || '').trim()).length));
      const msg = `有 ${longCaps.length} 条字幕超过 22 字上限（最长 ${maxLen} 字）`;
      if (profile === 'investigation') {
        blockers.push(msg);
      } else {
        warnings.push(msg);
      }
    }
    checks.narration = {
      total: nar.total,
      captions: captions.length,
      estimated,
      outOfBounds: outOfBounds.length,
      over22Chars: longCaps.length,
    };
  } else if (!narRes.exists) {
    warnings.push('未检测到 工程/src/narration.generated.json（如为无旁白纯动效片可忽略）');
  }

  // 2) Opening 30s blacklist & spoken persona style check on 文案/script.json (Investigation Profile)
  const scriptPath = path.join(topicDir, '文案', 'script.json');
  const scriptRes = readJsonChecked(scriptPath, blockers, '文案/script.json');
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
    const fullText = segs
      .map((s) => String(s.display_text || s.text || s.narration || '').trim())
      .filter(Boolean)
      .join('\n');
    const styleRes = checkSpokenScriptStyle(fullText);
    if (!styleRes.ok) {
      for (const hit of styleRes.hits) {
        blockers.push(`口播人设语感违例 [${hit.id}]：${hit.label}（命中文本：「${hit.match}」）`);
      }
    }
    checks.spokenScriptStyle = { checkedChars: fullText.length, ok: styleRes.ok, hits: styleRes.hits };
  }

  // 3) Asset coverage, sub-shot guardrails & strict real-motion ratio check
  if (coverage) {
    const covRes = validateAssetCoverage(coverage, { profile, durationTier });
    blockers.push(...covRes.blockers);
    warnings.push(...covRes.warnings);
    checks.assetCoverage = {
      ok: covRes.ok,
      realMotionSec: covRes.realMotionSec,
      totalDurationSec: covRes.totalDurationSec,
      realMotionRatio: covRes.realMotionRatio,
      segmentCount: covRes.segmentCount,
      gapCount: covRes.gaps.length,
    };
  } else if (!coverageRes.exists && profile === 'investigation') {
    blockers.push('深度调查模式必须提供非空的 素材/asset-coverage.json（逐段素材覆盖表）');
    checks.assetCoverage = { ok: false, missing: true };
  }

  if (coverage && narRes.data) {
    checks.subShotDurationSync = checkSubShotDurationSync(narRes.data, coverage, warnings);
  }

  // 4) Pure reading time budget check
  const readingBudgetRes = readJsonChecked(path.join(topicDir, '文案', 'reading-budget.json'), blockers, '文案/reading-budget.json');
  const readingBudgetJson = readingBudgetRes.data;
  const readingItems = Array.isArray(readingBudgetJson?.items)
    ? readingBudgetJson.items
    : Array.isArray(readingBudgetJson)
      ? readingBudgetJson
      : Array.isArray(coverage?.readingBudgets)
        ? coverage.readingBudgets
        : [];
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

  // 7) 交付包/package.json 文本与结构硬校验
  const pkgPath = path.join(topicDir, '交付包', 'package.json');
  const pkgRes = readJsonChecked(pkgPath, blockers, '交付包/package.json');
  if (pkgRes.data) {
    const val = validatePublishPackage(pkgRes.data);
    for (const err of val.errors) {
      blockers.push(`交付包/package.json 校验失败：${err}`);
    }
    warnings.push(...val.warnings.map((w) => `交付包/package.json：${w}`));
    checks.publishPackage = {
      present: true,
      ok: val.ok,
      errors: val.errors.length,
      warnings: val.warnings.length,
    };
  } else if (!pkgRes.exists) {
    checks.publishPackage = { present: false, skipped: true, reason: '未检测到 交付包/package.json' };
  }

  // 8) 静态代码门禁（调查模式及全部 SourceCredit 静态超宽门禁）与配音 QA 报告核验
  if (profile === 'investigation') {
    checks.staticCode = runInvestigationStaticCodeChecks(topicDir, coverage, blockers, warnings);
    checks.audioQa = checkAudioQaReport(topicDir, blockers, warnings);
  } else {
    // 非调查模式同样执行 <SourceCredit> 超宽门禁防截断
    const srcFiles = listSourceFiles(path.join(topicDir, '工程', 'src'));
    let scHits = 0;
    for (const file of srcFiles) {
      scHits += scanSourceCreditOverflows(fs.readFileSync(file, 'utf8'), path.relative(topicDir, file), blockers).length;
    }
    checks.staticCode = { scannedFiles: srcFiles.length, sourceCreditOverflows: scHits };
    checks.audioQa = checkAudioQaReport(topicDir, blockers, warnings);
  }

  // 9) Clip contact sheet
  const reviewDir = path.join(topicDir, '文案', 'review');
  fs.mkdirSync(reviewDir, { recursive: true });
  const sheet = buildClipSheet(topicDir, path.join(reviewDir, 'clip-sheet.jpg'));
  checks.clipSheet = sheet;

  // 10) 收尾自动递归清理元数据残留（._* / .DS_Store）后再落盘报告
  const cleaned = purgeJunkFiles(topicDir);
  checks.junkCleaned = cleaned.removedCount;

  const report = {
    ok: blockers.length === 0,
    profile,
    topicDir,
    checkedAt: new Date().toISOString(),
    blockers,
    warnings,
    checks,
  };
  const reportPath = path.join(reviewDir, 'pre-deliver-qa.json');
  writeFileAtomic(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');

  return { ...report, reportPath };
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const arg = process.argv[2];
  if (!arg) {
    console.error('用法：node tools/qa/pre-deliver-qa.mjs "项目输出/<编号>"');
    process.exit(2);
  }
  const res = runPreDeliverQa(path.resolve(arg));
  console.log(JSON.stringify(res, null, 2));
  if (!res.ok) process.exit(1);
}
