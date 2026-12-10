import React from 'react';
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const CLAMP_OUT_CUBIC = { ...CLAMP, easing: Easing.out(Easing.cubic) } as const;
const CLAMP_OUT_QUAD = { ...CLAMP, easing: Easing.out(Easing.quad) } as const;
const CLAMP_INOUT_QUAD = { ...CLAMP, easing: Easing.inOut(Easing.quad) } as const;
const REVEAL_SPRING_CONFIG = { damping: 24, stiffness: 180, mass: 0.85 } as const;
const THOUSANDS_RE = /\B(?=(\d{3})+(?!\d))/g;

/**
 * 渲染输出音轨固定编码偏移（Remotion 4.0.484 + AAC + 48kHz + MP4 实测：
 * AAC encoder priming ≈ 2048 samples = 1.280f @ 30fps，浮点运算最后单次取整，见 sound-design.md §4.6）。
 */
export const OUTPUT_AUDIO_OFFSET_SEC = 2048 / 48000;

/**
 * 标准 SFX 钉帧对齐公式（sound-design.md §4.6）：
 * `Sequence.from = round(目标峰值绝对帧 - 音源峰值滞后帧 - 输出音轨偏移帧)`
 * 新工程直接调用，避免各项目手抄遗漏偏移补偿或整数提前舍入。
 */
export function syncFrame(
  targetAbsoluteFrame: number,
  peakOffsetSeconds = 0,
  fps = 30,
  outputOffsetSeconds = OUTPUT_AUDIO_OFFSET_SEC,
): number {
  const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 30;
  const raw = targetAbsoluteFrame - peakOffsetSeconds * safeFps - outputOffsetSeconds * safeFps;
  return Math.max(0, Math.round(raw));
}

/**
 * 语音进度 Hook：在口播念到 `at` 帧后，于 `duration` 帧内从 0 平滑推进到 1。
 * 适合直接驱动柱状图高度、进度条宽度、SVG 描边等任意自定义图形动画。
 */
export function useVoiceProgress(at: number, duration = 18): number {
  const frame = useCurrentFrame();
  const safeDur = Math.max(1, duration);
  return interpolate(frame, [at, at + safeDur], [0, 1], CLAMP_OUT_CUBIC);
}

