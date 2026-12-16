import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { resolveArchetypeTheme } from '../themeTokens';
import { TransitionStage, type BaseTransitionProps } from './TransitionStage';

export interface WhipCutTransitionProps extends BaseTransitionProps {
  /** 甩镜扫过方向：'left' 从右向左 | 'right' 从左向右（默认 'left'） */
  readonly direction?: 'left' | 'right';
  /** 是否在领先边缘渲染编辑部高光色条（默认 true） */
  readonly accentStripe?: boolean;
}

const CLAMP_ENTER = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.in(Easing.cubic),
} as const;

const CLAMP_EXIT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_LINEAR = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
} as const;

/**
 * 编辑部转场遮罩：高速甩镜擦切（WhipCutTransition · Optical Bento 3.0）
 * 多层阳极黑钛光学快门叶片 + 锐利发光激光前缘接缝 + 精密速度光谱拖尾，在 cutFrame 处 100% 严密遮挡硬切接缝
 */
export const WhipCutTransition: React.FC<WhipCutTransitionProps> = (props) => {
  const { duration, cutFrame, theme, direction = 'left', accentStripe = true } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const safeDuration = Math.max(4, Math.round(duration));
  const lastFrame = safeDuration - 1;
  const resolvedCut = Math.min(
    Math.max(1, Math.round(cutFrame ?? safeDuration / 2)),
    lastFrame - 1,
  );

  if (frame <= 0 || frame >= lastFrame) {
    return (
      <TransitionStage {...props} component="WhipCutTransition" contractProps={props}>
        {null}
      </TransitionStage>
    );
  }

  const dirSign = direction === 'left' ? -1 : 1;
  const startX = -dirSign * 135;
  const endX = dirSign * 135;

  const translateXPct =
    frame <= resolvedCut
      ? interpolate(frame, [0, resolvedCut], [startX, 0], CLAMP_ENTER)
      : interpolate(frame, [resolvedCut, lastFrame], [0, endX], CLAMP_EXIT);

  const travelProgress =
    frame <= resolvedCut
      ? interpolate(frame, [0, resolvedCut], [0, 1], CLAMP_LINEAR)
      : interpolate(frame, [resolvedCut, lastFrame], [1, 0], CLAMP_LINEAR);
  const skewDeg = dirSign * 6.5 * Math.sin(travelProgress * Math.PI);

  const edgeOpacity =
    frame <= resolvedCut
      ? interpolate(frame, [0, Math.min(2, resolvedCut)], [0, 1], CLAMP_LINEAR)
      : interpolate(frame, [Math.max(resolvedCut, lastFrame - 2), lastFrame], [1, 0], CLAMP_LINEAR);

  const isLeadingLeft = direction === 'left';
  const streakGradDir = isLeadingLeft ? '90deg' : '270deg';

  const streakBands = [
    { top: '10%', height: '4%', opacity: 0.28, color: tokens.accent },
    { top: '26%', height: '12%', opacity: 0.16, color: tokens.info },
    { top: '48%', height: '2.5%', opacity: 0.36, color: tokens.maskWhite },
    { top: '58%', height: '9%', opacity: 0.22, color: tokens.accent },
    { top: '78%', height: '10%', opacity: 0.15, color: tokens.info },
  ] as const;

  return (
    <TransitionStage {...props} component="WhipCutTransition" contractProps={props}>
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          opacity: edgeOpacity,
          overflow: 'hidden',
        }}
      >
        {/* 超宽阳极黑钛光学快门主叶片（164% 宽度确保峰值 100% 严密遮盖） */}
        <div
          style={{
            position: 'absolute',
            top: '-5%',
            bottom: '-5%',
            left: '-32%',
            width: '164%',
            transform: `translate3d(${translateXPct.toFixed(3)}%, 0, 0) skewX(${skewDeg.toFixed(2)}deg)`,
            backgroundColor: tokens.darkPanelBg,
            backgroundImage: tokens.vaultGradient,
            boxShadow: `0 0 110px ${tokens.scrimStrong}`,
            overflow: 'hidden',
          }}
        >
          {/* 阳极拉丝微扫描纹理 */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              backgroundImage: `repeating-linear-gradient(180deg, transparent 0px, transparent 9px, ${tokens.gridLine} 9px, ${tokens.gridLine} 10px)`,
              opacity: 0.65,
            }}
          />

          {/* 光学速度层渐变 */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: `linear-gradient(${streakGradDir}, ${tokens.accentSoft} 0%, transparent 28%, ${tokens.darkPanelBg} 54%, ${tokens.infoSoft} 88%, transparent 100%)`,
            }}
          />

          {/* 多阶光谱动态速度流线 */}
          {streakBands.map((band, idx) => (
            <div
              key={`whip-streak-${idx}`}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: band.top,
                height: band.height,
                opacity: band.opacity,
                background: `linear-gradient(${streakGradDir}, ${band.color} 0%, color-mix(in srgb, ${band.color} 24%, transparent) 42%, transparent 86%)`,
              }}
            />
          ))}

          {/* 领先与尾随发光激光刃线 */}
          {accentStripe && (
            <>
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: isLeadingLeft ? 0 : undefined,
                  right: isLeadingLeft ? undefined : 0,
                  width: 10,
                  background: tokens.accent,
                  boxShadow: `0 0 32px ${tokens.accentGlow}`,
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: isLeadingLeft ? 10 : undefined,
                  right: isLeadingLeft ? undefined : 10,
                  width: 3,
                  background: tokens.maskWhite,
                  opacity: 0.78,
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: isLeadingLeft ? 13 : undefined,
                  right: isLeadingLeft ? undefined : 13,
                  width: 160,
                  background: `linear-gradient(${streakGradDir}, ${tokens.accentSoft} 0%, transparent 100%)`,
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: isLeadingLeft ? undefined : 0,
                  right: isLeadingLeft ? 0 : undefined,
                  width: 4,
                  background: tokens.info,
                  boxShadow: `0 0 22px ${tokens.infoGlow}`,
                }}
              />
            </>
          )}
        </div>
      </div>
    </TransitionStage>
  );
};

WhipCutTransition.displayName = 'WhipCutTransition';
