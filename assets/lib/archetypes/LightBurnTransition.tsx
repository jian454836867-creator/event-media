import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { resolveArchetypeTheme } from '../themeTokens';
import { TransitionStage, type BaseTransitionProps } from './TransitionStage';

export interface LightBurnTransitionProps extends BaseTransitionProps {
  /** 漏光转场变体：'leak' 对角胶片漏光 | 'spotlight' 角落径向聚光（默认 'leak'） */
  readonly variant?: 'leak' | 'spotlight';
  /** 峰值帧不透明度（0–1，默认 0.94） */
  readonly peakOpacity?: number;
}

const CLAMP_IN_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.inOut(Easing.cubic),
} as const;

const CLAMP_LINEAR = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
} as const;

/**
 * 编辑部转场遮罩：胶片漏光烧灼 / 角落聚光扩张（LightBurnTransition）
 * 在 cutFrame 处达到峰值亮度覆盖硬切接缝，首末帧干净消散至完全透明
 */
export const LightBurnTransition: React.FC<LightBurnTransitionProps> = (props) => {
  const { duration, cutFrame, theme, variant = 'leak', peakOpacity = 0.94 } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const safeDuration = Math.max(4, Math.round(duration));
  const lastFrame = safeDuration - 1;
  const resolvedCut = Math.min(
    Math.max(1, Math.round(cutFrame ?? safeDuration / 2)),
    lastFrame - 1,
  );
  const clampedPeak = Math.min(1, Math.max(0, peakOpacity));

  if (frame <= 0 || frame >= lastFrame || clampedPeak <= 0) {
    return (
      <TransitionStage {...props} component="LightBurnTransition" contractProps={props}>
        {null}
      </TransitionStage>
    );
  }

  // 钟形包络：0 -> 1 (cutFrame) -> 0 (lastFrame)
  const envelope =
    frame <= resolvedCut
      ? interpolate(frame, [0, resolvedCut], [0, 1], CLAMP_IN_OUT)
      : interpolate(frame, [resolvedCut, lastFrame], [1, 0], CLAMP_IN_OUT);

  const sweepT = interpolate(frame, [0, lastFrame], [0, 1], CLAMP_LINEAR);
  const hotCore = Math.pow(envelope, 2.2);

  if (variant === 'spotlight') {
    const radiusPct = (18 + 152 * envelope).toFixed(2);
    const coreRadiusPct = (8 + 86 * hotCore).toFixed(2);
    const washOpacity = clampedPeak * envelope;

    return (
      <TransitionStage {...props} component="LightBurnTransition" contractProps={props}>
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            opacity: washOpacity,
            overflow: 'hidden',
          }}
        >
          {/* 角落扩张主暖光斑 */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: `radial-gradient(circle ${radiusPct}% at 86% 14%, color-mix(in srgb, ${tokens.maskWhite} 88%, ${tokens.accent}) 0%, ${tokens.accent} 28%, color-mix(in srgb, ${tokens.leakWarm} 92%, ${tokens.accent}) 58%, ${tokens.leakGlow} 84%, transparent 100%)`,
            }}
          />

          {/* 峰值全屏柔光底座，确保 cutFrame 完整遮住底层硬切 */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              opacity: Math.pow(envelope, 1.6),
              background: `linear-gradient(215deg, color-mix(in srgb, ${tokens.maskWhite} 72%, ${tokens.accent}) 0%, color-mix(in srgb, ${tokens.accent} 86%, ${tokens.leakWarm}) 48%, color-mix(in srgb, ${tokens.leakWarm} 90%, ${tokens.darkPanelBg}) 100%)`,
            }}
          />

          {/* 过曝白热高光核 */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              opacity: hotCore * 0.9,
              mixBlendMode: 'screen',
              background: `radial-gradient(circle ${coreRadiusPct}% at 72% 24%, ${tokens.maskWhite} 0%, ${tokens.accent} 42%, transparent 80%)`,
            }}
          />
        </div>
      </TransitionStage>
    );
  }

  // 'leak' 变体：对角暖色编辑部漏光横扫
  const primaryX = (-18 + sweepT * 136).toFixed(2);
  const primaryY = (76 - sweepT * 52).toFixed(2);
  const secondaryX = (114 - sweepT * 124).toFixed(2);
  const secondaryY = (24 + sweepT * 48).toFixed(2);

  return (
    <TransitionStage {...props} component="LightBurnTransition" contractProps={props}>
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          opacity: clampedPeak * envelope,
          overflow: 'hidden',
        }}
      >
        {/* 对角全屏暖光烧灼底幕 */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: `linear-gradient(128deg, color-mix(in srgb, ${tokens.leakWarm} 92%, ${tokens.accent}) 0%, color-mix(in srgb, ${tokens.accent} 82%, ${tokens.leakGlow}) 46%, color-mix(in srgb, ${tokens.leakWarm} 88%, ${tokens.darkPanelBg}) 100%)`,
          }}
        />

        {/* 主对角扫掠漏光光团 */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            mixBlendMode: 'screen',
            background: `radial-gradient(ellipse 68% 92% at ${primaryX}% ${primaryY}%, color-mix(in srgb, ${tokens.maskWhite} 78%, ${tokens.accent}) 0%, ${tokens.accent} 34%, ${tokens.leakWarm} 64%, transparent 88%)`,
          }}
        />

        {/* 反向对角互补暖光晕 */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            opacity: 0.78 * envelope,
            mixBlendMode: 'screen',
            background: `radial-gradient(ellipse 58% 80% at ${secondaryX}% ${secondaryY}%, ${tokens.leakGlow} 0%, ${tokens.leakWarm} 46%, transparent 82%)`,
          }}
        />

        {/* cutFrame 峰值过曝核心闪白 */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            opacity: hotCore * 0.85,
            mixBlendMode: 'screen',
            background: `linear-gradient(128deg, transparent 8%, color-mix(in srgb, ${tokens.maskWhite} 86%, ${tokens.accent}) 50%, transparent 92%)`,
          }}
        />
      </div>
    </TransitionStage>
  );
};

LightBurnTransition.displayName = 'LightBurnTransition';
