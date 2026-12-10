import { describe, it, expect } from 'vitest';
import {
  clampHighlightTiming,
  computeLoopSchedule,
  computeSourceCreditLayout,
  estimateVisualTextWidth,
} from '../subshotMetrics';

describe('computeSourceCreditLayout', () => {
  it('keeps baseFontSize=20 for concise source credits well under 750px', () => {
    const res = computeSourceCreditLayout({
      source: 'Frontiers in Nutrition',
      date: '2022',
      tag: '一手论文',
    });
    expect(res.fontSize).toBe(20);
    expect(res.isShrunk).toBe(false);
    expect(res.overflows).toBe(false);
    expect(res.estimatedWidth).toBeLessThan(750);
  });

  it('smoothly shrinks fontSize down to 17..19.5px near 750px..780px to avoid truncating the year', () => {
    const res = computeSourceCreditLayout({
      source: '国家市场监督管理总局 · GB/T 48093.1 固态电池技术规范',
      date: '2026-12',
      tag: '国家标准',
    });
    expect(res.isShrunk).toBe(true);
    expect(res.fontSize).toBeGreaterThanOrEqual(17);
    expect(res.fontSize).toBeLessThan(20);
    expect(res.overflows).toBe(false);
    expect(res.estimatedWidth).toBeLessThanOrEqual(780);
  });

  it('flags overflows=true when text still exceeds 780px even at 17px minFontSize', () => {
    const res = computeSourceCreditLayout({
      source: '这是一段极长极长故意堆砌了大量机构全称与副标题导致即使缩到十七号字也必定超过七百八十像素上限的违规来源标注文本',
      date: '2026-12-09',
      tag: '官方长文通报',
    });
    expect(res.fontSize).toBe(17);
    expect(res.overflows).toBe(true);
    expect(res.estimatedWidth).toBeGreaterThan(780);
  });

  it('estimates CJK wider than ASCII digits', () => {
    expect(estimateVisualTextWidth('固态电池', 20)).toBeGreaterThan(estimateVisualTextWidth('2027', 20));
  });
});

describe('computeLoopSchedule', () => {
  it('subtracts startFrom from clipDurationInFrames so passes never hit EOF early', () => {
    // 5s clip (150f) trimmed by startFrom=30f -> playable=120f; xfade=12f -> step=108f
    const res = computeLoopSchedule({
      clipDurationInFrames: 150,
      startFrom: 30,
      crossfadeInFrames: 12,
      targetDurationInFrames: 270,
    });
    expect(res.canLoop).toBe(true);
    expect(res.playableFrames).toBe(120);
    expect(res.step).toBe(108);
    expect(res.passes.length).toBe(3); // 3 * 108 = 324 >= 270
    expect(res.passes[0]).toEqual({
      index: 0,
      from: 0,
      durationInFrames: 120,
      fadeIn: 0,
      fadeOut: 12,
      step: 108,
    });
    expect(res.passes[1].from).toBe(108);
    expect(res.passes[1].fadeIn).toBe(12);
  });

  it('disables loop safely when startFrom consumes the clip or step < crossfade', () => {
    const res = computeLoopSchedule({
      clipDurationInFrames: 40,
      startFrom: 35,
      crossfadeInFrames: 12,
      targetDurationInFrames: 180,
    });
    expect(res.canLoop).toBe(false);
    expect(res.passes).toEqual([]);
  });
});

describe('clampHighlightTiming', () => {
  it('clamps late highlight sweep so >=16f clear reading remains before shot end', () => {
    // 240f shot, strokeDur=24f, minTail=16f -> max allowed start is 240 - 24 - 16 = 200f
    const late = clampHighlightTiming({ at: 228, strokeDur: 24, shotDuration: 240, minTailReadFrames: 16 });
    expect(late.at).toBe(200);
    expect(late.dur).toBe(24);

    const early = clampHighlightTiming({ at: 45, strokeDur: 24, shotDuration: 240, minTailReadFrames: 16 });
    expect(early.at).toBe(45);
  });
});
