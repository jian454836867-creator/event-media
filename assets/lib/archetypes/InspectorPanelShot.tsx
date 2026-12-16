import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface InspectorPanelShotProps extends BaseArchetypeProps {
  /** 左侧受控对象标题 */
  readonly targetTitle: string;
  /** 左侧受控指标说明 */
  readonly targetMetric: string;
  /** 右侧参数项（3 条滑杆参数） */
  readonly params: readonly [
    { readonly label: string; readonly fromPct: number; readonly toPct: number; readonly valueLabel: string },
    { readonly label: string; readonly fromPct: number; readonly toPct: number; readonly valueLabel: string },
    { readonly label: string; readonly fromPct: number; readonly toPct: number; readonly valueLabel: string },
  ];
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

/**
 * 受控叙事母版 34：参数面板实时联动（InspectorPanelShot · Optical Bento 3.0）
 * 左舱 TitaniumVault 阳极黑钛目标净利金库 × 右舱 PaperChamber 光学白纸参数控制台（配满量程内凹推子底轨与双环游标）
 */
export const InspectorPanelShot: React.FC<InspectorPanelShotProps> = (props) => {
  const { shotId, theme, targetTitle, targetMetric, params } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const dragP = interpolate(frame, [12, 42], [0, 1], CLAMP_OUT);

  const isLight = tokens.preferLightSurface;
  const ink = isLight ? tokens.paperInk : tokens.textPrimary;
  const muted = isLight ? tokens.paperInkMuted : tokens.textMuted;

  const titleFont =
    targetTitle.length > 22 ? 34 : targetTitle.length > 13 ? 42 : 50;
  const metricFont = targetMetric.length > 20 ? 28 : 33;

  return (
    <ArchetypeStage {...props} component="InspectorPanelShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={12}
          style={{
            width: '88%',
            maxWidth: 1360,
            height: 'auto',
            maxHeight: '100%',
            alignItems: 'stretch',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 左舱：黑钛受控目标核心金库 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderColor={colorMix(tokens.accent, 48)}
            watermark="LIVE"
            style={{
              flex: 1.04,
              padding: '30px 38px',
              justifyContent: 'center',
              gap: 22,
            }}
          >
            <div
              style={{
                alignSelf: 'flex-start',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                padding: '6px 18px',
                borderRadius: 999,
                background: tokens.vaultWellBg,
                border: `1px solid ${tokens.vaultWellBorder}`,
                fontSize: 26,
                fontWeight: 900,
                color: tokens.info,
                fontFamily: tokens.monoFamily,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: 999,
                  background: tokens.positive,
                  boxShadow: `0 0 10px ${tokens.positiveGlow}`,
                  flexShrink: 0,
                }}
              />
              <span>LIVE PREVIEW</span>
            </div>

            <div
              style={{
                fontSize: titleFont,
                fontWeight: 900,
                color: tokens.darkPanelText,
                lineHeight: 1.24,
                minWidth: 0,
              }}
            >
              {targetTitle}
            </div>

            <div
              style={{
                padding: '16px 22px',
                borderRadius: 16,
                background: tokens.positiveSoft,
                border: `1px solid ${colorMix(tokens.positive, 52)}`,
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                minWidth: 0,
              }}
            >
              <VectorIcon name="up" color={tokens.positive} size={26} />
              <div
                style={{
                  fontSize: metricFont,
                  fontWeight: 900,
                  color: tokens.positive,
                  lineHeight: 1.28,
                  minWidth: 0,
                }}
              >
                {targetMetric}
              </div>
            </div>
          </TitaniumVault>

          {/* 右舱：光学点阵白纸推子参数控制台 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: 0.96,
              padding: '26px 32px',
              justifyContent: 'center',
              gap: 18,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                paddingBottom: 12,
                borderBottom: `1px solid ${tokens.surfaceBorder}`,
                flexShrink: 0,
              }}
            >
              <VectorIcon name="target" color={tokens.info} size={23} />
              <div
                style={{
                  fontSize: 27,
                  fontWeight: 900,
                  color: muted,
                  fontFamily: tokens.monoFamily,
                }}
              >
                INSPECTOR · 参数调节
              </div>
            </div>

            <div
              style={{
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 18,
              }}
            >
              {params.map((pm, idx) => {
                const pct = Math.max(6, Math.min(100, interpolate(dragP, [0, 1], [pm.fromPct, pm.toPct])));
                return (
                  <div
                    key={`pm-${idx}`}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                        flexWrap: 'wrap',
                        minWidth: 0,
                      }}
                    >
                      <span
                        style={{
                          fontSize: pm.label.length > 14 ? 26 : 29,
                          fontWeight: 800,
                          color: ink,
                          lineHeight: 1.22,
                          minWidth: 0,
                        }}
                      >
                        {pm.label}
                      </span>
                      <span
                        style={{
                          padding: '3px 14px',
                          borderRadius: 999,
                          background: tokens.infoSoft,
                          border: `1px solid ${colorMix(tokens.info, 40)}`,
                          fontSize: 26,
                          fontWeight: 900,
                          color: tokens.info,
                          fontFamily: tokens.monoFamily,
                          lineHeight: 1.2,
                        }}
                      >
                        {pm.valueLabel}
                      </span>
                    </div>

                    {/* 满量程内凹推子底轨 + 发光填充 + 双环光学推子游标 */}
                    <div
                      aria-hidden="true"
                      style={{
                        position: 'relative',
                        height: 16,
                        borderRadius: 999,
                        background: tokens.recessedWellBg,
                        boxShadow: tokens.recessedWellShadow,
                        border: `1px solid ${tokens.surfaceBorder}`,
                      }}
                    >
                      <div
                        style={{
                          width: `${pct.toFixed(1)}%`,
                          height: '100%',
                          borderRadius: 999,
                          background: `linear-gradient(90deg, ${tokens.info} 0%, ${tokens.accent} 100%)`,
                          boxShadow: `0 0 14px ${tokens.accentGlow}`,
                        }}
                      />
                      <div
                        style={{
                          position: 'absolute',
                          top: '50%',
                          left: `${pct.toFixed(1)}%`,
                          transform: 'translate(-50%, -50%)',
                          width: 24,
                          height: 24,
                          borderRadius: 999,
                          background: tokens.surfaceBg,
                          border: `3px solid ${tokens.accent}`,
                          boxShadow: tokens.shadowSm,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

InspectorPanelShot.displayName = 'InspectorPanelShot';
