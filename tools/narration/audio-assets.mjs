// The probe follows v2 core/audio/verify_audio_assets.mjs and validates the actual audio stream.
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LOCAL_TOOLS_BIN = path.join(REPO_ROOT, '.local-tools', 'bin');

/** Prepend repo-local .local-tools/bin to PATH when present so ffmpeg/ffprobe work without global install. */
export function mediaToolEnv(baseEnv = process.env) {
  if (!existsSync(LOCAL_TOOLS_BIN)) return { ...baseEnv };
  const current = baseEnv.PATH ?? '';
  const parts = current ? current.split(path.delimiter) : [];
  if (parts.includes(LOCAL_TOOLS_BIN)) return { ...baseEnv };
  return { ...baseEnv, PATH: [LOCAL_TOOLS_BIN, ...parts].filter(Boolean).join(path.delimiter) };
}

/** Resolve ffmpeg/ffprobe binary path, preferring repo-local .local-tools/bin when present. */
export function resolveMediaBinary(name) {
  const ext = process.platform === 'win32' ? '.exe' : '';
  const local = path.join(LOCAL_TOOLS_BIN, name + ext);
  if (existsSync(local)) return local;
  return name;
}

const audioProbeCache = new Map(); // file -> { mtimeMs, size, info }

/**
 * 原生 44 字节 RIFF PCM WAV 头解析器（零子进程，微秒级完成）。
 * 完整遍历 RIFF chunk 兼容扩展 fmt / LIST / JUNK / bext 与奇数字节填充；非标准 PCM WAV 返回 null 交由 ffprobe 兜底。
 */
export function probeWavHeader(file, fileSize) {
  if (!/\.wav$/i.test(file)) return null;
  const readLen = Math.min(fileSize, 4096);
  if (readLen < 44) return null;
  const buf = Buffer.allocUnsafe(readLen);
  const fd = openSync(file, 'r');
  try {
    const bytesRead = readSync(fd, buf, 0, readLen, 0);
    if (bytesRead < 44) return null;
    if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return null;

    let audioFormat = 0;
    let channels = 0;
    let sampleRate = 0;
    let bitsPerSample = 0;
    let dataSize = 0;
    let offset = 12;

    while (offset + 8 <= bytesRead) {
      const id = buf.toString('ascii', offset, offset + 4);
      const chunkSize = buf.readUInt32LE(offset + 4);
      const bodyStart = offset + 8;
      if (id === 'fmt ' && bodyStart + 16 <= bytesRead) {
        audioFormat = buf.readUInt16LE(bodyStart);
        channels = buf.readUInt16LE(bodyStart + 2);
        sampleRate = buf.readUInt32LE(bodyStart + 4);
        bitsPerSample = buf.readUInt16LE(bodyStart + 14);
      } else if (id === 'data') {
        dataSize = Math.min(chunkSize, Math.max(0, fileSize - bodyStart));
        break;
      }
      const next = bodyStart + chunkSize + (chunkSize & 1);
      if (next <= offset) break;
      offset = next;
    }

    if (!channels || sampleRate < 8000 || !bitsPerSample || dataSize <= 0) return null;
    let codec = null;
    if (audioFormat === 1) {
      if (bitsPerSample === 16) codec = 'pcm_s16le';
      else if (bitsPerSample === 24) codec = 'pcm_s24le';
      else if (bitsPerSample === 32) codec = 'pcm_s32le';
      else if (bitsPerSample === 8) codec = 'pcm_u8';
    } else if (audioFormat === 3 && bitsPerSample === 32) {
      codec = 'pcm_f32le';
    }
    if (!codec) return null;

    const bytesPerFrame = channels * (bitsPerSample / 8);
    if (!(bytesPerFrame > 0)) return null;
    const duration = dataSize / (sampleRate * bytesPerFrame);
    if (!Number.isFinite(duration) || !(duration > 0)) return null;
    return { duration, sampleRate, channels, codec };
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}

export function probeAudio(file) {
  const st = statSync(file);
  if (st.size <= 44) throw new Error(`音频空白或损坏：${file}`);
  const cached = audioProbeCache.get(file);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
    return cached.info;
  }
  const fastWav = probeWavHeader(file, st.size);
  if (fastWav) {
    audioProbeCache.set(file, { mtimeMs: st.mtimeMs, size: st.size, info: fastWav });
    return fastWav;
  }
  const probe = spawnSync(resolveMediaBinary('ffprobe'), [
    '-v', 'error', '-select_streams', 'a:0',
    '-show_entries', 'stream=codec_name,sample_rate,channels,duration_ts,time_base,duration:format=duration',
    '-of', 'json', file,
  ], { encoding: 'utf8', timeout: 8000, windowsHide: true, env: mediaToolEnv(process.env) });
  if (probe.error || probe.status !== 0) throw new Error(`无法读取音频：${file}（${probe.error?.message ?? probe.stderr.trim()}）`);
  const { streams, format } = JSON.parse(probe.stdout);
  const stream = streams?.[0];
  const [numerator, denominator] = String(stream?.time_base).split('/').map(Number);
  const exact = Number(stream?.duration_ts) * numerator / denominator;
  const duration = exact > 0 ? exact : Number(stream?.duration ?? format?.duration);
  if (!stream?.codec_name || !(duration > 0) || !Number.isFinite(duration) ||
      !(Number(stream.channels) >= 1) || !(Number(stream.sample_rate) >= 8000)) {
    throw new Error(`缺少可用音轨：${file}`);
  }
  const info = { duration, sampleRate: Number(stream.sample_rate), channels: Number(stream.channels), codec: stream.codec_name };
  audioProbeCache.set(file, { mtimeMs: st.mtimeMs, size: st.size, info });
  return info;
}

