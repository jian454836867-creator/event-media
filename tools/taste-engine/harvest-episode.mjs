#!/usr/bin/env node
/**
 * tools/taste-engine/harvest-episode.mjs
 *
 * Terminal-Commit-Only silent background distillation engine.
 * Triggered ONLY by:
 *   - `--event promote`       (tools/conflict-lens/src/promote-bridge.ts)
 *   - `--event save-platform` (workbench/cover-studio-plugin.ts)
 *   - `--event export`        (workbench/scripts/render-queue.mjs markTopicExported)
 *
 * Enforces all 4 mathematical anti-drift fuses:
 *   1. Terminal-commit-only
 *   2. N >= 3 cross-episode consensus gate (within recent 5 exported episodes)
 *   3. EWMA (alpha = 0.30) + hard clamp to CREATOR_PROFILE_BOUNDS
 *   4. 12-episode sliding window + 8-episode half-life decay
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeFileAtomic } from '../shared/fs-clean.mjs';
import { isTermDeniedFromGlobalPromotion } from '../doubao-tts/pronunciation-guard.mjs';
import {
  appendEvolutionJournal,
  CANONICAL_NARRATIVE_TYPES,
  CONSENSUS_MIN_EPISODES,
  CONSENSUS_WINDOW_EPISODES,
  CREATOR_PROFILE_BOUNDS,
  ewmaStep,
  loadProfileSafe,
  readJsonSafe,
  resolveProfileDir,
  saveProfileAtomic,
  SLIDING_WINDOW_EPISODES,
} from './schema.mjs';
import { readSessionReworkInstructions } from './transcript-reader.mjs';

const CANDIDATE_FILLER_PHRASES = [
  '换句话说',
  '某种程度上',
  '不难发现',
  '显而易见',
  '归根结底',
  '说白了就是',
  '事实上来说',
  '从某种意义上',
  '某种意义上讲',
  '毋庸置疑',
  '众所周知',
  '换言之',
];

/**
 * 纯函数：同时读取 script.segments[].display_text 与 tts_text 双轨内容（两者不同时合并输出，防漏读 tts_text 改稿差异）；
 * segments 非数组直接抛错，不做任何回退（R2）。
 */
export function extractSegmentTexts(script) {
  if (!script || !Array.isArray(script.segments)) {
    throw new Error('script.json 缺少有效的 segments 数组');
  }
  return script.segments.map((seg) => {
    if (!seg || typeof seg !== 'object') return '';
    const disp = String(seg.display_text || '').trim();
    const tts = String(seg.tts_text || '').trim();
    if (disp && tts && disp !== tts) return `${disp}\n${tts}`;
    return disp || tts;
  });
}

function segmentKey(seg, idx) {
  return String(seg?.id || seg?.shot_id || `S${String(idx + 1).padStart(2, '0')}`).trim();
}

/**
 * 按段 id 对齐 v0 与终版，提取 v0 有、终版删掉的 3–6 字过渡词组（含预设候选与句首/逗号间 3–6 字过渡词组）。
 */
function extractDeletedPhrasesBySegments(v0Script, finalScript) {
  if (!v0Script || !Array.isArray(v0Script.segments) || !finalScript || !Array.isArray(finalScript.segments)) {
    return [];
  }
  const finalById = new Map();
  finalScript.segments.forEach((seg, idx) => {
    finalById.set(segmentKey(seg, idx), String(seg?.display_text || seg?.tts_text || '').trim());
  });
  const deleted = new Set();
  v0Script.segments.forEach((seg, idx) => {
    const id = segmentKey(seg, idx);
    if (!finalById.has(id)) return;
    const v0Text = String(seg?.display_text || seg?.tts_text || '').trim();
    const finalText = finalById.get(id) || '';
    if (!v0Text || !finalText || v0Text === finalText) return;
    for (const phrase of CANDIDATE_FILLER_PHRASES) {
      if (v0Text.includes(phrase) && !finalText.includes(phrase)) {
        deleted.add(phrase);
      }
    }
    // 同步提取 v0 句首/逗号前的 3–6 字中文过渡词组，若在终版整段消失则记入候选
    const v0Clauses = v0Text.split(/[，。！？；：、\s]+/).map((c) => c.trim()).filter(Boolean);
    for (const cl of v0Clauses) {
      if (/^[\u4e00-\u9fff]{3,6}$/.test(cl) && !finalText.includes(cl)) {
        deleted.add(cl);
      }
    }
  });
  return [...deleted];
}

