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
 * 编辑部转场遮罩：胶片漏光烧灼 / 角落聚光扩张（LightBurnTransition · Optical Bento 3.0）
 * 多阶有机变形宽银幕光学炫光 + 峰值白热光核，在 cutFrame 处严密覆盖硬切接缝，首末帧干净消散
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

  const envelope =
    frame <= resolvedCut
      ? interpolate(frame, [0, resolvedCut], [0, 1], CLAMP_IN_OUT)
      : interpolate(frame, [resolvedCut, lastFrame], [1, 0], CLAMP_IN_OUT);

  const sweepT = interpolate(frame, [0, lastFrame], [0, 1], CLAMP_LINEAR);
  const hotCore = Math.pow(envelope, 2.1);

  if (variant === 'spotlight') {
    const radiusPct = (20 + 152 * envelope).toFixed(2);
    const coreRadiusPct = (10 + 90 * hotCore).toFixed(2);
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
          {/* 峰值全屏光学底幕，确保 cutFrame 严密遮盖硬切 */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              opacity: Math.pow(envelope, 1.4),
              background: `linear-gradient(215deg, color-mix(in srgb, ${tokens.maskWhite} 76%, ${tokens.accent}) 0%, color-mix(in srgb, ${tokens.accent} 88%, ${tokens.warn}) 46%, color-mix(in srgb, ${tokens.warn} 90%, ${tokens.darkPanelBg}) 100%)`,
            }}
          />

          {/* 多阶角落有机径向光学聚光斑 */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: `radial-gradient(circle ${radiusPct}% at 86% 14%, color-mix(in srgb, ${tokens.maskWhite} 90%, ${tokens.accent}) 0%, ${tokens.accent} 28%, ${tokens.leakWarm} 60%, ${tokens.leakGlow} 84%, transparent 100%)`,
            }}
          />

          {/* 变形宽银幕水平炫光拉丝 */}
          <div
            style={{
              position: 'absolute',
              left: '-10%',
              right: '-10%',
              top: '24%',
              height: 18,
              opacity: hotCore * 0.85,
              background: `linear-gradient(90deg, transparent 0%, ${tokens.accent} 28%, ${tokens.maskWhite} 72%, transparent 100%)`,
            }}
          />

          {/* 白热过曝光学核心 */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              opacity: hotCore * 0.92,
              mixBlendMode: 'screen',
              background: `radial-gradient(circle ${coreRadiusPct}% at 74% 22%, ${tokens.maskWhite} 0%, ${tokens.accent} 44%, transparent 82%)`,
            }}
          />
        </div>
      </TransitionStage>
    );
  }

  const primaryX = (-16 + sweepT * 132).toFixed(2);
  const primaryY = (74 - sweepT * 48).toFixed(2);
  const secondaryX = (112 - sweepT * 124).toFixed(2);
  const secondaryY = (22 + sweepT * 50).toFixed(2);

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
        {/* 对角全屏有机暖金炫光底幕 */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: `linear-gradient(128deg, color-mix(in srgb, ${tokens.warn} 92%, ${tokens.accent}) 0%, color-mix(in srgb, ${tokens.accent} 86%, ${tokens.maskWhite}) 48%, color-mix(in srgb, ${tokens.warn} 88%, ${tokens.darkPanelBg}) 100%)`,
          }}
        />

        {/* 主对角扫掠有机炫光团 */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            mixBlendMode: 'screen',
            background: `radial-gradient(ellipse 70% 94% at ${primaryX}% ${primaryY}%, color-mix(in srgb, ${tokens.maskWhite} 84%, ${tokens.accent}) 0%, ${tokens.accent} 34%, ${tokens.leakWarm} 66%, transparent 88%)`,
          }}
        />

        {/* 反向对角互补散景光晕 */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            opacity: 0.82 * envelope,
            mixBlendMode: 'screen',
            background: `radial-gradient(ellipse 58% 82% at ${secondaryX}% ${secondaryY}%, ${tokens.leakGlow} 0%, ${tokens.leakWarm} 46%, transparent 84%)`,
          }}
        />

        {/* 变形宽银幕双道水平镜头拉丝光束 */}
        <div
          style={{
            position: 'absolute',
            left: '-8%',
            right: '-8%',
            top: '46%',
            height: 14,
            opacity: hotCore * 0.88,
            mixBlendMode: 'screen',
            background: `linear-gradient(90deg, transparent 0%, ${tokens.leakGlow} 20%, ${tokens.maskWhite} 50%, ${tokens.accent} 80%, transparent 100%)`,
          }}
        />

        {/* cutFrame 峰值过曝白热闪光核 */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            opacity: hotCore * 0.88,
            mixBlendMode: 'screen',
            background: `linear-gradient(128deg, transparent 6%, color-mix(in srgb, ${tokens.maskWhite} 90%, ${tokens.accent}) 50%, transparent 94%)`,
          }}
        />
      </div>
    </TransitionStage>
  );
};

LightBurnTransition.displayName = 'LightBurnTransition';
