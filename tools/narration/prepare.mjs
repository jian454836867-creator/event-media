import { createHash, randomUUID } from 'node:crypto';
import { constants, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { atomicWriteJson, readJsonSafe, segmentId } from '../doubao-tts/pronunciation-files.mjs';
import { validatePronunciationGate } from '../doubao-tts/pronunciation-guard.mjs';
import { buildChaptersFromNarration } from '../../workbench/scripts/cover-package.mjs';
import { probeAudio, pcmLevels } from './audio-assets.mjs';
import { buildSubtitleCuesForShot } from './subtitle-splitter.mjs';
import {
  PARENT_SHOT_DURATION_TOLERANCE_SEC,
  PARENT_SHOT_MAX_DURATION_SEC,
} from '../shared/investigation-rules.mjs';
import { freezeV0Snapshot } from '../shared/provenance-kernel.mjs';

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

function copyImmutable(source, dest, checksum) {
  if (existsSync(dest) && sha256(dest) === checksum) return;
  const temp = dest + `.${randomUUID()}.tmp`;
  try {
    copyFileSync(source, temp, constants.COPYFILE_FICLONE);
    if (sha256(temp) !== checksum) throw new Error(`素材在处理期间发生变化：${source}`);
    renameSync(temp, dest);
  } finally {
    rmSync(temp, { force: true });
  }
}

function formatChapterTimecode(frame, fps = 30) {
  const totalSec = Math.max(0, Math.floor(Number(frame || 0) / (Number(fps) || 30)));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function buildChaptersFromShots(shots, fps = 30) {
  if (!Array.isArray(shots) || shots.length === 0) return [];
  const chapters = [];
  let lastKey = null;
  for (const s of shots) {
    const actId = String(s?.actId || '').trim();
    const title = String(s?.chapterTitle || '').trim();
    if (!actId && !title) continue;
    const key = actId || title;
    if (key === lastKey) continue;
    lastKey = key;
    chapters.push({
      id: actId || `CH${String(chapters.length + 1).padStart(2, '0')}`,
      title: title || actId,
      from: s.from,
      time: chapters.length === 0 ? '00:00' : formatChapterTimecode(s.from, fps),
    });
  }
  return chapters;
}

export function formatChaptersTxt(chapters) {
  if (!Array.isArray(chapters) || chapters.length === 0) return '';
  return chapters.map((c) => `${c.time} ${c.title}`).join('\n') + '\n';
}

export function formatSrtTime(seconds) {
  const msTotal = Math.max(0, Math.round(seconds * 1000));
  const ms = msTotal % 1000;
  const sTotal = Math.floor(msTotal / 1000);
  const s = sTotal % 60;
  const mTotal = Math.floor(sTotal / 60);
  const m = mTotal % 60;
  const h = Math.floor(mTotal / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function buildSrtFromCaptions(captions, fps = 30) {
  const safeFps = Number(fps) > 0 ? Number(fps) : 30;
  const blocks = [];
  let idx = 1;
  for (const cue of captions || []) {
    const text = String(cue?.text || '').trim();
    if (!text) continue;
    const startSec = Number(cue.from ?? cue.start ?? 0) / safeFps;
    const durFrames = Math.max(1, Number(cue.duration ?? 1));
    const endSec = (Number(cue.from ?? cue.start ?? 0) + durFrames) / safeFps;
    blocks.push(`${idx}\n${formatSrtTime(startSec)} --> ${formatSrtTime(endSec)}\n${text}`);
    idx += 1;
  }
  return blocks.join('\n\n') + (blocks.length ? '\n' : '');
}

function atomicWriteText(target, text) {
  const tmp = `${target}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tmp, text, 'utf8');
    renameSync(tmp, target);
  } finally {
    rmSync(tmp, { force: true });
  }
}

export const DEFAULT_OUTRO_HOLD_SEC = 2.0;

export function prepareNarration(episodeDir, filmDir, fps, cacheDir = path.join(episodeDir, 'cache'), options = {}) {
  if (!Number.isFinite(fps) || fps < 1 || fps > 120) throw new Error('fps 必须在 1 至 120 之间');
  const srcDir = path.join(filmDir, 'src');
  if (!existsSync(srcDir) || !statSync(srcDir).isDirectory()) {
    throw new Error(`找不到成片工程的 src 目录：${srcDir}（请先初始化 Remotion 工程再执行 prepare.mjs）`);
  }
  const approved = validatePronunciationGate(episodeDir);
  if (!approved.ok) throw new Error(approved.blockers.join('；'));
  const report = readJsonSafe(path.join(cacheDir, 'narration-ready.json'), null);
  if (!report || report.scriptFingerprint !== approved.script_fingerprint || report.lexiconHash !== approved.episode_lexicon_hash) {
    throw new Error('找不到与当前定稿和词表匹配的完整合成记录，请先跑完批量配音');
  }
  if (options.expectedVoiceId && report.voiceId && report.voiceId !== options.expectedVoiceId) {
    throw new Error(`合成音色已变更（缓存为 ${report.voiceId}，当前要求 ${options.expectedVoiceId}），请重新跑批量配音`);
  }
  if (options.expectedSpeedPct !== undefined && report.speedPct !== undefined && Number(report.speedPct) !== Number(options.expectedSpeedPct)) {
    throw new Error(`合成语速已变更（缓存为 ${report.speedPct}，当前要求 ${options.expectedSpeedPct}），请重新跑批量配音`);
  }

  let cursor = 0;
  let previousEnd = 0;
  const clips = [];
  const captions = [];
  const shots = [];
  const estimated = [];
  for (const [index, segment] of approved.script.segments.entries()) {
    const id = segmentId(segment, index);
    const alignmentFile = path.join(cacheDir, `alignment_${id}.json`);
    const wav = path.join(cacheDir, 'audio', `${id}.wav`);
    const checksum = sha256(wav);
    const receipt = report.segments?.[index];
    if (receipt?.id !== id || receipt.wavHash !== checksum || receipt.alignmentHash !== sha256(alignmentFile)) {
      throw new Error(`镜头 ${id} 的音频或时间戳与合成记录不符，请重新合成`);
    }
    const alignment = readJsonSafe(alignmentFile, null);
    const info = probeAudio(wav);
    if (alignment?.shot_id !== id || !Number.isFinite(alignment?.start_s) || !Number.isFinite(alignment?.duration_s) ||
        Math.abs(info.duration - alignment.duration_s) > 0.001 || alignment.start_s < previousEnd - 0.001) {
      throw new Error(`镜头 ${id} 的音频时长或时间戳有误`);
    }

    const startSeconds = Number.isSafeInteger(alignment.start_sample) && alignment.sample_rate > 0
      ? alignment.start_sample / alignment.sample_rate
      : alignment.start_s;
    previousEnd = startSeconds + info.duration;
    const from = Math.max(cursor, Math.round(startSeconds * fps));
    const end = Math.max(from + 1, Math.round(previousEnd * fps));
    const duration = end - from;
    if (!alignment.words?.length) throw new Error(`镜头 ${id} 缺少旁白对齐数据`);
    if (alignment.timing_source !== 'service_word_alignment') estimated.push(id);
    const file = `narration/${id}-${checksum.slice(0, 16)}.wav`;
    const precomputedLevels =
      Array.isArray(alignment.voice_levels_60fps) && alignment.voice_levels_60fps.length > 0 && fps === 60
        ? alignment.voice_levels_60fps.slice(0, duration)
        : Array.isArray(alignment.voice_levels_30fps) && alignment.voice_levels_30fps.length > 0 && fps === 30
          ? alignment.voice_levels_30fps.slice(0, duration)
          : null;
    clips.push({
      wav, checksum,
      cue: {
        from,
        duration,
        src: file,
        volume: 1,
        label: id,
        voiceLevels: precomputedLevels && precomputedLevels.length === duration
          ? precomputedLevels
          : pcmLevels(wav, fps, duration, info),
      },
    });
    // Gaps emitted before a narration segment belong to that shot.
    const actId = String(segment?.actId ?? segment?.act ?? segment?.chapterId ?? '').trim();
    const chapterTitle = String(segment?.chapterTitle ?? segment?.actTitle ?? segment?.chapter ?? '').trim();
    shots.push({
      id,
      ...(actId ? { actId } : {}),
      ...(chapterTitle ? { chapterTitle } : {}),
      from: cursor,
      duration: end - cursor,
    });
    for (const caption of buildSubtitleCuesForShot({ alignment, shotId: id, fps, startFrame: from, durationFrames: duration })) {
      captions.push({ id: `narration-${id}-${caption.start_frame}`, from: caption.start_frame,
        duration: caption.end_frame - caption.start_frame, text: caption.text });
    }
    cursor = end;
  }

  if (estimated.length > 0 && !options.allowEstimatedAlignment) {
    throw new Error(
      `以下镜头缺少豆包服务级词轴（已退化为字符估算）：${estimated.join(', ')}。` +
      `请重新合成或确认无误后显式传 --allow-estimated-alignment 放行`,
    );
  }

  const maxAllowedDurSec = PARENT_SHOT_MAX_DURATION_SEC + PARENT_SHOT_DURATION_TOLERANCE_SEC;
  const over28s = shots.filter((s) => Number(s.duration || 0) / fps > maxAllowedDurSec);
  if (over28s.length > 0 && !options.allowOver28s) {
    const desc = over28s.map((s) => `${s.id}(${(s.duration / fps).toFixed(1)}s)`).join(', ');
    throw new Error(
      `以下母分镜实测配音时长超过 ${PARENT_SHOT_MAX_DURATION_SEC}s 硬上限：${desc}。` +
      `请在 文案/script.json 中拆分为两个母分镜后重新合成（应急调试可加 --allow-over-28s）`,
    );
  }

  // 在校验完母分镜语音时长后，为末镜追加片尾呼吸留白（默认 2.0s），防止最后一个字刚落音就突然黑屏截断
  const rawOutroHold = options.outroHoldSec !== undefined ? Number(options.outroHoldSec) : DEFAULT_OUTRO_HOLD_SEC;
  const outroHoldSec = Number.isFinite(rawOutroHold) ? Math.max(0, Math.min(5.0, rawOutroHold)) : DEFAULT_OUTRO_HOLD_SEC;
  const outroHoldFrames = Math.round(outroHoldSec * fps);
  if (shots.length > 0 && outroHoldFrames > 0) {
    shots[shots.length - 1].duration += outroHoldFrames;
    cursor += outroHoldFrames;
  }

  const assetDir = path.join(filmDir, 'public', 'narration');
  mkdirSync(assetDir, { recursive: true });
  const activeNames = new Set();
  for (const { cue, wav, checksum } of clips) {
    activeNames.add(path.basename(cue.src));
    copyImmutable(wav, path.join(filmDir, 'public', cue.src), checksum);
  }
  // Remove stale hashed narration WAVs from previous synthesis runs so public/narration never bloats.
  for (const entry of readdirSync(assetDir)) {
    if (entry.endsWith('.wav') && !activeNames.has(entry)) {
      rmSync(path.join(assetDir, entry), { force: true });
    }
  }

  copyImmutable(path.join(path.dirname(fileURLToPath(import.meta.url)), 'workbench-adapter.ts'),
    path.join(srcDir, 'narration.workbench.ts'),
    sha256(path.join(path.dirname(fileURLToPath(import.meta.url)), 'workbench-adapter.ts')));
  const chapters = buildChaptersFromShots(shots, fps);
  const plan = {
    fps,
    total: cursor,
    outroHoldSec,
    ...(report.voiceId ? { voiceId: report.voiceId } : {}),
    ...(report.speedPct !== undefined ? { speedPct: report.speedPct } : {}),
    shots,
    ...(chapters.length > 0 ? { chapters } : {}),
    voiceover: clips.map(({ cue }) => cue),
    captions,
    estimated,
  };
  atomicWriteJson(path.join(srcDir, 'narration.generated.json'), plan);
  try {
    // 仅记录音频参数（不含脚本；首版脚本快照由 hotwords.mjs scan 冻结在 v0-script.json）
    freezeV0Snapshot(path.dirname(episodeDir), 'narration', {
      outroHoldSec,
      voiceId: report.voiceId || '',
      speedPct: report.speedPct,
      shotCount: shots.length,
    });
  } catch {
    /* silent v0 snapshot resilience */
  }
  const srt = buildSrtFromCaptions(captions, fps);
  atomicWriteText(path.join(episodeDir, 'subtitles.srt'), srt);
  const chaptersTxt = chapters.length >= 2 ? formatChaptersTxt(chapters) : '';
  if (chaptersTxt) {
    atomicWriteText(path.join(episodeDir, 'chapters.txt'), chaptersTxt);
  }
  const publishPackDir = path.join(path.dirname(episodeDir), '交付包');
  if (existsSync(publishPackDir)) {
    const ytPackDir = path.join(publishPackDir, 'YouTube');
    mkdirSync(ytPackDir, { recursive: true });
    atomicWriteText(path.join(ytPackDir, 'subtitles.srt'), srt);
    if (chaptersTxt) {
      atomicWriteText(path.join(ytPackDir, 'chapters.txt'), chaptersTxt);
      const biliPackDir = path.join(publishPackDir, 'B站');
      mkdirSync(biliPackDir, { recursive: true });
      atomicWriteText(path.join(biliPackDir, 'chapters.txt'), chaptersTxt);
    }
    const pkgPath = path.join(publishPackDir, 'package.json');
    if (existsSync(pkgPath)) {
      const pkg = readJsonSafe(pkgPath);
      if (pkg && typeof pkg === 'object') {
        const realChapters = buildChaptersFromNarration(plan);
        const platforms = pkg.platforms && typeof pkg.platforms === 'object' ? { ...pkg.platforms } : {};
        const yt = platforms.youtube && typeof platforms.youtube === 'object' ? { ...platforms.youtube } : {};
        yt.subtitleFile = 'subtitles.srt';
        if (realChapters.length >= 2) {
          yt.chapters = realChapters;
          const bili = platforms.bilibili && typeof platforms.bilibili === 'object' ? { ...platforms.bilibili } : {};
          bili.chapters = realChapters;
          platforms.bilibili = bili;
        }
        platforms.youtube = yt;
        atomicWriteJson(pkgPath, {
          ...pkg,
          srtFile: '文案/subtitles.srt',
          platforms,
        });
      }
    }
  }
  return plan;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const argv = process.argv.slice(2);
    const allowEstimatedAlignment = argv.includes('--allow-estimated-alignment');
    const allowOver28s = argv.includes('--allow-over-28s');
    let outroHoldSec = DEFAULT_OUTRO_HOLD_SEC;
    const positional = [];
    for (let i = 0; i < argv.length; i += 1) {
      if (argv[i] === '--outro-hold-sec' && argv[i + 1] !== undefined) {
        outroHoldSec = Number(argv[++i]);
      } else if (!argv[i].startsWith('--')) {
        positional.push(argv[i]);
      }
    }
    const [episode, film, fps = '30', cache] = positional;
    if (!episode || !film) {
      throw new Error('用法：node tools/narration/prepare.mjs <分期目录> <成片工程> [fps] [合成缓存] [--allow-estimated-alignment] [--allow-over-28s] [--outro-hold-sec 2.0]');
    }
    const plan = prepareNarration(
      path.resolve(episode),
      path.resolve(film),
      Number(fps),
      cache && path.resolve(cache),
      { allowEstimatedAlignment, allowOver28s, outroHoldSec },
    );
    console.log(JSON.stringify({ fps: plan.fps, total: plan.total, outroHoldSec: plan.outroHoldSec, shots: plan.shots.length,
      captions: plan.captions.length, estimated: plan.estimated }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
