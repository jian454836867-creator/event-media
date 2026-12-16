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
 * 编辑部转场遮罩：对开门撞合 / 百叶窗擦除（PanelWipeTransition · Optical Bento 3.0）
 * 多层阳极黑钛光学快门叶片 + 锐利发光激光撞合接缝线，在 cutFrame 处 100% 严密遮挡硬切接缝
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

            const inMotion = cover < 0.99;

            return (
              <div
                key={`blind-slat-${idx}`}
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: `${(idx * slatHeightPct).toFixed(4)}%`,
                  height: `${(slatHeightPct + 0.45).toFixed(4)}%`,
                  transform: `scaleY(${cover.toFixed(4)})`,
                  transformOrigin: isClosing ? 'top center' : 'bottom center',
                  backgroundColor: idx % 2 === 0 ? tokens.darkPanelBg : tokens.darkPanelAltBg,
                  backgroundImage: tokens.vaultGradient,
                  borderTop: `1px solid ${tokens.vaultBorder}`,
                  borderBottom: inMotion
                    ? `2.5px solid ${tokens.accent}`
                    : `1px solid ${tokens.darkPanelBorder}`,
                  boxShadow: inMotion ? `0 0 18px ${tokens.accentGlow}` : undefined,
                  boxSizing: 'border-box',
                }}
              />
            );
          })}
        </div>
      </TransitionStage>
    );
  }

  // 'barn' 变体：双扇阳极黑钛快门叶片 + 锐利激光撞合中缝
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
  const isSealed = closedRatio >= 0.96;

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
        {/* 左扇阳极黑钛光学快门叶片 */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            width: '50.3%',
            transform: `translate3d(${(-offsetPct).toFixed(3)}%, 0, 0)`,
            backgroundColor: tokens.darkPanelBg,
            backgroundImage: tokens.vaultGradient,
            boxShadow: `14px 0 48px ${tokens.scrimStrong}`,
            boxSizing: 'border-box',
          }}
        >
          {/* 内嵌倒角金属边框 */}
          <div
            style={{
              position: 'absolute',
              inset: 28,
              borderRadius: 16,
              border: `1px solid ${tokens.vaultBorder}`,
              background: `radial-gradient(80% 60% at 100% 50%, ${tokens.accentSoft} 0%, transparent 70%)`,
            }}
          />

          {/* 左叶内缘发光激光刃 */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              right: 0,
              width: 4,
              background: tokens.accent,
              boxShadow: `0 0 24px ${tokens.accentGlow}`,
            }}
          />
        </div>

        {/* 右扇阳极黑钛光学快门叶片 */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            right: 0,
            width: '50.3%',
            transform: `translate3d(${offsetPct.toFixed(3)}%, 0, 0)`,
            backgroundColor: tokens.darkPanelBg,
            backgroundImage: tokens.vaultGradient,
            boxShadow: `-14px 0 48px ${tokens.scrimStrong}`,
            boxSizing: 'border-box',
          }}
        >
          {/* 内嵌倒角金属边框 */}
          <div
            style={{
              position: 'absolute',
              inset: 28,
              borderRadius: 16,
              border: `1px solid ${tokens.vaultBorder}`,
              background: `radial-gradient(80% 60% at 0% 50%, ${tokens.accentSoft} 0%, transparent 70%)`,
            }}
          />

          {/* 右叶内缘发光激光刃 */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 0,
              width: 4,
              background: tokens.accent,
              boxShadow: `0 0 24px ${tokens.accentGlow}`,
            }}
          />
        </div>

        {/* 峰值撞合激光密封脉冲中线 */}
        {isSealed && (
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: '50%',
              width: 3,
              transform: 'translateX(-50%)',
              background: tokens.maskWhite,
              boxShadow: `0 0 28px ${tokens.accentGlow}`,
            }}
          />
        )}
      </div>
    </TransitionStage>
  );
};

PanelWipeTransition.displayName = 'PanelWipeTransition';
