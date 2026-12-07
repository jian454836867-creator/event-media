import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CONFIG_DIR = path.dirname(fileURLToPath(import.meta.url));

export function readJsonSafe(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

export function atomicWriteJson(file, data) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}

function stableJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
}

export function sha256Json(value) {
  return createHash('sha256').update(stableJson(value)).digest('hex');
}

export const segmentId = (segment, index) =>
  String(segment.id || segment.shot_id || `S${String(index + 1).padStart(2, '0')}`).trim();

export const spokenText = (segment) =>
  String(segment.tts_text || segment.vo || segment.text || segment.display_text || '');

export function validateScript(script) {
  if (!Array.isArray(script?.segments) || !script.segments.length) {
    throw new Error('script.json 需要至少一个 segments 分镜');
  }
  if (script.segments.some((s) => !s || typeof s !== 'object' || !spokenText(s).trim())) {
    throw new Error('每个分镜都需要有效的旁白文本');
  }
  const ids = script.segments.map(segmentId);
  if (ids.some((id) => !/^[\p{L}\p{N}_-]+$/u.test(id)) || new Set(ids).size !== ids.length) {
    throw new Error('分镜 ID 必须唯一，且仅使用字母、数字、下划线或短横线');
  }
}

export function computeScriptAudioFingerprint(script, masterMap) {
  const fullVo = (script.segments || []).map(spokenText).join('\n');
  const matchedMaster = Object.create(null);
  for (const [k, v] of Object.entries(masterMap || {})) {
    if (fullVo.includes(k)) matchedMaster[k] = v;
  }
  return {
    fingerprint: sha256Json({ script, masterMap: matchedMaster }),
    script_text_hash: sha256Json(script),
    master_anchor_hash: sha256Json(matchedMaster),
    segment_count: script.segments.length,
    segment_ids: script.segments.map(segmentId),
  };
}
