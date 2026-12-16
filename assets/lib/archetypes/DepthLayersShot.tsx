import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface DepthLayerSpec {
  /** 层级编号或短标签（如 "01" 或 "L1"） */
  readonly indexLabel: string;
  /** 该层核心观点（建议 <= 24 字） */
  readonly text: string;
  readonly revealFrame: number;
}

export interface DepthLayersShotProps extends BaseArchetypeProps {
  /** 深度层级列表（建议 3-4 层） */
  readonly layers: readonly DepthLayerSpec[];
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

/**
 * 受控叙事母版 5：深度剖析层叠标尺（DepthLayersShot · Optical Bento 3.0）
 * 左侧满量程内凹深度探测标尺舱 × 右侧逐层阶梯下钻（表层 PaperChamber → 最底层核心壁垒 TitaniumVault 黑钛暗舱）
 */
export const DepthLayersShot: React.FC<DepthLayersShotProps> = (props) => {
  const { shotId, theme, layers } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  let activeIdx = 0;
  layers.forEach((layer, idx) => {
    if (frame >= layer.revealFrame) activeIdx = idx;
  });

  const n = Math.max(1, layers.length);
  const pointerRatio = (activeIdx + 0.5) / n;

  const isPaperCard = tokens.preferLightSurface;
  const ink = isPaperCard ? tokens.paperInk : tokens.textPrimary;
  const dense = n >= 4;

  return (
    <ArchetypeStage {...props} component="DepthLayersShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={84}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={14}
          style={{
            width: '88%',
            maxWidth: 1380,
            height: 'auto',
            maxHeight: '100%',
            alignItems: 'stretch',
          }}
        >
          {/* 左舱：满量程内凹深度标尺轨 */}
          <PaperChamber
            tokens={tokens}
            borderRadius={20}
            style={{
              width: 74,
              flexShrink: 0,
              padding: '20px 12px',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <VectorIcon name="layers" color={tokens.accent} size={24} />

            <div
              aria-hidden="true"
              style={{
                position: 'relative',
                flex: 1,
                width: 14,
                borderRadius: 999,
                background: tokens.recessedWellBg,
                boxShadow: tokens.recessedWellShadow,
                border: `1px solid ${tokens.surfaceBorder}`,
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  height: `${(pointerRatio * 100).toFixed(2)}%`,
                  borderRadius: 999,
                  background: `linear-gradient(180deg, ${tokens.info} 0%, ${tokens.accent} 100%)`,
                  boxShadow: `0 0 14px ${tokens.accentGlow}`,
                }}
              />
              {/* 双环光学游标锚点 */}
              <div
                style={{
                  position: 'absolute',
                  top: `${(pointerRatio * 100).toFixed(2)}%`,
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                  width: 26,
                  height: 26,
                  borderRadius: 999,
                  background: tokens.accentSoft,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <div
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 999,
                    background: tokens.accent,
                    border: `2px solid ${tokens.maskWhite}`,
                    boxShadow: `0 0 10px ${tokens.accentGlow}`,
                  }}
                />
              </div>
            </div>

            <div
              data-hf-role="axis-tick"
              style={{
                fontFamily: tokens.monoFamily,
                fontSize: 21,
                fontWeight: 800,
                color: ink,
              }}
            >
              {`L${activeIdx + 1}`}
            </div>
          </PaperChamber>

          {/* 右列：阶梯下钻层叠分舱 */}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              gap: dense ? 10 : 12,
            }}
          >
            {layers.map((layer, idx) => {
              const p = interpolate(
                frame,
                [layer.revealFrame, layer.revealFrame + 14],
                [0, 1],
                CLAMP_OUT,
              );
              const isActive = idx === activeIdx;
              const isCoreMoat = idx === n - 1;
              const indentPx = idx * 20;
              const textFont = dense || layer.text.length > 22 ? 28 : 33;
              const pad = n >= 5 ? '13px 24px' : dense ? '16px 26px' : '20px 30px';

              if (isCoreMoat) {
                return (
                  <TitaniumVault
                    key={`layer-${idx}`}
                    tokens={tokens}
                    topBeamColor={tokens.accent}
                    topBeamGlow={tokens.accentGlow}
                    glowColor={tokens.accentSoft}
                    borderColor={isActive ? colorMix(tokens.accent, 55) : undefined}
                    watermark={layer.indexLabel}
                    borderRadius={20}
                    style={{
                      marginLeft: indentPx,
                      padding: pad,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 24,
                      opacity: p * (isActive ? 1 : 0.72),
                      transform: `translateY(${((1 - p) * 14).toFixed(2)}px)`,
                    }}
                  >
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        padding: '8px 16px',
                        borderRadius: 12,
                        background: tokens.accent,
                        color: tokens.accentInk,
                        boxShadow: `0 0 18px ${tokens.accentGlow}`,
                        fontSize: 27,
                        fontWeight: 900,
                        fontFamily: tokens.monoFamily,
                        flexShrink: 0,
                        minWidth: 64,
                      }}
                    >
                      <VectorIcon name="shield" color={tokens.accentInk} size={22} />
                      <span>{layer.indexLabel}</span>
                    </div>

                    <div
                      style={{
                        fontSize: textFont,
                        fontWeight: 900,
                        color: tokens.darkPanelText,
                        lineHeight: 1.28,
                        minWidth: 0,
                      }}
                    >
                      {layer.text}
                    </div>
                  </TitaniumVault>
                );
              }

              return (
                <PaperChamber
                  key={`layer-${idx}`}
                  tokens={tokens}
                  dots={isActive}
                  borderColor={isActive ? colorMix(tokens.accent, 52) : undefined}
                  borderRadius={20}
                  style={{
                    marginLeft: indentPx,
                    padding: pad,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 24,
                    opacity: p * (isActive ? 1 : 0.64),
                    transform: `translateY(${((1 - p) * 14).toFixed(2)}px)`,
                  }}
                >
                  {isActive && (
                    <div
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 28,
                        right: 28,
                        height: 3,
                        borderRadius: 2,
                        background: tokens.accent,
                        boxShadow: `0 0 14px ${tokens.accentGlow}`,
                      }}
                    />
                  )}
                  <div
                    style={{
                      padding: '6px 16px',
                      borderRadius: 12,
                      background: isActive ? tokens.accentSoft : tokens.recessedWellBg,
                      boxShadow: isActive ? 'none' : tokens.recessedWellShadow,
                      border: isActive
                        ? `1px solid ${colorMix(tokens.accent, 48)}`
                        : '1px solid transparent',
                      fontSize: 28,
                      fontWeight: 900,
                      color: isActive && !isPaperCard ? tokens.accent : ink,
                      fontFamily: tokens.monoFamily,
                      flexShrink: 0,
                      minWidth: 64,
                      textAlign: 'center',
                    }}
                  >
                    {layer.indexLabel}
                  </div>
                  <div
                    style={{
                      fontSize: textFont,
                      fontWeight: isActive ? 900 : 700,
                      color: ink,
                      lineHeight: 1.28,
                      minWidth: 0,
                    }}
                  >
                    {layer.text}
                  </div>
                </PaperChamber>
              );
            })}
          </div>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

DepthLayersShot.displayName = 'DepthLayersShot';
