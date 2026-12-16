// Adapted from event-media-v2/core/audio/pronunciation_guard.mjs.
import path from 'node:path';
import {
  CONFIG_DIR, atomicWriteJson, readJsonSafe, computeScriptAudioFingerprint,
  sha256Json, segmentId, spokenText, validateScript,
} from './pronunciation-files.mjs';

const AUDITORS = new Set(['codex', 'antigravity_llm', 'human']);

export const MASTER_PRON_PATH = path.join(CONFIG_DIR, 'master_pronunciation.json');
export const PRON_USAGE_STATS_PATH = path.join(CONFIG_DIR, '.pronunciation_usage_stats.json');
export const PRON_DENYLIST_PATH = path.join(CONFIG_DIR, 'pronunciation-denylist.json');
export const HIGH_FREQ_PROMOTION_THRESHOLD = 2;

export function getMasterPronPath() {
  return path.resolve(process.env.EVENT_MEDIA_MASTER_PRON_PATH || MASTER_PRON_PATH);
}

export function getPronUsageStatsPath() {
  return path.resolve(process.env.EVENT_MEDIA_PRON_STATS_PATH || PRON_USAGE_STATS_PATH);
}

export function readPronunciationDenylist() {
  const raw = readJsonSafe(PRON_DENYLIST_PATH, {}) || {};
  return {
    bareAsciiMaxLen: Number(raw.bare_ascii_max_len ?? 2),
    allow: new Set(Array.isArray(raw.allow) ? raw.allow.map((x) => String(x).trim()) : []),
    explicit: new Set(Array.isArray(raw.explicit) ? raw.explicit.map((x) => String(x).trim()) : []),
    cjkSingleChar: new Set(Array.isArray(raw.cjk_single_char) ? raw.cjk_single_char.map((x) => String(x).trim()) : []),
  };
}

/**
 * Check whether a term is denied from global promotion (master_pronunciation.json & tts-user-lexicon.json).
 * Compound terms such as "GB/T", "16GB", "GB 48093" are NOT denied.
 */
export function isTermDeniedFromGlobalPromotion(term) {
  const clean = String(term || '').trim();
  if (!clean) return true;
  const deny = readPronunciationDenylist();
  if (deny.allow.has(clean)) return false;
  if (deny.explicit.has(clean)) return true;
  if (/^[A-Za-z0-9]+$/.test(clean) && clean.length <= deny.bareAsciiMaxLen) return true;
  if (clean.length === 1 && deny.cjkSingleChar.has(clean)) return true;
  return false;
}

/**
 * Authoritative system master lexicon (ONLY master_pronunciation.json).
 * Episodes MUST NOT contradict this layer.
 */
export function readAuthoritativeMaster() {
  const doc = readJsonSafe(getMasterPronPath(), {}) || {};
  const map = Object.create(null);
  if (doc.entries && typeof doc.entries === 'object' && !Array.isArray(doc.entries)) {
    for (const [k, v] of Object.entries(doc.entries)) {
      if (typeof v === 'string' && k.trim() && v.trim()) map[k.trim()] = v.trim();
    }
  }
  for (const [k, v] of Object.entries(doc)) {
    if (k.startsWith('_') || k === 'entries' || typeof v !== 'string') continue;
    if (k.trim() && v.trim() && !map[k.trim()]) map[k.trim()] = v.trim();
  }
  return { doc, map };
}

/**
 * Suggested user lexicon (.creator-profile/tts-user-lexicon.json).
 * Used to pre-fill scan _hits; episode entries / cleared_terms take precedence without blocking.
 */
export function readSuggestedUserLexicon(options = {}) {
  const map = Object.create(null);
  try {
    const profDir =
      options.profileDir || process.env.EVENT_MEDIA_PROFILE_DIR || path.resolve(path.dirname(getMasterPronPath()), '../../.creator-profile');
    const userLex = readJsonSafe(path.join(profDir, 'tts-user-lexicon.json'), null);
    if (userLex?.entries && typeof userLex.entries === 'object') {
      for (const [k, v] of Object.entries(userLex.entries)) {
        const key = k.trim();
        const val = typeof v === 'string' ? v.trim() : '';
        if (key && val && !isTermDeniedFromGlobalPromotion(key)) {
          map[key] = val;
        }
      }
    }
  } catch {
    /* silent resilience */
  }
  return { map };
}

