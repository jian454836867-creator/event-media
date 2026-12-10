import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  buildTopicCueMap,
  createScopedTimelineCue,
  extractShotAliases,
  extractShotWordTimeline,
  findCueFrameInTimeline,
  findCueRangeInTimeline,
  normalizeCueToken,
  renderCueMapTs,
  splitTimelineByCues,
} from '../build-cues.mjs';

test('1. normalizeCueToken 统一去掉千分位逗号、空格与中英文标点', () => {
  assert.equal(normalizeCueToken('3,464 款'), '3464款');
  assert.equal(normalizeCueToken('GB/T 18186-2025'), 'gb/t181862025');
  assert.equal(normalizeCueToken('“钠”'), '钠');
});

test('2. extractShotWordTimeline 按目标 fps 与旁白停顿偏移准确换算本地帧', () => {
  const timeline = extractShotWordTimeline(
    {
      start_s: 10.0,
      words: [
        { word: '先', start_s: 10.0, end_s: 10.1 },
        { word: '，', start_s: 10.1, end_s: 10.15 },
        { word: '409', start_s: 12.0, end_s: 12.6 },
        { word: '毫', start_s: 12.6, end_s: 12.8 },
        { word: '克', start_s: 12.8, end_s: 13.0 },
      ],
    },
    30,
    9, // 0.3s gap_before_s @ 30fps
  );
  assert.equal(timeline.length, 4, '标点应被过滤');
  assert.deepEqual(timeline[0], { w: '先', f: 9, e: 12 });
  assert.deepEqual(timeline[1], { w: '409', f: 69, e: 87 });
});

test('3. findCueFrameInTimeline 支持单词、跨字短语、第 N 次出现、多候选与兜底帧', () => {
  const timeline = [
    { w: '儿', f: 10, e: 14 },
    { w: '童', f: 14, e: 18 },
    { w: '款', f: 18, e: 22 },
    { w: '含', f: 30, e: 34 },
    { w: '钠', f: 34, e: 38 },
    { w: '409', f: 40, e: 55 },
    { w: '儿', f: 90, e: 94 },
    { w: '童', f: 94, e: 98 },
    { w: '款', f: 98, e: 102 },
    { w: '3464', f: 120, e: 145 },
  ];

  assert.equal(findCueFrameInTimeline(timeline, '409'), 37);
  assert.equal(findCueFrameInTimeline(timeline, '儿童款', { nth: 1, lead: 2 }), 8);
  assert.equal(findCueFrameInTimeline(timeline, '儿童款', { nth: 2, lead: 2 }), 88);
  assert.equal(findCueFrameInTimeline(timeline, '3,464', { lead: 3 }), 117);
  assert.equal(findCueFrameInTimeline(timeline, ['不存在', '含钠'], { lead: 0 }), 30);
  assert.equal(findCueFrameInTimeline(timeline, '完全没有', { fallback: 66 }), 66);
});

test('4. renderCueMapTs 输出合法且包含 cue / cueRange / splitShotByCues / scopedCue 导出的 TypeScript 模块', () => {
  const ts = renderCueMapTs({ fps: 30, shotsMap: { S01: [{ w: '36', f: 100, e: 112 }] } });
  assert.ok(ts.includes('export function cue('));
  assert.ok(ts.includes('export function cueRange('));
  assert.ok(ts.includes('export function splitShotByCues('));
  assert.ok(ts.includes('export function scopedCue('));
  assert.ok(ts.includes('export const CUE_FPS = 30;'));
});

