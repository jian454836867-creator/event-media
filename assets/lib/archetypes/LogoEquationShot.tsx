import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface EquationTileSpec {
  readonly label: string;
  readonly sublabel: string;
  readonly revealFrame: number;
}

export interface LogoEquationShotProps extends BaseArchetypeProps {
  /** 等式左侧相加要素（2 个） */
  readonly leftTerms: readonly [EquationTileSpec, EquationTileSpec];
  /** 等式右侧最终结果 */
  readonly resultTerm: EquationTileSpec;
  /** 底部核心一句总结 */
  readonly takeaway?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 21：要素等式收尾（LogoEquationShot · Optical Bento 3.0）
 * 左两项要素采用 PaperChamber + 发光运算符 → 右侧 resultTerm 终局护城河采用 TitaniumVault（配 topBeamColor 金冠）+ 底部结论舱
 */
export const LogoEquationShot: React.FC<LogoEquationShotProps> = (props) => {
  const { shotId, theme, leftTerms, resultTerm, takeaway } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  const p0 = interpolate(frame, [leftTerms[0].revealFrame, leftTerms[0].revealFrame + 14], [0, 1], CLAMP_OUT);
  const p1 = interpolate(frame, [leftTerms[1].revealFrame, leftTerms[1].revealFrame + 14], [0, 1], CLAMP_OUT);
  const pr = interpolate(frame, [resultTerm.revealFrame, resultTerm.revealFrame + 14], [0, 1], CLAMP_OUT);

  const renderOperator = (symbol: string, opacity: number) => (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        opacity,
      }}
    >
      <div
        style={{
          width: 54,
          height: 54,
          borderRadius: 999,
          background: tokens.darkPanelBg,
          border: `1.5px solid ${tokens.accent}`,
          boxShadow: `0 0 18px ${tokens.accentSoft}`,
          color: tokens.accent,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 36,
          fontWeight: 900,
          fontFamily: tokens.monoFamily,
          lineHeight: 1,
        }}
      >
        {symbol}
      </div>
    </div>
  );

  return (
    <ArchetypeStage {...props} component="LogoEquationShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          gap={14}
          style={{
            width: '90%',
            maxWidth: 1420,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
          }}
        >
          {/* 等式主分舱行：PaperChamber + PaperChamber = TitaniumVault */}
          <div
            style={{
              minHeight: 0,
              minWidth: 0,
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) 58px minmax(0, 1fr) 58px minmax(0, 1.16fr)',
              alignItems: 'stretch',
              gap: 10,
            }}
          >
            {leftTerms.map((term, idx) => {
              const p = idx === 0 ? p0 : p1;
              return (
                <React.Fragment key={`eq-left-${idx}`}>
                  {idx === 1 && renderOperator('+', p1)}
                  <PaperChamber
                    tokens={tokens}
                    dots
                    borderRadius={22}
                    style={{
                      padding: '28px 24px',
                      alignItems: 'center',
                      justifyContent: 'center',
                      textAlign: 'center',
                      gap: 14,
                      opacity: p,
                      transform: `translateY(${((1 - p) * 22).toFixed(2)}px)`,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        padding: '4px 14px',
                        borderRadius: 999,
                        background: tokens.recessedWellBg,
                        color: paperMuted,
                        fontSize: 18,
                        fontWeight: 800,
                        fontFamily: tokens.monoFamily,
                        letterSpacing: '0.08em',
                      }}
                    >
                      {`FACTOR 0${idx + 1}`}
                    </span>

                    <div
                      style={{
                        fontSize: 38,
                        fontWeight: 900,
                        lineHeight: 1.22,
                        color: paperInk,
                        maxWidth: '100%',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {term.label}
                    </div>

                    <div
                      style={{
                        fontSize: 27,
                        fontWeight: 700,
                        lineHeight: 1.3,
                        color: paperMuted,
                        maxWidth: '100%',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {term.sublabel}
                    </div>
                  </PaperChamber>
                </React.Fragment>
              );
            })}

            {renderOperator('=', pr)}

            {/* 右侧终局护城河 TitaniumVault */}
            <TitaniumVault
              tokens={tokens}
              topBeamColor={tokens.accent}
              topBeamGlow={tokens.accentGlow}
              glowColor={tokens.accentSoft}
              borderColor={tokens.accent}
              watermark="="
              borderRadius={22}
              style={{
                padding: '26px 26px',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                gap: 14,
                opacity: pr,
                transform: `translateY(${((1 - pr) * 22).toFixed(2)}px)`,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '5px 14px',
                  borderRadius: 999,
                  background: tokens.vaultWellBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  color: tokens.accent,
                  fontSize: 18,
                  fontWeight: 800,
                  fontFamily: tokens.monoFamily,
                  letterSpacing: '0.08em',
                }}
              >
                <VectorIcon name="shield" color={tokens.accent} size={18} />
                RESULT MOAT
              </span>

              <div
                style={{
                  fontSize: 42,
                  fontWeight: 900,
                  lineHeight: 1.2,
                  color: tokens.accent,
                  maxWidth: '100%',
                  overflowWrap: 'anywhere',
                }}
              >
                {resultTerm.label}
              </div>

              <div
                style={{
                  fontSize: 27,
                  fontWeight: 700,
                  lineHeight: 1.3,
                  color: tokens.darkPanelText,
                  maxWidth: '100%',
                  overflowWrap: 'anywhere',
                }}
              >
                {resultTerm.sublabel}
              </div>
            </TitaniumVault>
          </div>

          {/* 底部结论舱 */}
          {takeaway && (
            <PaperChamber
              tokens={tokens}
              borderColor={`color-mix(in srgb, ${tokens.accent} 52%, ${tokens.surfaceBorder})`}
              borderRadius={18}
              style={{
                padding: '14px 28px',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 14,
                flexShrink: 0,
                opacity: pr,
                transform: `translateY(${((1 - pr) * 14).toFixed(2)}px)`,
              }}
            >
              <VectorIcon name="bolt" color={tokens.accent} size={26} />
              <div
                style={{
                  fontSize: 29,
                  fontWeight: 800,
                  lineHeight: 1.3,
                  color: paperInk,
                  textAlign: 'center',
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                }}
              >
                {takeaway}
              </div>
            </PaperChamber>
          )}
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

LogoEquationShot.displayName = 'LogoEquationShot';
