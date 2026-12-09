#!/usr/bin/env node
/**
 * 归档前一键机器 QA（无需 MP4，秒级执行）
 * 1) 校验 narration.generated.json（无 estimated 估算段、字幕不越界、单条字数预警）
 * 2) 校验 public/audio/sfx/audio-manifest.json（禁止 BY-NC / 未知许可）
 * 3) 若存在 交付包/package.json，执行 8 平台硬校验
 * 4) 扫描 素材/ 与 工程/public/media/ 生成素材审片墙（文案/review/clip-sheet.jpg）
 *
 * 用法：node tools/qa/pre-deliver-qa.mjs "项目输出/<编号>"
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mediaToolEnv } from '../narration/audio-assets.mjs';
import {
  checkOpeningBlacklist,
  resolveProjectProfile,
  validateAssetCoverage,
  validateInvestigationSfx,
  validateReadingBudgets,
} from '../shared/investigation-rules.mjs';

const MEDIA_EXT = /\.(png|jpe?g|webp|mp4|mov|mkv|webm)$/i;
const VIDEO_EXT = /\.(mp4|mov|mkv|webm)$/i;

function listMediaFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    if (name.startsWith('.') || name.startsWith('._')) continue;
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isFile() && MEDIA_EXT.test(name)) out.push(full);
  }
  return out;
}

export function buildClipSheet(topicDir, outPath) {
  const files = [
    ...listMediaFiles(path.join(topicDir, '素材')),
    ...listMediaFiles(path.join(topicDir, '工程', 'public', 'media')),
  ].slice(0, 24);
  if (files.length === 0) return { generated: false, count: 0, path: null };

  const env = mediaToolEnv(process.env);
  const cols = Math.min(4, files.length);
  const rows = Math.ceil(files.length / cols);

  // 单进程多输入复合滤镜直拼：将 25 次串行 ffmpeg 子进程合并为 1 次调用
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
  const single = spawnSync('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex', `${scaleChains.join(';')};${concat}`, '-frames:v', '1', outPath], {
    env,
    encoding: 'utf8',
  });
  if (single.status === 0 && fs.existsSync(outPath)) {
    return { generated: true, count: files.length, path: outPath };
  }

  // 个别损坏素材导致单进程失败时降级容错逐个跳过
  const tmpDir = path.join(path.dirname(outPath), '.clip-thumbs');
  fs.mkdirSync(tmpDir, { recursive: true });
  const thumbs = [];
  try {
    files.forEach((file, idx) => {
      const thumb = path.join(tmpDir, `t_${String(idx).padStart(2, '0')}.jpg`);
      const vf = 'scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:(ow-iw)/2:(oh-ih)/2:color=#111318,setsar=1,format=yuv420p';
      const args = VIDEO_EXT.test(file)
        ? ['-y', '-v', 'error', '-ss', '00:00:01', '-i', file, '-frames:v', '1', '-vf', vf, thumb]
        : ['-y', '-v', 'error', '-i', file, '-frames:v', '1', '-vf', vf, thumb];
      const r = spawnSync('ffmpeg', args, { env, encoding: 'utf8' });
      if (r.status === 0 && fs.existsSync(thumb)) thumbs.push(thumb);
    });
    if (thumbs.length === 0) return { generated: false, count: files.length, path: null };
    const fbCols = Math.min(4, thumbs.length);
    const fbRows = Math.ceil(thumbs.length / fbCols);
    const fbInputs = thumbs.flatMap((t) => ['-i', t]);
    const fbFilter = `${thumbs.map((_, i) => `[${i}:v]`).join('')}concat=n=${thumbs.length}:v=1:a=0,tile=${fbCols}x${fbRows}:padding=8:color=#0B0D12`;
    const r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...fbInputs, '-filter_complex', fbFilter, '-frames:v', '1', outPath], {
      env,
      encoding: 'utf8',
    });
    return { generated: r.status === 0 && fs.existsSync(outPath), count: thumbs.length, path: outPath };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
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
  // 取前 30 秒口播（约前 150 字或首段 S01）做前 30 秒黑名单硬检
  let acc = '';
  for (let i = 0; i < segs.length; i += 1) {
    const s = segs[i] || {};
    const txt = String(s.display_text || s.tts_text || s.text || s.narration || '').trim();
    if (!txt) continue;
    acc += (acc ? ' ' : '') + txt;
    if (acc.length >= 160 || i >= 2) break;
  }
  return acc;
}

export function runPreDeliverQa(topicDir, options = {}) {
  const blockers = [];
  const warnings = [];
  const checks = {};

  const meta = readJsonSafe(path.join(topicDir, 'meta.json')) || {};
  const brief = readJsonSafe(path.join(topicDir, '文案', 'topic-brief.json')) || readJsonSafe(path.join(topicDir, 'topic-brief.json'));
  const coveragePath = path.join(topicDir, '素材', 'asset-coverage.json');
  const coverage = readJsonSafe(coveragePath);
  const durationTier = options.durationTier || coverage?.durationTier || meta.durationTier || brief?.durationTier || '';
  const profile = resolveProjectProfile({
    profile: options.profile || coverage?.profile || meta.profile || brief?.profile,
    durationTier,
    hasTopicBrief: Boolean(brief),
  });
  checks.profile = { mode: profile, durationTier: durationTier || 'unspecified' };

  // 1) Narration & subtitle bounds check
  const narPath = path.join(topicDir, '工程', 'src', 'narration.generated.json');
  if (fs.existsSync(narPath)) {
    const nar = JSON.parse(fs.readFileSync(narPath, 'utf8'));
    const estimated = Array.isArray(nar.estimated) ? nar.estimated : [];
    const captions = Array.isArray(nar.captions) ? nar.captions : [];
    const outOfBounds = captions.filter((c) => Number(c.from || 0) + Number(c.duration || 0) > Number(nar.total || 0));
    const longCaps = captions.filter((c) => String(c.text || '').trim().length > 24);
    if (estimated.length > 0) blockers.push(`旁白存在估算词轴镜头：${estimated.join(', ')}`);
    if (outOfBounds.length > 0) blockers.push(`存在 ${outOfBounds.length} 条字幕超出全片总帧数 ${nar.total}`);
    if (longCaps.length > 0) warnings.push(`有 ${longCaps.length} 条字幕超过 24 字（最长 ${Math.max(...longCaps.map((c) => c.text.length))} 字），建议复查是否换行`);
    checks.narration = { total: nar.total, captions: captions.length, estimated, outOfBounds: outOfBounds.length };
  } else {
    warnings.push('未检测到 工程/src/narration.generated.json（如为无旁白纯动效片可忽略）');
  }

  // 2) Opening 30s blacklist check on 文案/script.json (Investigation Profile)
  const scriptPath = path.join(topicDir, '文案', 'script.json');
  const scriptJson = readJsonSafe(scriptPath);
  if (scriptJson && profile === 'investigation') {
    const openingText = extractOpeningScriptText(scriptJson);
    const bl = checkOpeningBlacklist(openingText);
    if (!bl.ok) {
      for (const hit of bl.hits) {
        blockers.push(`开场 30 秒命中黑名单 [${hit.id}]：${hit.label}（命中文本：「${hit.match}」）`);
      }
    }
    checks.openingBlacklist = { checkedChars: openingText.length, ok: bl.ok, hits: bl.hits };
  }

  // 3) Asset coverage & strict real-motion ratio check (素材/asset-coverage.json)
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
  } else if (profile === 'investigation' && (durationTier === 'T3' || durationTier === 'T4')) {
    warnings.push('深度调查长片未提供 素材/asset-coverage.json（建议写完稿即建逐段素材覆盖表并核算真实动态占比 ≥ 50%）');
  }

  // 4) Pure reading time budget check (文案/reading-budget.json or asset-coverage.json#readingBudgets)
  const readingBudgetJson = readJsonSafe(path.join(topicDir, '文案', 'reading-budget.json'));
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
  if (fs.existsSync(sfxManifestPath)) {
    const raw = JSON.parse(fs.readFileSync(sfxManifestPath, 'utf8'));
    const assets = Array.isArray(raw.assets) ? raw.assets : Object.values(raw.assets || {});
    const badLic = assets.filter((a) => !a?.license || /by-nc|sampling|unknown/i.test(String(a.license)));
    if (badLic.length > 0) blockers.push(`SFX 存在不合规许可：${badLic.map((a) => a.file || a.id).join(', ')}`);
    const sfxRestraint = validateInvestigationSfx(assets, { profile });
    blockers.push(...sfxRestraint.blockers);
    warnings.push(...sfxRestraint.warnings);
    checks.sfx = {
      count: assets.length,
      badLicenses: badLic.length,
      investigationRestraintOk: sfxRestraint.ok,
    };
  }

  // 6) workbench.ts BGM 轨同步门禁（防止 Main.tsx 配了 BGM 但工作台导出丢失 BGM）
  const bgmDir = path.join(topicDir, '工程', 'public', 'audio', 'bgm');
  const wbManifestPath = path.join(topicDir, '工程', 'src', 'workbench.ts');
  if (fs.existsSync(bgmDir) && fs.existsSync(wbManifestPath)) {
    const bgmFiles = fs.readdirSync(bgmDir).filter((n) => !n.startsWith('.') && /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(n));
    if (bgmFiles.length > 0) {
      const wbCode = fs.readFileSync(wbManifestPath, 'utf8');
      const hasBgmTrack = /\bbgm\s*:\s*\[/.test(wbCode) || /\bbgm\s*:\s*[A-Za-z_$]/.test(wbCode);
      if (!hasBgmTrack) {
        blockers.push(`工程存在 BGM 文件（${bgmFiles[0]}），但 工程/src/workbench.ts 漏配 bgm 轨（工作台导出将丢失 BGM）`);
      }
      checks.workbenchBgm = { bgmFiles: bgmFiles.length, hasBgmTrack };
    }
  }

  // 7) 封面与发布包由用户在工作台手动制作，交付前 QA 不再做封面/发布包阻塞核验
  checks.publishPackage = { skipped: true, reason: '封面由用户手动制作，取消流水线封面核验环节' };

  // 8) Clip contact sheet
  const reviewDir = path.join(topicDir, '文案', 'review');
  fs.mkdirSync(reviewDir, { recursive: true });
  const sheet = buildClipSheet(topicDir, path.join(reviewDir, 'clip-sheet.jpg'));
  checks.clipSheet = sheet;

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
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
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
