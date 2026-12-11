import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface ChipsBurstShotProps extends BaseArchetypeProps {
  /** 标签全集（建议 8-15 个，自动排布成 4 列或 5 列） */
  readonly items: readonly string[];
  /** 需要明黄高亮的核心标签子集 */
  readonly highlighted: readonly string[];
  /** 网格列数（默认 4） */
  readonly columns?: number;
  /** 高亮触发帧（默认 26） */
  readonly highlightFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 17：标签爆发网格（ChipsBurstShot）
 * 复刻 motionlib/chips.js：多枚小标签依次弹入网格，到点高亮核心标签、其余柔和压暗
 */
export const ChipsBurstShot: React.FC<ChipsBurstShotProps> = (props) => {
  const { shotId, theme, items, highlighted, columns = 4, highlightFrame = 26 } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const hiSet = new Set(highlighted);
  const hiP = interpolate(frame, [highlightFrame, highlightFrame + 14], [0, 1], CLAMP_OUT);
  const isLightCard = tokens.preferLightSurface;

  return (
    <ArchetypeStage {...props} component="ChipsBurstShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={96}>
        <div
          style={{
            width: '100%',
            display: 'grid',
            gridTemplateColumns: `repeat(${Math.max(2, Math.min(5, columns))}, minmax(0, 1fr))`,
            gap: 20,
            alignContent: 'center',
          }}
        >
          {items.map((label, idx) => {
            const start = 4 + (idx % 8) * 2;
            const p = interpolate(frame, [start, start + 12], [0, 1], CLAMP_OUT);
            const isHi = hiSet.has(label);
            const activeDim = hiSet.size > 0 && !isHi ? interpolate(hiP, [0, 1], [1, 0.42]) : 1;

            return (
              <div
                key={`chip-${idx}`}
                style={{
                  borderRadius: 16,
                  padding: '22px 24px',
                  background:
                    isHi && hiP > 0.25
                      ? tokens.accent
                      : isLightCard
                        ? tokens.surfaceBg
                        : tokens.surfaceAltBg,
                  border:
                    isHi && hiP > 0.25
                      ? `2.5px solid ${tokens.accent}`
                      : `1.5px solid ${tokens.surfaceBorder}`,
                  boxShadow: isHi && hiP > 0.25 ? tokens.shadowMd : tokens.shadowSm,
                  color:
                    isHi && hiP > 0.25
                      ? tokens.accentInk
                      : isLightCard
                        ? tokens.paperInk
                        : tokens.textPrimary,
                  fontSize: 30,
                  fontWeight: isHi ? 900 : 700,
                  textAlign: 'center',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  opacity: p * activeDim,
                  transform: `translateY(${((1 - p) * 26).toFixed(2)}px)`,
                }}
              >
                {label}
              </div>
            );
          })}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

ChipsBurstShot.displayName = 'ChipsBurstShot';
