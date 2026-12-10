import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSubtitleCuesForShot, cleanTtsPauseMarks, splitTextByPunctuationRule } from '../subtitle-splitter.mjs';
import { CAPTION_SCHEMA, computeNarrationDuckGain, validateShotPartition, withNarration } from '../workbench-adapter.ts';
import { buildDuckingGain } from '../../../workbench/src/preview/ducking.ts';

test('ordinal commas like 第一，天上不会掉馅饼 are preserved while quantifier pause commas are stripped', () => {
  assert.equal(cleanTtsPauseMarks('第一，天上不会掉馅饼。'), '第一，天上不会掉馅饼。');
  assert.equal(cleanTtsPauseMarks('第二，人人都能上手。'), '第二，人人都能上手。');
  assert.equal(cleanTtsPauseMarks('第三，时间成本极低。'), '第三，时间成本极低。');
  assert.equal(cleanTtsPauseMarks('第四，次日生效。'), '第四，次日生效。');
  assert.equal(cleanTtsPauseMarks('融资300，万美元[break=500ms]|正式上线'), '融资300万美元正式上线');
});

test('voice timing uses project FPS, displays original hotwords and never crosses the audio window', () => {
  const alignment = {
    display_text: '单于带队来到现场，随后开始正式测试。',
    lexicon_hits: [{ src: '单于', spoken: '蝉鱼' }],
    words: Array.from('蝉鱼带队来到现场随后开始正式测试', (word, i) => ({
      word, start_s: 2 + i / 10, end_s: 2 + (i + 1) / 10,
      start_frame: 120 + i * 6, end_frame: 120 + (i + 1) * 6,
    })),
  };
  for (const fps of [24, 30, 60]) {
    const captions = buildSubtitleCuesForShot({ alignment, fps, startFrame: 2 * fps,
      durationFrames: 2 * fps, maxChars: 10 });
    assert.equal(captions.length, 2);
    assert.match(captions[0].text, /单于/);
    assert.doesNotMatch(captions[0].text, /蝉鱼/);
    assert.equal(captions[0].end_frame, Math.round(2.8 * fps));
    assert.equal(captions[1].start_frame, captions[0].end_frame);
    assert.equal(captions[1].end_frame, 4 * fps);
  }
});

test('manifest preserves locked shots, rejects drift or duplicate narration, and uses one ducking curve', () => {
  const shot = { id: 'S01', from: 0, duration: 90 };
  const voice = { from: 10, duration: 30, src: 'narration/check.wav', volume: 1, label: 'S01',
    voiceLevels: Array(30).fill(0.45) };
  const Original = () => null;
  const film = { fps: 30, total: 90, shots: [shot], order: ['transitions'], original: Original };
  const plan = { fps: 30, total: 90, shots: [shot], voiceover: [voice],
    captions: [{ id: 'narration-S01-10', from: 10, duration: 30, text: '单于' }] };
  const manifest = withNarration(film, plan, () => null);
  assert.deepEqual(manifest.shots, [shot]);
  assert.deepEqual(manifest.order, ['transitions', 'captions']);
  assert.equal(manifest.original, Original);
  assert.equal(manifest.captions[0].cardId, 'caption');
  assert.ok(Array.isArray(manifest.captions[0].schema));
  assert.ok(manifest.captions[0].schema.some((f) => f.key === 'text' && f.type === 'text'));
  assert.ok(manifest.narrationPlan);
  assert.throws(() => withNarration({ ...film, total: 91 }, plan, () => null), /起止帧/);
  assert.throws(() => withNarration(manifest, plan, () => null), /已有旁白/);
  const project = { fps: 30, tracks: [
    { clips: [{ ...voice, start: voice.from, audioRole: 'voiceover', inOffset: 0, speed: 1, props: { volume: 1 } }] },
    { clips: [{ audioRole: 'bgm' }] },
  ] };
  const curve = buildDuckingGain(project);
  assert.equal(curve(9), 1);
  assert.ok(curve(25) < 0.5 && curve(25) >= 0.44);
  assert.ok(curve(90) > 0.85);
  assert.equal(buildDuckingGain({ ...project, tracks: project.tracks.slice(1) })(25), 1);

  assert.equal(CAPTION_SCHEMA.find((f) => f.key === 'size')?.default, 46);
  assert.equal(CAPTION_SCHEMA.find((f) => f.key === 'bottom')?.default, 24);
  assert.ok(Math.abs(computeNarrationDuckGain(plan, 25) - curve(25)) < 1e-4);
  assert.ok(Math.abs(computeNarrationDuckGain(plan, 90) - curve(90)) < 1e-4);
});

