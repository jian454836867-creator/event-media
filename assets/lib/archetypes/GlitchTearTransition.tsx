import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { resolveArchetypeTheme } from '../themeTokens';
import { TransitionStage, type BaseTransitionProps } from './TransitionStage';

export interface GlitchTearTransitionProps extends BaseTransitionProps {
  /** 水平故障撕裂条带数（默认 12，钳制在 4–32） */
  readonly strips?: number;
}

const CLAMP_ENTER = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.in(Easing.quad),
} as const;

const CLAMP_EXIT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.quad),
} as const;

const deterministicUnit = (seed: number): number => {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * 编辑部转场遮罩：水平故障撕裂（GlitchTearTransition · Optical Bento 3.0）
 * 阳极黑钛光学色散条带 + 锐利青/红微像散边沿 + 激光遥测段，在 cutFrame 处 100% 严密遮挡硬切接缝
 */
export const GlitchTearTransition: React.FC<GlitchTearTransitionProps> = (props) => {
  const { duration, cutFrame, theme, strips = 12 } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const safeDuration = Math.max(4, Math.round(duration));
  const lastFrame = safeDuration - 1;
  const resolvedCut = Math.min(
    Math.max(1, Math.round(cutFrame ?? safeDuration / 2)),
    lastFrame - 1,
  );
  const stripCount = Math.min(32, Math.max(4, Math.round(strips)));

  if (frame <= 0 || frame >= lastFrame) {
    return (
      <TransitionStage {...props} component="GlitchTearTransition" contractProps={props}>
        {null}
      </TransitionStage>
    );
  }

  const envelope =
    frame <= resolvedCut
      ? interpolate(frame, [0, resolvedCut], [0, 1], CLAMP_ENTER)
      : interpolate(frame, [resolvedCut, lastFrame], [1, 0], CLAMP_EXIT);

  const stepFrame = Math.floor(frame / 2);
  const stripHeightPct = 100 / stripCount;
  const peakFullCover = envelope >= 0.96;

  return (
    <TransitionStage {...props} component="GlitchTearTransition" contractProps={props}>
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          overflow: 'hidden',
        }}
      >
        {/* 峰值无死角阳极黑钛兜底遮罩，确保 cutFrame 零缝隙严密覆盖 */}
        {peakFullCover && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              backgroundColor: tokens.darkPanelBg,
              backgroundImage: tokens.vaultGradient,
            }}
          />
        )}

        {Array.from({ length: stripCount }, (_, idx) => {
          const baseHash = deterministicUnit(idx * 17.3 + 3.1);
          const frameHash = deterministicUnit(idx * 31.7 + stepFrame * 11.9);
          const dir = idx % 2 === 0 ? 1 : -1;

          const threshold = baseHash * 0.4;
          const localProgress = Math.min(
            1,
            Math.max(0, (envelope - threshold) / (1 - threshold)),
          );

          if (localProgress <= 0.001) {
            return null;
          }

          const jitterPx = dir * (22 + frameHash * 130) * (1 - localProgress * 0.68);
          const chromaSplitPx = (8 + frameHash * 20) * localProgress;
          const scaleX = peakFullCover ? 1 : Math.min(1, localProgress * 1.18);

          const isAccentStrip = idx % 4 === 1 && envelope > 0.4;
          const baseBg = idx % 3 === 0 ? tokens.darkPanelAltBg : tokens.darkPanelBg;

          return (
            <div
              key={`glitch-strip-${idx}`}
              style={{
                position: 'absolute',
                top: `${(idx * stripHeightPct).toFixed(4)}%`,
                height: `${(stripHeightPct + 0.45).toFixed(4)}%`,
                left: '-15%',
                width: '130%',
                transform: `translate3d(${jitterPx.toFixed(2)}px, 0, 0) scaleX(${scaleX.toFixed(4)})`,
                transformOrigin: dir > 0 ? 'left center' : 'right center',
                opacity: peakFullCover ? 1 : Math.min(1, localProgress * 1.25),
              }}
            >
              {/* 青色光学色散偏置带 */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: tokens.glitchCyan,
                  boxShadow: `0 0 18px ${tokens.infoGlow}`,
                  opacity: 0.46 * localProgress,
                  transform: `translateX(${(-chromaSplitPx).toFixed(2)}px)`,
                }}
              />

              {/* 红/洋红光学色散偏置带 */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: tokens.glitchRed,
                  boxShadow: `0 0 18px ${tokens.dangerGlow}`,
                  opacity: 0.46 * localProgress,
                  transform: `translateX(${chromaSplitPx.toFixed(2)}px)`,
                }}
              />

              {/* 阳极黑钛光学快门主条带 */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  backgroundColor: baseBg,
                  backgroundImage: idx % 2 === 0 ? tokens.vaultGradient : undefined,
                  borderTop: `1px solid ${tokens.vaultBorder}`,
                  borderBottom: `1px solid ${tokens.gridLine}`,
                }}
              />

              {/* 精密激光信号脉冲块 */}
              {isAccentStrip && (
                <div
                  style={{
                    position: 'absolute',
                    top: '24%',
                    bottom: '24%',
                    left: `${(16 + baseHash * 44).toFixed(1)}%`,
                    width: `${(12 + frameHash * 24).toFixed(1)}%`,
                    borderRadius: 2,
                    background:
                      idx % 3 === 0
                        ? tokens.maskWhite
                        : idx % 2 === 0
                          ? tokens.accent
                          : tokens.glitchCyan,
                    boxShadow: `0 0 16px ${idx % 2 === 0 ? tokens.accentGlow : tokens.infoGlow}`,
                    opacity: 0.9 * localProgress,
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    </TransitionStage>
  );
};

GlitchTearTransition.displayName = 'GlitchTearTransition';