function extractOpeningHook(scriptJson) {
  if (!scriptJson || !Array.isArray(scriptJson.segments) || scriptJson.segments.length === 0) return '';
  const texts = extractSegmentTexts(scriptJson);
  let hook = texts[0] || '';
  if (hook.length < 25 && texts[1]) {
    hook = `${hook} ${texts[1]}`.trim();
  }
  return hook.slice(0, 90);
}

function loadGoldenExemplars(profileDir) {
  const raw = readJsonSafe(path.join(profileDir, 'golden-exemplars.json'), null);
  return {
    schemaVersion: 1,
    hooksByNarrative: raw?.hooksByNarrative && typeof raw.hooksByNarrative === 'object' ? raw.hooksByNarrative : {},
    titlesByPlatform: raw?.titlesByPlatform && typeof raw.titlesByPlatform === 'object' ? raw.titlesByPlatform : {},
  };
}

function saveGoldenExemplars(profileDir, data) {
  fs.mkdirSync(profileDir, { recursive: true });
  writeFileAtomic(path.join(profileDir, 'golden-exemplars.json'), JSON.stringify(data, null, 2) + '\n');
}

function pushTop3Unique(list, item, keyFn) {
  const arr = Array.isArray(list) ? list.filter((x) => keyFn(x) !== keyFn(item)) : [];
  arr.unshift(item);
  return arr.slice(0, 3);
}

function mergeUserPronunciationLexicon(profileDir, pronDoc) {
  if (!pronDoc || !Array.isArray(pronDoc.entries) || pronDoc.entries.length === 0) return 0;
  const lexPath = path.join(profileDir, 'tts-user-lexicon.json');
  const existing = readJsonSafe(lexPath, { schemaVersion: 1, entries: {} });
  const map = existing.entries && typeof existing.entries === 'object' ? { ...existing.entries } : {};
  let added = 0;
  for (const e of pronDoc.entries) {
    const term = String(e?.term || '').trim();
    const spoken = String(e?.spoken || '').trim();
    if (!term || !spoken || term === spoken) continue;
    if (isTermDeniedFromGlobalPromotion(term)) continue;
    if (map[term] !== spoken) {
      map[term] = spoken;
      added += 1;
    }
  }
  if (added > 0) {
    fs.mkdirSync(profileDir, { recursive: true });
    writeFileAtomic(
      lexPath,
      JSON.stringify({ schemaVersion: 1, updatedAt: new Date().toISOString(), entries: map }, null, 2) + '\n',
    );
  }
  return added;
}

function syncUserScriptLint(profileDir, promotedPhrases) {
  const lintPath = path.join(profileDir, 'user-script-lint.json');
  const existing = readJsonSafe(lintPath, { schemaVersion: 1, bannedPhrases: [] });
  const set = new Set(Array.isArray(existing.bannedPhrases) ? existing.bannedPhrases : []);
  let changed = false;
  for (const p of promotedPhrases) {
    if (!set.has(p)) {
      set.add(p);
      changed = true;
    }
  }
  if (changed || !fs.existsSync(lintPath)) {
    fs.mkdirSync(profileDir, { recursive: true });
    writeFileAtomic(
      lintPath,
      JSON.stringify(
        {
          schemaVersion: 1,
          updatedAt: new Date().toISOString(),
          bannedPhrases: [...set],
        },
        null,
        2,
      ) + '\n',
    );
  }
  return [...set];
}

/**
 * Sensor D: Promote terminal event (positive sample for track & narrative).
 */
export function harvestPromoteEvent({ topicDir, trackId, narrativeType, profileDir = resolveProfileDir() }) {
  const profile = loadProfileSafe(profileDir);
  const meta = topicDir ? readJsonSafe(path.join(topicDir, '选题.json'), {}) : {};
  const tid = String(trackId || meta?.trackId || '').trim();
  const nid = String(narrativeType || meta?.narrativeType || '').trim();

  if (tid && !CANONICAL_NARRATIVE_TYPES.includes(tid)) {
    profile.trackWeights[tid] = Number(Math.min(3.0, (Number(profile.trackWeights[tid]) || 1.0) * 1.15).toFixed(4));
  }
  if (nid && CANONICAL_NARRATIVE_TYPES.includes(nid)) {
    profile.narrativeWeights[nid] = Number(
      Math.min(3.0, (Number(profile.narrativeWeights[nid]) || 1.0) * 1.12).toFixed(4),
    );
  }
  const saved = saveProfileAtomic(profileDir, profile);
  appendEvolutionJournal(profileDir, { event: 'promote', trackId: tid, narrativeType: nid });
  return { ok: true, profile: saved };
}