test('withNarration unlocks 1:N sub-shot partition while blocking gaps, overlaps, cross-parent bleed, and bad IDs', () => {
  const plan = {
    fps: 30,
    total: 990,
    shots: [
      { id: 'S01', from: 0, duration: 330 },
      { id: 'S02', from: 330, duration: 660 },
    ],
    voiceover: [
      { from: 0, duration: 320, src: 'narration/S01.wav', volume: 1, label: 'S01', voiceLevels: [] },
      { from: 330, duration: 650, src: 'narration/S02.wav', volume: 1, label: 'S02', voiceLevels: [] },
    ],
    captions: [
      { id: 'cap-1', from: 0, duration: 150, text: '第一句' },
      { id: 'cap-2', from: 330, duration: 240, text: '第二句' },
    ],
  };

  // 1) Mixed 1:1 (S01) + 1:3 sub-shots (S02-A, S02-B, S02-C) seamlessly covering [0, 330) and [330, 990)
  const subShots = [
    { id: 'S01', from: 0, duration: 330 },
    { id: 'S02-A', parentId: 'S02', from: 330, duration: 150 },
    { id: 'S02-B', from: 480, duration: 270 },
    { id: 'S02-C', from: 750, duration: 240 },
  ];
  const manifest = withNarration({ fps: 30, total: 990, shots: subShots }, plan, () => null);
  assert.equal(manifest.shots.length, 4);
  assert.equal(manifest.voiceover.length, 2, '旁白轨必须保持 2 段整段连贯录音');

  // 2) Gap inside S02 (480 -> 482 leaves 2f black gap) -> rejected
  assert.throws(
    () =>
      withNarration(
        {
          fps: 30,
          total: 990,
          shots: [
            { id: 'S01', from: 0, duration: 330 },
            { id: 'S02-A', from: 330, duration: 150 },
            { id: 'S02-B', from: 482, duration: 508 },
          ],
        },
        plan,
        () => null,
      ),
    /缝隙或重叠/,
  );

  // 3) Sub-shot crossing parent boundary [330, 990) -> rejected
  const crossRes = validateShotPartition(
    [
      { id: 'S01-A', from: 0, duration: 200 },
      { id: 'S01-B', from: 200, duration: 200 }, // ends at 400 > 330
      { id: 'S02', from: 400, duration: 590 },
    ],
    plan.shots,
  );
  assert.equal(crossRes.ok, false);
  assert.match(crossRes.reason ?? '', /越过母分镜 S01/);

  // 4) Wrong prefix / missing parentId on multi-split -> rejected
  const wrongPrefix = validateShotPartition(
    [
      { id: 'S01', from: 0, duration: 330 },
      { id: 'S02-A', from: 330, duration: 330 },
      { id: 'S03-B', from: 660, duration: 330 },
    ],
    plan.shots,
  );
  assert.equal(wrongPrefix.ok, false);
  assert.match(wrongPrefix.reason ?? '', /S02-/);
});

test('splitTextByPunctuationRule never merges English+Chinese into >22 raw characters', () => {
  const mixed = 'OpenAI GPT-4o mini, Anthropic Claude 3.5 Sonnet, 评测对比结果正式发布。';
  const chunks = splitTextByPunctuationRule(mixed);
  assert.ok(chunks.length >= 2);
  for (const c of chunks) {
    assert.ok(Array.from(c).length <= 22, `Chunk exceeded 22 raw chars: "${c}" (${Array.from(c).length})`);
  }
});
