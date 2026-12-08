import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractShotWordTimeline,
  findCueFrameInTimeline,
  normalizeCueToken,
  renderCueMapTs,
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

  // 单词匹配（默认提前 3 帧）
  assert.equal(findCueFrameInTimeline(timeline, '409'), 37);
  // 跨字短语匹配（第 1 次与第 2 次）
  assert.equal(findCueFrameInTimeline(timeline, '儿童款', { nth: 1, lead: 2 }), 8);
  assert.equal(findCueFrameInTimeline(timeline, '儿童款', { nth: 2, lead: 2 }), 88);
  // 带千分位逗号查询自动命中无逗号词元
  assert.equal(findCueFrameInTimeline(timeline, '3,464', { lead: 3 }), 117);
  // 多候选查询
  assert.equal(findCueFrameInTimeline(timeline, ['不存在', '含钠'], { lead: 0 }), 30);
  // 兜底帧
  assert.equal(findCueFrameInTimeline(timeline, '完全没有', { fallback: 66 }), 66);
});

test('4. renderCueMapTs 输出合法且包含 cue / cueRange 导出的 TypeScript 模块', () => {
  const ts = renderCueMapTs({ fps: 30, shotsMap: { S01: [{ w: '36', f: 100, e: 112 }] } });
  assert.ok(ts.includes('export function cue('));
  assert.ok(ts.includes('export function cueRange('));
  assert.ok(ts.includes('export const CUE_FPS = 30;'));
});
