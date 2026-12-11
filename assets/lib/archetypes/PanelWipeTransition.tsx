import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { resolveArchetypeTheme } from '../themeTokens';
import { TransitionStage, type BaseTransitionProps } from './TransitionStage';

export interface PanelWipeTransitionProps extends BaseTransitionProps {
  /** 擦除结构：'barn' 对开门撞合 | 'blinds' 百叶条带顺序扫合（默认 'barn'） */
  readonly variant?: 'barn' | 'blinds';
  /** 百叶模式条带数（默认 10，钳制在 4–24） */
  readonly slats?: number;
}

const CLAMP_SLAM = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.inOut(Easing.cubic),
} as const;

const CLAMP_LINEAR = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
} as const;

/**
 * 编辑部转场遮罩：对开门撞合 / 百叶窗擦除（PanelWipeTransition）
 * - barn：两扇深色面板配内缘高亮细线于 cutFrame 严丝合缝撞合，定格 2f 后顺滑分开
 * - blinds：多条水平编辑部百叶顺序扫合在 cutFrame 满屏遮盖，随后顺序扫开
 */
export const PanelWipeTransition: React.FC<PanelWipeTransitionProps> = (props) => {
  const { duration, cutFrame, theme, variant = 'barn', slats = 10 } = props;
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
      <TransitionStage {...props} component="PanelWipeTransition" contractProps={props}>
        {null}
      </TransitionStage>
    );
  }

  if (variant === 'blinds') {
    const slatCount = Math.min(24, Math.max(4, Math.round(slats)));
    const slatHeightPct = 100 / slatCount;
    const closeSpread = Math.max(0, resolvedCut * 0.42);
    const openSpan = Math.max(1, lastFrame - resolvedCut);
    const openSpread = Math.max(0, openSpan * 0.42);

    return (
      <TransitionStage {...props} component="PanelWipeTransition" contractProps={props}>
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            overflow: 'hidden',
          }}
        >
          {Array.from({ length: slatCount }, (_, idx) => {
            const ratio = slatCount > 1 ? idx / (slatCount - 1) : 0;
            const isClosing = frame <= resolvedCut;

            let cover: number;
            if (isClosing) {
              const startF = ratio * closeSpread;
              const endF = Math.max(startF + 1, resolvedCut - (1 - ratio) * closeSpread * 0.25);
              cover = interpolate(frame, [startF, Math.min(endF, resolvedCut)], [0, 1], CLAMP_SLAM);
            } else {
              const startF = resolvedCut + ratio * openSpread;
              const endF = Math.min(lastFrame, startF + Math.max(1, openSpan - openSpread));
              cover = interpolate(frame, [startF, endF], [1, 0], CLAMP_SLAM);
            }

            if (cover <= 0.001) {
              return null;
            }

            const bg =
              idx % 2 === 0
                ? tokens.darkPanelBg
                : `color-mix(in srgb, ${tokens.darkPanelBg} 88%, ${tokens.darkPanelAltBg})`;

            return (
              <div
                key={`blind-slat-${idx}`}
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: `${(idx * slatHeightPct).toFixed(4)}%`,
                  height: `${(slatHeightPct + 0.35).toFixed(4)}%`,
                  transform: `scaleY(${cover.toFixed(4)})`,
                  transformOrigin: isClosing ? 'top center' : 'bottom center',
                  background: bg,
                  borderBottom: cover < 0.99 ? `2px solid ${tokens.accent}` : `1px solid ${tokens.darkPanelBorder}`,
                  boxSizing: 'border-box',
                }}
              />
            );
          })}
        </div>
      </TransitionStage>
    );
  }

  // 'barn' 变体：对开门撞合（cutFrame 闭合 100%，保持 2f 后顺滑滑开）
  const holdEnd = Math.min(resolvedCut + 2, lastFrame - 1);
  let closedRatio: number;
  if (frame <= resolvedCut) {
    closedRatio = interpolate(frame, [0, resolvedCut], [0, 1], CLAMP_SLAM);
  } else if (frame <= holdEnd) {
    closedRatio = 1;
  } else {
    closedRatio = interpolate(frame, [holdEnd, lastFrame], [1, 0], CLAMP_SLAM);
  }

  const edgeOpacity =
    frame <= resolvedCut
      ? interpolate(frame, [0, Math.min(1, resolvedCut)], [0, 1], CLAMP_LINEAR)
      : interpolate(frame, [Math.max(holdEnd, lastFrame - 1), lastFrame], [1, 0], CLAMP_LINEAR);

  const offsetPct = (1 - closedRatio) * 102;
  const seamGlow = closedRatio >= 0.96 ? 1 : 0.72;

  return (
    <TransitionStage {...props} component="PanelWipeTransition" contractProps={props}>
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          opacity: edgeOpacity,
          overflow: 'hidden',
        }}
      >
        {/* 左门板 */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            width: '50.2%',
            transform: `translate3d(${(-offsetPct).toFixed(3)}%, 0, 0)`,
            background: `linear-gradient(90deg, ${tokens.darkPanelBg} 0%, color-mix(in srgb, ${tokens.darkPanelBg} 82%, ${tokens.darkPanelAltBg}) 100%)`,
            boxShadow: `12px 0 42px ${tokens.scrimStrong}`,
            boxSizing: 'border-box',
          }}
        >
          {/* 左门内侧高光细线 */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              right: 0,
              width: 4,
              background: tokens.accent,
              opacity: seamGlow,
            }}
          />
        </div>

        {/* 右门板 */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            right: 0,
            width: '50.2%',
            transform: `translate3d(${offsetPct.toFixed(3)}%, 0, 0)`,
            background: `linear-gradient(270deg, ${tokens.darkPanelBg} 0%, color-mix(in srgb, ${tokens.darkPanelBg} 82%, ${tokens.darkPanelAltBg}) 100%)`,
            boxShadow: `-12px 0 42px ${tokens.scrimStrong}`,
            boxSizing: 'border-box',
          }}
        >
          {/* 右门内侧高光细线 */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 0,
              width: 4,
              background: tokens.accent,
              opacity: seamGlow,
            }}
          />
        </div>
      </div>
    </TransitionStage>
  );
};

PanelWipeTransition.displayName = 'PanelWipeTransition';
