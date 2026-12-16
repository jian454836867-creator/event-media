import { closeSync, existsSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  atomicWriteJson, computeScriptAudioFingerprint, computeSpokenTextHash, readJsonSafe,
  resolveScriptSchema, resolveTopicDirName, segmentId, spokenText, validateScript,
} from './pronunciation-files.mjs';
import {
  detectSuspiciousScriptTerms, extractEpisodePronEntries, getMasterPronPath,
  readAuthoritativeMaster, readSuggestedUserLexicon, validatePronunciationGate,
  verifyAndStampEpisodePronunciation,
} from './pronunciation-guard.mjs';
import { freezeV0Snapshot } from '../shared/provenance-kernel.mjs';
import {
  validateClaimInvariants,
  validateLockedEvidenceConsumption,
  validateVernacularLedger,
} from '../shared/investigation-rules.mjs';

function scan(episodeDir) {
  const script = readJsonSafe(path.join(episodeDir, 'script.json'), null);
  validateScript(script);
  resolveScriptSchema(script, resolveTopicDirName(episodeDir));
  // 冻结首版脚本快照（幂等，只写一次）供 taste-engine 删词差分使用
  try {
    const topicDir = path.basename(episodeDir) === '文案' ? path.dirname(episodeDir) : episodeDir;
    freezeV0Snapshot(topicDir, 'script', { script });
  } catch (err) {
    console.error(`[警告 v0-script 快照写入失败] ${err?.message || err}`);
  }
  const reviewPath = path.join(episodeDir, 'pronunciation.json');
  const previous = readJsonSafe(reviewPath, {});
  const { map: authoritativeMaster } = readAuthoritativeMaster();
  const { map: suggestedLexicon } = readSuggestedUserLexicon();
  const mergedForScan = { ...suggestedLexicon, ...authoritativeMaster };
  const fingerprint = computeScriptAudioFingerprint(script, authoritativeMaster).fingerprint;
  if (previous.script_fingerprint === fingerprint) return previous;

  const hits = [];
  const candidates = [];
  for (const [index, segment] of script.segments.entries()) {
    const id = segmentId(segment, index);
    const sentences = spokenText(segment).split(/(?<=[。！？!?；;])/).filter((s) => s.trim());
    for (const sentence of sentences) {
      for (const [term, spoken] of Object.entries(mergedForScan)) {
        if (sentence.includes(term)) {
          hits.push({
            term,
            spoken,
            source: authoritativeMaster[term] ? 'authoritative_master' : 'suggested_user_lexicon',
            shot_id: id,
            sentence_context: sentence,
          });
        }
      }
      for (const term of detectSuspiciousScriptTerms([{ tts_text: sentence }])) {
        if (!Object.keys(mergedForScan).some((word) => word.includes(term) && sentence.includes(word))) {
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
  const [command, target, scriptPath, pronPath] = process.argv.slice(2);
  if (!target || !['scan', 'verify-pronunciation', 'check', 'snapshot', 'spoken-hash', 'schema-check', 'ledger-check'].includes(command)) {
    throw new Error('用法: node hotwords.mjs scan|verify-pronunciation|check|spoken-hash|schema-check|ledger-check <分期目录|script.json>');
  }
  let result;
  if (command === 'ledger-check') {
    const resolvedDir = existsSync(path.resolve(target)) && statSync(path.resolve(target)).isDirectory()
      ? path.resolve(target)
      : path.dirname(path.resolve(target));
    const script = readJsonSafe(path.join(resolvedDir, 'script.json'), null);
    const ledger = readJsonSafe(path.join(resolvedDir, 'vernacular-ledger.json'), null);
    const dossier = readJsonSafe(path.join(resolvedDir, 'research-dossier.json'), null);
    const lockedSnapshot = readJsonSafe(path.join(resolvedDir, 'locked-evidence.json'), null);
    const topicDirName = resolveTopicDirName(resolvedDir);
    const schemaVersion = script ? resolveScriptSchema(script, topicDirName) : 2;
    if (!ledger) {
      if (schemaVersion >= 2) {
        result = {
          ok: false,
          missing: true,
          blockers: ['v2 剧本必须提供阶段 0.5 口语转译台账 文案/vernacular-ledger.json'],
          warnings: [],
        };
      } else {
        result = {
          ok: true,
          skipped: true,
          legacy: true,
          blockers: [],
          warnings: ['[legacy_schema_v1] 存量 v1 选题缺少 文案/vernacular-ledger.json，跳过硬阻断'],
        };
      }
    } else {
      const vRes = validateVernacularLedger(ledger, dossier, script);
      const invRes = validateClaimInvariants(ledger, script);
      const lockConsRes = validateLockedEvidenceConsumption({
        lockedSnapshot,
        dossier,
        ledger,
        scriptData: script,
      });
      const blockers = [...vRes.blockers, ...invRes.blockers, ...lockConsRes.blockers];
      const warnings = [...vRes.warnings, ...invRes.warnings, ...lockConsRes.warnings];
      if (schemaVersion >= 2) {
        result = { ok: blockers.length === 0, blockers, warnings };
      } else {
        result = {
          ok: true,
          legacy: true,
          blockers: [],
          warnings: [...blockers.map((b) => `[v1降级] ${b}`), ...warnings],
        };
      }
    }
  } else if (command === 'spoken-hash') {
    const resolvedTarget = path.resolve(target);
    const resolvedScript = existsSync(resolvedTarget) && statSync(resolvedTarget).isDirectory()
      ? path.join(resolvedTarget, 'script.json')
      : resolvedTarget;
    const script = readJsonSafe(resolvedScript, null);
    result = { ok: true, spoken_text_hash: computeSpokenTextHash(script) };
  } else if (command === 'schema-check') {
    const resolvedTarget = path.resolve(target);
    const resolvedScript = scriptPath
      ? path.resolve(scriptPath)
      : (existsSync(resolvedTarget) && statSync(resolvedTarget).isDirectory()
        ? path.join(resolvedTarget, 'script.json')
        : resolvedTarget);
    const script = readJsonSafe(resolvedScript, null);
    if (!script || typeof script !== 'object') {
      throw new Error(`无法读取剧本文件: ${resolvedScript}`);
    }
    const topicDirName = resolveTopicDirName(resolvedTarget);
    const schemaVersion = resolveScriptSchema(script, topicDirName);
    result = { ok: true, schema_version: schemaVersion, topic_dir_name: topicDirName };
  } else {
    const episodeDir = path.resolve(target);
    if (command === 'scan') result = { ok: true, ...scan(episodeDir) };
    else if (command === 'verify-pronunciation') result = verify(episodeDir);
    else {
      const checked = validatePronunciationGate(episodeDir, { scriptPath, pronPath });
      const { script, lexicon, ...summary } = checked;
      result = command === 'snapshot' && checked.ok ? { ...summary, script, lexicon } : summary;
    }
  }
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
} catch (error) {
  console.log(JSON.stringify({ ok: false, error: error.message }));
  process.exitCode = 1;
}
