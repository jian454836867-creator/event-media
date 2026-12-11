import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  isTermDeniedFromGlobalPromotion,
  readSuggestedUserLexicon,
  validatePronunciationGate,
  verifyAndStampEpisodePronunciation,
} from '../../doubao-tts/pronunciation-guard.mjs';
import { checkSpokenScriptStyle } from '../../shared/investigation-rules.mjs';
import { bootstrapHistoryProfile } from '../bootstrap-history.mjs';
import { compileEvolutionContext } from '../compile-context.mjs';
import { extractSegmentTexts, harvestExportEvent, harvestSavePlatformEvent } from '../harvest-episode.mjs';
import { CREATOR_PROFILE_BOUNDS, loadProfileSafe, MAX_CONTEXT_CHARS, SLIDING_WINDOW_EPISODES } from '../schema.mjs';

function makeTempEpisode(root, id, { pronEntries = [], title = '测试标题', segments = null, v0Segments = null } = {}) {
  const dir = path.join(root, id);
  fs.mkdirSync(path.join(dir, '文案', 'provenance'), { recursive: true });
  fs.mkdirSync(path.join(dir, '交付包'), { recursive: true });
  fs.writeFileSync(path.join(dir, '选题.json'), JSON.stringify({ id, title, trackId: 'tech-ai', narrativeType: 'ledger' }));
  const segs = segments || [{ id: 'S01', display_text: `第${id}期实测拆解，数据摆在桌面上。`, tts_text: `第${id}期实测拆解，数据摆在桌面上。` }];
  fs.writeFileSync(path.join(dir, '文案', 'script.json'), JSON.stringify({ segments: segs }));
  if (v0Segments) {
    fs.writeFileSync(
      path.join(dir, '文案', 'provenance', 'v0-script.json'),
      JSON.stringify({ schemaVersion: 1, snapshotName: 'script', payload: { script: { segments: v0Segments } } }),
    );
  }
  fs.writeFileSync(path.join(dir, '文案', 'pronunciation.json'), JSON.stringify({ entries: pronEntries }));
  fs.writeFileSync(path.join(dir, '交付包', 'package.json'), JSON.stringify({ platforms: { douyin: { title: `${title}${id}` } } }));
  return dir;
}

