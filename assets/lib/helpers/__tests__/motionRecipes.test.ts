import { describe, expect, it } from 'vitest';
import {
  barGrowProgress,
  flipCardProgress,
  snappyCardProgress,
  staggeredRevealFrame,
} from '../motionRecipes';

describe('motionRecipes', () => {
  it('snappyCardProgress 在触发前为 0、完成后定格于 1', () => {
    expect(snappyCardProgress(5, 10, 16)).toBe(0);
    expect(snappyCardProgress(10, 10, 16)).toBe(0);
    expect(snappyCardProgress(18, 10, 16)).toBeGreaterThan(0.5);
    expect(snappyCardProgress(26, 10, 16)).toBe(1);
    expect(snappyCardProgress(120, 10, 16)).toBe(1);
  });

  it('flipCardProgress 全程避开 85..95 度零宽度死点且 liftScale <= 1.15', () => {
    for (let f = 0; f <= 40; f += 1) {
      const s = flipCardProgress(f, 10, 18);
      expect(Math.abs(s.safeFaceAngleDeg)).toBeLessThanOrEqual(82.0001);
      expect(s.liftScale).toBeLessThanOrEqual(1.15);
      expect(s.liftScale).toBeGreaterThanOrEqual(1);
    }
    expect(flipCardProgress(9, 10, 18).showBack).toBe(false);
    expect(flipCardProgress(28, 10, 18).showBack).toBe(true);
    expect(flipCardProgress(28, 10, 18).safeFaceAngleDeg).toBeCloseTo(0, 5);
  });

  it('barGrowProgress 单调递增并在 durationFrames 后收敛为 1', () => {
    let prev = 0;
    for (let f = 0; f <= 25; f += 1) {
      const cur = barGrowProgress(f, 5, 18);
      expect(cur).toBeGreaterThanOrEqual(prev);
      prev = cur;
    }
    expect(barGrowProgress(23, 5, 18)).toBe(1);
  });

  it('staggeredRevealFrame 支持最大允许帧上限夹紧', () => {
    expect(staggeredRevealFrame(10, 2, 6)).toBe(22);
    expect(staggeredRevealFrame(10, 5, 10, 45)).toBe(45);
  });
});
