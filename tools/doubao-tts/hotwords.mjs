import { closeSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  atomicWriteJson, computeScriptAudioFingerprint, readJsonSafe, segmentId,
  spokenText, validateScript,
} from './pronunciation-files.mjs';
import {
  detectSuspiciousScriptTerms, extractEpisodePronEntries, getMasterPronPath,
  readMasterPronunciationAnchor, validatePronunciationGate,
  verifyAndStampEpisodePronunciation,
} from './pronunciation-guard.mjs';

function scan(episodeDir) {
  const script = readJsonSafe(path.join(episodeDir, 'script.json'), null);
  validateScript(script);
  const reviewPath = path.join(episodeDir, 'pronunciation.json');
  const previous = readJsonSafe(reviewPath, {});
  const { map: master } = readMasterPronunciationAnchor();
  const fingerprint = computeScriptAudioFingerprint(script, master).fingerprint;
  if (previous.script_fingerprint === fingerprint) return previous;

  const hits = [];
  const candidates = [];
  for (const [index, segment] of script.segments.entries()) {
    const id = segmentId(segment, index);
    const sentences = spokenText(segment).split(/(?<=[。！？!?；;])/).filter((s) => s.trim());
    for (const sentence of sentences) {
      for (const [term, spoken] of Object.entries(master)) {
        if (sentence.includes(term)) hits.push({ term, spoken, shot_id: id, sentence_context: sentence });
      }
      for (const term of detectSuspiciousScriptTerms([{ tts_text: sentence }])) {
        if (!Object.keys(master).some((word) => word.includes(term) && sentence.includes(word))) {
          candidates.push({ term, shot_id: id, sentence_context: sentence });
        }
      }
    }
  }

  const draft = {
    episode_id: path.basename(episodeDir),
    script_fingerprint: fingerprint,
    verified_before_tts: false,
    audited_by: null,
    reviewed_segments: 0,
    reviewed_segment_ids: [],
    _hits: hits,
    _candidates: candidates,
    _note: '逐段审读 script.json。需要改读音的写入 entries，可以直读的候选写入 cleared_terms。规则扫描可能漏词，请另外核对人名、地名、多音字和专业术语。',
    entries: extractEpisodePronEntries(previous).metaList.filter(({ term }) =>
      script.segments.some((segment) => spokenText(segment).includes(term))),
    cleared_terms: (Array.isArray(previous.cleared_terms) ? previous.cleared_terms : []).filter((entry) => {
      const term = typeof entry === 'string' ? entry.trim() : String(entry?.term || '').trim();
      return term && script.segments.some((segment) => spokenText(segment).includes(term));
    }),
  };
  atomicWriteJson(reviewPath, draft);
  return draft;
}

function verify(episodeDir) {
  // Serialize writes to the shared usage statistics and master dictionary, with stale-lock recovery.
  const lock = getMasterPronPath() + '.lock';
  let fd;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fd = openSync(lock, 'wx', 0o600);
      writeFileSync(fd, `${process.pid}:${Date.now()}\n`);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let stale = false;
      try {
        const [pidStr, tsStr] = readFileSync(lock, 'utf8').trim().split(':');
        const pid = Number(pidStr);
        const ts = Number(tsStr);
        if (!Number.isFinite(ts) || Date.now() - ts > 300_000) stale = true;
        if (Number.isInteger(pid) && pid > 1) {
          try { process.kill(pid, 0); } catch { stale = true; }
        }
      } catch {
        stale = true;
      }
      if (stale && attempt === 0) {
        rmSync(lock, { force: true });
        continue;
      }
      throw new Error('全局词表正在审校更新，请稍后重试');
    }
  }
  try {
    return verifyAndStampEpisodePronunciation(episodeDir);
  } finally {
    if (fd !== undefined) closeSync(fd);
    rmSync(lock, { force: true });
  }
}

try {
  const [command, directory, scriptPath, pronPath] = process.argv.slice(2);
  if (!directory || !['scan', 'verify-pronunciation', 'check', 'snapshot'].includes(command)) {
    throw new Error('用法: node hotwords.mjs scan|verify-pronunciation|check <分期目录>');
  }
  const episodeDir = path.resolve(directory);
  let result;
  if (command === 'scan') result = { ok: true, ...scan(episodeDir) };
  else if (command === 'verify-pronunciation') result = verify(episodeDir);
  else {
    const checked = validatePronunciationGate(episodeDir, { scriptPath, pronPath });
    const { script, lexicon, ...summary } = checked;
    result = command === 'snapshot' && checked.ok ? { ...summary, script, lexicon } : summary;
  }
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
} catch (error) {
  console.log(JSON.stringify({ ok: false, error: error.message }));
  process.exitCode = 1;
}