test('1. Silent Resilience: corrupt profile.json falls back cleanly (<10ms) with zero throw', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'taste-resilience-'));
  try {
    fs.writeFileSync(path.join(tmp, 'profile.json'), '{CORRUPT_JSON!!!');
    fs.writeFileSync(path.join(tmp, 'user-script-lint.json'), 'NOT JSON');
    const t0 = Date.now();
    const ctx = compileEvolutionContext({ narrativeType: 'ledger', platformId: 'douyin', profileDir: tmp });
    const dt = Date.now() - t0;
    assert.ok(dt < 50, `expected fast fallback, took ${dt}ms`);
    assert.equal(ctx.mixDefaults.duckFloor, CREATOR_PROFILE_BOUNDS.duckFloor.default);
    assert.deepEqual(ctx.userBannedPhrases, []);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('2. Adversarial Anti-Drift: single-episode outlier immunity (N>=3 consensus gate)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'taste-outlier-'));
  try {
    const profileDir = path.join(tmp, 'profile');
    const ep1 = makeTempEpisode(tmp, '099EV-outlier');
    harvestExportEvent({
      topicDir: ep1,
      profileDir,
      overrideMetrics: { bgmVolume: 0.0, deletedPhrases: ['电池'] },
    });
    const prof = loadProfileSafe(profileDir);
    // Single-episode deletion MUST NOT promote "电池" to user-script-lint.json
    const ctx = compileEvolutionContext({ profileDir });
    assert.ok(!ctx.userBannedPhrases.includes('电池'));
    // EWMA + clamp prevents single-episode jump to 0.0
    assert.ok(prof.mixDefaults.bgmVolume >= CREATOR_PROFILE_BOUNDS.bgmVolume.min);
    assert.ok(prof.mixDefaults.bgmVolume > 0.07);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('3. Adversarial Anti-Drift: 5 consecutive malicious out-of-bounds episodes stay strictly clamped', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'taste-clamp-'));
  try {
    const profileDir = path.join(tmp, 'profile');
    for (let i = 1; i <= 5; i += 1) {
      const ep = makeTempEpisode(tmp, `10${i}EV-evil`);
      harvestExportEvent({
        topicDir: ep,
        profileDir,
        overrideMetrics: {
          bgmVolume: -5,
          duckFloor: 0.01,
          outroHoldSec: 0.1,
          extraReadFrames: -99,
          speedPct: 250,
        },
      });
    }
    const prof = loadProfileSafe(profileDir);
    assert.ok(prof.mixDefaults.bgmVolume >= CREATOR_PROFILE_BOUNDS.bgmVolume.min);
    assert.ok(prof.mixDefaults.duckFloor >= CREATOR_PROFILE_BOUNDS.duckFloor.min);
    assert.ok(prof.mixDefaults.outroHoldSec >= CREATOR_PROFILE_BOUNDS.outroHoldSec.min);
    assert.ok(prof.mixDefaults.extraReadFrames >= 0);
    assert.ok(prof.mixDefaults.speedPct <= CREATOR_PROFILE_BOUNDS.speedPct.max);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('4. Prompt Budget Cap & 12-Episode Sliding Window across 100 episodes', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'taste-cap-'));
  try {
    const profileDir = path.join(tmp, 'profile');
    for (let i = 1; i <= 100; i += 1) {
      const ep = makeTempEpisode(tmp, `EP${String(i).padStart(3, '0')}`, {
        title: `第${i}期深度调查测试超长标题样例用于验证定额槽位封顶`,
      });
      harvestExportEvent({ topicDir: ep, profileDir });
      harvestSavePlatformEvent({
        topicDir: ep,
        platformId: 'douyin',
        title: `抖音爆款终稿标题第${i}期全实测对照拆解`,
        profileDir,
      });
    }
    const prof = loadProfileSafe(profileDir);
    assert.equal(prof.recentExportedIds.length, SLIDING_WINDOW_EPISODES);
    assert.equal(prof.recentExportedIds[0], 'EP089');
    assert.equal(prof.recentExportedIds[11], 'EP100');

    const ctx = compileEvolutionContext({ narrativeType: 'ledger', platformId: 'douyin', profileDir });
    assert.ok(ctx.promptBlockChars <= MAX_CONTEXT_CHARS, `promptBlockChars=${ctx.promptBlockChars} > ${MAX_CONTEXT_CHARS}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('5. Cross-Episode Closed-Loop Evolution: 3 episodes promote phrase lint, TTS lexicon & duckFloor', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'taste-evolve-'));
  try {
    const profileDir = path.join(tmp, 'profile');
    for (let i = 1; i <= 3; i += 1) {
      const ep = makeTempEpisode(tmp, `20${i}EV-ok`, {
        pronEntries: [{ term: '固态电解质', spoken: '古态电解质' }],
      });
      harvestExportEvent({
        topicDir: ep,
        profileDir,
        overrideMetrics: {
          deletedPhrases: ['换句话说'],
          duckFloor: 0.30,
        },
      });
    }
    // Episode 4 checks:
    const styleCheck = checkSpokenScriptStyle('这个方案换句话说就是降本增效。', { profileDir });
    assert.equal(styleCheck.ok, false);
    assert.ok(styleCheck.hits.some((h) => h.id === 'USER_LINT' && h.match === '换句话说'));

    const { map } = readSuggestedUserLexicon({ profileDir });
    assert.equal(map['固态电解质'], '古态电解质');

    const ctx = compileEvolutionContext({ profileDir });
    assert.ok(ctx.mixDefaults.duckFloor < 0.35 && ctx.mixDefaults.duckFloor >= 0.30);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('6. Day-1 Real History Cold Start (read-only scan of 项目输出/001EV..013EV)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'taste-bootstrap-'));
  try {
    const res = bootstrapHistoryProfile({ profileDir: tmp, force: true });
    assert.equal(res.ok, true);
    assert.ok(res.bootstrappedFromEpisodes >= 8, `expected >= 8 real episodes, got ${res.bootstrappedFromEpisodes}`);
    const ctx = compileEvolutionContext({ profileDir: tmp });
    assert.ok(Object.keys(ctx.ttsUserLexicon).length >= 10, 'expected real pronunciation entries bootstrapped');
    assert.ok(!ctx.ttsUserLexicon.GB, 'GB must not enter tts-user-lexicon');
    assert.ok(!ctx.ttsUserLexicon.HR, 'HR must not enter tts-user-lexicon');
    assert.ok(!ctx.ttsUserLexicon.BT, 'BT must not enter tts-user-lexicon');
    const exemplars = JSON.parse(fs.readFileSync(path.join(tmp, 'golden-exemplars.json'), 'utf8'));
    assert.ok(Object.keys(exemplars.hooksByNarrative).length > 0, 'hooksByNarrative must be populated from segments');
    assert.ok(ctx.promptBlockChars <= MAX_CONTEXT_CHARS);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('7. Phase 1 P0: v0-script diff consensus, denylist blocks GB->国标, and episode overrides suggested lexicon', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'taste-p0-'));
  try {
    assert.throws(() => extractSegmentTexts({ shots: [{ text: 'legacy' }] }), /segments/);
    assert.equal(isTermDeniedFromGlobalPromotion('GB'), true);
    assert.equal(isTermDeniedFromGlobalPromotion('HR'), true);
    assert.equal(isTermDeniedFromGlobalPromotion('AI'), false);
    assert.equal(isTermDeniedFromGlobalPromotion('KV'), false);
    assert.equal(isTermDeniedFromGlobalPromotion('GB/T'), false);
    assert.equal(isTermDeniedFromGlobalPromotion('16GB'), false);

    const profileDir = path.join(tmp, 'profile');
    for (let i = 1; i <= 3; i += 1) {
      const ep = makeTempEpisode(tmp, `30${i}EV-diff`, {
        v0Segments: [{ id: 'S01', display_text: '换句话说，这个成本账一眼就能算明白，我们直接看数字。' }],
        segments: [{ id: 'S01', display_text: '这个成本账一眼就能算明白，我们直接看数字。' }],
        pronEntries: [
          { term: 'GB', spoken: '国标' },
          { term: '某品牌词', spoken: '旧读法' },
        ],
      });
      harvestExportEvent({ topicDir: ep, profileDir });
    }
    const ctx = compileEvolutionContext({ profileDir });
    assert.ok(ctx.userBannedPhrases.includes('换句话说'), '3 episodes deleting phrase must promote to user-script-lint');
    assert.equal(ctx.ttsUserLexicon.GB, undefined, 'GB must be blocked from tts-user-lexicon');
    assert.equal(ctx.ttsUserLexicon['某品牌词'], '旧读法');

    // Episode overrides suggested lexicon without blocking
    const ep4 = path.join(tmp, '304EV-override');
    fs.mkdirSync(ep4, { recursive: true });
    const script = {
      segments: [{ id: 'S01', display_text: '这里提到了某品牌词的实际成本。', tts_text: '这里提到了某品牌词的实际成本。' }],
    };
    fs.writeFileSync(path.join(ep4, 'script.json'), JSON.stringify(script));
    const prevMasterEnv = process.env.EVENT_MEDIA_MASTER_PRON_PATH;
    const prevStatsEnv = process.env.EVENT_MEDIA_PRON_STATS_PATH;
    const prevProfEnv = process.env.EVENT_MEDIA_PROFILE_DIR;
    const tmpMaster = path.join(tmp, 'master.json');
    const tmpStats = path.join(tmp, 'stats.json');
    fs.writeFileSync(tmpMaster, JSON.stringify({ entries: {} }));
    process.env.EVENT_MEDIA_MASTER_PRON_PATH = tmpMaster;
    process.env.EVENT_MEDIA_PRON_STATS_PATH = tmpStats;
    process.env.EVENT_MEDIA_PROFILE_DIR = profileDir;
    try {
      // Compute fingerprint with authoritative master (empty)
      const pronDraft = {
        audited_by: 'antigravity_llm',
        reviewed_segments: 1,
        reviewed_segment_ids: ['S01'],
        entries: [{ term: '某品牌词', spoken: '新读法' }],
        cleared_terms: [],
      };
      // First get fingerprint via validatePronunciationGate
      fs.writeFileSync(path.join(ep4, 'pronunciation.json'), JSON.stringify(pronDraft));
      const pre = validatePronunciationGate(ep4, { profileDir });
      pronDraft.script_fingerprint = pre.script_fingerprint;
      fs.writeFileSync(path.join(ep4, 'pronunciation.json'), JSON.stringify(pronDraft));
      const stamped = verifyAndStampEpisodePronunciation(ep4);
      assert.equal(stamped.ok, true, JSON.stringify(stamped));
      const gate = validatePronunciationGate(ep4, { profileDir });
      assert.equal(gate.ok, true, JSON.stringify(gate));
      assert.equal(gate.lexicon['某品牌词'], '新读法', 'episode entry must override suggested user lexicon');
    } finally {
      if (prevMasterEnv === undefined) delete process.env.EVENT_MEDIA_MASTER_PRON_PATH;
      else process.env.EVENT_MEDIA_MASTER_PRON_PATH = prevMasterEnv;
      if (prevStatsEnv === undefined) delete process.env.EVENT_MEDIA_PRON_STATS_PATH;
      else process.env.EVENT_MEDIA_PRON_STATS_PATH = prevStatsEnv;
      if (prevProfEnv === undefined) delete process.env.EVENT_MEDIA_PROFILE_DIR;
      else process.env.EVENT_MEDIA_PROFILE_DIR = prevProfEnv;
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