/**
 * Read cross-episode runtime usage stats from local gitignored state file (`config/.pronunciation_usage_stats.json`).
 * Transparently migrates any legacy `_usage_stats` stored in `config/master_pronunciation.json`.
 */
export function readPronunciationUsageStats() {
  const localDoc = readJsonSafe(getPronUsageStatsPath(), null);
  if (localDoc && typeof localDoc === 'object' && localDoc.terms && typeof localDoc.terms === 'object') {
    return { ...localDoc.terms };
  }
  const masterDoc = readJsonSafe(getMasterPronPath(), {}) || {};
  if (masterDoc._usage_stats && typeof masterDoc._usage_stats === 'object') {
    return { ...masterDoc._usage_stats };
  }
  return {};
}

export function writePronunciationUsageStats(termsMap) {
  atomicWriteJson(getPronUsageStatsPath(), {
    schema_version: '1.0.0',
    updated_at: new Date().toISOString(),
    promotion_threshold: HIGH_FREQ_PROMOTION_THRESHOLD,
    terms: termsMap || {},
  });
}

export function extractEpisodePronEntries(rawPron) {
  const out = Object.create(null);
  const metaList = [];
  if (!rawPron || typeof rawPron !== 'object') return { out, metaList };
  const skip = new Set([
    '_meta', '_hits', '_comment', 'episode_id', 'generated_at', 'audited_by',
    'verified_before_tts', 'verified_at', 'reviewed_segments', 'reviewed_segment_ids',
    'script_fingerprint', 'script_text_hash', 'master_anchor_hash', 'episode_lexicon_hash',
    'cleared_terms', 'conflicts_resolved', 'promoted_to_system',
    'note_next_step', 'invalidated_reason', 'entries', 'items', 'rules',
  ]);
  if (Array.isArray(rawPron.entries)) {
    for (const it of rawPron.entries) {
      if (it && typeof it === 'object') {
        const term = String(it.term || it.src || it.word || '').trim();
        const spoken = String(it.spoken || it.homophone || it.replacement || it.tts || '').trim();
        if (term && spoken) {
          out[term] = spoken;
          metaList.push({ term, spoken, reason: it.reason || '', shot_id: it.shot_id || '' });
        }
      }
    }
  } else if (rawPron.entries && typeof rawPron.entries === 'object') {
    for (const [k, v] of Object.entries(rawPron.entries)) {
      if (typeof v === 'string' && k.trim() && v.trim()) {
        out[k.trim()] = v.trim();
        metaList.push({ term: k.trim(), spoken: v.trim(), reason: '', shot_id: '' });
      }
    }
  }
  for (const [k, v] of Object.entries(rawPron)) {
    if (k.startsWith('_') || skip.has(k) || typeof v !== 'string') continue;
    if (k.trim() && v.trim() && !out[k.trim()]) {
      out[k.trim()] = v.trim();
      metaList.push({ term: k.trim(), spoken: v.trim(), reason: '', shot_id: '' });
    }
  }
  return { out, metaList };
}

const CONTROL_TAG_STRIP_RE = /<break\b[^>]*\/?>|\[(?:pause|breath|beat|sil|break)(?:=[^\]]*)?\]|\|+/giu;

export function detectSuspiciousScriptTerms(segments) {
  // 仅在热词扫描前剥离合法 [breath]/[beat] 控制标签，防误报 breath/beat/600ms；
  // computeSpokenTextHash 与 computeScriptAudioFingerprint 绝不剥离控制标签！
  const fullVo = (segments || []).map((s) => spokenText(s).replace(CONTROL_TAG_STRIP_RE, '')).join('\n');
  const candidates = new Set();
  const engMatches = fullVo.match(/\b(?:[A-Za-z][A-Za-z0-9*_-]{1,}|[0-9]+[A-Za-z][A-Za-z0-9_-]*)\b/g) || [];
  for (const tk of engMatches) {
    if (!/^(?:AI|OK|vs|VS)$/i.test(tk)) candidates.add(tk);
  }
  const rareChars = fullVo.match(/[佀冼单仇区查朴缪解繁宁盖乜折种乐於阚蒯邴郯隽翟晁晏瞿窦酆]/g) || [];
  for (const ch of rareChars) candidates.add(ch);
  const polyphones = fullVo.match(/(?:行业|银行|下载|记载|调校|重磅|处理|重复|发行|可行)/g) || [];
  for (const w of polyphones) candidates.add(w);
  return Array.from(candidates);
}

