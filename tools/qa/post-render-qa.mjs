/**
 * 渲染后一键机器 QA（扫描导出的 MP4：解码错误 / 黑帧段 / 异常长静音 / 音轨存在性 / 音轨真峰值削波 / 3x4 联系表）
 * 用法：node tools/qa/post-render-qa.mjs "项目输出/<编号>/成片/xxx.mp4"
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { mediaToolEnv } from '../narration/audio-assets.mjs';
import { writeFileAtomic } from '../shared/fs-clean.mjs';
import { resolveMediaBin } from '../shared/media-bin.mjs';

const execFileAsync = promisify(execFile);
const MAX_BUFFER = 64 * 1024 * 1024;

async function runBin(bin, args, env) {
  try {
    const { stdout, stderr } = await execFileAsync(bin, args, {
      env,
      encoding: 'utf8',
      maxBuffer: MAX_BUFFER,
    });
    return { status: 0, stdout: String(stdout || ''), stderr: String(stderr || '') };
  } catch (err) {
    return {
      status: typeof err?.code === 'number' ? err.code : 1,
      stdout: String(err?.stdout || ''),
      stderr: String(err?.stderr || err?.message || ''),
    };
  }
}

export async function runPostRenderQa(mp4Path) {
  const fullPath = path.resolve(mp4Path);
  if (!fs.existsSync(fullPath)) throw new Error(`找不到 MP4 文件：${fullPath}`);
  const env = mediaToolEnv(process.env);
  const ffprobeBin = resolveMediaBin('ffprobe');
  const ffmpegBin = resolveMediaBin('ffmpeg');

  // 1) ffprobe streams & duration
  const pr = await runBin(ffprobeBin, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', fullPath], env);
  if (pr.status !== 0) throw new Error(`ffprobe 失败：${pr.stderr}`);
  const meta = JSON.parse(pr.stdout);
  const vStream = (meta.streams || []).find((s) => s.codec_type === 'video');
  const aStream = (meta.streams || []).find((s) => s.codec_type === 'audio');
  const hasAudio = Boolean(aStream);
  const durationSec = Number(meta.format?.duration || 0);

  // 2) blackdetect + silencedetect + volumedetect + ebur128 true peak in a single ffmpeg pass
  // Downscaling to 160x90 before blackdetect preserves frame-average luminance while cutting pixel scan work by 576x at 4K.
  const scanArgs = [
    '-nostdin',
    '-threads',
    '0',
    '-v',
    'info',
    '-i',
    fullPath,
    '-vf',
    'scale=160:90:flags=fast_bilinear,blackdetect=d=0.3:pix_th=0.06',
  ];
  if (hasAudio) {
    scanArgs.push('-af', 'silencedetect=n=-45dB:d=1.5,volumedetect,ebur128=peak=true');
  }
  scanArgs.push('-f', 'null', '-');

  let scan = await runBin(ffmpegBin, scanArgs, env);
  // 若便携版 ffmpeg 不含 ebur128 滤镜，自动降级为 silencedetect + volumedetect 重试
  if (scan.status !== 0 && hasAudio && /ebur128|No such filter/i.test(scan.stderr)) {
    const fallbackArgs = [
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
    ];
    scan = await runBin(ffmpegBin, fallbackArgs, env);
  }

  const stderrLines = String(scan.stderr || '').split(/\r?\n/);
  const blackSegments = stderrLines.filter((l) => l.includes('black_start')).map((l) => l.replace(/^.*\]\s*/, '').trim());
  const longSilences = stderrLines.filter((l) => l.includes('silence_start')).map((l) => l.replace(/^.*\]\s*/, '').trim());
  const decodeErrors = stderrLines
    .filter((l) => /\b(error|corrupt|invalid data)\b/i.test(l) && !l.includes('volumedetect'))
    .slice(0, 5);
  if (scan.status !== 0 && decodeErrors.length === 0) {
    decodeErrors.push(`ffmpeg 扫描非零退出（status=${scan.status}）`);
  }

  const maxVolLine = stderrLines.find((l) => l.includes('max_volume:'));
  const maxVolumeDb = maxVolLine ? Number(maxVolLine.match(/max_volume:\s*([-\d.]+)/)?.[1] ?? NaN) : null;
  const meanVolLine = stderrLines.find((l) => l.includes('mean_volume:'));
  const meanVolumeDb = meanVolLine ? Number(meanVolLine.match(/mean_volume:\s*([-\d.]+)/)?.[1] ?? NaN) : null;

  // ebur128=peak=true summary block prints Integrated loudness (I:), LRA:, and True peak:
  let integratedLufs = null;
  let loudnessRangeLu = null;
  let truePeakDb = null;
  const intIdx = stderrLines.findIndex((l) => /Integrated loudness:/i.test(l));
  if (intIdx >= 0) {
    for (let i = intIdx; i < Math.min(stderrLines.length, intIdx + 4); i += 1) {
      const m = stderrLines[i].match(/\bI:\s*([-\d.]+)\s*LUFS/i);
      if (m && Number.isFinite(Number(m[1]))) {
        integratedLufs = Number(m[1]);
        break;
      }
    }
  }
  const lraIdx = stderrLines.findIndex((l) => /Loudness range:/i.test(l));
  if (lraIdx >= 0) {
    for (let i = lraIdx; i < Math.min(stderrLines.length, lraIdx + 4); i += 1) {
      const m = stderrLines[i].match(/\bLRA:\s*([-\d.]+)\s*LU/i);
      if (m && Number.isFinite(Number(m[1]))) {
        loudnessRangeLu = Number(m[1]);
        break;
      }
    }
  }
  const tpIdx = stderrLines.findIndex((l) => /True peak:/i.test(l));
  if (tpIdx >= 0) {
    for (let i = tpIdx; i < Math.min(stderrLines.length, tpIdx + 4); i += 1) {
      const m = stderrLines[i].match(/Peak:\s*([-\d.]+)\s*dBFS/i);
      if (m) {
        const parsed = Number(m[1]);
        if (Number.isFinite(parsed)) truePeakDb = parsed;
        break;
      }
    }
  }
  const effectivePeakDb =
    truePeakDb !== null && Number.isFinite(truePeakDb)
      ? truePeakDb
      : maxVolumeDb !== null && Number.isFinite(maxVolumeDb)
        ? maxVolumeDb
        : null;
  const audioClipping = effectivePeakDb !== null && effectivePeakDb > -1.0;

  // 3) 3x4 contact sheet via 12 fast input keyframe seeks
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
    cs = await runBin(ffmpegBin, [...seekArgs, '-filter_complex', `${parts.join(';')};${concat}`, '-frames:v', '1', contactPath], env);
  }
  if (cs.status !== 0 || !fs.existsSync(contactPath)) {
    const fpsSample = durationSec > 0 ? Math.max(0.05, 12 / durationSec) : 1;
    cs = await runBin(
      ffmpegBin,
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
      env,
    );
  }

  const warnings = [];
  if (!hasAudio) warnings.push('导出成片缺少音轨（audio stream missing）');
  if (blackSegments.length > 0) warnings.push(`检出 ${blackSegments.length} 处黑帧段`);
  if (longSilences.length > 0) warnings.push(`检出 ${longSilences.length} 处超 1.5s 静音段`);
  if (audioClipping) {
    warnings.push(`音频峰值超出 -1.0 dBTP 可能削波：${effectivePeakDb} dB`);
  }

  const report = {
    ok: scan.status === 0 && hasAudio && decodeErrors.length === 0 && blackSegments.length === 0 && !audioClipping,
    file: path.basename(fullPath),
    resolution: vStream ? `${vStream.width}x${vStream.height}` : null,
    fps: vStream?.r_frame_rate || null,
    hasAudio,
    audio: aStream ? `${aStream.codec_name} ${aStream.sample_rate}Hz ${aStream.channels}ch` : 'none',
    durationSec: Number(durationSec.toFixed(2)),
    sizeMB: Number((Number(meta.format?.size || 0) / 1048576).toFixed(2)),
    maxVolumeDb,
    meanVolumeDb,
    integratedLufs,
    loudnessRangeLu,
    truePeakDb,
    audioClipping,
    scanExitCode: scan.status,
    decodeErrors,
    blackSegments,
    longSilences,
    warnings,
    contactSheet: cs.status === 0 && fs.existsSync(contactPath) ? contactPath : null,
    checkedAt: new Date().toISOString(),
  };

  const reportPath = path.join(outDir, `${baseName}.qa.json`);
  writeFileAtomic(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  return { ...report, reportPath };
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const arg = process.argv[2];
  if (!arg) {
    console.error('用法：node tools/qa/post-render-qa.mjs "项目输出/<编号>/成片/xxx.mp4"');
    process.exit(2);
  }
  const res = await runPostRenderQa(arg);
  console.log(JSON.stringify(res, null, 2));
  if (!res.ok) process.exit(1);
}
