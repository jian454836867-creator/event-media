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
 * 编辑部转场遮罩：水平故障撕裂（GlitchTearTransition）
 * 确定性分条错位叠加青/红像散与深色信号条，在 cutFrame 处满屏撕裂盖切，随后干脆回弹透明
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

  // 量化步进帧用于数字故障跳变质感（完全确定性）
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
        {Array.from({ length: stripCount }, (_, idx) => {
          const baseHash = deterministicUnit(idx * 17.3 + 3.1);
          const frameHash = deterministicUnit(idx * 31.7 + stepFrame * 11.9);
          const dir = idx % 2 === 0 ? 1 : -1;

          // 每条带在非峰值帧具有独立入场阈值；到达 cutFrame(envelope=1) 时全部满幅闭合
          const threshold = baseHash * 0.42;
          const localProgress = Math.min(
            1,
            Math.max(0, (envelope - threshold) / (1 - threshold)),
          );

          if (localProgress <= 0.001) {
            return null;
          }

          // 水平撕裂位移：峰值时缩小错位幅度并由超宽条带兜底实现 100% 覆盖
          const jitterPx = dir * (24 + frameHash * 140) * (1 - localProgress * 0.65);
          const chromaSplitPx = (8 + frameHash * 22) * localProgress;
          const scaleX = peakFullCover ? 1 : Math.min(1, localProgress * 1.18);

          const isAccentStrip = idx % 5 === 2 && envelope > 0.45;
          const baseBg =
            idx % 3 === 0
              ? tokens.darkPanelAltBg
              : tokens.darkPanelBg;

          return (
            <div
              key={`glitch-strip-${idx}`}
              style={{
                position: 'absolute',
                top: `${(idx * stripHeightPct).toFixed(4)}%`,
                height: `${(stripHeightPct + 0.35).toFixed(4)}%`,
                left: '-14%',
                width: '128%',
                transform: `translate3d(${jitterPx.toFixed(2)}px, 0, 0) scaleX(${scaleX.toFixed(4)})`,
                transformOrigin: dir > 0 ? 'left center' : 'right center',
                opacity: Math.min(1, localProgress * 1.25),
              }}
            >
              {/* 青色像散偏置层 */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: tokens.glitchCyan,
                  opacity: 0.42 * localProgress,
                  transform: `translateX(${(-chromaSplitPx).toFixed(2)}px)`,
                }}
              />

              {/* 洋红/红像散偏置层 */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: tokens.glitchRed,
                  opacity: 0.42 * localProgress,
                  transform: `translateX(${chromaSplitPx.toFixed(2)}px)`,
                }}
              />

              {/* 深色编辑部撕裂主条 */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: baseBg,
                  borderTop: `1px solid ${tokens.darkPanelBorder}`,
                }}
              />

              {/* 高亮信号段块 */}
              {isAccentStrip && (
                <div
                  style={{
                    position: 'absolute',
                    top: '22%',
                    bottom: '22%',
                    left: `${(18 + baseHash * 42).toFixed(1)}%`,
                    width: `${(14 + frameHash * 26).toFixed(1)}%`,
                    background: idx % 2 === 0 ? tokens.accent : tokens.glitchCyan,
                    opacity: 0.88 * localProgress,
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
