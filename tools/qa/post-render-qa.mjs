/**
 * 渲染后一键机器 QA（扫描导出的 MP4：解码错误 / 黑帧段 / 异常长静音 / 音轨削波 / 3x4 联系表）
 * 用法：node tools/qa/post-render-qa.mjs "项目输出/<编号>/成片/xxx.mp4"
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { mediaToolEnv } from '../narration/audio-assets.mjs';

export function runPostRenderQa(mp4Path) {
  const fullPath = path.resolve(mp4Path);
  if (!fs.existsSync(fullPath)) throw new Error(`找不到 MP4 文件：${fullPath}`);
  const env = mediaToolEnv(process.env);

  // 1) ffprobe streams & duration
  const pr = spawnSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', fullPath], {
    env,
    encoding: 'utf8',
  });
  if (pr.status !== 0) throw new Error(`ffprobe 失败：${pr.stderr}`);
  const meta = JSON.parse(pr.stdout);
  const vStream = (meta.streams || []).find((s) => s.codec_type === 'video');
  const aStream = (meta.streams || []).find((s) => s.codec_type === 'audio');
  const durationSec = Number(meta.format?.duration || 0);

  // 2) blackdetect + silencedetect + volumedetect in a single ffmpeg pass
  // Downscaling to 160x90 before blackdetect preserves frame-average luminance while cutting pixel scan work by 576x at 4K.
  const scan = spawnSync(
    'ffmpeg',
    [
      '-nostdin',
      '-threads',
      '0',
      '-v',
      'info',
      '-i',
      fullPath,
      '-vf',
      'scale=160:90:flags=fast_bilinear,blackdetect=d=0.3:pix_th=0.06',
      '-af',
      'silencedetect=n=-45dB:d=1.5,volumedetect',
      '-f',
      'null',
      '-',
    ],
    { env, encoding: 'utf8' },
  );
  const stderrLines = String(scan.stderr || '').split(/\r?\n/);
  const blackSegments = stderrLines.filter((l) => l.includes('black_start')).map((l) => l.replace(/^.*\]\s*/, '').trim());
  const longSilences = stderrLines.filter((l) => l.includes('silence_start')).map((l) => l.replace(/^.*\]\s*/, '').trim());
  const decodeErrors = stderrLines
    .filter((l) => /\b(error|corrupt|invalid data)\b/i.test(l) && !l.includes('volumedetect'))
    .slice(0, 5);
  const maxVolLine = stderrLines.find((l) => l.includes('max_volume:'));
  const maxVolumeDb = maxVolLine ? Number(maxVolLine.match(/max_volume:\s*([-\d.]+)/)?.[1] ?? NaN) : null;
  const meanVolLine = stderrLines.find((l) => l.includes('mean_volume:'));
  const meanVolumeDb = meanVolLine ? Number(meanVolLine.match(/mean_volume:\s*([-\d.]+)/)?.[1] ?? NaN) : null;

  // 3) 3x4 contact sheet via 12 fast input keyframe seeks (decodes 12 frames instead of decoding all 38,754 4K frames!)
  const baseName = path.basename(fullPath, path.extname(fullPath));
  const outDir = path.dirname(fullPath);
  const contactPath = path.join(outDir, `${baseName}.contact.jpg`);
  let cs = { status: 1 };
  if (durationSec > 0.5) {
    const seekArgs = ['-y', '-v', 'error'];
    const parts = [];
    for (let i = 0; i < 12; i += 1) {
      const ts = ((i + 0.5) * durationSec) / 12;
      seekArgs.push('-ss', ts.toFixed(3), '-i', fullPath);
      parts.push(`[${i}:v]scale=480:270:flags=fast_bilinear,trim=end_frame=1,setpts=PTS-STARTPTS[v${i}]`);
    }
    const concat = `${Array.from({ length: 12 }, (_, i) => `[v${i}]`).join('')}concat=n=12:v=1:a=0,tile=3x4:padding=6:color=#0B0D12`;
    cs = spawnSync('ffmpeg', [...seekArgs, '-filter_complex', `${parts.join(';')};${concat}`, '-frames:v', '1', contactPath], {
      env,
      encoding: 'utf8',
    });
  }
  if (cs.status !== 0 || !fs.existsSync(contactPath)) {
    const fpsSample = durationSec > 0 ? Math.max(0.05, 12 / durationSec) : 1;
    cs = spawnSync(
      'ffmpeg',
      [
        '-y',
        '-v',
        'error',
        '-i',
        fullPath,
        '-vf',
        `fps=${fpsSample.toFixed(4)},scale=480:270,tile=3x4:padding=6:color=#0B0D12`,
        '-frames:v',
        '1',
        contactPath,
      ],
      { env, encoding: 'utf8' },
    );
  }

  const warnings = [];
  if (blackSegments.length > 0) warnings.push(`检出 ${blackSegments.length} 处黑帧段`);
  if (longSilences.length > 0) warnings.push(`检出 ${longSilences.length} 处超 1.5s 静音段`);
  if (maxVolumeDb !== null && Number.isFinite(maxVolumeDb) && maxVolumeDb > -0.3) {
    warnings.push(`音频峰值偏高可能削波：${maxVolumeDb} dB`);
  }

  const report = {
    ok: decodeErrors.length === 0 && blackSegments.length === 0,
    file: path.basename(fullPath),
    resolution: vStream ? `${vStream.width}x${vStream.height}` : null,
    fps: vStream?.r_frame_rate || null,
    audio: aStream ? `${aStream.codec_name} ${aStream.sample_rate}Hz ${aStream.channels}ch` : 'none',
    durationSec: Number(durationSec.toFixed(2)),
    sizeMB: Number((Number(meta.format?.size || 0) / 1048576).toFixed(2)),
    maxVolumeDb,
    meanVolumeDb,
    decodeErrors,
    blackSegments,
    longSilences,
    warnings,
    contactSheet: cs.status === 0 && fs.existsSync(contactPath) ? contactPath : null,
    checkedAt: new Date().toISOString(),
  };

  const reportPath = path.join(outDir, `${baseName}.qa.json`);
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  return { ...report, reportPath };
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const arg = process.argv[2];
  if (!arg) {
    console.error('用法：node tools/qa/post-render-qa.mjs "项目输出/<编号>/成片/xxx.mp4"');
    process.exit(2);
  }
  const res = runPostRenderQa(arg);
  console.log(JSON.stringify(res, null, 2));
  if (!res.ok) process.exit(1);
}