test('5. 融合 number_alignments / lexicon_hits、cueRange 顺向搜索与按 shotId 匹配 voiceover 偏移', () => {
  const alignment = {
    shot_id: 'S02',
    start_s: 0,
    number_alignments: [{ source_token: '409', spoken_token: '四百零九' }],
    lexicon_hits: [{ src: '单于', spoken: '蝉鱼' }],
    words: [
      { word: '但', start_s: 0.0, end_s: 0.2 },
      { word: '蝉', start_s: 1.0, end_s: 1.2 },
      { word: '鱼', start_s: 1.2, end_s: 1.4 },
      { word: '四', start_s: 2.0, end_s: 2.2 },
      { word: '百', start_s: 2.2, end_s: 2.4 },
      { word: '零', start_s: 2.4, end_s: 2.6 },
      { word: '九', start_s: 2.6, end_s: 2.8 },
      { word: '但', start_s: 4.0, end_s: 4.2 },
    ],
  };
  const timeline = extractShotWordTimeline(alignment, 30, 0);
  const aliases = extractShotAliases(alignment);
  assert.equal(findCueFrameInTimeline(timeline, '单于', { lead: 0, aliases }), 30);
  assert.equal(findCueFrameInTimeline(timeline, '409', { lead: 0, aliases }), 60);

  const rng = findCueRangeInTimeline(timeline, '409', '但', { lead: 0, aliases });
  assert.deepEqual(rng, { from: 60, to: 120 });

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-cue-'));
  try {
    fs.mkdirSync(path.join(tmp, '文案', 'cache'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '工程', 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, '工程', 'src', 'narration.generated.json'),
      JSON.stringify({
        fps: 30,
        shots: [
          { id: 'S01', from: 0, duration: 90 },
          { id: 'S02', from: 90, duration: 180 },
        ],
        voiceover: [{ label: 'S02', from: 105, duration: 150, src: 'audio/narration/S02.wav' }],
      }),
    );
    fs.writeFileSync(path.join(tmp, '文案', 'cache', 'alignment_S02.json'), JSON.stringify(alignment));
    const res = buildTopicCueMap(tmp);
    assert.equal(res.shotsMap.S02[0].f, 15);
    assert.ok(res.aliasesMap.S02.length === 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('6. splitShotByCues 自动吸附句间停顿气口帧 + scopedCue 精确扣除 localOffset 并在生成的 cueMap.ts 中闭环运行', async () => {
  // 模拟 S04 (22s = 660f, parentFrom = 1000) 三段台词：
  // 句 1 结束在 144f；气口停顿 [144, 151)；句 2 从 "算笔账" (151f) 起音，内含 "756Wh"(210f) -> "821Wh"(283f)，句尾 412f；
  // 气口停顿 [412, 421)；句 3 从 "官方通报" (421f) 起音，内含 "2027"(495f)
  const timeline = [
    { w: '展', f: 6, e: 12 },
    { w: '台', f: 12, e: 18 },
    { w: '实', f: 18, e: 24 },
    { w: '车', f: 136, e: 144 },
    // --- 停顿气口 [144, 151) ---
    { w: '算', f: 151, e: 156 },
    { w: '笔', f: 156, e: 161 },
    { w: '账', f: 161, e: 168 },
    { w: '756Wh', f: 210, e: 234 },
    { w: '涨', f: 240, e: 248 },
    { w: '到', f: 248, e: 255 },
    { w: '821Wh', f: 283, e: 310 },
    { w: '实', f: 398, e: 405 },
    { w: '测', f: 405, e: 412 },
    // --- 停顿气口 [412, 421) ---
    { w: '官', f: 421, e: 427 },
    { w: '方', f: 427, e: 433 },
    { w: '通', f: 433, e: 439 },
    { w: '报', f: 439, e: 446 },
    { w: '2027', f: 495, e: 520 },
  ];

  const subs = splitTimelineByCues(timeline, [], 'S04', 1000, 660, [
    { id: 'A' },
    { id: 'S04-B', atQuery: '算笔账' },
    { id: 'C', atQuery: '官方通报' },
  ]);

  assert.equal(subs.length, 3);
  // 气口 1：max(144, 151 - 1) = 150f（绝不切掉 144f 前句尾音，也在 151f 起音前 1f 干净换镜）
  // 气口 2：max(412, 421 - 1) = 420f
  assert.deepEqual(subs, [
    { id: 'S04-A', parentId: 'S04', from: 1000, duration: 150, localOffset: 0 },
    { id: 'S04-B', parentId: 'S04', from: 1150, duration: 270, localOffset: 150 },
    { id: 'S04-C', parentId: 'S04', from: 1420, duration: 240, localOffset: 420 },
  ]);

  // 验证 scopedCue 本地帧减法与同名重复词窗口锁定（"实" 在 A 段 18f 和 B 段 398f 各出现一次）
  const cueB = createScopedTimelineCue(timeline, [], subs[1].localOffset, subs[1].duration);
  // 821Wh 母分镜 f=283, lead=3 -> 280; 减去 localOffset=150 -> 本地 130f
  assert.equal(cueB('821Wh'), 130);
  // "实" 在 B 段窗口内命中 398f (lead=3 -> 395 - 150 = 245)，不会误命中 A 段 18f
  assert.equal(cueB('实'), 245);
  assert.deepEqual(cueB.range('756Wh', '821Wh', { lead: 0 }), { from: 60, to: 133 });

  // 动态加载生成的 TypeScript cueMap.ts（Node 22 原生 strip-types）验证生成代码与纯函数 100% 一致
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-cuemap-ts-'));
  try {
    const tsFile = path.join(tmp, 'cueMap.ts');
    fs.writeFileSync(tsFile, renderCueMapTs({ fps: 30, shotsMap: { S04: timeline } }), 'utf8');
    const mod = await import(pathToFileURL(tsFile).href);
    const genSubs = mod.splitShotByCues('S04', 1000, 660, [
      { id: 'A' },
      { id: 'B', atQuery: '算笔账' },
      { id: 'C', atQuery: '官方通报' },
    ]);
    assert.deepEqual(genSubs, subs);
    const genCueB = mod.scopedCue('S04', genSubs[1].localOffset, genSubs[1].duration);
    assert.equal(genCueB('821Wh'), 130);
    assert.equal(genCueB('实'), 245);
    assert.deepEqual(genCueB.range('756Wh', '821Wh', { lead: 0 }), { from: 60, to: 133 });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('7. splitTimelineByCues 无 atQuery 或未命中时在 ±1.5s 窗口内自动吸附最长静音停顿气口', () => {
  const timeline = [
    { w: '先', f: 0, e: 10 },
    { w: '看', f: 11, e: 20 },
    { w: '现', f: 21, e: 30 },
    { w: '场', f: 31, e: 140 },
    // 140..158 存在 18 帧句间停顿气口（偏离等分点 150 仅 7 帧）
    { w: '接', f: 158, e: 170 },
    { w: '着', f: 171, e: 185 },
    { w: '拆', f: 186, e: 240 },
    { w: '账', f: 241, e: 295 },
  ];
  const subs = splitTimelineByCues(timeline, [], 'S05', 0, 300, [{ id: 'A' }, { id: 'B' }], { fps: 30 });
  // 目标等分点 150 附近最长停顿在 140..158，气口前置 1f 应精准落在 157（绝不劈在 150）
  assert.equal(subs[0].duration, 157);
  assert.equal(subs[1].from, 157);
  assert.equal(subs[1].duration, 143);
});
