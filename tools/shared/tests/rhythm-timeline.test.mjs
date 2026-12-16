import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildSubtitleCuesForShot } from '../../narration/subtitle-splitter.mjs';
import { prepareNarration } from '../../narration/prepare.mjs';
import {
  buildTopicCueMap,
  extractShotAliases,
  extractShotPauses,
  extractShotWordTimeline,
  findCueFrameInTimeline,
} from '../../cue-sync/build-cues.mjs';
import { computeScriptAudioFingerprint, sha256Json } from '../../doubao-tts/pronunciation-files.mjs';
import { readAuthoritativeMaster } from '../../doubao-tts/pronunciation-guard.mjs';
import {
  checkScriptListenability,
  resolveEffectiveSegmentGapSec,
  resolveScriptDurationTier,
} from '../investigation-rules.mjs';

function makeSilentWav48k(durationSec) {
  const sr = 48000;
  const numSamples = Math.round(sr * durationSec);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function computeDuckGain(frame, voiceover, fps = 30, floor = 0.45) {
  const total = Math.max(frame + 1, ...voiceover.map((v) => v.from + v.duration));
  const env = new Float32Array(total);
  for (const clip of voiceover) {
    for (let i = 0; i < clip.duration; i++) {
      const idx = clip.from + i;
      if (idx >= 0 && idx < total) {
        env[idx] = Math.max(env[idx], clip.voiceLevels?.[i] ?? 0);
      }
    }
  }
  const attack = 1 - Math.exp(-1 / (fps * 0.06));
  const release = 1 - Math.exp(-1 / (fps * 0.65));
  let gain = 1;
  for (let f = 0; f <= frame; f++) {
    const level = env[f] || 0;
    const target = level > 0.02 ? Math.max(floor, 1 - (level - 0.02) * 3.5) : 1;
    gain += (target - gain) * (target < gain ? attack : release);
  }
  return gain;
}

test('P2: subtitle-splitter hides previous caption 200ms after tail on >=650ms intra-shot pause and honors spoken_rewrites', () => {
  const alignment = {
    shot_id: 'S01',
    start_s: 0.0,
    duration_s: 6.0,
    display_text: '答案很残酷。实测功耗 15W/cm²，延迟 < 2.4ms。',
    spoken_text: '答案很残酷。实测功耗每平方厘米十五瓦，延迟不到二点四毫秒。',
    spoken_rewrites: [
      { display_span: [11, 17], display_token: '15W/cm²', spoken_span: [10, 18], spoken_token: '每平方厘米十五瓦' },
      { display_span: [20, 27], display_token: '< 2.4ms', spoken_span: [21, 28], spoken_token: '不到二点四毫秒' },
    ],
    words: [
      { word: '答案', start_s: 0.0, end_s: 0.4 },
      { word: '很残酷', start_s: 0.4, end_s: 0.9 },
      // 1.65s 重锤停顿：0.9s -> 2.55s
      { word: '实测功耗', start_s: 2.55, end_s: 3.1 },
      { word: '每平方厘米十五瓦', start_s: 3.1, end_s: 4.1 },
      { word: '延迟', start_s: 4.3, end_s: 4.6 },
      { word: '不到二点四毫秒', start_s: 4.6, end_s: 5.8 },
    ],
  };

  const cues = buildSubtitleCuesForShot({
    alignment,
    startFrame: 0,
    durationFrames: 180,
    fps: 30,
  });

  assert.equal(cues.length, 3);
  // 第一句尾音在 0.9s = 27f，后延 200ms (6f) -> 33f 收隐；第二句在 2.55s = 76.5f 起显
  assert.ok(cues[0].end_frame <= 34, `first cue should hide during 1.65s beat, got end_frame=${cues[0].end_frame}`);
  assert.ok(cues[1].start_frame >= 74, `second cue should start at 2.55s, got start_frame=${cues[1].start_frame}`);
  // 确认 35f..73f 静音重锤区间完全真空无字幕
  const inSilence = cues.filter((c) => c.start_frame <= 55 && c.end_frame > 55);
  assert.equal(inSilence.length, 0, 'silence beat window must have zero captions');

  // 确认 build-cues 经 spoken_rewrites 精准命中 15W/cm² 与 < 2.4ms
  const timeline = extractShotWordTimeline(alignment, 30, 0);
  const aliases = extractShotAliases(alignment);
  const f1 = findCueFrameInTimeline(timeline, '15W/cm²', { aliases, lead: 0 });
  const f2 = findCueFrameInTimeline(timeline, '< 2.4ms', { aliases, lead: 0 });
  assert.equal(f1, Math.round(3.1 * 30));
  assert.equal(f2, Math.round(4.6 * 30));
});

test('P2: hold_after_s extends previous shot window cleanly with zero captions, BGM duck >= 0.90, and cueMap CUE_PAUSES/holdWindow', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'p2-hold-'));
  try {
    const epDir = path.join(tmpRoot, '文案');
    const cacheDir = path.join(epDir, 'cache');
    const audioDir = path.join(cacheDir, 'audio');
    const filmSrc = path.join(tmpRoot, '工程', 'src');
    fs.mkdirSync(audioDir, { recursive: true });
    fs.mkdirSync(filmSrc, { recursive: true });

    const script = {
      schema_version: 2,
      durationTier: 'T3',
      segments: [
        {
          id: 'S01',
          altitude: 'concrete',
          hold_after_s: 4.0,
          fact_ids: [],
          fact_exempt: 'hook',
          display_text: '先看第一现场，价格直接涨了一倍。',
          tts_text: '先看第一现场，价格直接涨了一倍。',
        },
        {
          id: 'S02',
          altitude: 'concrete',
          fact_ids: ['F01'],
          display_text: '再翻开上游账单，毛利全被吃干。',
          tts_text: '再翻开上游账单，毛利全被吃干。',
        },
      ],
    };
    fs.writeFileSync(path.join(epDir, 'script.json'), JSON.stringify(script, null, 2));

    const { map: masterMap } = readAuthoritativeMaster();
    const fp = computeScriptAudioFingerprint(script, masterMap);
    const pron = {
      audited_by: 'codex',
      verified_before_tts: true,
      reviewed_segments: 2,
      reviewed_segment_ids: ['S01', 'S02'],
      script_fingerprint: fp.fingerprint,
      episode_lexicon_hash: sha256Json({}),
      entries: [],
      cleared_terms: [],
    };
    fs.writeFileSync(path.join(epDir, 'pronunciation.json'), JSON.stringify(pron, null, 2));

    const wav1 = path.join(audioDir, 'S01.wav');
    const wav2 = path.join(audioDir, 'S02.wav');
    fs.writeFileSync(wav1, makeSilentWav48k(3.0));
    fs.writeFileSync(wav2, makeSilentWav48k(3.0));

    // S01: 0.0 -> 3.0s, hold_after_s = 4.0s
    // S02: gap_before_s = 0.5s + hold_before_s = 4.0s -> start_s = 7.5s, duration = 3.0s
    const al1 = {
      shot_id: 'S01',
      display_text: script.segments[0].display_text,
      spoken_text: script.segments[0].tts_text,
      start_sample: 0,
      sample_rate: 24000,
      start_s: 0.0,
      duration_s: 3.0,
      end_s: 3.0,
      gap_before_s: 0.0,
      hold_before_s: 0.0,
      hold_after_s: 4.0,
      timing_source: 'service_word_alignment',
      pauses: [{ kind: 'beat', start_s: 1.2, end_s: 2.6, duration_ms: 1400 }],
      voice_levels_30fps: new Array(90).fill(0.25),
      words: [
        { word: '先看第一现场', start_s: 0.0, end_s: 1.2 },
        { word: '价格直接涨了一倍', start_s: 2.6, end_s: 3.0 },
      ],
    };
    const al2 = {
      shot_id: 'S02',
      display_text: script.segments[1].display_text,
      spoken_text: script.segments[1].tts_text,
      start_sample: Math.round(7.5 * 24000),
      sample_rate: 24000,
      start_s: 7.5,
      duration_s: 3.0,
      end_s: 10.5,
      gap_before_s: 0.5,
      hold_before_s: 4.0,
      hold_after_s: 0.0,
      timing_source: 'service_word_alignment',
      voice_levels_30fps: new Array(90).fill(0.25),
      words: [
        { word: '再翻开上游账单', start_s: 7.5, end_s: 9.0 },
        { word: '毛利全被吃干', start_s: 9.0, end_s: 10.5 },
      ],
    };
    const al1Path = path.join(cacheDir, 'alignment_S01.json');
    const al2Path = path.join(cacheDir, 'alignment_S02.json');
    fs.writeFileSync(al1Path, JSON.stringify(al1, null, 2));
    fs.writeFileSync(al2Path, JSON.stringify(al2, null, 2));

    const ready = {
      scriptFingerprint: fp.fingerprint,
      lexiconHash: pron.episode_lexicon_hash,
      segments: [
        { id: 'S01', wavHash: sha256File(wav1), alignmentHash: sha256File(al1Path) },
        { id: 'S02', wavHash: sha256File(wav2), alignmentHash: sha256File(al2Path) },
      ],
    };
    fs.writeFileSync(path.join(cacheDir, 'narration-ready.json'), JSON.stringify(ready, null, 2));

    const plan = prepareNarration(epDir, path.join(tmpRoot, '工程'), 30, cacheDir, { outroHoldSec: 2.0 });
    assert.equal(plan.shots.length, 2);
    // S01: from=0, voice 90f + hold 120f = 210f
    assert.equal(plan.shots[0].from, 0);
    assert.equal(plan.shots[0].duration, 210);
    assert.equal(plan.shots[0].holdAfterFrames, 120);
    // S02: from=210 (无缝拼接！), gap 15f + voice 90f + outro 60f = 165f
    assert.equal(plan.shots[1].from, 210);
    assert.equal(plan.shots[1].duration, 165);
    assert.equal(plan.shots[0].from + plan.shots[0].duration, plan.shots[1].from);
    assert.equal(plan.shots[1].from + plan.shots[1].duration, plan.total);

    // hold_after_s 窗口 [90f..210f) 零字幕
    const capsInHold = plan.captions.filter((c) => c.from < 210 && c.from + c.duration > 90);
    assert.equal(capsInHold.length, 0, 'hold_after_s window must contain zero captions');

    // hold_after_s 窗口中点（150f = 语音结束后 2.0s）BGM 侧链回升 >= 0.90
    const midGain = computeDuckGain(150, plan.voiceover, 30, 0.45);
    assert.ok(midGain >= 0.9, `expected BGM duck gain >= 0.90 at hold midpoint, got ${midGain.toFixed(3)}`);

    // buildTopicCueMap 编译 CUE_PAUSES / beatWindow / holdWindow
    const cueRes = buildTopicCueMap(tmpRoot, { fps: 30 });
    const cueTs = fs.readFileSync(cueRes.outPath, 'utf8');
    assert.match(cueTs, /export const CUE_PAUSES/);
    assert.match(cueTs, /export function beatWindow/);
    assert.match(cueTs, /export function holdWindow/);
    assert.equal(cueRes.pausesMap.S01.length, 2);
    assert.equal(cueRes.pausesMap.S01[0].kind, 'beat');
    assert.equal(cueRes.pausesMap.S01[1].kind, 'hold');
    assert.equal(cueRes.pausesMap.S01[1].from, 90);
    assert.equal(cueRes.pausesMap.S01[1].to, 210);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('P3: 3-tier gap resolution, snake_case duration_tier, 0.65s ducking recovery on 0.9s chapter gap, and pacing lint hints', () => {
  assert.equal(resolveScriptDurationTier({ duration_tier: 't3' }), 'T3');
  assert.equal(resolveScriptDurationTier({ durationTier: 'T2' }), 'T2');
  assert.equal(resolveEffectiveSegmentGapSec({ index: 0, explicitGapBeforeS: 0.5, prevActId: '', curActId: 'CH01' }), 0);
  assert.equal(resolveEffectiveSegmentGapSec({ index: 1, explicitGapBeforeS: null, prevActId: 'CH01', curActId: 'CH01' }), 0.5);
  assert.equal(resolveEffectiveSegmentGapSec({ index: 2, explicitGapBeforeS: 0.5, prevActId: 'CH01', curActId: 'CH02' }), 0.9);
  assert.equal(resolveEffectiveSegmentGapSec({ index: 2, explicitGapBeforeS: 0.25, prevActId: 'CH01', curActId: 'CH02' }), 0.25);

  // 0.9s (27 frames @ 30fps) 跨幕切章间隔结束时，0.65s 侧链释放曲线应回升至 >= 0.85
  const voice = [{ from: 0, duration: 90, voiceLevels: new Array(90).fill(0.3) }];
  const gainAtChapterGapEnd = computeDuckGain(90 + 27, voice, 30, 0.45);
  assert.ok(gainAtChapterGapEnd >= 0.85, `expected >= 0.85 BGM recovery across 0.9s chapter gap, got ${gainAtChapterGapEnd.toFixed(3)}`);

  const lintRes = checkScriptListenability({
    schema_version: 2,
    duration_tier: 'T3',
    segments: [
      {
        id: 'S01',
        actId: 'CH01',
        altitude: 'concrete',
        fact_ids: ['F01'],
        display_text: '北欧111,999名儿童追踪显示，国内现患达168,077人，负担，真不轻。',
        tts_text: '北欧111,999名儿童追踪显示，国内现患达168,077人，负担，[beat=1300ms] 真不轻。',
      },
    ],
  });
  assert.equal(lintRes.metrics.durationTier, 'T3');
  assert.ok(lintRes.warnings.some((w) => w.includes('CONTROL_TAG_COMMA_BEAT')));
  assert.ok(lintRes.warnings.some((w) => w.includes('LS15_EXACT_LARGE_NUMBER')));
});