export interface VoiceRevealProps {
  /** 口播触发帧（由 cue(shotId, '关键词') 提供） */
  at: number;
  /** 入场风格：pop=弹性弹出，slideUp=上浮显现，brighten=低亮待机→念到点亮 */
  mode?: 'pop' | 'slideUp' | 'brighten';
  /** 念到之前的待机不透明度（brighten 默认 0.22，其余默认 0） */
  idleOpacity?: number;
  /** 念到瞬间的上浮位移（px，默认 22） */
  slideDistance?: number;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * 读到才点亮/弹出：没读到前保持安静待机，念到那一帧弹簧激活，避免整屏前 5 秒全动完。
 */
export const VoiceReveal: React.FC<VoiceRevealProps> = ({
  at,
  mode = 'slideUp',
  idleOpacity,
  slideDistance = 22,
  style,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const baseIdle = idleOpacity ?? (mode === 'brighten' ? 0.22 : 0);
  // 阻尼弹簧调校至 13–23f 内丝滑收敛，动完即静止无长拖尾
  const p = frame < at ? 0 : spring({ frame: frame - at, fps, config: REVEAL_SPRING_CONFIG });

  const opacity = baseIdle + (1 - baseIdle) * Math.min(1, p * 1.15);
  let motionTransform = '';
  if (mode === 'pop') {
    const sc = 0.86 + 0.14 * p;
    motionTransform = `scale(${sc.toFixed(4)})`;
  } else if (mode === 'slideUp') {
    const ty = (1 - p) * slideDistance;
    motionTransform = `translateY(${ty.toFixed(2)}px)`;
  } else {
    const sc = 0.985 + 0.015 * p;
    motionTransform = `scale(${sc.toFixed(4)})`;
  }

  const { transform: extraTransform, ...restStyle } = style ?? {};
  const transform = extraTransform ? `${motionTransform} ${extraTransform}` : motionTransform || 'none';

  return (
    <div style={{ opacity, ...restStyle, transform }}>
      {children}
    </div>
  );
};

export interface VoiceNumberProps {
  /** 口播念到该数字的触发帧 */
  at: number;
  /** 目标数值 */
  value: number;
  /** 滚数耗时帧数（默认 16f ≈ 0.53s） */
  duration?: number;
  /** 小数位数（默认 0） */
  decimals?: number;
  /** 是否自动加千分位逗号（默认 true） */
  comma?: boolean;
  prefix?: string;
  suffix?: string;
  /** 未念到前的占位文案（留空则显示暗态 0） */
  idleText?: string;
  /** 念到时的瞬时缩放脉冲峰值（默认 1.12，1 关闭） */
  punchScale?: number;
  style?: React.CSSProperties;
}

function formatNumber(n: number, decimals: number, comma: boolean): string {
  // 防止负值滚数初始帧出现 "-0" 或 "-0.0%" 负零
  const zeroThreshold = decimals > 0 ? 0.5 * Math.pow(10, -decimals) : 0.5;
  const clean = Math.abs(n) < Math.max(1e-9, zeroThreshold) ? 0 : n;
  const fixed = decimals > 0 ? clean.toFixed(decimals) : String(Math.round(clean));
  if (!comma) return fixed;
  const [intPart, fracPart] = fixed.split('.');
  const withComma = intPart.replace(THOUSANDS_RE, ',');
  return fracPart !== undefined ? `${withComma}.${fracPart}` : withComma;
}

/**
 * 读到才滚动跳数：念到该数字的精确帧从 0 快速滚到目标值并带轻微缩放脉冲。
 */
export const VoiceNumber: React.FC<VoiceNumberProps> = ({
  at,
  value,
  duration = 16,
  decimals = 0,
  comma = true,
  prefix = '',
  suffix = '',
  idleText,
  punchScale = 1.12,
  style,
}) => {
  const frame = useCurrentFrame();
  const safeDur = Math.max(4, duration);
  const progress = interpolate(frame, [at, at + safeDur], [0, 1], CLAMP_OUT_CUBIC);

  // 触发瞬间 0 → punchScale → 1.0 脉冲
  const punch =
    frame < at || punchScale <= 1
      ? 1
      : frame < at + 7
        ? interpolate(frame, [at, at + 7], [1, punchScale], CLAMP_OUT_QUAD)
        : interpolate(frame, [at + 7, at + safeDur + 6], [punchScale, 1], CLAMP_OUT_CUBIC);

  const isIdle = frame < at;
  const display = isIdle && idleText !== undefined
    ? idleText
    : `${prefix}${formatNumber(value * progress, decimals, comma)}${suffix}`;

  const { transform: extraTransform, ...restStyle } = style ?? {};
  const motionTransform = `scale(${punch.toFixed(4)})`;
  const transform = extraTransform ? `${motionTransform} ${extraTransform}` : motionTransform;

  return (
    <span
      style={{
        display: 'inline-block',
        fontVariantNumeric: 'tabular-nums',
        opacity: isIdle ? 0.28 : 1,
        transformOrigin: 'center center',
        ...restStyle,
        transform,
      }}
    >
      {display}
    </span>
  );
};

export interface VoiceFocusProps {
  /** 念到本条的起始帧 */
  activeAt: number;
  /** 切换到下一条的结束帧（不传则一直保持激活） */
  endAt?: number;
  /** 非焦点状态的不透明度（默认 0.42） */
  idleOpacity?: number;
  /** 激活态放大倍率（默认 1.025） */
  activeScale?: number;
  /** 激活态高亮发光色（默认香槟金） */
  accentColor?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * 读到哪条、哪条聚焦：适合多卡片/多要点/清单模板，当前念到的卡片自动提亮微放大，念完交接给下一条。
 */
export const VoiceFocus: React.FC<VoiceFocusProps> = ({
  activeAt,
  endAt,
  idleOpacity = 0.42,
  activeScale = 1.025,
  accentColor = 'rgba(229, 180, 91, 0.55)',
  style,
  children,
}) => {
  const frame = useCurrentFrame();
  const fadeIn = interpolate(frame, [activeAt, activeAt + 10], [0, 1], CLAMP_OUT_CUBIC);
  const fadeOut =
    endAt !== undefined
      ? 1 - interpolate(frame, [endAt, endAt + 10], [0, 1], CLAMP_INOUT_QUAD)
      : 1;
  const focus = Math.max(0, Math.min(fadeIn, fadeOut));

  const opacity = idleOpacity + (1 - idleOpacity) * focus;
  const scale = 1 + (activeScale - 1) * focus;

  const { transform: extraTransform, ...restStyle } = style ?? {};
  const motionTransform = `scale(${scale.toFixed(4)})`;
  const transform = extraTransform ? `${motionTransform} ${extraTransform}` : motionTransform;

  return (
    <div
      style={{
        opacity,
        boxShadow: focus > 0.05 ? `0 0 ${Math.round(28 * focus)}px ${accentColor}` : undefined,
        ...restStyle,
        transform,
      }}
    >
      {children}
    </div>
  );
};
