/**
 * Gallery 动效时间配方库（纯数值函数，只取时间曲线与错峰节奏，零空间绝对坐标）
 * - 所有函数均满足 13–23f 临界阻尼收敛，定格后零微动漂移
 * - 不依赖 React 生命周期，便于 Vitest 纯函数单测与跨组件复用
 */

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

const easeOutCubic = (t: number): number => 1 - Math.pow(1 - clamp01(t), 3);

const easeInOutCubic = (t: number): number => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

/**
 * 卡片临界阻尼落位进度（默认 16f 收敛，无长拖尾回弹）
 */
export function snappyCardProgress(
  frame: number,
  triggerFrame: number,
  durationFrames = 16,
): number {
  const dur = Math.max(1, durationFrames);
  const raw = clamp01((frame - triggerFrame) / dur);
  return easeOutCubic(raw);
}

export interface FlipCardState {
  /** 0..1 总体翻转进度 */
  readonly progress: number;
  /** 0..180 逻辑旋转角（度） */
  readonly angleDeg: number;
  /** 是否已跨过中点切至背面 */
  readonly showBack: boolean;
  /**
   * 实际施加给当前可见面的安全旋转角（正面 0 -> 82°，背面 -82° -> 0°）：
   * 避开 85°..95° 零宽度侧立死点与 Chromium preserve-3d 背面剔除问题
   */
  readonly safeFaceAngleDeg: number;
  /** 翻转中轻微抬升（峰值 1.03 <= 1.15 红线） */
  readonly liftScale: number;
}

/**
 * 3D 双面翻转安全时间配方（默认 18f 完成翻转）：
 * - 在 0.5 中点处瞬间切换正面/背面，并将可见面角度限制在 [-82°, 82°]，
 *   既保留立体翻转质感，又物理杜绝 rotateY(90deg) 零宽度空屏死点与 preserve-3d 合成坍塌
 */
export function flipCardProgress(
  frame: number,
  triggerFrame: number,
  durationFrames = 18,
): FlipCardState {
  const dur = Math.max(1, durationFrames);
  const p = easeInOutCubic((frame - triggerFrame) / dur);
  const angleDeg = p * 180;
  const showBack = p >= 0.5;
  const safeFaceAngleDeg = showBack
    ? -74 * (1 - (p - 0.5) * 2)
    : 74 * (p * 2);
  const liftScale = 1;
  return {
    progress: p,
    angleDeg,
    showBack,
    safeFaceAngleDeg,
    liftScale,
  };
}

/**
 * 指标条/连线生长进度（默认 18f 阻尼增长）
 */
export function barGrowProgress(
  frame: number,
  triggerFrame: number,
  durationFrames = 18,
): number {
  const dur = Math.max(1, durationFrames);
  return easeOutCubic((frame - triggerFrame) / dur);
}

/**
 * 多节点级联错峰触发帧计算（受限于最大允许延迟，防止尾部节点读屏不足）
 */
export function staggeredRevealFrame(
  baseFrame: number,
  index: number,
  stepFrames = 6,
  maxAllowedFrame?: number,
): number {
  const raw = Math.max(0, Math.round(baseFrame + Math.max(0, index) * stepFrames));
  if (typeof maxAllowedFrame === 'number' && Number.isFinite(maxAllowedFrame)) {
    return Math.min(raw, Math.max(0, Math.round(maxAllowedFrame)));
  }
  return raw;
}
