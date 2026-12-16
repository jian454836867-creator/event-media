import { describe, it, expect } from 'vitest';
import {
  analyzeEvidenceFocusSpan,
  clampHighlightTiming,
  computeLoopSchedule,
  computeSourceCreditLayout,
  estimateVisualTextWidth,
  findKeyframeSegment,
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

describe('findKeyframeSegment', () => {
  it('handles single key and out-of-range frames identically to linear clamp', () => {
    const single = [{ frame: 10, v: 1 }];
    expect(findKeyframeSegment(single, 0)).toEqual([single[0], single[0]]);
    expect(findKeyframeSegment(single, 50)).toEqual([single[0], single[0]]);

    const shortKeys = [
      { frame: 10, v: 1 },
      { frame: 30, v: 2 },
      { frame: 60, v: 3 },
    ];
    expect(findKeyframeSegment(shortKeys, 5)).toEqual([shortKeys[0], shortKeys[0]]);
    expect(findKeyframeSegment(shortKeys, 10)).toEqual([shortKeys[0], shortKeys[0]]);
    expect(findKeyframeSegment(shortKeys, 20)).toEqual([shortKeys[0], shortKeys[1]]);
    expect(findKeyframeSegment(shortKeys, 30)).toEqual([shortKeys[0], shortKeys[1]]);
    expect(findKeyframeSegment(shortKeys, 45)).toEqual([shortKeys[1], shortKeys[2]]);
    expect(findKeyframeSegment(shortKeys, 99)).toEqual([shortKeys[2], shortKeys[2]]);
  });

  it('binary search path (>8 keys) matches linear scan for every frame', () => {
    const longKeys = Array.from({ length: 16 }, (_, i) => ({ frame: i * 15, idx: i }));
    for (let f = -5; f <= 240; f++) {
      const [a, b] = findKeyframeSegment(longKeys, f);
      if (f <= longKeys[0].frame) {
        expect(a.frame).toBe(0);
        expect(b.frame).toBe(0);
      } else if (f >= longKeys[longKeys.length - 1].frame) {
        expect(a.frame).toBe(225);
        expect(b.frame).toBe(225);
      } else {
        expect(f).toBeGreaterThanOrEqual(a.frame);
        expect(f).toBeLessThanOrEqual(b.frame);
        expect(b.idx - a.idx).toBe(1);
      }
    }
  });

  it('binary search matches linear scan exactly on >=12 keys with duplicate-frame jump cuts', () => {
    const keys = [
      { frame: 0, id: 'k0' },
      { frame: 20, id: 'k1' },
      { frame: 40, id: 'k2' },
      { frame: 60, id: 'k3-before' },
      { frame: 60, id: 'k4-jump' },
      { frame: 80, id: 'k5' },
      { frame: 100, id: 'k6-a' },
      { frame: 100, id: 'k7-b' },
      { frame: 100, id: 'k8-c' },
      { frame: 130, id: 'k9' },
      { frame: 160, id: 'k10' },
      { frame: 200, id: 'k11' },
    ];
    const linearRef = (f: number) => {
      if (f <= keys[0].frame) return [keys[0], keys[0]];
      if (f >= keys[keys.length - 1].frame) return [keys[keys.length - 1], keys[keys.length - 1]];
      for (let i = 0; i < keys.length - 1; i++) {
        if (f >= keys[i].frame && f <= keys[i + 1].frame) return [keys[i], keys[i + 1]];
      }
      return [keys[0], keys[keys.length - 1]];
    };
    for (let f = -5; f <= 210; f++) {
      expect(findKeyframeSegment(keys, f)).toEqual(linearRef(f));
    }
  });
});

describe('analyzeEvidenceFocusSpan', () => {
  it('detects stray disjoint focusBox that drags single-line highlights over 460px', () => {
    const res = analyzeEvidenceFocusSpan(
      { x: 100, y: 746, w: 697, h: 18 },
      [
        { x: 8, y: 374, w: 1078, h: 18 },
        { x: 420, y: 374, w: 180, h: 18 },
      ],
      1440,
    );
    expect(res.hlSpanY).toBeLessThanOrEqual(460);
    expect(res.unionSpanY).toBeGreaterThan(460);
    expect(res.focusDragsOverLimit).toBe(true);
    expect(res.includeFocusInFraming).toBe(false);
  });

  it('keeps focusBox when it encloses highlights or is aligned on the same paragraph', () => {
    const enclosed = analyzeEvidenceFocusSpan(
      { x: 430, y: 713, w: 550, h: 392 },
      [
        { x: 430, y: 713, w: 550, h: 20 },
        { x: 430, y: 1061, w: 550, h: 20 },
      ],
      1440,
    );
    expect(enclosed.verticalGap).toBe(0);
    expect(enclosed.focusDragsOverLimit).toBe(false);
    expect(enclosed.includeFocusInFraming).toBe(true);

    const aligned = analyzeEvidenceFocusSpan(
      { x: 8, y: 374, w: 1078, h: 18 },
      [{ x: 200, y: 374, w: 160, h: 18 }],
      1440,
    );
    expect(aligned.unionSpanY).toBeLessThanOrEqual(460);
    expect(aligned.focusDragsOverLimit).toBe(false);
    expect(aligned.includeFocusInFraming).toBe(true);
  });
});