export function resolveAudioAsset(publicDir, src) {
  if (typeof src !== 'string' || !src || path.isAbsolute(src) || /[\\:]/.test(src) ||
      src.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new Error('音频路径须相对于工程 public 目录');
  }
  // Workbench links project public folders. Resolve the first entry so those
  // links work, while keeping paths inside their media directory afterward.
  const [top, ...parts] = src.split('/');
  const assetRoot = realpathSync(path.join(publicDir, top));
  const target = realpathSync(path.join(assetRoot, ...parts));
  const relative = path.relative(assetRoot, target);
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    throw new Error(`音频路径超出素材目录：${src}`);
  }
  if (!statSync(target).isFile()) throw new Error(`音频素材不是文件：${src}`);
  return target;
}

/** Generate peak detector input for the v2-style sidechain from local PCM WAV. */
export function pcmLevels(file, fps, totalFrames, audio) {
  if (audio.codec !== 'pcm_s16le') throw new Error(`旁白须为豆包输出的 16-bit PCM WAV：${file}`);
  const wav = readFileSync(file);
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`无法读取 WAV PCM：${file}`);
  }
  for (let offset = 12; offset + 8 <= wav.length;) {
    const length = wav.readUInt32LE(offset + 4);
    const from = offset + 8;
    const end = from + length;
    if (end > wav.length) break;
    if (wav.toString('ascii', offset, offset + 4) === 'data') {
      return Array.from({ length: totalFrames }, (_, frame) => {
        const startByte = from + Math.floor(frame * audio.sampleRate / fps) * audio.channels * 2;
        const endByte = Math.min(end, from + Math.floor((frame + 1) * audio.sampleRate / fps) * audio.channels * 2);
        let peak = 0;
        for (let i = startByte; i + 1 < endByte; i += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(i)));
        return Math.round(peak / 32768 * 10000) / 10000;
      });
    }
    offset = end + (length % 2);
  }
  throw new Error(`WAV 数据块缺失或被截断：${file}`);
}

export function validateNarrationProject(project, publicDir) {
  const checked = new Map();
  for (const track of project.tracks ?? []) {
    if (track.hidden) continue;
    for (const clip of track.clips ?? []) {
      if (clip.cardId !== 'audio-clip' || !['voiceover', 'bgm'].includes(clip.audioRole)) continue;
      const src = clip.props?.file;
      const file = resolveAudioAsset(publicDir, src);
      if (!checked.has(file)) checked.set(file, probeAudio(file));
      if (clip.audioRole !== 'voiceover') continue;
      const required = (Math.round(clip.inOffset) + clip.duration * clip.speed) / project.fps;
      if (!Number.isFinite(required) || required > checked.get(file).duration + 1 / project.fps + 0.001) {
        throw new Error(`旁白时长不足：${src}`);
      }
    }
  }
  return checked.size;
}