/**
 * Shared pre-TTS & pre-audit pronunciation gate validation.
 * Enforces:
 *   1. Explicit sign-off identifying the reviewer
 *   2. `reviewed_segments` is a valid integer >= script.segments.length (and covers all segment IDs if recorded)
 *   3. `script_fingerprint` matches current script.json + master_pronunciation.json (blocks stale sign-off after edits!)
 */
export function validatePronunciationGate(episodeDir, {
  scriptPath = path.join(episodeDir, 'script.json'),
  pronPath = path.join(episodeDir, 'pronunciation.json'),
  profileDir,
} = {}) {
  const scriptDoc = readJsonSafe(scriptPath, null);
  const pronDoc = readJsonSafe(pronPath, null);
  validateScript(scriptDoc);
  const blockers = [];

  const { map: masterMap } = readAuthoritativeMaster();
  const { map: suggestedMap } = readSuggestedUserLexicon({ profileDir });
  const fp = computeScriptAudioFingerprint(scriptDoc, masterMap);

  if (!pronDoc || typeof pronDoc !== 'object') {
    blockers.push('缺少当期 pronunciation.json（请先完成大模型逐字审音并执行 verify-pronunciation）');
    return { ok: false, blockers, script_fingerprint: fp.fingerprint };
  }

  if (pronDoc.verified_before_tts !== true || !AUDITORS.has(pronDoc.audited_by)) {
    blockers.push('缺少有效的配音前逐字审音签章');
  }

  const reviewedRaw = pronDoc.reviewed_segments ?? pronDoc._meta?.reviewed_segments;
  const reviewedSegs = Number(reviewedRaw);
  if (!Number.isInteger(reviewedSegs) || reviewedSegs < fp.segment_count) {
    blockers.push(
      `pronunciation.json 中 reviewed_segments=${JSON.stringify(reviewedRaw)} 无效或小于剧本分镜数 ${fp.segment_count}`
    );
  }

  const reviewedIds = Array.isArray(pronDoc.reviewed_segment_ids)
    ? pronDoc.reviewed_segment_ids.map(String)
    : Array.isArray(pronDoc._meta?.reviewed_segment_ids)
      ? pronDoc._meta.reviewed_segment_ids.map(String)
      : null;
  if (!reviewedIds) blockers.push('缺少已审校镜头 ID 列表');
  if (reviewedIds) {
    const idSet = new Set(reviewedIds);
    const missingIds = fp.segment_ids.filter((id) => !idSet.has(id));
    if (missingIds.length > 0) {
      blockers.push(`pronunciation.json 审音镜头 ID 未覆盖全部剧本镜头，缺失: ${missingIds.join(', ')}`);
    }
  }

  // Bind and verify episode-level active pronunciation entries hash (prevents post-audit tampering of episode entries!)
  const { out: currentEpisodeEntries } = extractEpisodePronEntries(pronDoc);
  const currentEpisodeLexiconHash = sha256Json(currentEpisodeEntries);
  const recordedLexiconHash = pronDoc.episode_lexicon_hash || pronDoc._meta?.episode_lexicon_hash || null;
  if (recordedLexiconHash) {
    if (recordedLexiconHash !== currentEpisodeLexiconHash) {
      blockers.push(
        `当期 pronunciation.json 词条内容在审音签章后被篡改（当前词条指纹 ${currentEpisodeLexiconHash} ≠ 签章词条指纹 ${recordedLexiconHash}），请重新执行 verify-pronunciation！`
      );
    }
  } else {
    blockers.push(
      `pronunciation.json 缺少当期词条指纹 episode_lexicon_hash，请重新执行 verify-pronunciation 绑定当期生效词条。`
    );
  }

  const clearedSet = new Set(
    (Array.isArray(pronDoc.cleared_terms) ? pronDoc.cleared_terms : [])
      .map((x) => (typeof x === 'string' ? x.trim() : String(x?.term || '').trim()))
      .filter(Boolean)
  );

  // Incremental reuse: if only harmless copy edits occurred and all detected suspicious terms are already audited & master anchor unchanged, allow reuse
  const recordedFp = pronDoc.script_fingerprint || pronDoc._meta?.script_fingerprint || null;
  const recordedMasterHash = pronDoc.master_anchor_hash || pronDoc._meta?.master_anchor_hash || null;
  if (recordedFp) {
    if (recordedFp !== fp.fingerprint) {
      const masterChanged = Boolean(recordedMasterHash && recordedMasterHash !== fp.master_anchor_hash);
      const suspiciousNow = detectSuspiciousScriptTerms(scriptDoc.segments || []);
      const unauditedTerms = suspiciousNow.filter(
        (t) => !masterMap[t] && !currentEpisodeEntries[t] && !clearedSet.has(t),
      );
      if (masterChanged || unauditedTerms.length > 0) {
        const extra = unauditedTerms.length > 0 ? `（新增未审风险词：${unauditedTerms.slice(0, 5).join('、')}）` : '';
        blockers.push(
          `剧本内容或系统级热词锚点已变更（当前指纹 ${fp.fingerprint} ≠ 审音签章指纹 ${recordedFp}）${extra}，旧审音签章已失效，请重新执行 verify-pronunciation！`
        );
      }
    }
  } else {
    blockers.push(
      `pronunciation.json 缺少剧本指纹，请重新执行 verify-pronunciation。`,
    );
  }

  // Verify no episode entry contradicts authoritative system anchor
  for (const [term, spoken] of Object.entries(currentEpisodeEntries)) {
    if (masterMap[term] && masterMap[term] !== spoken) {
      blockers.push(
        `当期词条「${term} -> ${spoken}」与系统级锚点「${masterMap[term]}」冲突，请重新执行 verify-pronunciation！`
      );
    }
  }

  const filteredSuggested = Object.create(null);
  for (const [k, v] of Object.entries(suggestedMap)) {
    if (!clearedSet.has(k)) filteredSuggested[k] = v;
  }

  return {
    ok: blockers.length === 0,
    blockers,
    script_fingerprint: fp.fingerprint,
    episode_lexicon_hash: currentEpisodeLexiconHash,
    script: scriptDoc,
    lexicon: { ...filteredSuggested, ...currentEpisodeEntries, ...masterMap },
  };
}

