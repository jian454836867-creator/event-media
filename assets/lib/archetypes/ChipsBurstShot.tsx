import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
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

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

/**
 * 受控叙事母版 17：标签爆发网格（ChipsBurstShot · Optical Bento 3.0）
 * 胜负手核心标签立为 TitaniumVault 黑钛发光焦点舱，其余对照项落在 PaperChamber 光学纸舱并配顶部筛选进度轨
 */
export const ChipsBurstShot: React.FC<ChipsBurstShotProps> = (props) => {
  const { shotId, theme, items, highlighted, columns = 4, highlightFrame = 26 } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const hiSet = new Set(highlighted);
  const hiP = interpolate(frame, [highlightFrame, highlightFrame + 14], [0, 1], CLAMP_OUT);
  const isLightCard = tokens.preferLightSurface;
  const ink = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isLightCard ? tokens.paperInkMuted : tokens.textMuted;

  const colCount = Math.max(2, Math.min(5, columns));
  const rowCount = Math.max(1, Math.ceil(items.length / colCount));
  const dense = rowCount >= 4;
  const hitCount = items.filter((it) => hiSet.has(it)).length;
  const ratioPct = items.length > 0 ? (hitCount / items.length) * 100 : 0;

  return (
    <ArchetypeStage {...props} component="ChipsBurstShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={80}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={10}
          style={{
            width: '88%',
            maxWidth: 1380,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 顶部光学筛选遥测条 */}
          <PaperChamber
            tokens={tokens}
            borderRadius={18}
            style={{
              flexShrink: 0,
              padding: '10px 22px',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 20,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <VectorIcon name="target" color={tokens.accent} size={23} />
              <span
                style={{
                  fontFamily: tokens.monoFamily,
                  fontSize: 26,
                  fontWeight: 900,
                  color: ink,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {`${String(hitCount).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`}
              </span>
            </div>

            {/* 满量程内凹聚焦比例轨 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1, maxWidth: 360 }}>
              <div
                aria-hidden="true"
                style={{
                  flex: 1,
                  height: 10,
                  borderRadius: 999,
                  background: tokens.recessedWellBg,
                  boxShadow: tokens.recessedWellShadow,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.max(4, ratioPct * hiP).toFixed(1)}%`,
                    height: '100%',
                    borderRadius: 999,
                    background: `linear-gradient(90deg, ${tokens.info} 0%, ${tokens.accent} 100%)`,
                    boxShadow: `0 0 12px ${tokens.accentGlow}`,
                  }}
                />
              </div>
              <span
                style={{
                  fontFamily: tokens.monoFamily,
                  fontSize: 26,
                  fontWeight: 800,
                  color: muted,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {`${Math.round(ratioPct)}%`}
              </span>
            </div>
          </PaperChamber>

          {/* 标签矩阵主体：高亮胜负手 TitaniumVault × 对照项 PaperChamber */}
          <div
            style={{
              minHeight: 0,
              width: '100%',
              display: 'grid',
              gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
              gridAutoRows: 'auto',
              gap: dense ? 10 : 12,
            }}
          >
            {items.map((label, idx) => {
              const start = 4 + (idx % 8) * 2;
              const p = interpolate(frame, [start, start + 12], [0, 1], CLAMP_OUT);
              const isHi = hiSet.has(label);
              const activeDim = hiSet.size > 0 && !isHi ? interpolate(hiP, [0, 1], [1, 0.46]) : 1;
              const chipFont = label.length > 12 ? 26 : dense ? 28 : 30;
              const chipPad = dense ? '12px 16px' : '16px 20px';

              if (isHi && hiP > 0.2) {
                return (
                  <TitaniumVault
                    key={`chip-${idx}`}
                    tokens={tokens}
                    topBeamColor={tokens.accent}
                    topBeamGlow={tokens.accentGlow}
                    glowColor={tokens.accentSoft}
                    borderColor={colorMix(tokens.accent, 58)}
                    borderRadius={16}
                    style={{
                      padding: chipPad,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 10,
                      opacity: p,
                      transform: `translateY(${((1 - p) * 20).toFixed(2)}px)`,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: 9,
                        height: 9,
                        borderRadius: 999,
                        background: tokens.accent,
                        boxShadow: `0 0 12px ${tokens.accentGlow}`,
                        flexShrink: 0,
                      }}
                    />
                    <span
                      style={{
                        fontSize: chipFont,
                        fontWeight: 900,
                        color: tokens.accent,
                        lineHeight: 1.24,
                        textAlign: 'center',
                        minWidth: 0,
                      }}
                    >
                      {label}
                    </span>
                  </TitaniumVault>
                );
              }

              return (
                <PaperChamber
                  key={`chip-${idx}`}
                  tokens={tokens}
                  borderRadius={16}
                  style={{
                    padding: chipPad,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    opacity: p * activeDim,
                    transform: `translateY(${((1 - p) * 20).toFixed(2)}px)`,
                  }}
                >
                  <span
                    style={{
                      fontSize: chipFont,
                      fontWeight: isHi ? 900 : 700,
                      color: ink,
                      lineHeight: 1.24,
                      textAlign: 'center',
                      minWidth: 0,
                    }}
                  >
                    {label}
                  </span>
                </PaperChamber>
              );
            })}
          </div>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

ChipsBurstShot.displayName = 'ChipsBurstShot';
