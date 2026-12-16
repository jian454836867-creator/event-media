import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CONFIG_DIR = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT_LINT_RULES_PATH = path.resolve(CONFIG_DIR, '../shared/script-lint-rules.json');

export function readLegacyV1TopicIds() {
  const rules = readJsonSafe(SCRIPT_LINT_RULES_PATH, {});
  const list = Array.isArray(rules?.legacy_v1_topic_ids) ? rules.legacy_v1_topic_ids : [];
  return new Set(list.map((item) => String(item || '').trim()).filter(Boolean));
}

export function resolveTopicDirName(targetPath) {
  if (!targetPath) return '';
  let resolved = path.resolve(String(targetPath));
  if (path.basename(resolved) === 'script.json') {
    resolved = path.dirname(resolved);
  }
  if (path.basename(resolved) === '文案') {
    resolved = path.dirname(resolved);
  }
  return path.basename(resolved);
}

export function resolveScriptSchema(script, topicDirName) {
  const raw = script?.schema_version;
  const num = Number(raw);
  if (raw !== undefined && raw !== null && raw !== '' && Number.isFinite(num) && num >= 2) {
    return Math.floor(num);
  }
  const dirName = String(topicDirName || '').trim();
  const legacySet = readLegacyV1TopicIds();
  if (dirName && legacySet.has(dirName)) {
    return 1;
  }
  throw new Error(
    `新选题 script.json 必须声明 schema_version: 2（目录 "${dirName || 'unknown'}" 不在 legacy_v1_topic_ids 历史白名单内）`,
  );
}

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

const ALLOWED_FACT_EXEMPT = new Set(['hook', 'bookend', 'beat']);
const ALLOWED_ALTITUDE = new Set(['concrete', 'abstract']);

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
  for (let i = 0; i < script.segments.length; i++) {
    const seg = script.segments[i];
    const id = ids[i];
    if (seg.hold_after_s !== undefined && seg.hold_after_s !== null) {
      const h = Number(seg.hold_after_s);
      if (!Number.isFinite(h) || h < 0 || h > 6.0) {
        throw new Error(`script.json 分镜 ${id} 的 hold_after_s=${JSON.stringify(seg.hold_after_s)} 非法（必须在 0.0–6.0 之间）`);
      }
    }
  }
  if (Number(script.schema_version) >= 2) {
    const total = script.segments.length;
    for (let i = 0; i < total; i++) {
      const seg = script.segments[i];
      const id = ids[i];
      if (!Array.isArray(seg.fact_ids) || seg.fact_ids.some((x) => typeof x !== 'string' || !x.trim())) {
        throw new Error(`script.json (v2) 分镜 ${id} 缺少有效的 fact_ids 字符串数组`);
      }
      if (seg.altitude !== undefined && seg.altitude !== null && !ALLOWED_ALTITUDE.has(String(seg.altitude))) {
        throw new Error(`script.json (v2) 分镜 ${id} 的 altitude=${JSON.stringify(seg.altitude)} 非法（仅允许 concrete|abstract）`);
      }
      if (seg.fact_exempt !== undefined && seg.fact_exempt !== null && seg.fact_exempt !== '') {
        if (!ALLOWED_FACT_EXEMPT.has(String(seg.fact_exempt))) {
          throw new Error(`script.json (v2) 分镜 ${id} 的 fact_exempt=${JSON.stringify(seg.fact_exempt)} 非法（仅允许 hook/bookend/beat）`);
        }
        if (seg.fact_exempt === 'hook' && i !== 0) {
          throw new Error(`script.json (v2) 分镜 ${id} 的 fact_exempt="hook" 仅允许用于首段`);
        }
        if (seg.fact_exempt === 'bookend' && i !== total - 1) {
          throw new Error(`script.json (v2) 分镜 ${id} 的 fact_exempt="bookend" 仅允许用于末段`);
        }
      }
      if (seg.fact_ids.length === 0 && !ALLOWED_FACT_EXEMPT.has(String(seg.fact_exempt || ''))) {
        throw new Error(`script.json (v2) 分镜 ${id} 的 fact_ids 为空时必须显式提供合法 fact_exempt (hook|bookend|beat)`);
      }
    }
  }
}

export function computeSpokenTextHash(script) {
  validateScript(script);
  const payload = script.segments.map((segment, index) => ({
    id: segmentId(segment, index),
    tts_text: spokenText(segment),
  }));
  return sha256Json(payload);
}

export function computeScriptAudioFingerprint(script, masterMap) {
  const segs = Array.isArray(script?.segments) ? script.segments : [];
  const spokenPayload = segs.map((segment, index) => ({
    id: segmentId(segment, index),
    tts_text: spokenText(segment),
    role: segment?.role ?? '',
    voice_direction: segment?.voice_direction ?? '',
    speed_pct: segment?.speed_pct ?? null,
    gap_before_s: segment?.gap_before_s ?? null,
    hold_after_s: segment?.hold_after_s ?? null,
    voice_block_break: Boolean(segment?.voice_block_break),
  }));
  const fullVo = segs.map(spokenText).join('\n');
  const matchedMaster = Object.create(null);
  for (const [k, v] of Object.entries(masterMap || {})) {
    if (fullVo.includes(k)) matchedMaster[k] = v;
  }
  return {
    fingerprint: sha256Json({ spokenPayload, masterMap: matchedMaster }),
    script_text_hash: sha256Json(spokenPayload),
    master_anchor_hash: sha256Json(matchedMaster),
    segment_count: script.segments.length,
    segment_ids: script.segments.map(segmentId),
  };
}
