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
 * 编辑部转场遮罩：高速甩镜擦切（WhipCutTransition）
 * 超宽深色编辑部卡板配领先高光边与速度拖尾横扫全屏，在 cutFrame 处 100% 盖住硬切接缝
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

  // 首末帧严格透明，不遮挡底层镜头
  if (frame <= 0 || frame >= lastFrame) {
    return (
      <TransitionStage {...props} component="WhipCutTransition" contractProps={props}>
        {null}
      </TransitionStage>
    );
  }

  const dirSign = direction === 'left' ? -1 : 1;
  // direction='left' 时从右侧(+135%)扫到居中(0%)再到左侧(-135%)
  const startX = -dirSign * 135;
  const endX = dirSign * 135;

  const translateXPct =
    frame <= resolvedCut
      ? interpolate(frame, [0, resolvedCut], [startX, 0], CLAMP_ENTER)
      : interpolate(frame, [resolvedCut, lastFrame], [0, endX], CLAMP_EXIT);

  // 峰值居中时切变归零，高速进出时产生动感倾斜
  const travelProgress =
    frame <= resolvedCut
      ? interpolate(frame, [0, resolvedCut], [0, 1], CLAMP_LINEAR)
      : interpolate(frame, [resolvedCut, lastFrame], [1, 0], CLAMP_LINEAR);
  const skewDeg = dirSign * 7 * Math.sin(travelProgress * Math.PI);

  // 边沿透明度保护：首尾 1 帧平滑淡入淡出，峰值区保持满不透明度
  const edgeOpacity =
    frame <= resolvedCut
      ? interpolate(frame, [0, Math.min(2, resolvedCut)], [0, 1], CLAMP_LINEAR)
      : interpolate(frame, [Math.max(resolvedCut, lastFrame - 2), lastFrame], [1, 0], CLAMP_LINEAR);

  const isLeadingLeft = direction === 'left';
  const streakGradDir = isLeadingLeft ? '90deg' : '270deg';

  const streakBands = [
    { top: '12%', height: '6%', opacity: 0.22 },
    { top: '28%', height: '14%', opacity: 0.16 },
    { top: '54%', height: '9%', opacity: 0.2 },
    { top: '76%', height: '11%', opacity: 0.14 },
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
        {/* 主甩镜超宽深色编辑部卡板（160% 宽确保倾斜时在 cutFrame 仍 100% 满屏覆盖） */}
        <div
          style={{
            position: 'absolute',
            top: '-4%',
            bottom: '-4%',
            left: '-30%',
            width: '160%',
            transform: `translate3d(${translateXPct.toFixed(3)}%, 0, 0) skewX(${skewDeg.toFixed(2)}deg)`,
            background: tokens.darkPanelBg,
            boxShadow: `0 0 96px ${tokens.scrimStrong}`,
            overflow: 'hidden',
          }}
        >
          {/* 速度线拖尾渐变层 */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: `linear-gradient(${streakGradDir}, color-mix(in srgb, ${tokens.accent} 24%, transparent) 0%, color-mix(in srgb, ${tokens.darkPanelAltBg} 82%, transparent) 24%, ${tokens.darkPanelBg} 52%, color-mix(in srgb, ${tokens.darkPanelAltBg} 64%, transparent) 84%, transparent 100%)`,
            }}
          />

          {/* 水平动态速度条纹 */}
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
                background: `linear-gradient(${streakGradDir}, ${tokens.accent} 0%, color-mix(in srgb, ${tokens.darkPanelText} 18%, transparent) 38%, transparent 88%)`,
              }}
            />
          ))}

          {/* 领先边缘编辑部高光色条与光晕拖尾 */}
          {accentStripe && (
            <>
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: isLeadingLeft ? 0 : undefined,
                  right: isLeadingLeft ? undefined : 0,
                  width: 16,
                  background: tokens.accent,
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: isLeadingLeft ? 16 : undefined,
                  right: isLeadingLeft ? undefined : 16,
                  width: 140,
                  background: `linear-gradient(${streakGradDir}, color-mix(in srgb, ${tokens.accent} 44%, transparent) 0%, transparent 100%)`,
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