/**
 * Full verification, system-anchor conflict resolution, and high-frequency promotion.
 * Writes runtime frequency counts ONLY to gitignored `config/.pronunciation_usage_stats.json`,
 * touching `config/master_pronunciation.json` ONLY when a term actually qualifies for >=2-episode promotion.
 */
export function verifyAndStampEpisodePronunciation(episodeId) {
  const epDir = path.resolve(episodeId);
  const canonicalId = epDir;
  const episodeName = path.basename(epDir);
  const scriptDoc = readJsonSafe(path.join(epDir, 'script.json'), null);
  validateScript(scriptDoc);
  const pronPath = path.join(epDir, 'pronunciation.json');
  const rawPron = readJsonSafe(pronPath, null);

  if (!rawPron || typeof rawPron !== 'object') {
    return { ok: false, error: `缺少当期热词审校文件: ${pronPath}` };
  }

  const violations = [];
  const auditedBy = String(rawPron.audited_by || '').trim();
  const reviewedSegs = Number(rawPron.reviewed_segments);
  const expectedIds = scriptDoc.segments.map(segmentId);

  if (!AUDITORS.has(auditedBy)) {
    violations.push({
      type: 'PRONUNCIATION_REVIEW_REQUIRED',
      detail: '实际逐段审音后请填写 audited_by 为 codex、antigravity_llm 或 human',
    });
  }
  if (!Number.isInteger(reviewedSegs) || reviewedSegs < scriptDoc.segments.length) {
    violations.push({
      type: 'INCOMPLETE_SEGMENT_AUDIT',
      detail: `reviewed_segments=${JSON.stringify(rawPron.reviewed_segments)} 必须为不小于剧本总分镜数 ${scriptDoc.segments.length} 的有效整数`,
    });
  }

  if (!Array.isArray(rawPron.reviewed_segment_ids)) {
    violations.push({ type: 'MISSING_REVIEWED_SEGMENT_IDS', detail: '请记录全部实际审校过的镜头 ID' });
  } else {
    const idSet = new Set(rawPron.reviewed_segment_ids.map(String));
    const missingIds = expectedIds.filter((id) => !idSet.has(id));
    if (missingIds.length > 0) {
      violations.push({
        type: 'MISSING_REVIEWED_SEGMENT_IDS',
        detail: `reviewed_segment_ids 缺失以下分镜: ${missingIds.join(', ')}`,
        missing_ids: missingIds,
      });
    }
  }

  const { doc: masterDoc, map: masterMap } = readAuthoritativeMaster();
  const draftFingerprint = computeScriptAudioFingerprint(scriptDoc, masterMap).fingerprint;
  if (rawPron.script_fingerprint !== draftFingerprint) {
    violations.push({ type: 'STALE_AUDIT', detail: '剧本或全局词表已变更。请重新扫描并复核当期词表' });
  }
  const { out: epEntries, metaList } = extractEpisodePronEntries(rawPron);
  const clearedSet = new Set(
    (Array.isArray(rawPron.cleared_terms) ? rawPron.cleared_terms : [])
      .map((x) => (typeof x === 'string' ? x.trim() : String(x?.term || '').trim()))
      .filter(Boolean)
  );

  const segTexts = scriptDoc.segments.map(spokenText);
  const fullVo = segTexts.join('\n');
  const suspicious = detectSuspiciousScriptTerms(scriptDoc.segments);
  const coveredLonger = [...Object.keys(epEntries), ...Object.keys(masterMap), ...clearedSet]
    .sort((a, b) => b.length - a.length);
  const unaddressed = suspicious.filter((tk) => {
    if (masterMap[tk] || epEntries[tk] || clearedSet.has(tk)) return false;
    // Strip longer audited/cleared terms per segment before checking if tk still occurs uncovered.
    const isAscii = /^[A-Za-z0-9*_-]+$/.test(tk);
    const re = isAscii ? new RegExp(`\\b${tk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`) : null;
    for (const segText of segTexts) {
      let residual = segText;
      for (const k of coveredLonger) {
        if (k.length > tk.length && k.includes(tk) && residual.includes(k)) {
          residual = residual.split(k).join(' ');
        }
      }
      if (re ? re.test(residual) : residual.includes(tk)) return true;
    }
    return false;
  });
  if (unaddressed.length > 0) {
    violations.push({
      type: 'UNAUDITED_SUSPICIOUS_TERMS',
      detail: `检测到剧本中存在未逐字审音的生僻字/专有名词/英文缩写：${unaddressed.join('、')}。请大模型逐一判断：易读错则写入 entries，确认豆包直读准确则写入 cleared_terms 说明。`,
      terms: unaddressed,
    });
  }

  if (violations.length > 0) {
    return { ok: false, stage: 'pronunciation', violation_count: violations.length, violations };
  }

  // System-level anchor conflict resolution (system master_pronunciation.json is ALWAYS authoritative)
  const conflictsResolved = [];
  const finalEpisodeMap = Object.create(null);

  for (const [mk, mv] of Object.entries(masterMap)) {
    if (fullVo.includes(mk)) {
      finalEpisodeMap[mk] = mv;
    }
  }

  // 预编译系统级 masterMap 锚点匹配器，消除双层循环内 O(E×M) 次重复正则编译
  const masterMatchers = [];
  for (const [mk, mv] of Object.entries(masterMap)) {
    if (mk.length < 2) continue;
    const isAsciiKey = /^[A-Za-z0-9._-]+$/.test(mk);
    const escapedMk = isAsciiKey ? mk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
    masterMatchers.push({
      mk,
      mv,
      mvCompact: mv.replace(/\s+/g, ''),
      isAsciiKey,
      matchRe: isAsciiKey ? new RegExp(`(?<![A-Za-z0-9])${escapedMk}(?![A-Za-z0-9])`, 'i') : null,
      replaceRe: isAsciiKey ? new RegExp(escapedMk, 'gi') : null,
    });
  }

  for (const [term, spoken] of Object.entries(epEntries)) {
    if (!fullVo.includes(term)) continue;
    if (masterMap[term] && masterMap[term] !== spoken) {
      conflictsResolved.push({
        type: 'EXACT_CONFLICT',
        term,
        episode_spoken: spoken,
        system_anchor_spoken: masterMap[term],
        resolution: 'ANCHORED_TO_SYSTEM',
      });
      finalEpisodeMap[term] = masterMap[term];
      continue;
    }

    let subConflict = null;
    const spokenCompact = spoken.replace(/\s+/g, '');
    for (const m of masterMatchers) {
      if (term === m.mk) continue;
      if (spoken.includes(m.mv) || spokenCompact.includes(m.mvCompact)) continue;
      const matched = m.matchRe ? m.matchRe.test(term) : term.includes(m.mk);
      if (matched) {
        subConflict = m;
        break;
      }
    }
    if (subConflict) {
      const alignedSpoken = subConflict.replaceRe
        ? spoken.replace(subConflict.replaceRe, subConflict.mv)
        : spoken.replace(subConflict.mk, subConflict.mv);
      if (alignedSpoken === spoken) {
        // 英文原词在纯中文注音串里无法直接按英文字符 replace：若当期已为完整中文注音，记录冲突告警并提示或保留原读法；
        // 若为中文子词冲突仍阻断要求显式对齐。
        if (subConflict.isAsciiKey && !/[A-Za-z]/.test(spoken)) {
          conflictsResolved.push({
            type: 'SUBSTRING_ANCHOR_NOTE',
            term,
            anchor_term: subConflict.mk,
            episode_spoken: spoken,
            system_anchor_spoken: subConflict.mv,
            resolution: 'KEPT_CHINESE_PHONETIC',
          });
          finalEpisodeMap[term] = spoken;
          continue;
        }
        return {
          ok: false,
          error: `「${term}」的读法与全局词「${subConflict.mk} → ${subConflict.mv}」冲突，请人工调整当期读法。`,
        };
      }
      conflictsResolved.push({
        type: 'SUBSTRING_ANCHOR_CONFLICT',
        term,
        anchor_term: subConflict.mk,
        episode_spoken: spoken,
        system_anchor_spoken: subConflict.mv,
        aligned_spoken: alignedSpoken,
        resolution: 'ALIGNED_TO_SYSTEM_ANCHOR',
      });
      finalEpisodeMap[term] = alignedSpoken;
      continue;
    }

    finalEpisodeMap[term] = spoken;
  }

  // High-frequency cross-episode usage stats -> stored ONLY in gitignored local state file!
  const usageStats = Object.assign(Object.create(null), readPronunciationUsageStats());
  const promotedToSystem = [];
  let statsDirty = false;
  let masterPromotedDirty = false;
  const masterEntriesObj =
    masterDoc.entries && typeof masterDoc.entries === 'object' && !Array.isArray(masterDoc.entries)
      ? { ...masterDoc.entries }
      : { ...masterMap };

  for (const [term, spoken] of Object.entries(finalEpisodeMap)) {
    if (masterMap[term]) continue;
    if (isTermDeniedFromGlobalPromotion(term)) continue;
    const prev = Object.hasOwn(usageStats, term) ? usageStats[term] : null;
    const legacy = Object.fromEntries((prev?.episodes ?? []).map((episode) => [episode, prev.spoken]));
    const readings = { ...(prev?.readings ?? legacy), [canonicalId]: spoken };
    const nextEpisodes = Object.keys(readings);
    usageStats[term] = {
      spoken,
      episodes: nextEpisodes,
      readings,
      count: nextEpisodes.length,
      last_seen_at: new Date().toISOString(),
    };
    statsDirty = true;
    const conflictingReadings = [...new Set(Object.values(readings))].filter((reading) => reading !== spoken);
    if (conflictingReadings.length) {
      conflictsResolved.push({ type: 'CROSS_EPISODE_READING_CONFLICT', term, previous: conflictingReadings, current: spoken });
      continue;
    }

    if (nextEpisodes.length >= HIGH_FREQ_PROMOTION_THRESHOLD) {
      const promoteSpoken = spoken;
      masterEntriesObj[term] = promoteSpoken;
      masterMap[term] = promoteSpoken;
      promotedToSystem.push({
        term,
        spoken: promoteSpoken,
        triggered_episodes: nextEpisodes,
      });
      masterPromotedDirty = true;
    }
  }

  if (statsDirty) {
    writePronunciationUsageStats(usageStats);
  }

  // Only update Git-tracked master_pronunciation.json when a term actually promotes!
  if (masterPromotedDirty) {
    const cleanMasterDoc = { ...masterDoc };
    delete cleanMasterDoc._usage_stats;
    atomicWriteJson(getMasterPronPath(), {
      ...cleanMasterDoc,
      _meta: {
        ...(cleanMasterDoc._meta || {}),
        updated_at: new Date().toISOString(),
        promotion_threshold: HIGH_FREQ_PROMOTION_THRESHOLD,
      },
      entries: masterEntriesObj,
    });
  }

  // Recompute final script+master fingerprint AND active episode lexicon hash AFTER any promotions
  const finalFp = computeScriptAudioFingerprint(scriptDoc, masterMap);
  const episodeLexiconHash = sha256Json(finalEpisodeMap);

  const finalDoc = {
    _hits: rawPron._hits ?? [],
    _candidates: rawPron._candidates ?? [],
    _meta: {
      episode_id: episodeName,
      audited_by: auditedBy,
      reviewed_segments: reviewedSegs,
      reviewed_segment_ids: expectedIds,
      script_fingerprint: finalFp.fingerprint,
      script_text_hash: finalFp.script_text_hash,
      master_anchor_hash: finalFp.master_anchor_hash,
      episode_lexicon_hash: episodeLexiconHash,
      verified_before_tts: true,
      verified_at: new Date().toISOString(),
      system_anchor_count: Object.keys(masterMap).length,
      episode_active_entries: Object.keys(finalEpisodeMap).length,
      conflicts_resolved_count: conflictsResolved.length,
      promoted_to_system_count: promotedToSystem.length,
      note: '配音前大模型逐字审校完成；签章已绑定当前剧本、当期生效词条与系统级锚点指纹，冲突严格以 master_pronunciation.json 为唯一锚点。',
    },
    audited_by: auditedBy,
    reviewed_segments: reviewedSegs,
    reviewed_segment_ids: expectedIds,
    script_fingerprint: finalFp.fingerprint,
    script_text_hash: finalFp.script_text_hash,
    master_anchor_hash: finalFp.master_anchor_hash,
    episode_lexicon_hash: episodeLexiconHash,
    verified_before_tts: true,
    verified_at: new Date().toISOString(),
    cleared_terms: Array.from(clearedSet, (term) =>
      rawPron.cleared_terms.find((entry) => entry?.term === term) ?? term),
    conflicts_resolved: conflictsResolved,
    promoted_to_system: promotedToSystem,
    entries: Object.entries(finalEpisodeMap).map(([term, spoken]) => {
      const m = metaList.find((x) => x.term === term);
      return {
        term,
        spoken,
        source: masterMap[term] ? 'system_anchor' : 'episode_llm',
        reason: m?.reason || (masterMap[term] ? '系统级锚点词库' : '当期大模型逐字审音'),
        shot_id: m?.shot_id || '',
      };
    }),
  };

  atomicWriteJson(pronPath, finalDoc);

  return {
    ok: true,
    episode_id: episodeName,
    verified_before_tts: true,
    script_fingerprint: finalFp.fingerprint,
    episode_lexicon_hash: episodeLexiconHash,
    episode_active_entries: Object.keys(finalEpisodeMap).length,
    system_anchor_total: Object.keys(masterMap).length,
    conflicts_resolved: conflictsResolved,
    promoted_to_system: promotedToSystem,
    pronunciation_path: pronPath,
  };
}
