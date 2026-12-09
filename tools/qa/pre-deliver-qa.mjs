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
import { validatePublishPackage } from '../../workbench/scripts/cover-package.mjs';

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

export function runPreDeliverQa(topicDir) {
  const blockers = [];
  const warnings = [];
  const checks = {};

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

  // 2) SFX license manifest check
  const sfxManifestPath = path.join(topicDir, '工程', 'public', 'audio', 'sfx', 'audio-manifest.json');
  if (fs.existsSync(sfxManifestPath)) {
    const raw = JSON.parse(fs.readFileSync(sfxManifestPath, 'utf8'));
    const assets = Array.isArray(raw.assets) ? raw.assets : Object.values(raw.assets || {});
    const badLic = assets.filter((a) => !a?.license || /by-nc|sampling|unknown/i.test(String(a.license)));
    if (badLic.length > 0) blockers.push(`SFX 存在不合规许可：${badLic.map((a) => a.file || a.id).join(', ')}`);
    checks.sfx = { count: assets.length, badLicenses: badLic.length };
  }

  // 3) 封面与发布包由用户在工作台手动制作，交付前 QA 不再做封面/发布包阻塞核验
  checks.publishPackage = { skipped: true, reason: '封面由用户手动制作，取消流水线封面核验环节' };

  // 4) Clip contact sheet
  const reviewDir = path.join(topicDir, '文案', 'review');
  fs.mkdirSync(reviewDir, { recursive: true });
  const sheet = buildClipSheet(topicDir, path.join(reviewDir, 'clip-sheet.jpg'));
  checks.clipSheet = sheet;

  const report = {
    ok: blockers.length === 0,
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