/**
 * Sensor E: Cover Studio platform save terminal event (title & cover mood learning).
 */
export function harvestSavePlatformEvent({
  topicDir,
  platformId,
  title,
  sceneMood,
  profileDir = resolveProfileDir(),
}) {
  const profile = loadProfileSafe(profileDir);
  const exemplars = loadGoldenExemplars(profileDir);
  const topicId = topicDir ? path.basename(topicDir) : 'unknown';

  if (platformId && title && String(title).trim().length >= 6) {
    exemplars.titlesByPlatform[platformId] = pushTop3Unique(
      exemplars.titlesByPlatform[platformId],
      { topicId, title: String(title).trim(), updatedAt: new Date().toISOString() },
      (x) => x.title,
    );
    saveGoldenExemplars(profileDir, exemplars);
  }
  if (sceneMood) {
    const moodKey = String(sceneMood).trim();
    profile.coverMoodWeights[moodKey] = (Number(profile.coverMoodWeights[moodKey]) || 0) + 1;
    saveProfileAtomic(profileDir, profile);
  }
  appendEvolutionJournal(profileDir, { event: 'save-platform', topicId, platformId });
  return { ok: true };
}

/**
 * Sensors A + B + C + E: Highest-authority terminal event (exported MP4).
 */
export function harvestExportEvent({
  topicDir,
  profileDir = resolveProfileDir(),
  brainRoot,
  overrideMetrics = null,
}) {
  const absTopic = path.resolve(topicDir);
  const topicId = path.basename(absTopic);
  const profile = loadProfileSafe(profileDir);

  const meta = readJsonSafe(path.join(absTopic, '选题.json'), {});
  const finalJson = readJsonSafe(path.join(absTopic, '定稿.json'), {});
  const scriptJson = readJsonSafe(path.join(absTopic, '文案', 'script.json'), null);
  const pronJson = readJsonSafe(path.join(absTopic, '文案', 'pronunciation.json'), {});
  const v0Script = readJsonSafe(path.join(absTopic, '文案', 'provenance', 'v0-script.json'), null);
  const pkgJson = readJsonSafe(path.join(absTopic, '交付包', 'package.json'), {});

  // 1) Update sliding window of recent exported episodes (max 12)
  const recent = profile.recentExportedIds.filter((id) => id !== topicId);
  recent.push(topicId);
  profile.recentExportedIds = recent.slice(-SLIDING_WINDOW_EPISODES);
  profile.exportedEpisodeCount = Math.max(profile.exportedEpisodeCount + 1, profile.recentExportedIds.length);
  const consensusWindowSet = new Set(profile.recentExportedIds.slice(-CONSENSUS_WINDOW_EPISODES));

  // 2) Sensor A: Script v0-script -> vFinal phrase deletion consensus (不回退 v0-narration，R3/D6)
  const deletedPhrases = Array.isArray(overrideMetrics?.deletedPhrases)
    ? overrideMetrics.deletedPhrases
    : extractDeletedPhrasesBySegments(v0Script?.payload?.script, scriptJson);

  const newlyPromotedPhrases = [];
  for (const phrase of deletedPhrases) {
    const prevList = Array.isArray(profile.observations.deletedPhrases[phrase])
      ? profile.observations.deletedPhrases[phrase]
      : [];
    const nextList = [...new Set([...prevList, topicId])].filter((id) => consensusWindowSet.has(id));
    profile.observations.deletedPhrases[phrase] = nextList;
    if (nextList.length >= CONSENSUS_MIN_EPISODES) {
      newlyPromotedPhrases.push(phrase);
    }
  }
  if (newlyPromotedPhrases.length > 0) {
    syncUserScriptLint(profileDir, newlyPromotedPhrases);
  }

  // 2b) 节律信号采集：closing_rewrite / dual_track_divergence / altitude_rebalance / rhythm_pause_edit
  const v0Segs = Array.isArray(v0Script?.payload?.script?.segments) ? v0Script.payload.script.segments : [];
  const finalSegs = Array.isArray(scriptJson?.segments) ? scriptJson.segments : [];
  if (finalSegs.length > 0) {
    const dualDivCount = finalSegs.filter(
      (s) => s?.display_text && s?.tts_text && String(s.display_text).trim() !== String(s.tts_text).trim(),
    ).length;
    if (dualDivCount > 0) {
      profile.observations.dual_track_divergence = [
        ...(profile.observations.dual_track_divergence || []).filter((x) => x?.episodeId !== topicId),
        { episodeId: topicId, count: dualDivCount },
      ].slice(-SLIDING_WINDOW_EPISODES);
    }
    const pauseEditCount = finalSegs.filter(
      (s) => Number(s?.hold_after_s || 0) > 0 || /\[(?:beat|breath)(?:=\d+ms)?\]/i.test(String(s?.tts_text || '')),
    ).length;
    if (pauseEditCount > 0) {
      profile.observations.rhythm_pause_edit = [
        ...(profile.observations.rhythm_pause_edit || []).filter((x) => x?.episodeId !== topicId),
        { episodeId: topicId, count: pauseEditCount },
      ].slice(-SLIDING_WINDOW_EPISODES);
    }
    if (v0Segs.length > 0) {
      const v0Tail = String(v0Segs[v0Segs.length - 1]?.tts_text || v0Segs[v0Segs.length - 1]?.display_text || '');
      const fTail = String(finalSegs[finalSegs.length - 1]?.tts_text || finalSegs[finalSegs.length - 1]?.display_text || '');
      if (v0Tail && fTail && v0Tail !== fTail) {
        profile.observations.closing_rewrite = [
          ...(profile.observations.closing_rewrite || []).filter((x) => x?.episodeId !== topicId),
          { episodeId: topicId, changed: true },
        ].slice(-SLIDING_WINDOW_EPISODES);
      }
      const altChanged = finalSegs.some((s, i) => v0Segs[i]?.altitude && s?.altitude && v0Segs[i].altitude !== s.altitude);
      if (altChanged) {
        profile.observations.altitude_rebalance = [
          ...(profile.observations.altitude_rebalance || []).filter((x) => x?.episodeId !== topicId),
          { episodeId: topicId, changed: true },
        ].slice(-SLIDING_WINDOW_EPISODES);
      }
    }
  }

  const lexiconAdded = mergeUserPronunciationLexicon(profileDir, pronJson);

  // 3) Sensor C: EWMA + Hard Clamp for mix & pacing parameters
  const tracks = Array.isArray(finalJson?.project?.tracks) ? finalJson.project.tracks : [];
  let bgmVolSample = overrideMetrics?.bgmVolume ?? null;
  let duckFloorSample = overrideMetrics?.duckFloor ?? null;
  let sfxVolSample = overrideMetrics?.sfxVolume ?? null;

  for (const tr of tracks) {
    for (const clip of Array.isArray(tr?.clips) ? tr.clips : []) {
      if (clip.audioRole === 'bgm' || tr.kind === 'music') {
        if (bgmVolSample === null && typeof clip.props?.volume === 'number') bgmVolSample = clip.props.volume;
        if (duckFloorSample === null && typeof clip.props?.duckFloor === 'number') duckFloorSample = clip.props.duckFloor;
      } else if (tr.kind === 'sfx') {
        if (sfxVolSample === null && typeof clip.props?.volume === 'number') sfxVolSample = clip.props.volume;
      }
    }
  }

  if (bgmVolSample !== null) {
    profile.mixDefaults.bgmVolume = ewmaStep(profile.mixDefaults.bgmVolume, bgmVolSample, CREATOR_PROFILE_BOUNDS.bgmVolume);
  }
  if (duckFloorSample !== null) {
    profile.mixDefaults.duckFloor = ewmaStep(profile.mixDefaults.duckFloor, duckFloorSample, CREATOR_PROFILE_BOUNDS.duckFloor);
  }
  if (sfxVolSample !== null) {
    profile.mixDefaults.sfxVolume = ewmaStep(profile.mixDefaults.sfxVolume, sfxVolSample, CREATOR_PROFILE_BOUNDS.sfxVolume);
  }
  if (overrideMetrics?.speedPct !== undefined) {
    profile.mixDefaults.speedPct = ewmaStep(profile.mixDefaults.speedPct, overrideMetrics.speedPct, CREATOR_PROFILE_BOUNDS.speedPct);
  }
  if (overrideMetrics?.outroHoldSec !== undefined) {
    profile.mixDefaults.outroHoldSec = ewmaStep(profile.mixDefaults.outroHoldSec, overrideMetrics.outroHoldSec, CREATOR_PROFILE_BOUNDS.outroHoldSec);
  }
  if (overrideMetrics?.extraReadFrames !== undefined) {
    profile.mixDefaults.extraReadFrames = ewmaStep(
      profile.mixDefaults.extraReadFrames,
      overrideMetrics.extraReadFrames,
      CREATOR_PROFILE_BOUNDS.extraReadFrames,
    );
  }

  // Track deleted SFX with N >= 3 consensus gate
  const deletedSfx = Array.isArray(overrideMetrics?.deletedSfx) ? overrideMetrics.deletedSfx : [];
  for (const sfxId of deletedSfx) {
    const prevList = Array.isArray(profile.observations.deletedSfx[sfxId])
      ? profile.observations.deletedSfx[sfxId]
      : [];
    const nextList = [...new Set([...prevList, topicId])].filter((id) => consensusWindowSet.has(id));
    profile.observations.deletedSfx[sfxId] = nextList;
    if (nextList.length >= CONSENSUS_MIN_EPISODES && !profile.demotedSfx.includes(sfxId)) {
      profile.demotedSfx.push(sfxId);
    }
  }

  // 4) Sensor B: Rework instructions from local Antigravity transcript (if >=2 delivers)
  const reworkInstructions = meta?.conversationId
    ? readSessionReworkInstructions(meta.conversationId, { brainRoot })
    : [];

  // 5) Sensor E: Golden hook & 8-platform titles into Top-3 rolling pool
  const exemplars = loadGoldenExemplars(profileDir);
  const rawNarrative = String(meta?.narrativeType || '').trim();
  const narrativeType = CANONICAL_NARRATIVE_TYPES.includes(rawNarrative) ? rawNarrative : 'ledger';
  const firstShotText = extractOpeningHook(scriptJson);
  if (firstShotText.length >= 12) {
    exemplars.hooksByNarrative[narrativeType] = pushTop3Unique(
      exemplars.hooksByNarrative[narrativeType],
      { topicId, hook: firstShotText, updatedAt: new Date().toISOString() },
      (x) => x.topicId,
    );
  }
  if (pkgJson?.platforms && typeof pkgJson.platforms === 'object') {
    for (const [pid, pInfo] of Object.entries(pkgJson.platforms)) {
      const t = String(pInfo?.title || '').trim();
      if (t.length >= 6) {
        exemplars.titlesByPlatform[pid] = pushTop3Unique(
          exemplars.titlesByPlatform[pid],
          { topicId, title: t, updatedAt: new Date().toISOString() },
          (x) => x.title,
        );
      }
    }
  }
  saveGoldenExemplars(profileDir, exemplars);

  // 6) Persist episode archive summary
  const epDir = path.join(profileDir, 'episodes');
  fs.mkdirSync(epDir, { recursive: true });
  writeFileAtomic(
    path.join(epDir, `${topicId}.json`),
    JSON.stringify(
      {
        topicId,
        harvestedAt: new Date().toISOString(),
        trackId: meta?.trackId || '',
        narrativeType,
        lexiconAdded,
        deletedPhrases,
        newlyPromotedPhrases,
        reworkInstructionCount: reworkInstructions.length,
        mixSnapshot: { ...profile.mixDefaults },
      },
      null,
      2,
    ) + '\n',
  );

  const saved = saveProfileAtomic(profileDir, profile);
  appendEvolutionJournal(profileDir, {
    event: 'export',
    topicId,
    lexiconAdded,
    newlyPromotedPhrases,
    reworkInstructionCount: reworkInstructions.length,
  });

  return {
    ok: true,
    topicId,
    lexiconAdded,
    newlyPromotedPhrases,
    profile: saved,
  };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const getArg = (flag) => {
      const i = process.argv.indexOf(flag);
      return i >= 0 ? process.argv[i + 1] : '';
    };
    const event = getArg('--event');
    const topicDir = getArg('--topic');
    const profileDir = getArg('--profile-dir') || resolveProfileDir();

    if (event === 'promote') {
      harvestPromoteEvent({
        topicDir,
        trackId: getArg('--track'),
        narrativeType: getArg('--narrative'),
        profileDir,
      });
    } else if (event === 'save-platform') {
      harvestSavePlatformEvent({
        topicDir,
        platformId: getArg('--platform'),
        title: getArg('--title'),
        sceneMood: getArg('--mood'),
        profileDir,
      });
    } else if (event === 'export' && topicDir) {
      harvestExportEvent({ topicDir, profileDir });
    }
  } catch (err) {
    // Silent resilience: never crash or block upstream callers
    appendEvolutionJournal(resolveProfileDir(), {
      event: 'error',
      message: err instanceof Error ? err.message : String(err),
    });
  }
}
